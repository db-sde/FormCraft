import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { Condition } from "@/domains/forms/schema/logic-model";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { takeQuota } from "@/domains/billing/quotas";
import {
  answerLines,
  conditionHolds,
  loadResponseContext,
  type ResponseContext,
} from "@/domains/responses/context";
import { issueApprovalEditLink, editLinkUrl } from "@/domains/responses/edits";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { cleanAddress, type Send } from "@/domains/notifications/mailer";
import { routedSender } from "@/domains/smtp/queue";
import { emailLabel } from "@/domains/smtp/settings";
import { ownerEmailRecipients } from "@/domains/notifications/owner-queue";
import { workspaceEmailBrand } from "@/domains/notifications/branding";
import { appBaseUrlFor } from "@/domains/white-label/app-host";
import { customDomainOf } from "@/domains/domains/custom-domains";
import { deliverQueuedNow, enqueueApprovalDecided } from "@/domains/webhooks/queries";
import {
  CHANGES_LINK_DAYS,
  commentProblem,
  MAX_ROUNDS,
  nextReminderAt,
  resolveApprovers,
  STATUS_LABEL,
  timeoutAt,
  type ApprovalStatus,
  type Approver,
  type Decision,
  type Member,
} from "./flow";
import { decisionToken, hashToken, statusToken } from "./tokens";

/**
 * Approvals (P3 spec 26): starting a flow, its steps, decisions, the
 * respondent's changes, and the job that sends reminders and applies
 * timeouts. The database functions (migration 147) make each change
 * under a lock on the response; this module decides what comes next
 * (conditions, approvers) and sends the emails.
 */

type Client = SupabaseClient<Database>;
type FlowRow = Database["public"]["Tables"]["approval_flows"]["Row"];
type StepRow = Database["public"]["Tables"]["approval_steps"]["Row"];
type DecisionRow = Database["public"]["Tables"]["approval_decisions"]["Row"];

export const REVIEW_PATH = "/review/";
export const STATUS_PATH = "/a/";

/** How emails go; tests pass their own. */
export type ApprovalDeps = { send?: Send | null; now?: Date };

/** The workspace's own mail server when it has one on (P3 spec 39). */
const senderOf = (admin: Client, deps: ApprovalDeps) =>
  deps.send === undefined ? routedSender(admin) : deps.send;

// ---------------------------------------------------------------------
// Loading.
// ---------------------------------------------------------------------

export async function flowForForm(
  admin: Client,
  formId: string,
): Promise<FlowRow | null> {
  const { data } = await admin
    .from("approval_flows")
    .select("*")
    .eq("form_id", formId)
    .maybeSingle();
  return data;
}

/**
 * The steps that apply to this response (bug list HF-113): a step whose
 * condition its answers don't meet is skipped, so "Step 1 of 1" when the
 * later steps don't apply. Numbered among those that apply.
 */
export function applyingSteps<T extends { position: number; run_when: Json | null }>(
  steps: T[],
  ctx: ResponseContext,
): { applies: T[]; skipped: Set<number>; numberOf: (position: number) => number | null } {
  const applies: T[] = [];
  const skipped = new Set<number>();
  for (const s of steps) {
    const when = parseCondition(s.run_when);
    if (when && !conditionHolds(ctx, when)) skipped.add(s.position);
    else applies.push(s);
  }
  const numberOf = (position: number) => {
    const i = applies.findIndex((s) => s.position === position);
    return i < 0 ? null : i + 1;
  };
  return { applies, skipped, numberOf };
}

export async function stepsOf(
  admin: Client,
  flowId: string,
  version: number,
): Promise<StepRow[]> {
  const { data, error } = await admin
    .from("approval_steps")
    .select("*")
    .eq("flow_id", flowId)
    .eq("flow_version", version)
    .order("position");
  if (error) throw error;
  return data ?? [];
}

type ResponseApproval = {
  id: string;
  form_id: string;
  workspace_id: string;
  status: string;
  is_test: boolean;
  is_preview: boolean;
  approval_status: ApprovalStatus;
  approval_step: number | null;
  approval_round: number;
  approval_flow_version: number | null;
};

async function responseApproval(
  admin: Client,
  responseId: string,
): Promise<ResponseApproval | null> {
  const { data } = await admin
    .from("responses")
    .select(
      "id, form_id, status, is_test, is_preview, approval_status, approval_step, approval_round, approval_flow_version, forms!inner(workspace_id)",
    )
    .eq("id", responseId)
    .maybeSingle();
  if (!data) return null;
  const { forms, ...rest } = data;
  return {
    ...rest,
    workspace_id: (forms as unknown as { workspace_id: string }).workspace_id,
    approval_status: rest.approval_status as ApprovalStatus,
  };
}

