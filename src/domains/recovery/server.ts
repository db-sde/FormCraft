import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { signingKey } from "@/lib/crypto/keys";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { checkAvailability } from "@/domains/forms/availability";
import { getPublishedSchema } from "@/domains/forms/queries";
import { compileFormSchema } from "@/domains/forms/schema";
import type { CompiledFormV1 } from "@/domains/forms/schema/compile";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { pageOf, splitPages } from "@/domains/forms/pages";
import { adminEmails } from "@/domains/connectors/upkeep";
import { cleanSubject, defaultSender, type Send } from "@/domains/notifications/mailer";
import { routedSender } from "@/domains/smtp/queue";
import { fromFor, linkBase, sendingContext } from "@/domains/surveys/sends";
import {
  localParts,
  messageHtml,
  messageText,
  RETRY_MINUTES,
} from "@/domains/surveys/model";
import { removeUploadFiles } from "@/domains/uploads/cleanup";
export { unsavedQuestionIds } from "./unsaved";
import {
  consentFor,
  consentText,
  DEFAULT_MESSAGE,
  DEFAULT_SUBJECT,
  EMAIL_PATTERN,
  emailQuestions,
  fillRecovery,
  FORM_DAILY_LIMIT,
  neverSaved,
  progressText,
  RECOVERY_DEFAULTS,
  RecoverySettingsInput,
  shortDay,
  type SkipReason,
} from "./model";

type Client = SupabaseClient<Database>;
type SettingsRow = Database["public"]["Tables"]["recovery_settings"]["Row"];
type EmailRow = Database["public"]["Tables"]["recovery_emails"]["Row"];

/**
 * Abandoned-form recovery emails (P3 spec 62). Unfinished answers are
 * the form's own saved progress (`responses`); a respondent who gives an
 * email and agrees becomes a `recovery_contacts` row, and once they go
 * quiet the worker emails them a resume link (PRD P2.8's tokens) at most
 * twice. Service-role client only.
 */

export const emailHash = (email: string) =>
  createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

// ---------------------------------------------------------------- settings

export type RecoverySettings = RecoverySettingsInput;

function fromRow(row: SettingsRow | null, keepDays: number | null): RecoverySettings {
  const keep = keepDays === 7 || keepDays === 90 ? keepDays : 30;
  if (!row) return { ...RECOVERY_DEFAULTS, keepDays: keep };
  return RecoverySettingsInput.parse({
    enabled: row.enabled,
    emailQuestionId: row.email_question_id,
    delayMinutes: row.delay_minutes,
    secondAfterHours: row.second_after_hours,
    linkDays: row.link_days,
    keepDays: keep,
    consentMode: row.consent_mode,
    noticeText: row.notice_text,
    tickboxText: row.tickbox_text,
    excludedQuestionIds: row.excluded_question_ids,
    subject: row.subject,
    message: row.message,
  });
}

export async function readRecoverySettings(
  admin: Client,
  formId: string,
): Promise<RecoverySettings> {
  const [{ data: row }, { data: form }] = await Promise.all([
    admin.from("recovery_settings").select("*").eq("form_id", formId).maybeSingle(),
    admin.from("forms").select("partial_retention_days").eq("id", formId).maybeSingle(),
  ]);
  return fromRow(row, form?.partial_retention_days ?? null);
}

/** Saves the settings. Turning it on also turns on saving answers as
 * people go, and the keep period is the form's unfinished-answers
 * retention. Null on success, else why not. */
export async function saveRecoverySettings(
  admin: Client,
  input: {
    workspaceId: string;
    formId: string;
    settings: RecoverySettings;
    schema: FormSchemaV1 | null;
  },
): Promise<string | null> {
  const s = input.settings;
  const emails = input.schema ? emailQuestions(input.schema) : [];
  if (s.enabled) {
    if (!emails.length)
      return "Add an email question so we know where to send the reminder.";
    if (!s.emailQuestionId || !emails.some((q) => q.id === s.emailQuestionId))
      return "Pick the email question to send the reminder to.";
  }
  const known = new Set(input.schema?.questions.map((q) => q.id) ?? []);
  const { error } = await admin.from("recovery_settings").upsert({
    form_id: input.formId,
    workspace_id: input.workspaceId,
    enabled: s.enabled,
    email_question_id: s.emailQuestionId,
    delay_minutes: s.delayMinutes,
    second_after_hours: s.secondAfterHours,
    link_days: s.linkDays,
    consent_mode: s.consentMode,
    notice_text: s.noticeText || null,
    tickbox_text: s.tickboxText || null,
    excluded_question_ids: s.excludedQuestionIds.filter((id) => known.has(id)),
    subject: s.subject || null,
    message: s.message || null,
    updated_at: new Date().toISOString(),
  });
  if (error) return "Couldn't save that.";
  await admin
    .from("forms")
    .update({
      ...(s.enabled ? { save_partial_responses: true } : {}),
      partial_retention_days: s.keepDays,
    })
    .eq("id", input.formId)
    .eq("workspace_id", input.workspaceId);
  return null;
}

