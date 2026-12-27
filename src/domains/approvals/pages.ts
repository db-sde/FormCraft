import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { answerLines, loadResponseContext } from "@/domains/responses/context";
import { getUploadSignedUrl } from "@/domains/uploads/queries";
import { applyingSteps, flowForForm, respondentLabel, stepsOf } from "./engine";
import { STATUS_LABEL, type ApprovalStatus } from "./flow";
import { hashToken, looksLikeToken } from "./tokens";
import { issueApprovalEditLink } from "@/domains/responses/edits";

/**
 * What the approver's page and the respondent's status page show
 * (P3 spec 26). Both are found by a token's hash; a bad token finds
 * nothing and says nothing about why.
 */

type Client = SupabaseClient<Database>;

export type TimelineEntry = {
  at: string;
  step: number | null;
  round: number;
  text: string;
  comment?: string | null;
  /** The whole step was passed over: its condition wasn't met. */
  stepSkipped?: boolean;
};

export type ReviewPage =
  | { state: "invalid" }
  | {
      state: "decide" | "done";
      decisionId: string;
      responseId: string;
      formTitle: string;
      respondent: string;
      submittedAt: string | null;
      stepName: string;
      step: number;
      steps: number;
      mode: "any" | "all";
      round: number;
      /** For "done": why no decision is needed. */
      message?: string;
      answers: { label: string; value: string }[];
      files: { name: string; url: string | null }[];
      history: TimelineEntry[];
      /** Approving with a comment stays optional; the others need one. */
      approverName: string;
      approverEmail: string;
      workspaceName: string;
      /** Others in this step who haven't decided ("all" steps). */
      waiting: string[];
    };

export async function reviewPage(admin: Client, token: string): Promise<ReviewPage> {
  if (!looksLikeToken(token)) return { state: "invalid" };
  const { data: row } = await admin
    .from("approval_decisions")
    .select("*, approval_steps!inner(name, mode)")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  if (!row) return { state: "invalid" };
  const { data: response } = await admin
    .from("responses")
    .select(
      "form_id, approval_status, approval_step, approval_round, approval_flow_version, completed_at",
    )
    .eq("id", row.response_id)
    .maybeSingle();
  if (!response) return { state: "invalid" };
  const ctx = await loadResponseContext(admin, row.response_id);
  if (!ctx) return { state: "invalid" };
  const flow = await flowForForm(admin, response.form_id);
  const steps = flow
    ? await stepsOf(admin, flow.id, response.approval_flow_version ?? flow.version)
    : [];
  const step = row.approval_steps as unknown as { name: string; mode: "any" | "all" };
  const live =
    row.status === "pending" &&
    response.approval_status === "in_review" &&
    response.approval_round === row.round &&
    response.approval_step === row.step_position;
  const files = await Promise.all(
    [...ctx.uploads.values()].map(async (u) => ({
      name: u.name,
      url: live ? await getUploadSignedUrl(admin, u.storagePath, 600, u.name) : null,
    })),
  );
  return {
    state: live ? "decide" : "done",
    decisionId: row.id,
    responseId: row.response_id,
    formTitle: ctx.form.title || "Untitled form",
    respondent: respondentLabel(ctx),
    submittedAt: response.completed_at,
    stepName: step.name,
    // Among the steps that apply to this response (HF-113).
    ...(() => {
      const { applies, numberOf } = applyingSteps(steps, ctx);
      return {
        step: numberOf(row.step_position) ?? row.step_position,
        steps: applies.length || steps.length || row.step_position,
      };
    })(),
    mode: step.mode,
    round: row.round,
    message: live ? undefined : await doneMessage(admin, row),
    answers: live
      ? answerLines(ctx).map((l) => ({ label: l.label, value: l.value }))
      : [],
    files: live ? files : [],
    history: live ? await timeline(admin, row.response_id, { names: true }) : [],
    approverName: row.approver_name ?? row.approver_email,
    approverEmail: row.approver_email,
    workspaceName: await workspaceName(admin, ctx.form.workspaceId),
    waiting: live ? await othersWaiting(admin, row) : [],
  };
}

async function workspaceName(admin: Client, workspaceId: string): Promise<string> {
  const { data } = await admin
    .from("workspaces")
    .select("name")
    .eq("id", workspaceId)
    .maybeSingle();
  return data?.name ?? "";
}

async function othersWaiting(
  admin: Client,
  row: { id: string; response_id: string; round: number; step_position: number },
): Promise<string[]> {
  const { data } = await admin
    .from("approval_decisions")
    .select("id, approver_name, approver_email")
    .eq("response_id", row.response_id)
    .eq("round", row.round)
    .eq("step_position", row.step_position)
    .eq("status", "pending")
    .neq("id", row.id);
  return (data ?? []).map((d) => d.approver_name ?? d.approver_email);
}