function parseCondition(raw: Json | null): Condition | null {
  if (!raw) return null;
  const parsed = Condition.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

async function membersOf(admin: Client, workspaceId: string): Promise<Member[]> {
  const { data } = await admin
    .from("workspace_members")
    .select("user_id, profiles(email, full_name)")
    .eq("workspace_id", workspaceId);
  return (data ?? []).flatMap((m) => {
    const p = m.profiles as { email?: string | null; full_name?: string | null } | null;
    const email = cleanAddress(p?.email);
    return email
      ? [{ userId: m.user_id, email, name: p?.full_name?.trim() || email }]
      : [];
  });
}

/** The labels a choice answer picked. */
function choiceLabels(question: QuestionV1 | undefined, value: unknown): string[] {
  const values = Array.isArray(value) ? value : value == null ? [] : [value];
  const options =
    question && "options" in question.settings && Array.isArray(question.settings.options)
      ? (question.settings.options as { id: string; label: string }[])
      : [];
  return values
    .filter((v): v is string => typeof v === "string")
    .map((v) => options.find((o) => o.id === v)?.label ?? v);
}

/** The respondent's email answers (email questions, contact info). */
export function respondentEmails(ctx: ResponseContext): string[] {
  const out: string[] = [];
  for (const q of ctx.schema.questions) {
    const v = ctx.answers[q.id];
    if (q.type === "email") {
      const e = cleanAddress(v);
      if (e) out.push(e);
    } else if (q.type === "contact_info" && v && typeof v === "object") {
      const e = cleanAddress((v as { email?: unknown }).email);
      if (e) out.push(e);
    }
  }
  return [...new Set(out)];
}

/** "Arjun Nair", the email, or "Someone". */
export function respondentLabel(ctx: ResponseContext): string {
  for (const q of ctx.schema.questions) {
    const v = ctx.answers[q.id];
    if (q.type === "contact_info" && v && typeof v === "object") {
      const c = v as { firstName?: unknown; lastName?: unknown; name?: unknown };
      const name = [c.firstName, c.lastName]
        .filter((x): x is string => typeof x === "string" && x.trim() !== "")
        .join(" ");
      if (name) return name.slice(0, 80);
      if (typeof c.name === "string" && c.name.trim()) return c.name.trim().slice(0, 80);
    }
  }
  const named = ctx.schema.questions.find(
    (q) =>
      q.type === "short_text" &&
      /\bname\b/i.test(q.label) &&
      typeof ctx.answers[q.id] === "string" &&
      (ctx.answers[q.id] as string).trim(),
  );
  if (named) return (ctx.answers[named.id] as string).trim().slice(0, 80);
  return respondentEmails(ctx)[0] ?? "Someone";
}

/** Where respondents open their status page: the workspace's custom
 * domain, or Haikuform's own address. */
async function formOrigin(admin: Client, workspaceId: string): Promise<string> {
  const host = await customDomainOf(admin, workspaceId).catch(() => null);
  return host ? `https://${host}` : (process.env.NEXT_PUBLIC_APP_URL ?? "");
}

export async function statusPageUrl(
  admin: Client,
  workspaceId: string,
  responseId: string,
): Promise<string> {
  return `${await formOrigin(admin, workspaceId)}${STATUS_PATH}${statusToken(responseId)}`;
}

// ---------------------------------------------------------------------
// Starting.
// ---------------------------------------------------------------------

export type Started = { statusUrl: string | null };

/**
 * Starts the form's flow for a response just submitted (once). Returns
 * the status page link for the ending page, or null when no flow starts
 * (off, not matching, the plan, a confidential form).
 */
export async function startApproval(
  admin: Client,
  responseId: string,
  options: {
    automation?: boolean;
    /** The submit route: the first step (and its emails) after the reply. */
    deferAdvance?: boolean;
  } & ApprovalDeps = {},
): Promise<Started | null> {
  const r = await responseApproval(admin, responseId);
  if (!r || r.status !== "completed" || r.approval_status !== "none") return null;
  // Test and preview responses never start one (HF-112): no approver is
  // asked, and the ending page has no status link.
  if (r.is_test || r.is_preview) return null;
  const flow = await flowForForm(admin, r.form_id);
  if (!flow?.enabled) return null;
  if (flow.start_when === "automation_only" && !options.automation) return null;
  const { entitlements } = await getWorkspacePlan(admin, r.workspace_id);
  if (!entitlements.approvals) return null;
  const ctx = await loadResponseContext(admin, responseId);
  if (!ctx) return null;
  if (flow.start_when === "matching") {
    const filter = parseCondition(flow.start_filter);
    if (!filter || !conditionHolds(ctx, filter)) return null;
  }
  const { data: started, error } = await admin.rpc("approval_start", {
    p_response: responseId,
    p_flow_version: flow.version,
    p_status_token_hash: hashToken(statusToken(responseId)),
  });
  if (error) throw error;
  if (!started) return null;
  if (!options.deferAdvance) await advance(admin, responseId, options, { ctx });
  return {
    statusUrl: flow.status_page
      ? await statusPageUrl(admin, r.workspace_id, responseId)
      : null,
  };
}

/**
 * Begins the next step that runs, or finishes the flow as approved after
 * the last one. A step whose condition is false is logged "Skipped"; a
 * step nobody can approve stops the flow and tells the owners.
 */
export async function advance(
  admin: Client,
  responseId: string,
  deps: ApprovalDeps = {},
  opts: { ctx?: ResponseContext; updated?: boolean } = {},
): Promise<void> {
  const ctx = opts.ctx ?? (await loadResponseContext(admin, responseId));
  if (!ctx) return;
  for (let guard = 0; guard < 12; guard += 1) {
    const r = await responseApproval(admin, responseId);
    if (!r || r.approval_status !== "in_review" || r.approval_flow_version === null)
      return;
    const flow = await flowForForm(admin, r.form_id);
    if (!flow) return;
    const steps = await stepsOf(admin, flow.id, r.approval_flow_version);
    // A version with no steps never approves anything by itself.
    if (steps.length === 0) return;
    const position = (r.approval_step ?? 0) + 1;
    const step = steps.find((s) => s.position === position);
    if (!step) {
      const { data: done } = await admin.rpc("approval_finish", {
        p_response: responseId,
        p_round: r.approval_round,
        p_status: "approved",
      });
      if (done) await emailRespondentDecision(admin, responseId, "approved", null, deps);
      return;
    }
    const runWhen = parseCondition(step.run_when);
    if (runWhen && !conditionHolds(ctx, runWhen)) {
      await admin.rpc("approval_begin_step", {
        p_response: responseId,
        p_round: r.approval_round,
        p_position: position,
        p_step_id: step.id,
        p_rows: [],
        p_skip_note: "Skipped: its condition wasn't met",
      });
      continue;
    }
    const approvers = (step.approvers as unknown as Approver[]) ?? [];
    const resolution = resolveApprovers(
      { approvers, backupEmail: step.backup_email },
      {
        members: await membersOf(admin, r.workspace_id),
        choiceAnswer: (qid) =>
          choiceLabels(
            ctx.schema.questions.find((q) => q.id === qid),
            ctx.answers[qid],
          ),
        questionTitle: (qid) =>
          ctx.schema.questions.find((q) => q.id === qid)?.label.trim() || "A question",
        respondentEmails: respondentEmails(ctx),
        blockSelfApproval: flow.block_self_approval,
      },
    );
    if (resolution.approvers.length === 0) {
      await stopFlow(admin, r, position, resolution.stopReason ?? "No approver", deps);
      return;
    }
    const rows = resolution.approvers.map((a) => {
      const id = randomUUID();
      return {
        id,
        email: a.email,
        name: a.name,
        userId: a.userId,
        tokenHash: hashToken(decisionToken(id)),
      };
    });
    const skipped = resolution.selfSkipped.map((email) => ({
      email,
      status: "skipped",
      note: "Skipped: they gave this response",
    }));
    const { data: begun, error } = await admin.rpc("approval_begin_step", {
      p_response: responseId,
      p_round: r.approval_round,
      p_position: position,
      p_step_id: step.id,
      p_rows: [...rows, ...skipped] as unknown as Json,
      p_skip_note: null as unknown as string,
    });
    if (error) throw error;
    if (begun) {
      await emailApprovers(
        admin,
        rows.map((x) => x.id),
        opts.updated ? "updated" : "new",
        deps,
      );
    }
    return;
  }
}

async function stopFlow(
  admin: Client,
  r: ResponseApproval,
  position: number,
  reason: string,
  deps: ApprovalDeps,
): Promise<void> {
  const { error } = await admin.from("approval_events").insert({
    workspace_id: r.workspace_id,
    response_id: r.id,
    round: r.approval_round,
    step_position: position,
    kind: "stopped",
    detail: reason,
  });
  // Already stopped for this step and round: no second email.
  if (error) return;
  await emailOwners(
    admin,
    r,
    {
      subject: "An approval has stopped",
      title: "An approval needs you",
      body: `${reason}. The response is waiting at step ${position}. Open it to approve or cancel the approval, or add an approver to the flow.`,
      key: `approval-stopped:${r.id}:${r.approval_round}:${position}`,
    },
    deps,
  );
}

// ---------------------------------------------------------------------
// Deciding.
// ---------------------------------------------------------------------

export type DecideResult =
  | { ok: true; responseStatus: ApprovalStatus }
  | { ok: false; status: 400 | 404 | 409; message: string };

/**
 * One approver's decision. Opening a link decides nothing: only this,
 * from a pressed button. Returns the "already decided" message when
 * someone else finished the step first.
 */
export async function decide(
  admin: Client,
  input: {
    decisionId: string;
    decision: Decision;
    comment: string;
    shareComment: boolean;
    actorId: string | null;
  },
  deps: ApprovalDeps = {},
): Promise<DecideResult> {
  const problem = commentProblem(input.decision, input.comment);
  if (problem) return { ok: false, status: 400, message: problem };
  const { data: row } = await admin
    .from("approval_decisions")
    .select("*")
    .eq("id", input.decisionId)
    .maybeSingle();
  if (!row) return { ok: false, status: 404, message: "This link isn't valid." };
  if (input.decision === "changes_requested" && row.round >= MAX_ROUNDS) {
    return {
      ok: false,
      status: 400,
      message: `This response has had ${MAX_ROUNDS} rounds of changes. Approve or reject it.`,
    };
  }
  const { data, error } = await admin.rpc("approval_decide", {
    p_decision: input.decisionId,
    p_status: input.decision,
    p_comment: input.comment.trim().slice(0, 2000),
    p_shared: input.shareComment,
    p_actor: input.actorId as string,
  });
  if (error) throw error;
  const result = data as {
    outcome: "decided" | "stale" | "gone";
    next?: "wait" | "step_done" | "rejected" | "changes";
    by?: string | null;
    decision?: string | null;
    at?: string | null;
    status?: ApprovalStatus;
  };
  if (result.outcome === "gone")
    return { ok: false, status: 404, message: "This link isn't valid." };
  if (result.outcome === "stale") {
    return { ok: false, status: 409, message: staleMessage(result) };
  }

  const comment = input.comment.trim() || null;
  if (result.next === "step_done") await advance(admin, row.response_id, deps);
  if (result.next === "rejected") {
    await emailRespondentDecision(
      admin,
      row.response_id,
      "rejected",
      input.shareComment ? comment : null,
      deps,
    );
  }
  if (result.next === "changes") {
    await askForChanges(
      admin,
      row.response_id,
      input.shareComment ? comment : null,
      deps,
    );
  }
  const after = await responseApproval(admin, row.response_id);
  await emitDecided(
    admin,
    row,
    input.decision,
    comment,
    after?.approval_status ?? "in_review",
  );
  return { ok: true, responseStatus: after?.approval_status ?? "in_review" };
}

function staleMessage(result: {
  by?: string | null;
  decision?: string | null;
  at?: string | null;
}): string {
  if (result.by && result.at && result.decision) {
    const time = new Date(result.at).toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
    });
    const verb =
      result.decision === "approved"
        ? "approved this step"
        : result.decision === "rejected"
          ? "rejected this response"
          : "asked for changes";
    return `${result.by} already ${verb} at ${time}. No decision is needed from you.`;
  }
  return "This response no longer needs your decision.";
}

