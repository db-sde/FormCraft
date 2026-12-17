import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { customDomainOf } from "@/domains/domains/custom-domains";
import { appBaseUrlFor } from "@/domains/white-label/app-host";
import { sendingDomainFor } from "@/domains/white-label/email-domains";
import { effectiveWhiteLabel } from "@/domains/white-label";
import { checkAvailability } from "@/domains/forms/availability";
import { getPublishedSchema } from "@/domains/forms/queries";
import { defaultBatchSender, type SendBatch } from "@/domains/notifications/mailer";
import { syncList } from "./contacts";
import { questionFor, surveyEmail, surveyFrom } from "./emails";
import {
  AGENCY_DAILY_CAP,
  AUTO_PAUSES_TO_STOP,
  DEFAULT_REMINDER_SUBJECT,
  DEFAULT_WINDOW,
  localParts,
  MANUAL_REMINDER_EVERY_MS,
  MIN_SCHEDULE_AHEAD_MS,
  remindersUntil,
  SendEmail,
  STOPPED_MESSAGE,
  validTimeZone,
} from "./model";
import { inviteToken, signedRecipient } from "./tokens";

type Client = SupabaseClient<Database>;
type SendRow = Database["public"]["Tables"]["survey_sends"]["Row"];

/**
 * A form's sends to contact lists (P3 spec 40): drafts, the audience
 * before confirming, confirming (now or scheduled), pausing, resuming,
 * cancelling the rest, reminders now and test sends. The callers check
 * the member may edit; these use the service role.
 */

export type SendingContext = {
  entitled: boolean;
  cap: number | null;
  maxPerList: number | null;
  maxLists: number | null;
  agencyId: string | null;
  agencyCap: number | null;
  timeZone: string | null;
  stopped: boolean;
  planName: string;
};

export async function sendingContext(
  admin: Client,
  workspaceId: string,
): Promise<SendingContext> {
  const [plan, { data: ws }] = await Promise.all([
    getWorkspacePlan(admin, workspaceId),
    admin
      .from("workspaces")
      .select("agency_id, time_zone, surveys_cleared_at")
      .eq("id", workspaceId)
      .single(),
  ]);
  const since = new Date(Date.now() - 30 * 24 * 3600_000);
  const cleared = ws?.surveys_cleared_at ? new Date(ws.surveys_cleared_at) : null;
  const from = cleared && cleared > since ? cleared : since;
  const { count } = await admin
    .from("survey_sends")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .gt("auto_paused_at", from.toISOString());
  const e = plan.entitlements;
  return {
    entitled: Boolean(e.survey_sends),
    cap: e.survey_emails_per_day ?? null,
    maxPerList: e.contacts_per_list ?? null,
    maxLists: e.contact_lists ?? null,
    agencyId: ws?.agency_id ?? null,
    agencyCap: ws?.agency_id ? AGENCY_DAILY_CAP : null,
    timeZone: ws?.time_zone ?? null,
    stopped: (count ?? 0) >= AUTO_PAUSES_TO_STOP,
    planName: plan.planName,
  };
}

/** Where survey links go: the workspace's custom domain (P1 spec 3),
 * or the app (an agency's app host under white-label). */
export async function linkBase(admin: Client, workspaceId: string): Promise<string> {
  const host = await customDomainOf(admin, workspaceId).catch(() => null);
  if (host) {
    const app = new URL(process.env.NEXT_PUBLIC_APP_URL ?? "https://haikuform.com");
    return `${app.protocol}//${host}${app.port ? `:${app.port}` : ""}`;
  }
  return (await appBaseUrlFor(admin, workspaceId)).replace(/\/+$/, "");
}

/** The From for this workspace's survey emails: its agency's verified
 * domain under white-label, else the sending subdomain. */
export async function fromFor(
  admin: Client,
  workspaceId: string,
  fromName: string,
): Promise<string> {
  const white = await effectiveWhiteLabel(admin, workspaceId).catch(() => null);
  const domain = white
    ? await sendingDomainFor(admin, workspaceId).catch(() => null)
    : null;
  return surveyFrom(fromName, domain?.fromAddress ?? null);
}