async function doneMessage(
  admin: Client,
  row: { status: string; response_id: string; round: number; step_position: number },
): Promise<string> {
  if (row.status === "approved") return "You approved this step. Thank you.";
  if (row.status === "rejected") return "You rejected this response.";
  if (row.status === "changes_requested") return "You asked for changes.";
  if (row.status === "superseded") {
    const { data: winner } = await admin
      .from("approval_decisions")
      .select("approver_name, approver_email, status, decided_at")
      .eq("response_id", row.response_id)
      .eq("round", row.round)
      .eq("step_position", row.step_position)
      .in("status", ["approved", "rejected", "changes_requested"])
      .order("decided_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (winner?.decided_at) {
      const time = new Date(winner.decided_at).toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Kolkata",
      });
      const verb =
        winner.status === "approved"
          ? "approved this step"
          : winner.status === "rejected"
            ? "rejected this response"
            : "asked for changes";
      return `${winner.approver_name ?? winner.approver_email} already ${verb} at ${time}. No decision is needed from you.`;
    }
  }
  return "This response no longer needs your decision.";
}

const DECIDED: Record<string, string> = {
  approved: "Approved",
  rejected: "Rejected",
  changes_requested: "Asked for changes",
  skipped: "Skipped",
  removed: "Removed",
};

const EVENT: Record<string, string> = {
  started: "Sent for approval",
  reminder: "Reminder sent",
  timeout: "No decision in time",
  edited: "Edited during review",
  updated: "Updated after the comment",
  stopped: "Approval stopped",
  override_approved: "Approved for everyone by an admin",
  override_cancelled: "Approval cancelled by an admin",
  cancelled: "Approval cancelled",
};

/**
 * A response's approval history, oldest first. `names` false (the
 * respondent's page) leaves out who decided, unless the flow shows
 * approver names, and never shows emails or unshared comments.
 */
export async function timeline(
  admin: Client,
  responseId: string,
  options: { names: boolean; respondent?: boolean },
): Promise<TimelineEntry[]> {
  const [{ data: decisions }, { data: events }] = await Promise.all([
    admin
      .from("approval_decisions")
      .select(
        "approver_email, approver_name, status, note, comment, comment_shared, decided_at, round, step_position",
      )
      .eq("response_id", responseId)
      .in("status", ["approved", "rejected", "changes_requested", "skipped", "removed"]),
    admin
      .from("approval_events")
      .select("kind, detail, created_at, round, step_position")
      .eq("response_id", responseId)
      .neq("kind", "reminder"),
  ]);
  const entries: TimelineEntry[] = [];
  for (const d of decisions ?? []) {
    if (!d.decided_at) continue;
    if (options.respondent && (d.status === "removed" || d.approver_email === "-"))
      continue;
    const who = options.names ? (d.approver_name ?? d.approver_email) : null;
    const label = DECIDED[d.status] ?? d.status;
    const text =
      d.approver_email === "-"
        ? (d.note ?? "Skipped")
        : who
          ? `${label} by ${who}${d.note && d.status !== "approved" ? ` (${d.note.replace(/^Skipped: /, "")})` : ""}`
          : label;
    entries.push({
      at: d.decided_at,
      step: d.step_position,
      round: d.round,
      text,
      comment: options.respondent ? (d.comment_shared ? d.comment : null) : d.comment,
      ...(d.approver_email === "-" ? { stepSkipped: true } : {}),
    });
  }
  for (const e of events ?? []) {
    if (options.respondent && !["started", "updated", "cancelled"].includes(e.kind))
      continue;
    entries.push({
      at: e.created_at,
      step: e.step_position,
      round: e.round,
      text:
        options.respondent || !e.detail || e.kind === "started"
          ? (EVENT[e.kind] ?? e.kind)
          : `${EVENT[e.kind] ?? e.kind}: ${e.detail}`,
    });
  }
  return entries.sort((a, b) => a.at.localeCompare(b.at));
}

export type StatusPage =
  | { state: "invalid" }
  | {
      state: "ok";
      formTitle: string;
      status: ApprovalStatus;
      statusLabel: string;
      /** "Step 2 of 3: Finance" while in review. */
      where: string | null;
      submittedAt: string | null;
      decidedAt: string | null;
      /** Every step, numbered among those that apply; a step whose
       * condition this response doesn't meet is "skipped" (HF-113). */
      steps: {
        position: number;
        number: number | null;
        name: string;
        state: "done" | "current" | "waiting" | "skipped";
      }[];
      /** Changes requested: the respondent's own edit link. */
      editUrl: string | null;
      history: TimelineEntry[];
    };