async function emitDecided(
  admin: Client,
  row: DecisionRow,
  decision: Decision,
  comment: string | null,
  responseStatus: string,
): Promise<void> {
  const { data: step } = await admin
    .from("approval_steps")
    .select("name")
    .eq("id", row.step_id)
    .maybeSingle();
  try {
    const ids = await enqueueApprovalDecided(admin, row.response_id, {
      decisionId: row.id,
      step: row.step_position,
      stepName: step?.name ?? "",
      round: row.round,
      status: decision,
      responseStatus,
      approver: row.approver_email,
      comment,
      decidedAt: new Date().toISOString(),
    });
    if (ids.length) await deliverQueuedNow(admin, ids);
  } catch {
    // Integrations never undo a decision: the cron sweep retries.
  }
}

/** The pending row a signed-in member may decide on for a response. */
export async function pendingFor(
  admin: Client,
  responseId: string,
  member: { userId: string; email: string },
): Promise<DecisionRow | null> {
  const r = await responseApproval(admin, responseId);
  if (!r || r.approval_status !== "in_review") return null;
  const { data } = await admin
    .from("approval_decisions")
    .select("*")
    .eq("response_id", responseId)
    .eq("round", r.approval_round)
    .eq("step_position", r.approval_step ?? 0)
    .eq("status", "pending");
  const email = member.email.toLowerCase();
  return (
    (data ?? []).find((d) => d.approver_user_id === member.userId) ??
    (data ?? []).find((d) => d.approver_email === email) ??
    null
  );
}