async function entitled(admin: Client, workspaceId: string): Promise<boolean> {
  const plan = await getWorkspacePlan(admin, workspaceId).catch(() => null);
  return Boolean(plan?.entitlements.recovery_emails);
}

// ---------------------------------------------------------------- runtime

export type RecoveryRuntime = {
  questionId: string;
  kind: "notice" | "tickbox";
  text: string;
};

/** What the public form shows under the email question, if anything. */
export async function recoveryRuntime(
  admin: Client,
  form: { formId: string; workspaceId: string },
  schema: FormSchemaV1,
  country: string | null,
): Promise<RecoveryRuntime | null> {
  const { data: row } = await admin
    .from("recovery_settings")
    .select("*")
    .eq("form_id", form.formId)
    .maybeSingle();
  if (!row?.enabled || !row.email_question_id) return null;
  if (!emailQuestions(schema).some((q) => q.id === row.email_question_id)) return null;
  if (!(await entitled(admin, form.workspaceId))) return null;
  const settings = fromRow(row, null);
  const kind = consentFor(settings.consentMode, country);
  return { questionId: row.email_question_id, kind, text: consentText(settings, kind) };
}

/**
 * The respondent agreed (moved on past the notice, or ticked the box):
 * they may be emailed about this response. What they saw is worked out
 * here again from the settings and their country, and kept as proof.
 */
export async function recordConsent(
  admin: Client,
  responseId: string,
  input: { email: string; kind: "notice" | "tickbox" },
  country: string | null,
): Promise<"ok" | "off" | "invalid"> {
  const email = input.email.trim();
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) return "invalid";
  const { data: response } = await admin
    .from("responses")
    .select("id, form_id, status, is_test, is_preview, forms!inner(workspace_id)")
    .eq("id", responseId)
    .maybeSingle();
  if (!response || response.status === "completed") return "invalid";
  const workspaceId = (response.forms as { workspace_id: string }).workspace_id;
  const schema = await getPublishedSchema(admin, response.form_id).catch(() => null);
  if (!schema) return "off";
  const runtime = await recoveryRuntime(
    admin,
    { formId: response.form_id, workspaceId },
    schema,
    country,
  );
  if (!runtime) return "off";
  // A tickbox visitor can't turn it into a notice.
  if (runtime.kind !== input.kind) return "invalid";
  const { error } = await admin.from("recovery_contacts").upsert(
    {
      workspace_id: workspaceId,
      form_id: response.form_id,
      response_id: responseId,
      email,
      email_hash: emailHash(email),
      consent_mode: runtime.kind,
      consent_text: runtime.text,
      country: country && /^[A-Z]{2}$/.test(country) ? country : null,
      is_test: response.is_test || response.is_preview,
      last_active_at: new Date().toISOString(),
    },
    { onConflict: "response_id" },
  );
  if (error) throw error;
  return "ok";
}

/** The box was unticked: no email about this response. */
export async function withdrawConsent(admin: Client, responseId: string) {
  await admin
    .from("recovery_contacts")
    .delete()
    .eq("response_id", responseId)
    .in("status", ["open", "emailed"]);
}

// ---------------------------------------------------------------- links

const mac = (id: string, secret?: string) =>
  createHmac("sha256", signingKey("recovery-link", secret))
    .update(`optout:${id}`)
    .digest()
    .subarray(0, 16);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** `<email id>.<signature>`: the opt-out link of one recovery email. */
export function optOutToken(emailId: string, secret?: string): string {
  return `${emailId}.${mac(emailId, secret).toString("base64url")}`;
}

export function readOptOutToken(token: unknown, secret?: string): string | null {
  if (typeof token !== "string" || token.length > 80) return null;
  const [id, sig] = token.split(".");
  if (!id || !sig || !UUID.test(id)) return null;
  const want = mac(id, secret);
  const given = Buffer.from(sig, "base64url");
  return given.length === want.length && timingSafeEqual(given, want) ? id : null;
}