/** The respondent's page: where their response stands, shared comments,
 * never anyone's email. */
export async function statusPage(admin: Client, token: string): Promise<StatusPage> {
  if (!looksLikeToken(token)) return { state: "invalid" };
  const { data: r } = await admin
    .from("responses")
    .select("id, forms!inner(deleted_at)")
    .eq("approval_status_token_hash", hashToken(token))
    .maybeSingle();
  if (!r) return { state: "invalid" };
  const form = r.forms as unknown as { deleted_at: string | null };
  if (form.deleted_at) return { state: "invalid" };
  const summary = await respondentApproval(admin, r.id, { statusPageOnly: true });
  if (!summary) return { state: "invalid" };
  // Changes requested: the edit link is on the page too, not only in the
  // email (HF-113), while the edit window is open.
  const editable =
    summary.status === "changes_requested" && (await editWindowOpen(admin, r.id));
  return { state: "ok", ...summary, editUrl: editable ? `/a/${token}/edit` : null };
}

/** The response's edit window (from "Request changes") is still open. */
async function editWindowOpen(admin: Client, responseId: string): Promise<boolean> {
  const { data } = await admin
    .from("responses")
    .select("edit_expires_at")
    .eq("id", responseId)
    .maybeSingle();
  return Boolean(data?.edit_expires_at && new Date(data.edit_expires_at) > new Date());
}

/**
 * "Edit your response" on the status page: a fresh edit link with the
 * same expiry as the one emailed (the emailed one stops working; edit
 * links are kept only as hashes). Null when changes aren't requested or
 * the window has closed.
 */
export async function statusPageEditLink(
  admin: Client,
  token: string,
): Promise<{ token: string } | null> {
  if (!looksLikeToken(token)) return null;
  const { data: r } = await admin
    .from("responses")
    .select("id, approval_status, edit_expires_at")
    .eq("approval_status_token_hash", hashToken(token))
    .maybeSingle();
  if (!r || r.approval_status !== "changes_requested" || !r.edit_expires_at) return null;
  const left = new Date(r.edit_expires_at).getTime() - Date.now();
  if (left <= 0) return null;
  const issued = await issueApprovalEditLink(admin, r.id, left / 86_400_000);
  return { token: issued.token };
}

export type RespondentApproval = Omit<Extract<StatusPage, { state: "ok" }>, "state">;

/**
 * What a respondent may see of a response's approval: status, "Step 2
 * of 3: Finance", the steps and shared comments. For the status page
 * (only when the flow offers it) and the respondent portal (P3 spec
 * 31), which shows it whenever the form has approvals.
 */
export async function respondentApproval(
  admin: Client,
  responseId: string,
  options: { statusPageOnly?: boolean } = {},
): Promise<RespondentApproval | null> {
  const { data: r } = await admin
    .from("responses")
    .select(
      "id, form_id, completed_at, approval_status, approval_step, approval_round, approval_flow_version, approval_decided_at, forms!inner(title)",
    )
    .eq("id", responseId)
    .maybeSingle();
  if (!r || !r.approval_status || r.approval_status === "none") return null;
  const form = r.forms as unknown as { title: string };
  const flow = await flowForForm(admin, r.form_id);
  if (!flow) return null;
  if (options.statusPageOnly && !flow.status_page) return null;
  const steps = await stepsOf(admin, flow.id, r.approval_flow_version ?? flow.version);
  const status = r.approval_status as ApprovalStatus;
  const current = r.approval_step ?? 0;
  const currentStep = steps.find((s) => s.position === current);
  const finished = status === "approved";
  const ctx = await loadResponseContext(admin, r.id);
  const { applies, skipped, numberOf } = ctx
    ? applyingSteps(steps, ctx)
    : { applies: steps, skipped: new Set<number>(), numberOf: (p: number) => p };
  return {
    formTitle: form.title || "Untitled form",
    status,
    statusLabel: STATUS_LABEL[status],
    where:
      status === "in_review" && currentStep
        ? `Step ${numberOf(current) ?? current} of ${applies.length}: ${currentStep.name}`
        : null,
    submittedAt: r.completed_at,
    decidedAt: r.approval_decided_at,
    editUrl: null,
    steps: steps.map((s) => ({
      position: s.position,
      number: numberOf(s.position),
      name: s.name,
      state: skipped.has(s.position)
        ? ("skipped" as const)
        : finished || s.position < current
          ? "done"
          : s.position === current && status !== "cancelled" && status !== "rejected"
            ? "current"
            : "waiting",
    })),
    history: await timeline(admin, r.id, {
      names: flow.show_approver_names,
      respondent: true,
    }),
  };
}