// ---------------------------------------------------------------------
// Changes, edits, cancelling.
// ---------------------------------------------------------------------

async function askForChanges(
  admin: Client,
  responseId: string,
  comment: string | null,
  deps: ApprovalDeps,
): Promise<void> {
  const r = await responseApproval(admin, responseId);
  if (!r) return;
  const link = await issueApprovalEditLink(
    admin,
    responseId,
    CHANGES_LINK_DAYS,
    deps.now,
  );
  const url = editLinkUrl(await formOrigin(admin, r.workspace_id), link.token);
  await emailRespondent(admin, responseId, "changes", { comment, editUrl: url }, deps);
}

/**
 * After the respondent updates their answers: from "Changes requested"
 * a new round starts (at the same step or step 1, as set); an edit
 * nobody asked for during review runs the current step again, marked
 * "Edited during review".
 */
export async function afterApprovalEdit(
  admin: Client,
  responseId: string,
  deps: ApprovalDeps = {},
): Promise<void> {
  const r = await responseApproval(admin, responseId);
  if (
    !r ||
    (r.approval_status !== "changes_requested" && r.approval_status !== "in_review")
  )
    return;
  const flow = await flowForForm(admin, r.form_id);
  if (!flow) return;
  const asked = r.approval_status === "changes_requested";
  const current = Math.max(r.approval_step ?? 1, 1);
  const from = asked && flow.restart_on_changes === "first_step" ? 1 : current;
  const { data: round } = await admin.rpc("approval_restart", {
    p_response: responseId,
    p_from_position: from,
    p_new_round: asked,
  });
  if (round === null) return;
  await admin.from("approval_events").insert({
    workspace_id: r.workspace_id,
    response_id: responseId,
    round: round as number,
    step_position: from,
    kind: asked ? "updated" : "edited",
    detail: asked ? "Updated after the approver's comment" : "Edited during review",
  });
  await advance(admin, responseId, deps, { updated: asked });
}