export type OptOutTarget = {
  workspaceName: string;
  formTitle: string;
  formDone: boolean;
  allDone: boolean;
};

export async function optOutTarget(
  admin: Client,
  emailId: string,
): Promise<OptOutTarget | null> {
  const { data: e } = await admin
    .from("recovery_emails")
    .select(
      "workspace_id, form_id, recovery_contacts!inner(email_hash), workspaces!inner(name), forms!inner(title)",
    )
    .eq("id", emailId)
    .maybeSingle();
  if (!e) return null;
  const hash = (e.recovery_contacts as { email_hash: string }).email_hash;
  const { data: outs } = await admin
    .from("recovery_optouts")
    .select("form_id")
    .eq("workspace_id", e.workspace_id)
    .eq("email_hash", hash);
  return {
    workspaceName: (e.workspaces as { name: string }).name,
    formTitle: (e.forms as { title: string }).title,
    formDone: (outs ?? []).some((o) => o.form_id === e.form_id || o.form_id === null),
    allDone: (outs ?? []).some((o) => o.form_id === null),
  };
}

/** No more recovery emails to this address: about this form, or about
 * every form of the workspace. Queued ones are skipped now. */
export async function optOut(
  admin: Client,
  emailId: string,
  scope: "form" | "workspace",
): Promise<boolean> {
  const { data: e } = await admin
    .from("recovery_emails")
    .select("workspace_id, form_id, contact_id, recovery_contacts!inner(email_hash)")
    .eq("id", emailId)
    .maybeSingle();
  if (!e) return false;
  const hash = (e.recovery_contacts as { email_hash: string }).email_hash;
  const formId = scope === "form" ? e.form_id : null;
  const exists = admin
    .from("recovery_optouts")
    .select("id")
    .eq("workspace_id", e.workspace_id)
    .eq("email_hash", hash);
  const { data: already } = await (
    formId ? exists.eq("form_id", formId) : exists.is("form_id", null)
  ).maybeSingle();
  if (!already) {
    await admin
      .from("recovery_optouts")
      .insert({ workspace_id: e.workspace_id, email_hash: hash, form_id: formId });
  }
  let contacts = admin
    .from("recovery_contacts")
    .select("id")
    .eq("workspace_id", e.workspace_id)
    .eq("email_hash", hash)
    .in("status", ["open", "emailed"]);
  if (formId) contacts = contacts.eq("form_id", formId);
  const ids = ((await contacts).data ?? []).map((c) => c.id);
  if (ids.length) {
    await admin.from("recovery_contacts").update({ status: "opted_out" }).in("id", ids);
    await admin
      .from("recovery_emails")
      .update({ status: "skipped", skip_reason: "opted_out", locked_until: null })
      .in("contact_id", ids)
      .eq("status", "queued");
  }
  return true;
}

/** A recovery email's hard bounce or complaint: the address goes on the
 * suppression list (as survey emails' do). True when it was one. */
export async function applyRecoveryBounce(
  admin: Client,
  messageId: string,
  kind: "hard_bounce" | "complaint",
): Promise<boolean> {
  const { data: e } = await admin
    .from("recovery_emails")
    .select("id, recovery_contacts!inner(email_hash)")
    .eq("provider_message_id", messageId)
    .maybeSingle();
  if (!e) return false;
  if (kind === "hard_bounce")
    await admin.from("recovery_emails").update({ status: "bounced" }).eq("id", e.id);
  await admin.from("survey_suppressions").upsert(
    {
      email_hash: (e.recovery_contacts as { email_hash: string }).email_hash,
      reason: kind === "hard_bounce" ? "bounced" : "complained",
    },
    { onConflict: "email_hash", ignoreDuplicates: true },
  );
  return true;
}

// ---------------------------------------------------------------- progress

/** How far in someone is: pages of a classic-layout form, otherwise
 * questions. */
export function progressFor(
  compiled: CompiledFormV1,
  lastQuestionId: string | null,
): { reached: number; total: number; unit: "page" | "question" } {
  const pages = splitPages(compiled);
  if (compiled.schema.meta.layout === "classic" && pages.length > 1) {
    const at = lastQuestionId ? pageOf(pages, lastQuestionId) : 0;
    return { reached: Math.max(1, at + 1), total: pages.length, unit: "page" };
  }
  const byId = new Map(compiled.schema.questions.map((q) => [q.id, q]));
  const SKIP = new Set([
    "welcome_screen",
    "statement",
    "page_break",
    "jump_to_question",
    "jump_to_ending",
  ]);
  const ids = compiled.orderedQuestionIds.filter((id) => {
    const q = byId.get(id);
    return q && !SKIP.has(q.type);
  });
  const at = lastQuestionId ? ids.indexOf(lastQuestionId) : 0;
  return {
    reached: Math.max(1, at + 1),
    total: Math.max(1, ids.length),
    unit: "question",
  };
}

