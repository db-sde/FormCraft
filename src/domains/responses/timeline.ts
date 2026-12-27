import { isReplayable } from "@/domains/connectors/catalog";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { timelineLine } from "@/domains/notifications/owner-rules";

type Client = SupabaseClient<Database>;

/**
 * The per-response timeline (master spec F-31): everything that happened
 * to one response, in one ordered list — started, last saved, submitted,
 * emails, webhook (Slack, HubSpot, Zapier and plain webhooks), Google
 * Sheets and payment attempts, replays, and the team's record changes.
 *
 * Integration attempts keep living in their own tables (each row already
 * carries the response id, a status, an attempt count and the last
 * error); the timeline reads them alongside `response_events`, which
 * holds what no other table does. Payloads are never shown, only
 * outcomes and error messages.
 */

export type TimelineOutcome = "ok" | "failed" | "pending" | "skipped";

export type TimelineEntry = {
  /** Stable key for React and for tests. */
  key: string;
  at: string;
  title: string;
  outcome: TimelineOutcome;
  detail?: string;
  /** Who did it, for the team's own actions. */
  actor?: string | null;
  /** A failed integration attempt that may be sent again. */
  replay?: {
    target: "webhook" | "sheets" | "connector";
    id: string;
    /** A test response's skipped delivery (P3 spec 55): "Send this one". */
    test?: boolean;
  };
  /** Where to fix what stopped it, as a path under the form. */
  fix?: { label: string; section: string };
};

export type TimelineSources = {
  /** Approval decisions and events (bug list HF-113), as the approval
   * card's history has them. */
  approvals?: {
    at: string;
    text: string;
    step: number | null;
    comment?: string | null;
  }[];
  response: {
    startedAt: string;
    lastActiveAt: string;
    completedAt: string | null;
    status: string;
  };
  deliveries: {
    id: string;
    kind: string;
    status: string;
    attemptCount: number;
    lastError: string | null;
    createdAt: string;
    updatedAt: string;
  }[];
  /** Connector jobs (spec §5.3): calendar events, CRM records… */
  connectorJobs?: {
    id: string;
    provider: string;
    action: string;
    status: string;
    attemptCount: number;
    lastError: string | null;
    createdAt: string;
  }[];
  sheets: {
    id: string;
    status: string;
    attemptCount: number;
    lastError: string | null;
    createdAt: string;
    updatedAt: string;
  }[];
  payment: {
    status: string;
    amount: number;
    currency: string;
    createdAt: string;
    paidAt: string | null;
  } | null;
  /** When each answer was saved while the respondent filled the form
   * (QA run 14); later changes are corrections, shown as their own. */
  answersSaved?: { questionId: string; label: string; savedAt: string }[];
  /** Each try to pay (F-22): a Razorpay order, a Stripe Checkout, or a
   * coupon that made it free. */
  paymentAttempts?: {
    id: string;
    provider: string;
    amount: number;
    currency: string;
    couponCode: string | null;
    status: string;
    error: string | null;
    createdAt: string;
    updatedAt: string;
  }[];
  /** New-response emails from the email log (P0-8), one per recipient. */
  ownerEmails?: {
    id: string;
    recipient: string;
    status: string;
    lastError: string | null;
    sentAt: string | null;
    updatedAt: string;
  }[];
  events: {
    id: number;
    kind: string;
    outcome: string;
    detail: Json;
    actor: string | null;
    createdAt: string;
  }[];
};

const INTEGRATION_LABEL: Record<string, string> = {
  webhook: "Webhook",
  slack: "Slack",
  hubspot: "HubSpot",
  zapier: "Zapier",
  make: "Make",
};

const DOCUMENT_LABEL: Record<string, string> = {
  summary: "Response summary",
  order: "Order confirmation",
  registration: "Registration confirmation",
  certificate: "Certificate",
};

const PAYMENT_PROVIDER_LABEL: Record<string, string> = {
  stripe: "Stripe",
  razorpay: "Razorpay",
  coupon: "Coupon",
};