/** Cancels a running flow (the response went to Trash, or an admin). */
export async function cancelApproval(
  admin: Client,
  responseId: string,
  info: { actorId: string | null; reason: string; override?: boolean },
): Promise<boolean> {
  const r = await responseApproval(admin, responseId);
  if (!r) return false;
  const { data: done } = await admin.rpc("approval_finish", {
    p_response: responseId,
    p_round: null as unknown as number,
    p_status: "cancelled",
  });
  if (!done) return false;
  await admin.from("approval_events").insert({
    workspace_id: r.workspace_id,
    response_id: responseId,
    round: r.approval_round,
    step_position: r.approval_step,
    kind: info.override ? "override_cancelled" : "cancelled",
    detail: info.reason.slice(0, 2000),
    actor_id: info.actorId,
  });
  // Automations waiting on the decision carry on (P3 spec 27).
  try {
    const { wakeWaiting } = await import("@/domains/automations/engine");
    await wakeWaiting(admin, { approval: responseId });
  } catch (error) {
    console.error("automations: approval cancel hook failed", error);
  }
  return true;
}

/** An admin's "Approve for everyone": the flow ends approved. */
export async function approveForEveryone(
  admin: Client,
  responseId: string,
  info: { actorId: string; reason: string },
  deps: ApprovalDeps = {},
): Promise<boolean> {
  const r = await responseApproval(admin, responseId);
  if (!r) return false;
  const { data: done } = await admin.rpc("approval_finish", {
    p_response: responseId,
    p_round: null as unknown as number,
    p_status: "approved",
  });
  if (!done) return false;
  await admin.from("approval_events").insert({
    workspace_id: r.workspace_id,
    response_id: responseId,
    round: r.approval_round,
    step_position: r.approval_step,
    kind: "override_approved",
    detail: info.reason.slice(0, 2000),
    actor_id: info.actorId,
  });
  await emailRespondentDecision(admin, responseId, "approved", null, deps);
  return true;
}

// ---------------------------------------------------------------------
// The job: reminders, timeouts, steps left without approvers.
// ---------------------------------------------------------------------

export type JobSummary = { reminders: number; timeouts: number; unstuck: number };

/** Every 15 minutes: due reminders (at most 500), timeouts, and steps
 * whose approvers all left. */