export type ResponseApprovalPanel = {
  status: ApprovalStatus;
  statusLabel: string;
  where: string | null;
  /** "Everyone approves. Neha Kapoor approved; waiting for you." */
  detail: string | null;
  round: number;
  /** The signed-in member's own pending decision. */
  mine: { stepName: string } | null;
  history: TimelineEntry[];
  waiting: { step: number; name: string; since: string }[];
  /** What the respondent's status page says now. */
  respondentSees: { label: string; where: string | null } | null;
  /** Steps whose condition this response doesn't meet (HF-113), and that
   * the history doesn't have as skipped yet. */
  skippedSteps: string[];
};

/**
 * A step passed over, listed once (round-four retest): in the history, by
 * name, once this round got to it, and among the skipped until then.
 */
export function skippedOnce(
  timeline: TimelineEntry[],
  steps: { position: number; name: string }[],
  skipped: ReadonlySet<number>,
  round: number,
): { history: TimelineEntry[]; skippedSteps: string[] } {
  const recorded = new Set<number | null>();
  const history = timeline.map((h) => {
    if (!h.stepSkipped) return h;
    if (h.round === round) recorded.add(h.step);
    const name = steps.find((s) => s.position === h.step)?.name;
    return name ? { ...h, text: `${name} · ${h.text}` } : h;
  });
  return {
    history,
    skippedSteps: steps
      .filter((s) => skipped.has(s.position) && !recorded.has(s.position))
      .map((s) => s.name),
  };
}

/** The response page's approval box (P3 spec 26), or null without one. */
export async function responseApprovalPanel(
  admin: Client,
  responseId: string,
  member: { userId: string; email: string },
): Promise<ResponseApprovalPanel | null> {
  const { data: r } = await admin
    .from("responses")
    .select(
      "form_id, approval_status, approval_step, approval_round, approval_flow_version",
    )
    .eq("id", responseId)
    .maybeSingle();
  if (!r || r.approval_status === "none") return null;
  const flow = await flowForForm(admin, r.form_id);
  const steps = flow
    ? await stepsOf(admin, flow.id, r.approval_flow_version ?? flow.version)
    : [];
  const status = r.approval_status as ApprovalStatus;
  const current = steps.find((s) => s.position === r.approval_step);
  const { data: pending } = await admin
    .from("approval_decisions")
    .select(
      "approver_user_id, approver_email, approver_name, created_at, step_position, status",
    )
    .eq("response_id", responseId)
    .eq("round", r.approval_round)
    .eq("step_position", r.approval_step ?? 0);
  const rows = pending ?? [];
  const email = member.email.toLowerCase();
  const mineRow = rows.find(
    (d) =>
      d.status === "pending" &&
      (d.approver_user_id === member.userId || d.approver_email === email),
  );
  const approvedHere = rows
    .filter((d) => d.status === "approved")
    .map((d) => d.approver_name ?? d.approver_email);
  // The steps that apply, as the respondent's page counts them, so the
  // owner's box says "Step 1 of 1" too (round-two retest HF-113).
  const ctx = await loadResponseContext(admin, responseId);
  const { applies, skipped, numberOf } = ctx
    ? applyingSteps(steps, ctx)
    : { applies: steps, skipped: new Set<number>(), numberOf: (p: number) => p };
  const where =
    status === "in_review" && current
      ? `Step ${numberOf(current.position) ?? current.position} of ${applies.length}: ${current.name}`
      : null;
  const detail =
    status === "in_review" && current
      ? [
          current.mode === "all" ? "Everyone approves." : "Any one approves.",
          approvedHere.length
            ? `${approvedHere.join(", ")} approved; ${mineRow ? "waiting for you." : "waiting for the others."}`
            : mineRow
              ? "Waiting for you."
              : "Waiting for the approvers.",
        ]
          .filter(Boolean)
          .join(" ")
      : null;
  const { history, skippedSteps } = skippedOnce(
    await timeline(admin, responseId, { names: true }),
    steps,
    skipped,
    r.approval_round,
  );
  return {
    status,
    statusLabel: STATUS_LABEL[status],
    where,
    detail,
    round: r.approval_round,
    mine: mineRow && current ? { stepName: current.name } : null,
    history,
    waiting:
      status === "in_review"
        ? rows
            .filter((d) => d.status === "pending")
            .map((d) => ({
              step: numberOf(d.step_position) ?? d.step_position,
              name: d.approver_name ?? d.approver_email,
              since: d.created_at,
            }))
        : [],
    respondentSees: flow?.status_page ? { label: STATUS_LABEL[status], where } : null,
    skippedSteps,
  };
}