const CONNECTOR_LABEL: Record<string, string> = {
  google_calendar: "Google Calendar",
  airtable: "Airtable",
  salesforce: "Salesforce",
  notion: "Notion",
  mailchimp: "Mailchimp",
  zoho_crm: "Zoho CRM",
  pipedrive: "Pipedrive",
  google_drive: "Google Drive",
  freshsales: "Freshsales",
  leadsquared: "LeadSquared",
  close: "Close",
  supabase: "Supabase",
  coda: "Coda",
  segment: "Segment",
  mixpanel: "Mixpanel",
  brevo: "Brevo",
  activecampaign: "ActiveCampaign",
  mailerlite: "MailerLite",
};

const REVIEW_LABEL: Record<string, string> = {
  new: "New",
  in_progress: "In progress",
  done: "Done",
};

/** Logged, not sent, because the response is a test (P3 spec 55). */
export const SKIPPED_TEST = "Skipped: test";
const skippedTest = (status: string, lastError: string | null) =>
  status === "skipped" && lastError === SKIPPED_TEST;

function jobOutcome(status: string): TimelineOutcome {
  if (status === "succeeded") return "ok";
  if (status === "skipped") return "skipped";
  // Waiting for a reconnect, a resume or the plan (P2 spec 1).
  if (status === "pending" || status === "running" || status === "held") return "pending";
  return "failed";
}

function attempts(count: number) {
  return count === 1 ? "1 attempt" : `${count} attempts`;
}

function jobDetail(status: string, count: number, lastError: string | null) {
  if (status === "skipped") return lastError ?? undefined;
  if (status === "succeeded")
    return count > 1 ? `Sent after ${attempts(count)}` : undefined;
  if (status === "pending")
    return count > 0 ? `Retrying · ${attempts(count)} so far` : "Queued";
  const tail = status === "exhausted" ? "gave up" : "will retry";
  return [lastError, `${attempts(count)}, ${tail}`].filter(Boolean).join(" · ");
}

function record(detail: Json): Record<string, unknown> {
  return detail && typeof detail === "object" && !Array.isArray(detail)
    ? (detail as Record<string, unknown>)
    : {};
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}

function eventEntry(event: TimelineSources["events"][number]): TimelineEntry {
  const d = record(event.detail);
  const outcome: TimelineOutcome =
    event.outcome === "failed"
      ? "failed"
      : event.outcome === "skipped"
        ? "skipped"
        : "ok";
  const base = {
    key: `event-${event.id}`,
    at: event.createdAt,
    outcome,
    actor: event.actor,
  };
  switch (event.kind) {
    case "email_owner":
      return {
        ...base,
        title: "Email to the owner",
        detail: str(d.reason),
        fix:
          base.outcome === "failed" || base.outcome === "skipped"
            ? { label: "Fix email", section: "integrations?section=email" }
            : undefined,
      };
    case "email_respondent":
      return {
        ...base,
        title: "Confirmation email to the respondent",
        detail: str(d.reason),
      };
    case "replay":
      return {
        ...base,
        title: `Sent again: ${d.target === "sheets" ? "Google Sheets" : d.target === "connector" ? "connector action" : (INTEGRATION_LABEL[String(d.integration)] ?? "Webhook")}`,
      };
    case "status_changed":
      return {
        ...base,
        title: `Status set to ${REVIEW_LABEL[String(d.to)] ?? String(d.to)}`,
        detail: d.from
          ? `Was ${REVIEW_LABEL[String(d.from)] ?? String(d.from)}`
          : undefined,
      };
    case "assigned":
      return {
        ...base,
        title: d.to ? `Assigned to ${str(d.toName) ?? "a teammate"}` : "Unassigned",
      };
    case "document_emailed":
      return {
        ...base,
        title: `${DOCUMENT_LABEL[String(d.document)] ?? "Document"} PDF emailed`,
        detail: str(d.reason),
      };
    case "email_rule":
      return {
        ...base,
        title: `Notification “${str(d.rule) ?? "rule"}” emailed`,
        detail:
          str(d.reason) ??
          (typeof d.recipients === "number"
            ? `${d.recipients} recipient${d.recipients === 1 ? "" : "s"}`
            : undefined),
      };
    case "booking":
      return {
        ...base,
        title:
          d.action === "confirmed"
            ? "Booking confirmed"
            : d.action === "cancelled"
              ? `Booking cancelled${d.by === "calendar" ? " in Google Calendar" : d.by === "attendee" ? " by the attendee" : d.by === "host" ? " by the host" : ""}`
              : d.action === "moved"
                ? "Booking moved in Google Calendar"
                : "Booking not moved",
        detail: str(d.reason),
      };
    case "payment":
      return { ...base, title: str(d.reason) ?? "Payment" };
    case "commented":
      return { ...base, title: "Comment added" };
    case "answer_edited":
      return {
        ...base,
        title: `Answer corrected${str(d.question) ? `: ${str(d.question)}` : ""}`,
      };
    default:
      return { ...base, title: event.kind };
  }
}