export async function runApprovalJobs(
  admin: Client,
  deps: ApprovalDeps = {},
): Promise<JobSummary> {
  const now = deps.now ?? new Date();
  const summary: JobSummary = { reminders: 0, timeouts: 0, unstuck: 0 };
  // Pending rows at least 4 hours old (the earliest reminder), oldest
  // first, up to 2,000 a run.
  const pending: (DecisionRow & { responses: unknown })[] = [];
  let after = "1970-01-01T00:00:00Z";
  for (let page = 0; page < 4; page += 1) {
    const { data } = await admin
      .from("approval_decisions")
      .select(
        "*, responses!inner(form_id, approval_status, approval_round, approval_step)",
      )
      .eq("status", "pending")
      .gt("created_at", after)
      .lte("created_at", new Date(now.getTime() - 4 * 3_600_000).toISOString())
      .order("created_at")
      .limit(500);
    pending.push(...(data ?? []));
    if (!data || data.length < 500) break;
    after = data[data.length - 1].created_at;
  }
  const flows = new Map<string, FlowRow | null>();
  const flowOf = async (formId: string) => {
    if (!flows.has(formId)) flows.set(formId, await flowForForm(admin, formId));
    return flows.get(formId) ?? null;
  };
  const timedOut = new Map<
    string,
    DecisionRow & { formId: string; workspaceId: string }
  >();
  for (const row of pending ?? []) {
    const resp = row.responses as {
      form_id: string;
      approval_status: string;
      approval_round: number;
      approval_step: number | null;
    };
    if (
      resp.approval_status !== "in_review" ||
      resp.approval_round !== row.round ||
      resp.approval_step !== row.step_position
    )
      continue;
    const flow = await flowOf(resp.form_id);
    if (!flow) continue;
    const started = new Date(row.created_at);
    if (timeoutAt(started, flow.timeout_days) <= now) {
      const key = `${row.response_id}:${row.round}:${row.step_position}`;
      if (!timedOut.has(key))
        timedOut.set(key, {
          ...row,
          formId: resp.form_id,
          workspaceId: row.workspace_id,
        });
      continue;
    }
    const due = nextReminderAt(started, row.reminders_sent, {
      reminderFirstHours: flow.reminder_first_hours,
      reminderRepeatHours: flow.reminder_repeat_hours,
      reminderMax: flow.reminder_max,
    });
    if (!due || due > now) continue;
    // Claimed by count: two runs at once send one reminder.
    const { data: claimed } = await admin
      .from("approval_decisions")
      .update({
        reminders_sent: row.reminders_sent + 1,
        last_reminded_at: now.toISOString(),
      })
      .eq("id", row.id)
      .eq("reminders_sent", row.reminders_sent)
      .eq("status", "pending")
      .select("id");
    if (!claimed?.length) continue;
    await admin.from("approval_events").insert({
      workspace_id: row.workspace_id,
      response_id: row.response_id,
      round: row.round,
      step_position: row.step_position,
      kind: "reminder",
      detail: `Reminder ${row.reminders_sent + 1} to ${row.approver_name ?? row.approver_email}`,
    });
    await emailApprovers(admin, [row.id], "reminder", deps);
    summary.reminders += 1;
  }
  for (const row of timedOut.values()) {
    if (await applyTimeout(admin, row, await flowOf(row.formId), deps))
      summary.timeouts += 1;
  }
  summary.unstuck = await unstickSteps(admin, deps);
  return summary;
}

async function applyTimeout(
  admin: Client,
  row: DecisionRow & { formId: string; workspaceId: string },
  flow: FlowRow | null,
  deps: ApprovalDeps,
): Promise<boolean> {
  if (!flow) return false;
  const { error } = await admin.from("approval_events").insert({
    workspace_id: row.workspaceId,
    response_id: row.response_id,
    round: row.round,
    step_position: row.step_position,
    kind: "timeout",
    detail: `No decision after ${flow.timeout_days} days`,
  });
  // Another run already handled this step's timeout.
  if (error) return false;
  const r = await responseApproval(admin, row.response_id);
  if (!r) return false;
  const action = flow.timeout_action;
  if (action === "approve") {
    const { data } = await admin.rpc("approval_close_step", {
      p_response: row.response_id,
      p_round: row.round,
      p_position: row.step_position,
    });
    if (data) await advance(admin, row.response_id, deps);
    return true;
  }
  if (action === "reject") {
    const { data } = await admin.rpc("approval_finish", {
      p_response: row.response_id,
      p_round: row.round,
      p_status: "rejected",
    });
    if (data)
      await emailRespondentDecision(admin, row.response_id, "rejected", null, deps);
    return true;
  }
  if (action === "backup") {
    const { data: step } = await admin
      .from("approval_steps")
      .select("backup_email")
      .eq("id", row.step_id)
      .maybeSingle();
    if (
      step?.backup_email &&
      (await moveTo(admin, row, step.backup_email, "No decision in time"))
    )
      return true;
  }
  await emailOwners(
    admin,
    r,
    {
      subject: "An approval is waiting",
      title: "No decision yet",
      body: `A response has waited ${flow.timeout_days} days at step ${row.step_position} with no decision. Open it to remind the approvers, approve or cancel.`,
      key: `approval-timeout:${row.response_id}:${row.round}:${row.step_position}`,
    },
    deps,
  );
  return true;
}

/** Hands the current step to `email`: pending rows become "Removed". */
async function moveTo(
  admin: Client,
  row: Pick<DecisionRow, "response_id" | "round" | "step_position">,
  email: string,
  note: string,
  deps: ApprovalDeps = {},
): Promise<boolean> {
  const id = randomUUID();
  const { data } = await admin.rpc("approval_reassign", {
    p_response: row.response_id,
    p_round: row.round,
    p_position: row.step_position,
    p_remove: "*",
    p_note: note,
    p_row: {
      id,
      email,
      tokenHash: hashToken(decisionToken(id)),
      note: "Backup approver",
    },
  });
  if (data) await emailApprovers(admin, [id], "new", deps);
  return Boolean(data);
}

/**
 * Steps left with nobody to decide (every approver left the workspace):
 * done when someone already approved and the step needs any one; else
 * the backup approver, or the owners are told.
 */