// ---------------------------------------------------------------- email

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export type RecoveryEmailParts = {
  to: string;
  from: string;
  replyTo: string | null;
  workspaceName: string;
  subject: string;
  message: string;
  progress: string;
  resumeUrl: string;
  linkUntil: string;
  startedOn: string;
  optOutPage: string;
  oneClick: string;
  test?: boolean;
};

/** The email (screen recover-m1). It never repeats saved answers: a
 * mailbox may be shared or forwarded. */
export function recoveryEmail(p: RecoveryEmailParts) {
  const initials = p.workspaceName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  const footer = `You're getting this because you started this form on ${p.startedOn} and left your email.`;
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f6f4f1;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#17181c">
<div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e6e3dd;border-radius:14px;padding:28px">
<div style="display:flex;align-items:center;gap:10px;margin-bottom:18px"><span style="display:inline-block;width:34px;height:34px;line-height:34px;text-align:center;border-radius:9px;background:#17181c;color:#fff;font-weight:700;font-size:13px">${esc(initials || "·")}</span> <strong style="font-size:15px">${esc(p.workspaceName)}</strong></div>
<div style="font-size:15px;line-height:1.6">${messageHtml(p.message)}</div>
<p style="margin:18px 0 0;font-size:14px;color:#55534e">${esc(p.progress)}</p>
<p style="margin:14px 0 10px"><a href="${esc(p.resumeUrl)}" style="display:inline-block;background:#17181c;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px">Pick up where you left off</a></p>
<p style="margin:0;font-size:12.5px;color:#6b6a66">The link works until ${esc(p.linkUntil)}.</p>
</div>
<p style="max-width:600px;margin:14px auto 0;text-align:center;font-size:12px;color:#8a8883">${esc(footer)} <a href="${esc(p.optOutPage)}" style="color:#8a8883">Don't email me about this form again.</a></p>
</body></html>`;
  const text = [
    messageText(p.message),
    "",
    p.progress,
    `Pick up where you left off: ${p.resumeUrl}`,
    `The link works until ${p.linkUntil}.`,
    "",
    "--",
    footer,
    `Don't email me about this form again: ${p.optOutPage}`,
  ].join("\n");
  return {
    to: [p.to],
    subject: cleanSubject(`${p.test ? "[Test] " : ""}${p.subject}`),
    html,
    text,
    from: p.from,
    ...(p.replyTo ? { replyTo: p.replyTo } : {}),
    headers: {
      "List-Unsubscribe": `<${p.oneClick}>, <mailto:${p.replyTo ?? "unsubscribe@haikuform.com"}?subject=unsubscribe>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

/** Pipe values: the answers given so far (text only), the form's title
 * and the day they started. */
function pipeValues(
  schema: FormSchemaV1,
  answers: Record<string, unknown>,
  unsaved: Set<string>,
  extra: Record<string, string>,
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const q of schema.questions) {
    if (unsaved.has(q.id)) continue;
    const v = answers[q.id];
    if (typeof v === "string" || typeof v === "number") {
      const label = q.label.trim();
      if (label) values[label] = String(v).slice(0, 80);
    }
  }
  return { ...values, ...extra };
}

// ---------------------------------------------------------------- worker

export type RecoveryDeps = {
  /** Haikuform's email (tests pass a fake; null sends nothing). */
  send?: Send | null;
  now?: Date;
};

export type RecoveryRun = {
  queued: number;
  sent: number;
  skipped: number;
  failed: number;
};

const BATCH = 100;

async function skip(admin: Client, id: string, reason: SkipReason) {
  await admin
    .from("recovery_emails")
    .update({ status: "skipped", skip_reason: reason, locked_until: null })
    .eq("id", id);
}

/** The next local midnight in a time zone, as an ISO time. */
function nextLocalMidnight(now: Date, timeZone: string): string {
  // Step forward an hour at a time until the local date changes.
  const today = localParts(now.getTime(), timeZone).date;
  let t = now.getTime();
  for (let i = 0; i < 26; i += 1) {
    t += 3600_000;
    if (localParts(t, timeZone).date !== today) {
      const p = localParts(t, timeZone);
      return new Date(t - (p.minutes % 60) * 60_000).toISOString();
    }
  }
  return new Date(now.getTime() + 24 * 3600_000).toISOString();
}

/** The worker (cron): queues first emails for responses gone quiet,
 * then sends what's due, rechecking every stop rule first. */
export async function runRecovery(
  admin: Client,
  deps: RecoveryDeps = {},
): Promise<RecoveryRun> {
  const now = deps.now ?? new Date();
  const result: RecoveryRun = { queued: 0, sent: 0, skipped: 0, failed: 0 };
  const { data: queued } = await admin.rpc("recovery_schedule", {
    p_now: now.toISOString(),
  });
  result.queued = queued ?? 0;
  const base = deps.send === undefined ? defaultSender() : deps.send;
  const sender = routedSender(admin, base);
  for (let round = 0; round < 5; round += 1) {
    const { data: claimed, error } = await admin.rpc("recovery_claim", {
      p_limit: BATCH,
    });
    if (error) throw error;
    const rows = (claimed ?? []) as EmailRow[];
    if (!rows.length) break;
    for (const row of rows) {
      const outcome = await sendOne(admin, row, { now, sender });
      result[outcome] += 1;
    }
    if (rows.length < BATCH) break;
  }
  return result;
}

type FormInfo = {
  schema: FormSchemaV1;
  compiled: CompiledFormV1;
  open: boolean;
  slug: string;
  title: string;
  workspaceName: string;
  timeZone: string;
  base: string;
  from: string;
  replyTo: string | null;
  settings: RecoverySettings;
  entitled: boolean;
  smtp: boolean;
};

async function formInfo(admin: Client, formId: string): Promise<FormInfo | null> {
  const { data: form } = await admin
    .from("forms")
    .select(
      "id, slug, title, workspace_id, archived_at, deleted_at, partial_retention_days, workspaces!inner(name, time_zone)",
    )
    .eq("id", formId)
    .maybeSingle();
  if (!form) return null;
  const ws = form.workspaces as { name: string; time_zone: string | null };
  const schema = await getPublishedSchema(admin, formId).catch(() => null);
  if (!schema) return null;
  const [availability, settings, isEntitled, owners, smtp] = await Promise.all([
    checkAvailability(admin, formId).catch(() => ({ open: false })),
    readRecoverySettings(admin, formId),
    entitled(admin, form.workspace_id),
    adminEmails(admin, form.workspace_id).catch(() => [] as string[]),
    admin
      .from("smtp_settings")
      .select("enabled")
      .eq("workspace_id", form.workspace_id)
      .maybeSingle(),
  ]);
  return {
    schema,
    compiled: compileFormSchema(schema),
    open: availability.open && !form.archived_at && !form.deleted_at,
    slug: form.slug,
    title: schema.meta.title || form.title,
    workspaceName: ws.name,
    timeZone: ws.time_zone ?? "UTC",
    base: await linkBase(admin, form.workspace_id),
    from: await fromFor(admin, form.workspace_id, ws.name),
    replyTo: owners[0] ?? null,
    settings,
    entitled: isEntitled,
    smtp: smtp.data?.enabled === true,
  };
}

async function sendOne(
  admin: Client,
  row: EmailRow,
  ctx: { now: Date; sender: Send | null },
): Promise<"sent" | "skipped" | "failed" | "queued"> {
  const { now } = ctx;
  const nowIso = now.toISOString();
  const { data: reason } = await admin.rpc("recovery_stop_reason", {
    p_email_id: row.id,
  });
  if (reason) {
    await skip(admin, row.id, reason as SkipReason);
    return "skipped";
  }
  const info = await formInfo(admin, row.form_id);
  if (!info || !info.open) {
    await skip(admin, row.id, "form_closed");
    return "skipped";
  }
  if (!info.entitled) {
    await skip(admin, row.id, "turned_off");
    return "skipped";
  }
  const lateBy = now.getTime() - new Date(row.scheduled_for).getTime();
  const wait = async (why: SkipReason) => {
    if (lateBy > 24 * 3600_000) {
      await skip(admin, row.id, why);
      return "skipped" as const;
    }
    await admin
      .from("recovery_emails")
      .update({
        next_attempt_at: nextLocalMidnight(now, info.timeZone),
        locked_until: null,
      })
      .eq("id", row.id);
    return "queued" as const;
  };

  // 500 a day per form.
  const day = localParts(now.getTime(), info.timeZone);
  const dayStart = new Date(now.getTime() - day.minutes * 60_000 - 60_000);
  const { count: formToday } = await admin
    .from("recovery_emails")
    .select("id", { count: "exact", head: true })
    .eq("form_id", row.form_id)
    .eq("status", "sent")
    .gte("sent_at", dayStart.toISOString());
  if ((formToday ?? 0) >= FORM_DAILY_LIMIT) return wait("form_cap");

  // The workspace's daily cap (spec 40), unless its own server sends it.
  const sending = info.smtp ? null : await sendingContext(admin, row.workspace_id);
  const capDay = localParts(now.getTime(), sending?.timeZone ?? info.timeZone).date;
  const agencyDay = localParts(now.getTime(), "UTC").date;
  const reserve = sending && sending.cap !== null;
  if (reserve) {
    const { data: granted } = await admin.rpc("survey_reserve", {
      p_workspace_id: row.workspace_id,
      p_day: capDay,
      p_n: 1,
      p_cap: sending.cap as number,
      p_agency_id: sending.agencyId as string,
      p_agency_day: agencyDay,
      p_agency_cap: sending.agencyCap as number,
    });
    if (!granted) return wait("daily_cap");
  }
  const release = async () => {
    if (!reserve) return;
    await admin.rpc("survey_release", {
      p_workspace_id: row.workspace_id,
      p_day: capDay,
      p_n: 1,
      p_agency_id: sending.agencyId as string,
      p_agency_day: agencyDay,
    });
  };

  const { data: contact } = await admin
    .from("recovery_contacts")
    .select("email, response_id, created_at")
    .eq("id", row.contact_id)
    .single();
  const { data: response } = await admin
    .from("responses")
    .select("last_question_id, started_at, created_at")
    .eq("id", contact!.response_id)
    .single();
  const { data: answerRows } = await admin
    .from("answers")
    .select("question_id, value")
    .eq("response_id", contact!.response_id);
  const answers = Object.fromEntries(
    (answerRows ?? []).map((a) => [a.question_id, a.value]),
  );

  // A fresh resume link, kept only as its hash.
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(now.getTime() + info.settings.linkDays * 86_400_000);
  const { data: tokenRow, error: tokenError } = await admin
    .from("resume_tokens")
    .insert({
      token_hash: createHash("sha256").update(token).digest("hex"),
      response_id: contact!.response_id,
      expires_at: expires.toISOString(),
      recovery_email_id: row.id,
    })
    .select("token_hash")
    .single();
  if (tokenError) throw tokenError;

  const startedOn = shortDay(
    response?.started_at ?? response?.created_at ?? contact!.created_at,
    info.timeZone,
  );
  const unsaved = new Set([
    ...info.schema.questions.filter(neverSaved).map((q) => q.id),
    ...info.settings.excludedQuestionIds,
  ]);
  const values = pipeValues(info.schema, answers, unsaved, {
    "form title": info.title,
    "start date": startedOn,
  });
  const progress = progressFor(info.compiled, response?.last_question_id ?? null);
  const opt = optOutToken(row.id);
  const email = recoveryEmail({
    to: contact!.email,
    from: info.from,
    replyTo: info.replyTo,
    workspaceName: info.workspaceName,
    subject: fillRecovery(info.settings.subject || DEFAULT_SUBJECT, values),
    message: fillRecovery(info.settings.message || DEFAULT_MESSAGE, values),
    progress: progressText(progress.reached, progress.total, progress.unit),
    resumeUrl: `${info.base}/f/${encodeURIComponent(info.slug)}?resume=${token}`,
    linkUntil: shortDay(expires.toISOString(), info.timeZone),
    startedOn,
    optOutPage: `${info.base}/u/f/${opt}`,
    oneClick: `${info.base}/api/recovery/unsubscribe?t=${opt}`,
  });

  const outcome = ctx.sender
    ? await ctx
        .sender({
          ...email,
          idempotencyKey: `recovery-${row.id}-${row.attempts}`,
          smtp: { workspaceId: row.workspace_id, label: "Recovery email" },
        })
        .catch((error: unknown) => ({ ok: false as const, error: String(error) }))
    : ({ ok: false, error: "Email isn't set up." } as const);

  if (!outcome.ok) {
    await release();
    await admin.from("resume_tokens").delete().eq("token_hash", tokenRow.token_hash);
    const attempt = row.attempts + 1;
    const giveUp = attempt > RETRY_MINUTES.length;
    await admin
      .from("recovery_emails")
      .update(
        giveUp
          ? { status: "failed", attempts: attempt, locked_until: null }
          : {
              attempts: attempt,
              next_attempt_at: new Date(
                now.getTime() + RETRY_MINUTES[attempt - 1]! * 60_000,
              ).toISOString(),
              locked_until: null,
            },
      )
      .eq("id", row.id);
    return giveUp ? "failed" : "queued";
  }
  const id = "id" in outcome ? (outcome.id ?? null) : null;
  const viaSmtp = info.smtp && (id?.startsWith("queued") ?? false);
  // Sent through the workspace's server: the cap wasn't for it after all.
  if (viaSmtp) await release();
  await admin
    .from("recovery_emails")
    .update({
      status: "sent",
      sent_at: nowIso,
      via: viaSmtp ? "smtp" : "provider",
      provider_message_id: viaSmtp ? null : id,
      link_expires_at: expires.toISOString(),
      locked_until: null,
    })
    .eq("id", row.id);
  await admin
    .from("recovery_contacts")
    .update({ status: "emailed" })
    .eq("id", row.contact_id)
    .eq("status", "open");
  if (row.seq === 1 && info.settings.secondAfterHours) {
    const at = new Date(
      now.getTime() + info.settings.secondAfterHours * 3600_000,
    ).toISOString();
    await admin.from("recovery_emails").upsert(
      {
        workspace_id: row.workspace_id,
        form_id: row.form_id,
        contact_id: row.contact_id,
        seq: 2,
        scheduled_for: at,
        next_attempt_at: at,
      },
      { onConflict: "contact_id,seq", ignoreDuplicates: true },
    );
  }
  return "sent";
}

/** "Send me a test": a sample with made-up answers to the member. */
export async function sendRecoveryTest(
  admin: Client,
  input: { formId: string; to: string; send?: Send | null },
): Promise<string | null> {
  const info = await formInfo(admin, input.formId);
  if (!info) return "Publish the form first.";
  const sender = input.send === undefined ? defaultSender() : input.send;
  if (!sender) return "Email isn't set up.";
  const startedOn = shortDay(new Date().toISOString(), info.timeZone);
  const values = {
    "form title": info.title,
    "start date": startedOn,
    "first name": "Meera",
    name: "Meera",
  };
  const progress = progressFor(info.compiled, null);
  const total = progress.total;
  const email = recoveryEmail({
    to: input.to,
    from: info.from,
    replyTo: info.replyTo,
    workspaceName: info.workspaceName,
    subject: fillRecovery(info.settings.subject || DEFAULT_SUBJECT, values),
    message: fillRecovery(info.settings.message || DEFAULT_MESSAGE, values),
    progress: progressText(
      Math.min(total, Math.max(1, Math.ceil(total / 2))),
      total,
      progress.unit,
    ),
    resumeUrl: `${info.base}/f/${encodeURIComponent(info.slug)}`,
    linkUntil: shortDay(
      new Date(Date.now() + info.settings.linkDays * 86_400_000).toISOString(),
      info.timeZone,
    ),
    startedOn,
    optOutPage: `${info.base}/f/${encodeURIComponent(info.slug)}`,
    oneClick: `${info.base}/f/${encodeURIComponent(info.slug)}`,
    test: true,
  });
  const outcome = await sender(email).catch(() => ({ ok: false as const }));
  return outcome.ok ? null : "Couldn't send the test. Try again.";
}

// ---------------------------------------------------------------- owner views

export type UnfinishedItem = {
  responseId: string;
  email: string;
  reached: string;
  lastActiveAt: string;
  emailsSent: number;
  status: string;
};

/** Responses → Unfinished: who left an email and hasn't finished. */
export async function unfinishedList(
  admin: Client,
  formId: string,
): Promise<UnfinishedItem[]> {
  const { data } = await admin
    .from("recovery_contacts")
    .select(
      "response_id, email, status, last_active_at, responses!recovery_contacts_response_id_fkey!inner(last_question_id, last_active_at, status), recovery_emails(status)",
    )
    .eq("form_id", formId)
    .in("status", ["open", "emailed", "opted_out"])
    .order("last_active_at", { ascending: false })
    .limit(500);
  const schema = await getPublishedSchema(admin, formId).catch(() => null);
  const compiled = schema ? compileFormSchema(schema) : null;
  return (data ?? [])
    .map((c) => {
      const r = c.responses as {
        last_question_id: string | null;
        last_active_at: string;
        status: string;
      };
      const p = compiled ? progressFor(compiled, r.last_question_id) : null;
      return {
        responseId: c.response_id,
        email: c.email,
        reached: p
          ? `${p.unit === "page" ? "Page" : "Question"} ${p.reached} of ${p.total}`
          : "",
        lastActiveAt:
          r.last_active_at > c.last_active_at ? r.last_active_at : c.last_active_at,
        emailsSent: ((c.recovery_emails ?? []) as { status: string }[]).filter(
          (e) => e.status === "sent",
        ).length,
        status: r.status,
      };
    })
    .filter((c) => c.status !== "completed");
}

/** Delete: the unfinished response and its files, at once. */
export async function deleteUnfinished(
  admin: Client,
  formId: string,
  responseId: string,
): Promise<boolean> {
  const { data: r } = await admin
    .from("responses")
    .select("id, status")
    .eq("id", responseId)
    .eq("form_id", formId)
    .maybeSingle();
  if (!r || r.status === "completed") return false;
  await removeUploadFiles(admin, { responseIds: [responseId] }).catch(() => 0);
  const { error } = await admin.from("responses").delete().eq("id", responseId);
  return !error;
}

export type RecoveryStats = {
  started: number;
  left: number;
  emailed: number;
  opened: number;
  recovered: number;
  firstReminder: number;
  secondReminder: number;
  skipped: { reason: SkipReason; count: number }[];
  daily: { day: string; sent: number; recovered: number }[];
  recent: {
    email: string;
    after: "First reminder" | "Second reminder";
    at: string;
  }[];
};

/** Responses → Recovery (screen recover-02), for contacts started in
 * [from, to). */
export async function recoveryStats(
  admin: Client,
  formId: string,
  range: { from: Date; to: Date; timeZone: string },
): Promise<RecoveryStats> {
  const { data } = await admin
    .from("recovery_contacts")
    .select(
      "email, status, recovered_at, is_test, recovery_emails(seq, status, skip_reason, sent_at, clicked_at)",
    )
    .eq("form_id", formId)
    .gte("created_at", range.from.toISOString())
    .lt("created_at", range.to.toISOString())
    .order("created_at", { ascending: false })
    .limit(20_000);
  type E = {
    seq: number;
    status: string;
    skip_reason: string | null;
    sent_at: string | null;
    clicked_at: string | null;
  };
  const contacts = (data ?? []).filter((c) => !c.is_test);
  const skipped = new Map<SkipReason, number>();
  const days = new Map<string, { sent: number; recovered: number }>();
  const dayOf = (iso: string) => localParts(new Date(iso).getTime(), range.timeZone).date;
  const bump = (day: string, key: "sent" | "recovered") => {
    const d = days.get(day) ?? { sent: 0, recovered: 0 };
    d[key] += 1;
    days.set(day, d);
  };
  const stats: RecoveryStats = {
    started: contacts.length,
    left: 0,
    emailed: 0,
    opened: 0,
    recovered: 0,
    firstReminder: 0,
    secondReminder: 0,
    skipped: [],
    daily: [],
    recent: [],
  };
  for (const c of contacts) {
    const emails = (c.recovery_emails ?? []) as E[];
    if (c.status !== "submitted") stats.left += 1;
    const sent = emails.filter((e) => e.status === "sent" && e.sent_at);
    if (sent.length) stats.emailed += 1;
    if (emails.some((e) => e.clicked_at)) stats.opened += 1;
    for (const e of sent) bump(dayOf(e.sent_at!), "sent");
    for (const e of emails) {
      if (e.status === "skipped" && e.skip_reason) {
        const r = e.skip_reason as SkipReason;
        skipped.set(r, (skipped.get(r) ?? 0) + 1);
      }
    }
    if (c.status === "recovered") {
      stats.recovered += 1;
      const last = Math.max(...sent.map((e) => e.seq), 1);
      if (last === 2) stats.secondReminder += 1;
      else stats.firstReminder += 1;
      if (c.recovered_at) {
        bump(dayOf(c.recovered_at), "recovered");
        if (stats.recent.length < 20)
          stats.recent.push({
            email: c.email,
            after: last === 2 ? "Second reminder" : "First reminder",
            at: c.recovered_at,
          });
      }
    }
  }
  stats.skipped = [...skipped.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count);
  // Every day of the range, oldest first.
  for (
    let t = range.from.getTime();
    t < range.to.getTime() && stats.daily.length < 92;
    t += 86_400_000
  ) {
    const day = localParts(t, range.timeZone).date;
    if (stats.daily.at(-1)?.day === day) continue;
    stats.daily.push({ day, ...(days.get(day) ?? { sent: 0, recovered: 0 }) });
  }
  return stats;
}