function formatMoney(amount: number, currency: string) {
  const code = currency.toUpperCase();
  try {
    const digits =
      new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions()
        .maximumFractionDigits ?? 2;
    return new Intl.NumberFormat("en", { style: "currency", currency: code }).format(
      amount / 10 ** digits,
    );
  } catch {
    return `${amount} ${code}`;
  }
}

/**
 * The ordered timeline. Oldest first; ties keep a fixed order (response
 * lifecycle, then emails and integrations, then the team's actions) so
 * the list never reshuffles between page loads.
 */
export function buildTimeline(sources: TimelineSources): TimelineEntry[] {
  const { response } = sources;
  const entries: (TimelineEntry & { rank: number; order?: number })[] = [
    {
      key: "started",
      at: response.startedAt,
      title: "Started",
      outcome: "ok",
      rank: 0,
    },
  ];
  if (response.status === "completed" && response.completedAt) {
    entries.push({
      key: "completed",
      at: response.completedAt,
      title: "Submitted",
      outcome: "ok",
      rank: 1,
    });
  } else if (response.lastActiveAt !== response.startedAt) {
    entries.push({
      key: "saved",
      at: response.lastActiveAt,
      title: "Last saved",
      outcome: "pending",
      detail: "Not submitted yet",
      rank: 1,
    });
  }
  (sources.answersSaved ?? []).forEach((a, position) => {
    // Changed after submitting: that's a correction, listed as one.
    if (response.completedAt && a.savedAt > response.completedAt) return;
    entries.push({
      key: `answer-${a.questionId}`,
      at: a.savedAt,
      title: `Answer saved: ${a.label.trim() || "Untitled question"}`,
      outcome: "ok",
      rank: 0.5,
      // Answers saved in one go share a time: then form order (QA FC15-61).
      order: position,
    });
  });
  (sources.approvals ?? []).forEach((a, i, all) => {
    entries.push({
      key: `approval-${i}`,
      at: a.at,
      title: `Approval: ${a.text}${a.step ? ` · Step ${a.step}` : ""}`,
      outcome: /reject/i.test(a.text)
        ? "failed"
        : /skipped/i.test(a.text)
          ? "skipped"
          : // Waiting for the changes only until something follows them.
            /changes/i.test(a.text) && i === all.length - 1
            ? "pending"
            : "ok",
      ...(a.comment ? { detail: a.comment } : {}),
      rank: 3,
    });
  });
  for (const d of sources.deliveries) {
    entries.push({
      key: `webhook-${d.id}`,
      at: d.createdAt,
      title: INTEGRATION_LABEL[d.kind] ?? "Webhook",
      outcome: jobOutcome(d.status),
      detail: jobDetail(d.status, d.attemptCount, d.lastError),
      replay:
        d.status === "failed" || d.status === "exhausted"
          ? { target: "webhook", id: d.id }
          : skippedTest(d.status, d.lastError)
            ? { target: "webhook", id: d.id, test: true }
            : undefined,
      rank: 3,
    });
  }
  for (const s of sources.sheets) {
    entries.push({
      key: `sheets-${s.id}`,
      at: s.createdAt,
      title: "Google Sheets row",
      outcome: jobOutcome(s.status),
      detail: jobDetail(s.status, s.attemptCount, s.lastError),
      replay:
        s.status === "failed" || s.status === "exhausted"
          ? { target: "sheets", id: s.id }
          : skippedTest(s.status, s.lastError)
            ? { target: "sheets", id: s.id, test: true }
            : undefined,
      rank: 3,
    });
  }
  for (const j of sources.connectorJobs ?? []) {
    entries.push({
      key: `connector-${j.id}`,
      at: j.createdAt,
      title: `${CONNECTOR_LABEL[j.provider] ?? j.provider}: ${j.action.replace(/_/g, " ")}`,
      outcome: j.status === "skipped" ? "skipped" : jobOutcome(j.status),
      detail:
        j.status === "skipped" || j.status === "held"
          ? (j.lastError ?? undefined)
          : jobDetail(
              j.status === "running" ? "pending" : j.status,
              j.attemptCount,
              j.lastError,
            ),
      replay: isReplayable({
        status: j.status,
        action: j.action,
        last_error: j.lastError,
      })
        ? {
            target: "connector",
            id: j.id,
            ...(skippedTest(j.status, j.lastError) ? { test: true } : {}),
          }
        : undefined,
      rank: 3,
    });
  }
  const attempts = sources.paymentAttempts ?? [];
  for (const a of attempts) {
    const amount = formatMoney(a.amount, a.currency);
    const via = PAYMENT_PROVIDER_LABEL[a.provider] ?? a.provider;
    const coupon = a.couponCode ? ` with coupon ${a.couponCode}` : "";
    if (a.provider === "coupon") {
      entries.push({
        key: `attempt-${a.id}`,
        at: a.createdAt,
        title: `Nothing to pay${coupon}`,
        outcome: "ok",
        rank: 2,
      });
      continue;
    }
    entries.push({
      key: `attempt-${a.id}`,
      at: a.createdAt,
      title: `Payment of ${amount} started (${via})${coupon}`,
      outcome: "ok",
      rank: 2,
    });
    if (a.status === "paid") {
      entries.push({
        key: `attempt-paid-${a.id}`,
        at: a.updatedAt,
        title: `Paid ${amount} (${via})`,
        outcome: "ok",
        rank: 2,
      });
    } else if (a.status === "failed" || a.status === "expired") {
      entries.push({
        key: `attempt-ended-${a.id}`,
        at: a.updatedAt,
        title: a.status === "expired" ? "Payment expired" : "Payment failed",
        detail: a.error ?? undefined,
        outcome: "failed",
        rank: 2,
      });
    }
  }
  if (sources.payment && attempts.length === 0) {
    const p = sources.payment;
    const amount = formatMoney(p.amount, p.currency);
    entries.push({
      key: "payment",
      at: p.createdAt,
      title: `Payment of ${amount} started`,
      outcome: "ok",
      rank: 2,
    });
    if (p.status === "paid" && p.paidAt) {
      entries.push({ key: "paid", at: p.paidAt, title: "Paid", outcome: "ok", rank: 2 });
    } else if (p.status !== "pending") {
      entries.push({
        key: "payment-ended",
        at: p.createdAt,
        title: p.status === "expired" ? "Payment expired" : "Payment failed",
        outcome: "failed",
        rank: 2,
      });
    }
  }
  for (const m of sources.ownerEmails ?? []) {
    const line = timelineLine({
      status: m.status,
      recipient: m.recipient,
      last_error: m.lastError,
    });
    entries.push({
      key: `owner-email-${m.id}`,
      at: m.sentAt ?? m.updatedAt,
      title: line.title,
      outcome: m.status === "queued" || m.status === "sending" ? "pending" : line.outcome,
      detail: line.detail,
      fix:
        line.outcome === "ok"
          ? undefined
          : { label: "Fix email", section: "integrations?section=email" },
      rank: 2,
    });
  }
  for (const e of sources.events) {
    entries.push({
      ...eventEntry(e),
      rank:
        e.kind.startsWith("email_") || e.kind === "document_emailed"
          ? 2
          : e.kind === "replay"
            ? 3
            : 4,
    });
  }
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort(
      (a, b) =>
        // By the time itself, not its text: "…28.9Z" and "…28.85+00:00"
        // don't compare as text (QA FC15-61).
        Date.parse(a.entry.at) - Date.parse(b.entry.at) ||
        a.entry.rank - b.entry.rank ||
        (a.entry.order ?? 0) - (b.entry.order ?? 0) ||
        a.index - b.index,
    )
    .map(({ entry }) => {
      const { rank: _rank, order: _order, ...rest } = entry;
      void _rank;
      void _order;
      return rest;
    });
}