async function unstickSteps(admin: Client, deps: ApprovalDeps): Promise<number> {
  const { data: removed } = await admin
    .from("approval_decisions")
    .select("response_id, round, step_position, step_id")
    .eq("status", "removed")
    .gte("decided_at", new Date(Date.now() - 7 * 86_400_000).toISOString())
    .limit(200);
  let n = 0;
  const seen = new Set<string>();
  for (const row of removed ?? []) {
    const key = `${row.response_id}:${row.round}:${row.step_position}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const r = await responseApproval(admin, row.response_id);
    if (
      !r ||
      r.approval_status !== "in_review" ||
      r.approval_round !== row.round ||
      r.approval_step !== row.step_position
    )
      continue;
    const { data: rows } = await admin
      .from("approval_decisions")
      .select("status")
      .eq("response_id", row.response_id)
      .eq("round", row.round)
      .eq("step_position", row.step_position);
    if ((rows ?? []).some((x) => x.status === "pending")) continue;
    const { data: step } = await admin
      .from("approval_steps")
      .select("mode, backup_email")
      .eq("id", row.step_id)
      .maybeSingle();
    const approved = (rows ?? []).some((x) => x.status === "approved");
    if (approved) {
      const { data } = await admin.rpc("approval_close_step", {
        p_response: row.response_id,
        p_round: row.round,
        p_position: row.step_position,
      });
      if (data) await advance(admin, row.response_id, deps);
    } else if (step?.backup_email) {
      await moveTo(admin, row, step.backup_email, "Left the workspace", deps);
    } else {
      await stopFlow(
        admin,
        r,
        row.step_position,
        "Every approver of this step left the workspace",
        deps,
      );
    }
    n += 1;
  }
  return n;
}

// ---------------------------------------------------------------------
// Emails.
// ---------------------------------------------------------------------

type ApproverEmailKind = "new" | "reminder" | "updated";

async function emailApprovers(
  admin: Client,
  decisionIds: string[],
  kind: ApproverEmailKind,
  deps: ApprovalDeps,
): Promise<void> {
  const send = senderOf(admin, deps);
  if (!send || decisionIds.length === 0) return;
  const { data: rows } = await admin
    .from("approval_decisions")
    .select("*, approval_steps!inner(name, mode)")
    .in("id", decisionIds)
    .eq("status", "pending");
  if (!rows?.length) return;
  const responseId = rows[0].response_id;
  const ctx = await loadResponseContext(admin, responseId);
  if (!ctx) return;
  const r = await responseApproval(admin, responseId);
  if (!r) return;
  const flow = await flowForForm(admin, r.form_id);
  const steps = flow
    ? await stepsOf(admin, flow.id, r.approval_flow_version ?? flow.version)
    : [];
  if (!(await takeQuota(admin, r.workspace_id, "emails", rows.length))) return;
  const lines = summaryLines(ctx, flow?.summary_question_ids ?? []);
  const base = await appBaseUrlFor(admin, r.workspace_id);
  const { brand, fromName, from } = await workspaceEmailBrand(admin, r.workspace_id);
  const who = respondentLabel(ctx);
  const title = ctx.form.title || "Untitled form";
  for (const row of rows) {
    const step = row.approval_steps as unknown as { name: string; mode: string };
    const url = `${base}${REVIEW_PATH}${decisionToken(row.id)}`;
    const where = `Step ${row.step_position} of ${steps.length || row.step_position}: ${step.name}`;
    const subject =
      kind === "reminder"
        ? `Reminder: ${who}'s response to “${title}” needs your decision`
        : kind === "updated"
          ? `Updated after your comment: ${who}'s response to “${title}”`
          : `${who}'s response to “${title}” needs your decision`;
    const body =
      kind === "updated"
        ? `${who} updated their answers after the comment. ${where}.`
        : `${where}. ${step.mode === "all" ? "Everyone in this step approves." : "Any one approver in this step decides."}`;
    await send({
      smtp: {
        workspaceId: r.workspace_id,
        label: emailLabel("approval", [row.approver_email]),
      },
      to: [row.approver_email],
      subject,
      html: renderEmailHtml({
        tag: "Approval",
        tagColor: "#e8f0e3",
        title: subject,
        body,
        meta: lines,
        button: { label: "Review and decide", href: url },
        fine: "Opening this link decides nothing: you choose on the page. Files are listed by name only.",
        brand,
      }),
      text: [
        subject,
        "",
        body,
        ...lines.map((l) => `${l.label}: ${l.value}`),
        "",
        `Review and decide: ${url}`,
      ].join("\n"),
      fromName,
      from,
      idempotencyKey: `approval-${kind}:${row.id}:${row.reminders_sent}`,
    });
  }
}

/** The answers in an approver's email: the owner's pick, else the
 * first 8. File uploads are names. */
function summaryLines(ctx: ResponseContext, ids: string[]) {
  const all = answerLines(ctx).filter((l) => l.value.trim() !== "");
  const picked = ids.length
    ? ids.flatMap((id) => all.filter((l) => l.question.id === id))
    : all.slice(0, 8);
  return picked
    .slice(0, 8)
    .map((l) => ({ label: l.label, value: l.value.slice(0, 200) }));
}