export function linksFor(base: string, recipientId: string) {
  const unsub = signedRecipient("unsubscribe", recipientId);
  return {
    survey: `${base}/i/${inviteToken(recipientId)}`,
    unsubscribe: `${base}/u/${unsub}`,
    oneClick: `${base}/api/surveys/unsubscribe?t=${unsub}`,
    pixel: `${base}/api/surveys/open?t=${signedRecipient("open", recipientId)}`,
  };
}

/** A reply-to the workspace may use: a member's own address, or an
 * address on a domain the workspace verified (a custom domain or an
 * agency's sending domain). */
export async function replyToAllowed(
  admin: Client,
  workspaceId: string,
  address: string,
): Promise<boolean> {
  const email = address.trim().toLowerCase();
  const domain = email.split("@")[1];
  if (!domain) return false;
  const { data: members } = await admin
    .from("workspace_members")
    .select("profiles(email)")
    .eq("workspace_id", workspaceId);
  if (
    (members ?? []).some(
      (m) =>
        (m.profiles as { email?: string | null } | null)?.email?.toLowerCase() === email,
    )
  )
    return true;
  const { data: ws } = await admin
    .from("workspaces")
    .select("agency_id")
    .eq("id", workspaceId)
    .maybeSingle();
  const [{ data: hosts }, { data: mailDomains }] = await Promise.all([
    admin
      .from("custom_domains")
      .select("hostname")
      .eq("workspace_id", workspaceId)
      .eq("status", "verified"),
    ws?.agency_id
      ? admin
          .from("email_domains")
          .select("domain")
          .eq("agency_id", ws.agency_id)
          .eq("status", "verified")
          .or(`workspace_id.is.null,workspace_id.eq.${workspaceId}`)
      : Promise.resolve({ data: [] as { domain: string }[] }),
  ]);
  const verified = [
    ...(hosts ?? []).map((h) => h.hostname.toLowerCase()),
    ...(mailDomains ?? []).map((d) => d.domain.toLowerCase()),
  ];
  return verified.some((v) => v === domain || v.endsWith(`.${domain}`));
}

export const REPLY_TO_MESSAGE =
  "Use your own email, a teammate's, or an address on a domain you've verified.";

// ---- Drafts ----------------------------------------------------------------