/** Reads a response's timeline as the signed-in user (RLS decides what
 * they may see). */
export async function getResponseTimeline(
  supabase: Client,
  response: TimelineSources["response"] & { id: string },
  /** Question labels, to list each answer as it was saved. */
  labels?: ReadonlyMap<string, string>,
  /** The approval history (HF-113), loaded by the page. */
  approvals: TimelineSources["approvals"] = [],
): Promise<TimelineEntry[]> {
  const [
    deliveries,
    sheets,
    payment,
    events,
    connectorJobs,
    bookingJobs,
    attempts,
    answerRows,
    ownerEmails,
  ] = await Promise.all([
    supabase
      .from("webhook_deliveries")
      .select(
        "id, status, attempt_count, last_error, created_at, updated_at, webhook_endpoints(kind)",
      )
      .eq("response_id", response.id)
      .order("created_at"),
    supabase
      .from("sheets_sync_log")
      .select("id, status, attempt_count, last_error, created_at, updated_at")
      .eq("response_id", response.id)
      .order("created_at"),
    supabase
      .from("payments")
      .select("status, amount, currency, created_at, paid_at")
      .eq("response_id", response.id)
      .maybeSingle(),
    supabase
      .from("response_events")
      .select("id, kind, outcome, detail, created_at, profiles(full_name, email)")
      .eq("response_id", response.id)
      .order("created_at"),
    supabase
      .from("connector_jobs")
      .select("id, provider, action, status, attempt_count, last_error, created_at")
      .eq("response_id", response.id)
      .order("created_at"),
    supabase
      .from("connector_jobs")
      .select(
        "id, provider, action, status, attempt_count, last_error, created_at, bookings!inner(response_id)",
      )
      .eq("bookings.response_id", response.id)
      .order("created_at"),
    supabase
      .from("payment_attempts")
      .select(
        "id, provider, amount, currency, coupon_code, status, error, created_at, updated_at",
      )
      .eq("response_id", response.id)
      .order("created_at"),
    labels
      ? supabase
          .from("answers")
          .select("question_id, updated_at")
          .eq("response_id", response.id)
      : Promise.resolve({ data: [] as { question_id: string; updated_at: string }[] }),
    supabase
      .from("owner_email_log")
      .select("id, recipient, status, last_error, sent_at, updated_at")
      .eq("response_id", response.id)
      .eq("kind", "response")
      .order("created_at"),
  ]);
  return buildTimeline({
    response,
    approvals,
    answersSaved: (answerRows.data ?? [])
      .filter((a) => labels?.has(a.question_id))
      // In form order (the labels come in it), for answers saved together.
      .sort(
        (a, b) =>
          [...labels!.keys()].indexOf(a.question_id) -
          [...labels!.keys()].indexOf(b.question_id),
      )
      .map((a) => ({
        questionId: a.question_id,
        label: labels!.get(a.question_id)!,
        savedAt: a.updated_at,
      })),
    deliveries: (deliveries.data ?? []).map((d) => ({
      id: d.id,
      kind: (d.webhook_endpoints as { kind: string } | null)?.kind ?? "webhook",
      status: d.status,
      attemptCount: d.attempt_count,
      lastError: d.last_error,
      createdAt: d.created_at,
      updatedAt: d.updated_at,
    })),
    connectorJobs: [...(connectorJobs.data ?? []), ...(bookingJobs.data ?? [])].map(
      (j) => ({
        id: j.id,
        provider: j.provider,
        action: j.action,
        status: j.status,
        attemptCount: j.attempt_count,
        lastError: j.last_error,
        createdAt: j.created_at,
      }),
    ),
    sheets: (sheets.data ?? []).map((s) => ({
      id: s.id,
      status: s.status,
      attemptCount: s.attempt_count,
      lastError: s.last_error,
      createdAt: s.created_at,
      updatedAt: s.updated_at,
    })),
    payment: payment.data
      ? {
          status: payment.data.status,
          amount: payment.data.amount,
          currency: payment.data.currency,
          createdAt: payment.data.created_at,
          paidAt: payment.data.paid_at,
        }
      : null,
    paymentAttempts: (attempts.data ?? []).map((a) => ({
      id: a.id,
      provider: a.provider,
      amount: a.amount,
      currency: a.currency,
      couponCode: a.coupon_code,
      status: a.status,
      error: a.error,
      createdAt: a.created_at,
      updatedAt: a.updated_at,
    })),
    ownerEmails: (ownerEmails.data ?? []).map((m) => ({
      id: m.id,
      recipient: m.recipient,
      status: m.status,
      lastError: m.last_error,
      sentAt: m.sent_at,
      updatedAt: m.updated_at,
    })),
    events: (events.data ?? []).map((e) => {
      const profile = e.profiles as { full_name: string | null; email: string } | null;
      return {
        id: e.id,
        kind: e.kind,
        outcome: e.outcome,
        detail: e.detail,
        actor: profile ? profile.full_name || profile.email : null,
        createdAt: e.created_at,
      };
    }),
  });
}