async function emailRespondentDecision(
  admin: Client,
  responseId: string,
  status: "approved" | "rejected",
  comment: string | null,
  deps: ApprovalDeps,
): Promise<void> {
  await emailRespondent(admin, responseId, status, { comment }, deps);
  // Every final decision passes here: automations (P3 spec 27) waiting on
  // it carry on, and "Response approved or rejected" fires.
  try {
    const { onApprovalDecided } = await import("@/domains/automations/events");
    await onApprovalDecided(admin, responseId, status, { send: deps.send });
  } catch (error) {
    console.error("automations: approval hook failed", error);
  }
}

const RESPONDENT_WORDS = {
  changes: {
    subject: "Changes requested: {form}",
    body: "Your response to {form} needs a few changes before it can be approved.",
  },
  approved: {
    subject: "Approved: {form}",
    body: "Your response to {form} has been approved.",
  },
  rejected: {
    subject: "Not approved: {form}",
    body: "Your response to {form} was not approved.",
  },
} as const;

async function emailRespondent(
  admin: Client,
  responseId: string,
  kind: "changes" | "approved" | "rejected",
  extra: { comment: string | null; editUrl?: string },
  deps: ApprovalDeps,
): Promise<void> {
  const send = senderOf(admin, deps);
  if (!send) return;
  const ctx = await loadResponseContext(admin, responseId);
  if (!ctx) return;
  const to = respondentEmails(ctx)[0];
  if (!to) return;
  const r = await responseApproval(admin, responseId);
  if (!r) return;
  const flow = await flowForForm(admin, r.form_id);
  if (!flow) return;
  if (!(await takeQuota(admin, r.workspace_id, "emails", 1))) return;
  const own = (kind === "changes" ? flow.changes_email : flow.decision_email) as {
    subject?: string;
    body?: string;
  };
  const title = ctx.form.title || "the form";
  const fill = (t: string) =>
    t
      .replaceAll("{form}", `“${title}”`)
      .replaceAll(
        "{status}",
        STATUS_LABEL[kind === "changes" ? "changes_requested" : kind],
      );
  const subject = fill(own.subject?.trim() || RESPONDENT_WORDS[kind].subject);
  const body = fill(own.body?.trim() || RESPONDENT_WORDS[kind].body);
  const statusUrl = flow.status_page
    ? await statusPageUrl(admin, r.workspace_id, responseId)
    : null;
  const meta = extra.comment ? [{ label: "Comment", value: extra.comment }] : [];
  const button = extra.editUrl
    ? { label: "Change your answers", href: extra.editUrl }
    : statusUrl
      ? { label: "See the status", href: statusUrl }
      : undefined;
  const { brand, fromName, from } = await workspaceEmailBrand(admin, r.workspace_id);
  await send({
    smtp: { workspaceId: r.workspace_id, label: emailLabel("approval", [to]) },
    to: [to],
    subject: subject.slice(0, 200),
    html: renderEmailHtml({
      tag: "Approval",
      tagColor: kind === "approved" ? "#e8f0e3" : "#fdecc8",
      title: subject,
      body,
      meta,
      button,
      fine: extra.editUrl
        ? `The link works for ${CHANGES_LINK_DAYS} days.`
        : "You're getting this because you sent this response.",
      brand,
    }),
    text: [
      subject,
      "",
      body,
      ...meta.map((m) => `${m.label}: ${m.value}`),
      ...(button ? ["", `${button.label}: ${button.href}`] : []),
    ].join("\n"),
    fromName,
    from,
    idempotencyKey: `approval-respondent:${responseId}:${kind}:${r.approval_round}`,
  });
}

async function emailOwners(
  admin: Client,
  r: Pick<ResponseApproval, "id" | "form_id" | "workspace_id">,
  words: { subject: string; title: string; body: string; key: string },
  deps: ApprovalDeps,
): Promise<void> {
  const send = senderOf(admin, deps);
  if (!send) return;
  const people = await ownerEmailRecipients(admin, r.form_id, { evenWhenOff: true });
  const to = people?.recipients ?? [];
  if (!to.length) return;
  if (!(await takeQuota(admin, r.workspace_id, "emails", to.length))) return;
  const base = await appBaseUrlFor(admin, r.workspace_id);
  const url = `${base}/forms/${r.form_id}/responses/${r.id}`;
  const { brand, fromName, from } = await workspaceEmailBrand(admin, r.workspace_id);
  await send({
    smtp: { workspaceId: r.workspace_id, label: "Approval update to admins" },
    to,
    subject: words.subject,
    html: renderEmailHtml({
      tag: "Approval",
      tagColor: "#fdecc8",
      title: words.title,
      body: words.body,
      button: { label: "Open the response", href: url },
      fine: "You're getting this as an owner or admin of this form's workspace.",
      brand,
    }),
    text: [words.title, "", words.body, "", `Open the response: ${url}`].join("\n"),
    fromName,
    from,
    idempotencyKey: words.key.slice(0, 250),
  });
}