export async function createDraft(
  admin: Client,
  input: {
    workspaceId: string;
    formId: string;
    userId: string;
    name: string;
    email: SendEmail;
    timeZone: string;
  },
): Promise<string> {
  const { data, error } = await admin
    .from("survey_sends")
    .insert({
      workspace_id: input.workspaceId,
      form_id: input.formId,
      name: input.name.slice(0, 80),
      email: input.email as never,
      time_zone: validTimeZone(input.timeZone) ? input.timeZone : "UTC",
      window_start: DEFAULT_WINDOW.start,
      window_end: DEFAULT_WINDOW.end,
      created_by: input.userId,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

export type DraftInput = {
  name: string;
  listId: string | null;
  email: unknown;
  timeZone: string;
  windowStart: number;
  windowEnd: number;
};

/** Saves a draft's settings. Returns the problem, if any. */
export async function saveDraft(
  admin: Client,
  workspaceId: string,
  sendId: string,
  input: DraftInput,
): Promise<string | null> {
  const email = SendEmail.safeParse(input.email);
  if (!email.success)
    return email.error.issues[0]?.message ?? "Check the email's settings.";
  if (!validTimeZone(input.timeZone)) return "Pick a time zone.";
  if (
    !Number.isInteger(input.windowStart) ||
    !Number.isInteger(input.windowEnd) ||
    input.windowStart < 0 ||
    input.windowEnd > 1440 ||
    input.windowStart >= input.windowEnd
  )
    return "The sending window must end after it starts.";
  if (input.listId) {
    const { data: list } = await admin
      .from("contact_lists")
      .select("id")
      .eq("id", input.listId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!list) return "Pick a list.";
  }
  const { error, count } = await admin
    .from("survey_sends")
    .update(
      {
        name: input.name.trim().slice(0, 80) || "Untitled send",
        list_id: input.listId,
        email: email.data as never,
        first_question_in_email: email.data.inmail.on,
        time_zone: input.timeZone,
        window_start: input.windowStart,
        window_end: input.windowEnd,
      },
      { count: "exact" },
    )
    .eq("id", sendId)
    .eq("workspace_id", workspaceId)
    .eq("status", "draft");
  if (error) throw error;
  return count ? null : "This send has gone out, so its settings can't change.";
}

export type Audience = {
  total: number;
  reach: number;
  unsubscribed: number;
  bounced: number;
  complained: number;
  suppressed: number;
};

export async function audienceOf(admin: Client, listId: string): Promise<Audience> {
  const { data, error } = await admin.rpc("survey_audience", { p_list_id: listId });
  if (error) throw error;
  const row = data?.[0];
  return {
    total: row?.total ?? 0,
    reach: row?.reach ?? 0,
    unsubscribed: row?.unsubscribed ?? 0,
    bounced: row?.bounced ?? 0,
    complained: row?.complained ?? 0,
    suppressed: row?.suppressed ?? 0,
  };
}

/** Today's emails so far, in the workspace's day. */
export async function usedToday(
  admin: Client,
  workspaceId: string,
  timeZone: string,
  now = Date.now(),
): Promise<number> {
  const { data } = await admin
    .from("send_daily_usage")
    .select("sent")
    .eq("workspace_id", workspaceId)
    .eq("day", localParts(now, timeZone).date)
    .maybeSingle();
  return data?.sent ?? 0;
}

/** Why a form can't be sent now, if it can't. */
async function formProblem(admin: Client, formId: string): Promise<string | null> {
  const schema = await getPublishedSchema(admin, formId).catch(() => null);
  if (!schema) return "Publish the form before sending it.";
  const { data: form } = await admin
    .from("forms")
    .select("archived_at, deleted_at")
    .eq("id", formId)
    .maybeSingle();
  if (!form || form.archived_at || form.deleted_at) return "This form is archived.";
  const open = await checkAvailability(admin, formId);
  if (!open.open) return "This form is closed, so its links wouldn't work.";
  return null;
}

/**
 * Confirms a draft: re-reads a synced list, copies its members onto the
 * send (skipping unsubscribed, bounced and suppressed addresses), and
 * starts it now or at the scheduled time.
 */
export async function confirmSend(
  admin: Client,
  input: {
    workspaceId: string;
    sendId: string;
    when: "now" | "schedule";
    scheduledAt?: number;
    now?: number;
  },
): Promise<{ ok: true; recipients: number } | { ok: false; message: string }> {
  const now = input.now ?? Date.now();
  const ctx = await sendingContext(admin, input.workspaceId);
  if (!ctx.entitled)
    return { ok: false, message: "Email surveys are on Starter and up." };
  if (ctx.stopped) return { ok: false, message: STOPPED_MESSAGE };
  const { data: send } = await admin
    .from("survey_sends")
    .select("*")
    .eq("id", input.sendId)
    .eq("workspace_id", input.workspaceId)
    .maybeSingle();
  if (!send || send.status !== "draft")
    return { ok: false, message: "This send has already gone out." };
  if (!send.list_id) return { ok: false, message: "Pick a list." };
  const email = SendEmail.safeParse(send.email);
  if (!email.success) return { ok: false, message: "Check the email's settings." };
  if (!(await replyToAllowed(admin, input.workspaceId, email.data.replyTo)))
    return { ok: false, message: REPLY_TO_MESSAGE };
  const problem = await formProblem(admin, send.form_id);
  if (problem) return { ok: false, message: problem };
  if (input.when === "schedule") {
    if (!input.scheduledAt || input.scheduledAt < now + MIN_SCHEDULE_AHEAD_MS - 30_000)
      return { ok: false, message: "Schedule it at least 10 minutes ahead." };
  }
  const { data: list } = await admin
    .from("contact_lists")
    .select("id, workspace_id, source, source_ref")
    .eq("id", send.list_id)
    .single();
  if (list) {
    const synced = await syncList(admin, list, { maxPerList: ctx.maxPerList });
    if (!synced.ok) return { ok: false, message: synced.message };
  }
  // The workspace's time zone, from its first send.
  if (!ctx.timeZone) {
    await admin
      .from("workspaces")
      .update({ time_zone: send.time_zone })
      .eq("id", input.workspaceId)
      .is("time_zone", null);
  }
  const { data: added, error } = await admin.rpc("survey_add_recipients", {
    p_send_id: send.id,
  });
  if (error) throw error;
  const { count } = await admin
    .from("survey_send_recipients")
    .select("id", { count: "exact", head: true })
    .eq("send_id", send.id)
    .eq("status", "queued");
  if (!count) {
    await admin.from("survey_send_recipients").delete().eq("send_id", send.id);
    return { ok: false, message: "Nobody on this list can get it." };
  }
  const nowIso = new Date(now).toISOString();
  await admin
    .from("survey_sends")
    .update(
      input.when === "now"
        ? { status: "sending", started_at: nowIso, scheduled_at: nowIso }
        : {
            status: "scheduled",
            scheduled_at: new Date(input.scheduledAt!).toISOString(),
          },
    )
    .eq("id", send.id);
  return { ok: true, recipients: added ?? 0 };
}

export async function pauseSend(admin: Client, workspaceId: string, sendId: string) {
  const { count } = await admin
    .from("survey_sends")
    .update({ status: "paused", paused_reason: null }, { count: "exact" })
    .eq("id", sendId)
    .eq("workspace_id", workspaceId)
    .in("status", ["scheduled", "sending", "sent"]);
  return Boolean(count);
}

/** Resumes a paused send: sending again if anything's queued, else
 * finished (its reminders carry on). */
export async function resumeSend(
  admin: Client,
  workspaceId: string,
  sendId: string,
): Promise<string | null> {
  const ctx = await sendingContext(admin, workspaceId);
  if (ctx.stopped) return STOPPED_MESSAGE;
  if (!ctx.entitled) return "Email surveys are on Starter and up.";
  const { data: send } = await admin
    .from("survey_sends")
    .select("status, scheduled_at, started_at, finished_at, links_close_at")
    .eq("id", sendId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!send || send.status !== "paused") return "This send isn't paused.";
  const { count } = await admin
    .from("survey_send_recipients")
    .select("id", { count: "exact", head: true })
    .eq("send_id", sendId)
    .eq("status", "queued");
  const status = !send.started_at ? "scheduled" : count ? "sending" : "sent";
  const finished = send.finished_at ? Date.parse(send.finished_at) : Date.now();
  await admin
    .from("survey_sends")
    .update({
      status,
      paused_reason: null,
      ...(status === "sent"
        ? {
            finished_at: new Date(finished).toISOString(),
            reminders_until: remindersUntil(send, finished),
          }
        : {}),
    })
    .eq("id", sendId);
  return null;
}

/** Cancels what hasn't gone: queued invites are dropped; sent ones (and
 * their links) stay, and no more reminders go. */
export async function cancelRest(admin: Client, workspaceId: string, sendId: string) {
  const { count } = await admin
    .from("survey_sends")
    .update(
      { status: "cancelled", finished_at: new Date().toISOString() },
      { count: "exact" },
    )
    .eq("id", sendId)
    .eq("workspace_id", workspaceId)
    .in("status", ["scheduled", "sending", "paused", "sent"]);
  if (!count) return false;
  await admin
    .from("survey_send_recipients")
    .update({
      status: "skipped",
      skip_reason: "cancelled",
      last_change_at: new Date().toISOString(),
    })
    .eq("send_id", sendId)
    .eq("status", "queued");
  return true;
}

/** "Send reminder now": everyone who hasn't completed, at most once a
 * day. The worker sends it inside the window. */
export async function remindNow(
  admin: Client,
  workspaceId: string,
  sendId: string,
  now = Date.now(),
): Promise<string | null> {
  const { data: send } = await admin
    .from("survey_sends")
    .select("status, manual_reminder_at")
    .eq("id", sendId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!send || !["sending", "sent"].includes(send.status))
    return "Reminders go only while a send is out.";
  if (
    send.manual_reminder_at &&
    now - Date.parse(send.manual_reminder_at) < MANUAL_REMINDER_EVERY_MS
  )
    return "A reminder went in the last 24 hours. Try again tomorrow.";
  await admin
    .from("survey_sends")
    .update({ manual_reminder_at: new Date(now).toISOString() })
    .eq("id", sendId);
  return null;
}

/** A test to the member's own address: the email as a contact would get
 * it, with a sample link. Doesn't count toward the cap. */
export async function sendTest(
  admin: Client,
  input: {
    workspaceId: string;
    /** A send, or a recurring survey's schedule (P3 spec 42). */
    sendId?: string;
    scheduleId?: string;
    to: string;
    firstName: string;
    sendBatch?: SendBatch | null;
  },
): Promise<string | null> {
  const { data: send } = await admin
    .from(input.scheduleId ? "survey_schedules" : "survey_sends")
    .select("form_id, email")
    .eq("id", (input.scheduleId ?? input.sendId)!)
    .eq("workspace_id", input.workspaceId)
    .maybeSingle();
  if (!send) return "Send not found.";
  const email = SendEmail.safeParse(send.email);
  if (!email.success) return "Check the email's settings.";
  const batch = input.sendBatch === undefined ? defaultBatchSender() : input.sendBatch;
  if (!batch) return "Email isn't set up on this server.";
  const { data: form } = await admin
    .from("forms")
    .select("slug")
    .eq("id", send.form_id)
    .single();
  const base = await linkBase(admin, input.workspaceId);
  const sample = `${base}/f/${form?.slug ?? ""}`;
  const message = surveyEmail({
    email: email.data,
    contact: { email: input.to, first_name: input.firstName },
    subject: email.data.subject,
    links: { survey: sample, unsubscribe: sample, oneClick: sample, pixel: null },
    from: await fromFor(admin, input.workspaceId, email.data.fromName),
    test: true,
    question: await questionFor(admin, send.form_id, email.data),
  });
  const result = await batch([message]);
  return result.ok ? null : "The test didn't go. Try again in a minute.";
}

// ---- Status ----------------------------------------------------------------

export type SendStats = {
  counts: Partial<Record<string, number>>;
  reached: number;
  complained: number;
  waiting: [number, number];
  days: { day: string; sent: number }[];
};

export async function sendStats(
  admin: Client,
  send: Pick<SendRow, "id" | "time_zone">,
): Promise<SendStats> {
  const { data, error } = await admin.rpc("survey_send_stats", {
    p_send_id: send.id,
    p_time_zone: send.time_zone,
  });
  if (error) throw error;
  return data as unknown as SendStats;
}

export type RecipientItem = {
  id: string;
  contactId: string;
  email: string;
  name: string;
  status: string;
  skipReason: string | null;
  lastChangeAt: string;
  remindersSent: number;
  responseId: string | null;
  contactStatusAt: string | null;
};

export const RECIPIENTS_PAGE = 50;

export async function listRecipients(
  admin: Client,
  sendId: string,
  options: { status?: string | null; q?: string; page?: number; all?: boolean },
): Promise<{ items: RecipientItem[]; total: number }> {
  const page = Math.max(1, options.page ?? 1);
  let query = admin
    .from("survey_send_recipients")
    .select(
      "id, contact_id, status, skip_reason, last_change_at, reminders_sent, response_id, contacts!inner(email, first_name, last_name, status_at)",
      { count: "exact" },
    )
    .eq("send_id", sendId);
  if (options.status) query = query.eq("status", options.status);
  const q = options.q?.trim().replace(/[%,()*]/g, "");
  if (q) {
    query = query.or(
      `email.ilike.%${q}%,first_name.ilike.%${q}%,last_name.ilike.%${q}%`,
      { referencedTable: "contacts" },
    );
  }
  query = query.order("last_change_at", { ascending: false });
  const { data, count, error } = await (options.all
    ? query.limit(50_000)
    : query.range((page - 1) * RECIPIENTS_PAGE, page * RECIPIENTS_PAGE - 1));
  if (error) throw error;
  return {
    total: count ?? 0,
    items: (data ?? []).map((r) => {
      const c = r.contacts as unknown as {
        email: string;
        first_name: string | null;
        last_name: string | null;
        status_at: string | null;
      };
      return {
        id: r.id,
        contactId: r.contact_id,
        email: c.email,
        name: [c.first_name, c.last_name].filter(Boolean).join(" "),
        status: r.status,
        skipReason: r.skip_reason,
        lastChangeAt: r.last_change_at,
        remindersSent: r.reminders_sent,
        responseId: r.response_id,
        contactStatusAt: c.status_at,
      };
    }),
  };
}

export function reminderSubject(email: SendEmail, index: number): string {
  const reminders = email.reminders;
  return (
    reminders[Math.min(index, reminders.length - 1)]?.subject ?? DEFAULT_REMINDER_SUBJECT
  );
}