/** Records a timeline event. Service role; never throws (it runs beside
 * work that must not fail because of it). */
export async function logResponseEvent(
  admin: Client,
  event: {
    responseId: string;
    kind: Database["public"]["Tables"]["response_events"]["Insert"]["kind"];
    outcome?: "ok" | "failed" | "skipped";
    detail?: Record<string, string | number | boolean | null>;
    actorId?: string | null;
  },
): Promise<void> {
  try {
    await admin.from("response_events").insert({
      response_id: event.responseId,
      kind: event.kind,
      outcome: event.outcome ?? "ok",
      detail: (event.detail ?? {}) as Json,
      actor_id: event.actorId ?? null,
    });
  } catch {
    // The timeline is a record of what happened, not part of it.
  }
}

/** Email results worth a timeline entry: a send, a failure, or a reason
 * it couldn't go that the creator can fix. "Not turned on" isn't shown. */
export function emailEvent(
  result: { sent: true } | { sent: false; reason: string },
): { outcome: "ok" | "failed" | "skipped"; reason?: string } | null {
  if (result.sent) return { outcome: "ok" };
  switch (result.reason) {
    case "send_failed":
      return { outcome: "failed", reason: "The email service refused it" };
    case "no_api_key":
      return { outcome: "skipped", reason: "Email isn't set up on this server" };
    case "no_recipient":
      return { outcome: "skipped", reason: "No email address to send to" };
    case "no_owner_email":
      return { outcome: "skipped", reason: "The owner has no email address" };
    case "daily_cap":
      return { outcome: "skipped", reason: "Daily limit for this form reached" };
    case "test_off":
      return { outcome: "skipped", reason: "Skipped: test" };
    case "test_outside_workspace":
      return {
        outcome: "skipped",
        reason: "Skipped: test, to an address outside the workspace",
      };
    default:
      return null;
  }
}

/**
 * Adds each edit made with the respondent's edit link to a timeline, in
 * time order, with the questions it changed (bug list HF-85: the
 * timeline didn't show them). Read from the response's version history,
 * so edits made before this are shown too.
 */
export function withRespondentEdits(
  entries: TimelineEntry[],
  edits: { version: number; at: string; byRespondent: boolean; changed: string[] }[],
): TimelineEntry[] {
  const added: TimelineEntry[] = edits
    .filter((e) => e.byRespondent)
    .map((e) => ({
      key: `respondent-edit-${e.version}`,
      at: e.at,
      title: "Edited by the respondent",
      outcome: "ok",
      detail: e.changed.length
        ? `Changed: ${e.changed.join(", ")}`
        : "No answers changed.",
    }));
  if (!added.length) return entries;
  return [...entries, ...added]
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => Date.parse(a.entry.at) - Date.parse(b.entry.at) || a.index - b.index)
    .map(({ entry }) => entry);
}
