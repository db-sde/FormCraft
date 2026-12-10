import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { decryptJson, encryptJson, type EncryptedPayload } from "@/lib/crypto/encryption";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { parseFormSchema } from "@/domains/forms/schema/validate";
import { minorUnits } from "@/domains/payments/config";
import { nextBackoffDelayMs } from "@/domains/webhooks/backoff";
import { defaultSender } from "@/domains/notifications/mailer";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import {
  META_MAX_EVENT_AGE_MS,
  tokenHint,
  graphBase,
  graphVersion,
  leadEventId,
  purchaseEventId,
  readEvents,
  readMatchFields,
  submitEvent,
  tokenContext,
  type MetaSubmitSignals,
  type ServerEvent,
} from "./config";
import {
  consentAsked,
  consentTextHash,
  type ConsentMode,
  type VisitorPlace,
} from "./consent";
import { customerDetails, hashedUserData, readQuestionMap, sha256 } from "./matching";

/**
 * Meta Conversions API (Formflow features, stage 3): events are queued
 * when a response completes or a payment succeeds, and sent from the
 * once-a-minute job (and right after submit, outside the request).
 * Nothing here ever calls Meta inside a respondent's request, logs the
 * token, or stores a raw email or phone.
 */

type Client = SupabaseClient<Database>;
type SettingsRow = Database["public"]["Tables"]["meta_capi_settings"]["Row"];

const SEND_TIMEOUT_MS = 10_000;
const BATCH = 100;
const CLAIM_LEASE_MS = 2 * 60_000;

/** What a form sends, when it sends anything at all. */
export type MetaSetup = {
  formId: string;
  pixelId: string;
  settings: SettingsRow;
};

/**
 * The form's Meta setup when the server may send for it: Pro, a pixel id,
 * a token saved, turned on, and not a confidential form. A form whose
 * token expired still counts (its events wait as "held").
 */
export async function metaSetup(
  admin: Client,
  formId: string,
): Promise<MetaSetup | null> {
  const { data: settings } = await admin
    .from("meta_capi_settings")
    .select("*")
    .eq("form_id", formId)
    .maybeSingle();
  if (!settings?.enabled || !settings.token || settings.status === "paused") return null;
  const { data: form } = await admin
    .from("forms")
    .select("meta_pixel_id, confidential, workspace_id")
    .eq("id", formId)
    .maybeSingle();
  if (!form?.meta_pixel_id || form.confidential) return null;
  const plan = await getWorkspacePlan(admin, form.workspace_id).catch(() => null);
  if (!plan?.entitlements.meta_capi) return null;
  return { formId, pixelId: form.meta_pixel_id, settings };
}

/** What the respondent's browser needs to know at render time. */
export type MetaRuntime = {
  /** Show the consent line above Submit. */
  askConsent: boolean;
  consentText: string;
  privacyUrl: string | null;
  /** The event the pixel fires on submit, with the server's event id. */
  submitEvent: "Lead" | "CompleteRegistration" | null;
  purchase: boolean;
  viewContent: boolean;
};

export function metaRuntime(setup: MetaSetup, place: VisitorPlace): MetaRuntime {
  const events = readEvents(setup.settings.events);
  return {
    askConsent: consentAsked(setup.settings.consent_mode as ConsentMode, place),
    consentText: setup.settings.consent_text,
    privacyUrl: setup.settings.privacy_url,
    submitEvent: submitEvent(events),
    purchase: events.Purchase,
    viewContent: events.ViewContent,
  };
}

/** The page the event happened on, without its query (which can carry
 * prefilled answers). */
function pageUrl(raw: string | undefined, fallback: string): string {
  try {
    const url = new URL(raw ?? "");
    if (url.protocol !== "https:" && url.protocol !== "http:") return fallback;
    return `${url.origin}${url.pathname}`;
  } catch {
    return fallback;
  }
}

type Signals = {
  ip: string | null;
  ua: string | null;
  fbp: string | null;
  fbc: string | null;
  url: string;
  pixelFired: boolean | null;
};

/**
 * At submit: records the consent (asked or not, ticked or not, and which
 * wording), keeps what Meta needs to match the event when sending is
 * allowed, and queues the Lead. Returns whether an event was queued.
 */
export async function recordMetaSubmit(
  admin: Client,
  responseId: string,
  formId: string,
  input: {
    meta: MetaSubmitSignals | undefined;
    place: VisitorPlace;
    ip: string | null;
    userAgent: string | null;
  },
): Promise<boolean> {
  const setup = await metaSetup(admin, formId);
  if (!setup) return false;
  const { data: response } = await admin
    .from("responses")
    .select("id, slug:forms!inner(slug), completed_at, is_preview, spam_suspected")
    .eq("id", responseId)
    .maybeSingle();
  if (!response || response.is_preview || response.spam_suspected) return false;

  const asked = consentAsked(setup.settings.consent_mode as ConsentMode, input.place);
  const agreed = asked ? input.meta?.consent === true : null;
  const allowed = agreed !== false;
  const slug = (response.slug as { slug: string } | null)?.slug ?? "";
  const signals: Signals = {
    ip: input.ip,
    ua: input.userAgent?.slice(0, 500) ?? null,
    fbp: input.meta?.fbp ?? null,
    fbc: input.meta?.fbc ?? null,
    url: pageUrl(
      input.meta?.url,
      `${process.env.NEXT_PUBLIC_APP_URL ?? "https://haikuform.com"}/f/${slug}`,
    ),
    pixelFired: input.meta?.pixelFired ?? null,
  };
  const now = new Date().toISOString();
  const { error } = await admin
    .from("responses")
    .update({
      meta_consent: agreed,
      meta_consent_at: asked ? now : null,
      meta_consent_text_hash: asked ? consentTextHash(setup.settings.consent_text) : null,
      meta_signals: allowed ? (signals as unknown as Json) : null,
    })
    .eq("id", responseId);
  if (error) throw error;
  if (!allowed) return false;

  const name = submitEvent(readEvents(setup.settings.events));
  if (!name) return false;
  return enqueueEvent(admin, setup, {
    responseId,
    eventName: name,
    eventId: leadEventId(responseId),
    eventTime: response.completed_at ?? now,
    signals,
  });
}

/**
 * A payment on the form succeeded: queue Purchase with the amount paid,
 * when the respondent's submit allowed sending (its signals were kept).
 */
export async function enqueueMetaPurchase(
  admin: Client,
  responseId: string,
  payment: { amount: number; currency: string },
): Promise<boolean> {
  const { data: response } = await admin
    .from("responses")
    .select("form_id, meta_signals, is_preview")
    .eq("id", responseId)
    .maybeSingle();
  if (!response?.meta_signals || response.is_preview) return false;
  const setup = await metaSetup(admin, response.form_id);
  if (!setup || !readEvents(setup.settings.events).Purchase) return false;
  return enqueueEvent(admin, setup, {
    responseId,
    eventName: "Purchase",
    eventId: purchaseEventId(responseId),
    eventTime: new Date().toISOString(),
    signals: response.meta_signals as unknown as Signals,
    value: {
      value: payment.amount / minorUnits(payment.currency),
      currency: payment.currency.toUpperCase(),
    },
  });
}

/** The event as Meta wants it, with hashed customer details only. */
async function buildEvent(
  admin: Client,
  setup: MetaSetup,
  event: {
    responseId: string;
    eventName: ServerEvent;
    eventId: string;
    eventTime: string;
    signals: Signals;
    value?: { value: number; currency: string };
  },
): Promise<Record<string, unknown>> {
  const [{ data: response }, { data: rows }] = await Promise.all([
    admin
      .from("responses")
      .select("form_versions(schema)")
      .eq("id", event.responseId)
      .maybeSingle(),
    admin
      .from("answers")
      .select("question_id, value")
      .eq("response_id", event.responseId),
  ]);
  const version = response?.form_versions as { schema: unknown } | null | undefined;
  const answers = Object.fromEntries((rows ?? []).map((a) => [a.question_id, a.value]));
  const schema = parseFormSchema(version?.schema);
  const hashed = schema
    ? hashedUserData(
        customerDetails(schema, answers, readQuestionMap(setup.settings.question_map)),
        readMatchFields(setup.settings.match_fields),
        setup.settings.default_country_code,
      )
    : {};
  const s = event.signals;
  return {
    event_name: event.eventName,
    event_time: Math.floor(new Date(event.eventTime).getTime() / 1000),
    event_id: event.eventId,
    action_source: "website",
    event_source_url: s.url,
    user_data: {
      ...hashed,
      ...(s.ip ? { client_ip_address: s.ip } : {}),
      ...(s.ua ? { client_user_agent: s.ua } : {}),
      ...(s.fbp ? { fbp: s.fbp } : {}),
      ...(s.fbc ? { fbc: s.fbc } : {}),
    },
    ...(event.value ? { custom_data: event.value } : {}),
  };
}

async function enqueueEvent(
  admin: Client,
  setup: MetaSetup,
  event: Parameters<typeof buildEvent>[2],
): Promise<boolean> {
  const payload = await buildEvent(admin, setup, event);
  const held = setup.settings.status === "needs_token";
  const { error } = await admin.from("meta_capi_deliveries").insert({
    form_id: setup.formId,
    response_id: event.responseId,
    event_name: event.eventName,
    event_id: event.eventId,
    event_time: event.eventTime,
    payload: payload as Json,
    status: held ? "held" : "queued",
    next_attempt_at: held ? null : new Date().toISOString(),
    pixel_fired: event.signals.pixelFired,
  });
  // Already queued (a repeated payment webhook, a retried submit).
  if (error?.code === "23505") return false;
  if (error) throw error;
  return true;
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

export type MetaResult =
  | { kind: "sent"; httpStatus: number; fbtraceId: string | null }
  | { kind: "token"; httpStatus: number; code: number; message: string }
  | { kind: "retry"; httpStatus: number | null; code: number | null; message: string }
  | { kind: "failed"; httpStatus: number; code: number | null; message: string };

/** What Meta's answer means for the events in the batch. */
export function classifyMetaResult(httpStatus: number | null, body: unknown): MetaResult {
  if (httpStatus === null) {
    return {
      kind: "retry",
      httpStatus,
      code: null,
      message: "No answer from Meta in time.",
    };
  }
  const b = (body && typeof body === "object" ? body : {}) as {
    events_received?: unknown;
    fbtrace_id?: unknown;
    error?: { code?: unknown; message?: unknown; fbtrace_id?: unknown };
  };
  if (httpStatus >= 200 && httpStatus < 300 && !b.error) {
    return {
      kind: "sent",
      httpStatus,
      fbtraceId: typeof b.fbtrace_id === "string" ? b.fbtrace_id.slice(0, 100) : null,
    };
  }
  const code = typeof b.error?.code === "number" ? b.error.code : null;
  const message = (
    typeof b.error?.message === "string"
      ? b.error.message
      : `Meta answered ${httpStatus}.`
  ).slice(0, 500);
  if (code === 190) return { kind: "token", httpStatus, code, message };
  if (httpStatus === 429 || httpStatus >= 500) {
    return { kind: "retry", httpStatus, code, message };
  }
  return { kind: "failed", httpStatus, code, message };
}

/** Meta's answer as kept in the log: never the token (it isn't in the
 * answer, but a proxy could echo the request). */
function redacted(body: unknown, token: string): Json {
  const text = JSON.stringify(body ?? null)
    .split(token)
    .join("[token removed]");
  return JSON.parse(text.length > 20_000 ? "null" : text) as Json;
}

async function postEvents(
  pixelId: string,
  token: string,
  data: unknown[],
  testEventCode?: string,
): Promise<{ result: MetaResult; body: Json }> {
  const url = `${graphBase()}/${graphVersion()}/${encodeURIComponent(pixelId)}/events`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        data,
        ...(testEventCode ? { test_event_code: testEventCode } : {}),
        access_token: token,
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      cache: "no-store",
    });
    const body: unknown = await res.json().catch(() => null);
    return { result: classifyMetaResult(res.status, body), body: redacted(body, token) };
  } catch {
    return { result: classifyMetaResult(null, null), body: null };
  }
}

function readToken(settings: SettingsRow): string | null {
  if (!settings.token) return null;
  try {
    return decryptJson<string>(
      settings.token as unknown as EncryptedPayload,
      tokenContext(settings.form_id),
    );
  } catch {
    return null;
  }
}

type DueRow = {
  id: string;
  form_id: string;
  response_id: string | null;
  payload: Json;
  event_time: string;
  attempts: number;
};

/**
 * Sends what's due: queued events, and retries whose wait is over. Scoped
 * to one response right after submit or payment; the scheduled job sends
 * the rest. Rows are claimed first, so two runs never send one twice.
 */
export async function dispatchDueMetaEvents(
  admin: Client,
  options: { responseId?: string; deliveryIds?: string[] } = {},
): Promise<{ processed: number; sent: number }> {
  const now = new Date();
  let query = admin
    .from("meta_capi_deliveries")
    .select("id")
    .in("status", ["queued", "retrying"])
    .lte("next_attempt_at", now.toISOString())
    .order("next_attempt_at")
    .limit(500);
  if (options.responseId) query = query.eq("response_id", options.responseId);
  if (options.deliveryIds) query = query.in("id", options.deliveryIds);
  const { data: due, error } = await query;
  if (error) throw error;
  if (!due?.length) {
    if (!options.responseId && !options.deliveryIds) await remindExpiredTokens(admin);
    return { processed: 0, sent: 0 };
  }

  // Claim: only rows still due move, so a parallel run gets none of them.
  const { data: claimed, error: claimError } = await admin
    .from("meta_capi_deliveries")
    .update({ next_attempt_at: new Date(now.getTime() + CLAIM_LEASE_MS).toISOString() })
    .in(
      "id",
      due.map((d) => d.id),
    )
    .in("status", ["queued", "retrying"])
    .lte("next_attempt_at", now.toISOString())
    .select("id, form_id, response_id, payload, event_time, attempts");
  if (claimError) throw claimError;

  const byForm = new Map<string, DueRow[]>();
  for (const row of (claimed ?? []) as DueRow[]) {
    byForm.set(row.form_id, [...(byForm.get(row.form_id) ?? []), row]);
  }
  let sent = 0;
  for (const [formId, rows] of byForm) {
    sent += await sendForForm(admin, formId, rows, now);
  }
  if (!options.responseId && !options.deliveryIds) await remindExpiredTokens(admin);
  return { processed: claimed?.length ?? 0, sent };
}

async function sendForForm(
  admin: Client,
  formId: string,
  rows: DueRow[],
  now: Date,
): Promise<number> {
  const [{ data: settings }, { data: form }] = await Promise.all([
    admin.from("meta_capi_settings").select("*").eq("form_id", formId).maybeSingle(),
    admin.from("forms").select("meta_pixel_id").eq("id", formId).maybeSingle(),
  ]);
  const ids = (list: DueRow[]) => list.map((r) => r.id);

  // Turned off or disconnected since: say so rather than send.
  if (!settings?.enabled || !form?.meta_pixel_id || settings.status === "paused") {
    await admin
      .from("meta_capi_deliveries")
      .update({
        status: "failed",
        next_attempt_at: null,
        error_message: "Sending to Meta was turned off before this was sent.",
      })
      .in("id", ids(rows));
    return 0;
  }
  const token = readToken(settings);
  if (!token || settings.status === "needs_token") {
    await admin
      .from("meta_capi_deliveries")
      .update({ status: "held", next_attempt_at: null })
      .in("id", ids(rows));
    return 0;
  }

  const tooOld = rows.filter(
    (r) => now.getTime() - new Date(r.event_time).getTime() > META_MAX_EVENT_AGE_MS,
  );
  if (tooOld.length) {
    await admin
      .from("meta_capi_deliveries")
      .update({
        status: "failed",
        next_attempt_at: null,
        error_message: "Too old: Meta refuses events older than 7 days.",
      })
      .in("id", ids(tooOld));
  }
  const fresh = rows.filter((r) => !tooOld.includes(r));

  let sent = 0;
  for (let i = 0; i < fresh.length; i += BATCH) {
    const batch = fresh.slice(i, i + BATCH);
    const { result, body } = await postEvents(
      form.meta_pixel_id,
      token,
      batch.map((r) => r.payload),
    );
    const at = new Date().toISOString();
    if (result.kind === "sent") {
      sent += batch.length;
      await admin
        .from("meta_capi_deliveries")
        .update({
          status: "sent",
          sent_at: at,
          next_attempt_at: null,
          http_status: result.httpStatus,
          fbtrace_id: result.fbtraceId,
          error_code: null,
          error_message: null,
          meta_response: body,
        })
        .in("id", ids(batch));
      await admin
        .from("meta_capi_settings")
        .update({ last_event_at: at, last_error: null })
        .eq("form_id", formId);
      continue;
    }
    if (result.kind === "token") {
      // Everything waiting for this form waits for a new token.
      await tokenExpired(admin, formId, result.message);
      await admin
        .from("meta_capi_deliveries")
        .update({
          status: "held",
          next_attempt_at: null,
          http_status: result.httpStatus,
          error_code: result.code,
          error_message: result.message,
          meta_response: body,
        })
        .eq("form_id", formId)
        .in("status", ["queued", "retrying"]);
      await admin
        .from("meta_capi_deliveries")
        .update({
          status: "held",
          next_attempt_at: null,
          http_status: result.httpStatus,
          error_code: result.code,
          error_message: result.message,
          meta_response: body,
        })
        .in("id", ids(fresh.slice(i)));
      return sent;
    }
    // One update per row: each has its own attempt count.
    for (const row of batch) {
      const attempts = row.attempts + 1;
      const delay = result.kind === "retry" ? nextBackoffDelayMs(attempts) : null;
      await admin
        .from("meta_capi_deliveries")
        .update({
          status: delay === null ? "failed" : "retrying",
          attempts,
          next_attempt_at:
            delay === null ? null : new Date(Date.now() + delay).toISOString(),
          http_status: result.httpStatus,
          error_code: result.code,
          error_message: result.message,
          meta_response: body,
        })
        .eq("id", row.id);
    }
    await admin
      .from("meta_capi_settings")
      .update({ last_error: result.message })
      .eq("form_id", formId);
  }
  return sent;
}

// ---------------------------------------------------------------------------
// An expired token
// ---------------------------------------------------------------------------

async function tokenExpired(admin: Client, formId: string, message: string) {
  await admin
    .from("meta_capi_settings")
    .update({ status: "needs_token", last_error: message.slice(0, 500) })
    .eq("form_id", formId);
  await alertOwner(admin, formId);
}

/** Once a day while a form's token is expired and events are waiting. */
async function remindExpiredTokens(admin: Client) {
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data } = await admin
    .from("meta_capi_settings")
    .select("form_id")
    .eq("status", "needs_token")
    .not("token", "is", null)
    .or(`token_alerted_at.is.null,token_alerted_at.lt.${dayAgo}`)
    .limit(20);
  for (const row of data ?? []) {
    const { count } = await admin
      .from("meta_capi_deliveries")
      .select("id", { count: "exact", head: true })
      .eq("form_id", row.form_id)
      .eq("status", "held");
    if (count) await alertOwner(admin, row.form_id);
  }
}

async function alertOwner(admin: Client, formId: string) {
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  // Claimed first, so two runs send one email.
  const { data: claimed } = await admin
    .from("meta_capi_settings")
    .update({ token_alerted_at: new Date().toISOString() })
    .eq("form_id", formId)
    .or(`token_alerted_at.is.null,token_alerted_at.lt.${new Date(dayAgo).toISOString()}`)
    .select("form_id");
  if (!claimed?.length) return;
  const send = defaultSender();
  if (!send) return;
  const { data: form } = await admin
    .from("forms")
    .select("title, workspaces(owner_id)")
    .eq("id", formId)
    .maybeSingle();
  const ownerId = (form?.workspaces as { owner_id: string } | null)?.owner_id;
  if (!form || !ownerId) return;
  const { data: owner } = await admin
    .from("profiles")
    .select("email")
    .eq("id", ownerId)
    .maybeSingle();
  if (!owner?.email) return;
  const { count } = await admin
    .from("meta_capi_deliveries")
    .select("id", { count: "exact", head: true })
    .eq("form_id", formId)
    .eq("status", "held");
  const link = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/forms/${formId}/integrations?section=analytics`;
  const waiting = count ?? 0;
  const body = `Meta stopped accepting the Conversions API access token for ${form.title}. ${
    waiting === 1 ? "1 event is" : `${waiting} events are`
  } waiting and will be sent once you paste a new token (events older than 7 days can't be sent). Responses are still saved, and the browser pixel still works.`;
  await send({
    to: [owner.email],
    subject: `Meta token expired: ${form.title}`,
    html: renderEmailHtml({
      tag: "Meta token expired",
      tagColor: "#fdecea",
      title: "Your Meta token needs replacing",
      body,
      button: { label: "Replace the token", href: link },
      fine: "You're getting this because you own this form. We'll remind you once a day until it's fixed.",
      sentTo: owner.email,
    }),
    text: `${body}\n\nReplace the token: ${link}`,
    idempotencyKey: `meta-token:${formId}:${new Date().toISOString().slice(0, 10)}`,
  });
}

// ---------------------------------------------------------------------------
// The owner's actions
// ---------------------------------------------------------------------------

/**
 * A new token: encrypted, its hint kept, and anything held while the old
 * one was expired sent again (if Meta will still take it).
 */
export async function saveMetaToken(
  admin: Client,
  formId: string,
  token: string,
): Promise<{ released: string[] }> {
  const { error } = await admin
    .from("meta_capi_settings")
    .update({
      token: encryptJson(token, tokenContext(formId)) as unknown as Json,
      token_hint: tokenHint(token),
      status: "ok",
      last_error: null,
      token_alerted_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("form_id", formId);
  if (error) throw error;
  const cutoff = new Date(Date.now() - META_MAX_EVENT_AGE_MS).toISOString();
  await admin
    .from("meta_capi_deliveries")
    .update({
      status: "failed",
      error_message: "Too old: Meta refuses events older than 7 days.",
    })
    .eq("form_id", formId)
    .eq("status", "held")
    .lt("event_time", cutoff);
  const { data: released } = await admin
    .from("meta_capi_deliveries")
    .update({ status: "queued", next_attempt_at: new Date().toISOString() })
    .eq("form_id", formId)
    .eq("status", "held")
    .gte("event_time", cutoff)
    .select("id");
  return { released: (released ?? []).map((r) => r.id) };
}

export async function removeMetaToken(admin: Client, formId: string) {
  const { error } = await admin
    .from("meta_capi_settings")
    .update({
      token: null,
      token_hint: null,
      status: "needs_token",
      last_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("form_id", formId);
  if (error) throw error;
}

/** A failed event, tried again now. */
export async function retryMetaDelivery(
  admin: Client,
  formId: string,
  deliveryId: string,
): Promise<"sent" | "not_sent" | "not_found"> {
  const { data } = await admin
    .from("meta_capi_deliveries")
    .update({ status: "queued", attempts: 0, next_attempt_at: new Date().toISOString() })
    .eq("id", deliveryId)
    .eq("form_id", formId)
    .eq("status", "failed")
    .not("response_id", "is", null)
    .select("id");
  if (!data?.length) return "not_found";
  const { sent } = await dispatchDueMetaEvents(admin, { deliveryIds: [deliveryId] });
  return sent > 0 ? "sent" : "not_sent";
}

/**
 * One fake Lead with the test code, so it shows in Events Manager → Test
 * events and not in reports. Sent now, and kept in the log as TEST.
 */
export async function sendMetaTestEvent(
  admin: Client,
  formId: string,
  context: { ip: string | null; userAgent: string | null },
): Promise<{ ok: true } | { ok: false; message: string }> {
  const [{ data: settings }, { data: form }] = await Promise.all([
    admin.from("meta_capi_settings").select("*").eq("form_id", formId).maybeSingle(),
    admin.from("forms").select("meta_pixel_id, slug").eq("id", formId).maybeSingle(),
  ]);
  if (!form?.meta_pixel_id) return { ok: false, message: "Add your pixel ID first." };
  if (!settings?.test_event_code) {
    return { ok: false, message: "Paste the test code from Events Manager first." };
  }
  const token = settings ? readToken(settings) : null;
  if (!token) return { ok: false, message: "Save your access token first." };

  const eventTime = new Date();
  const eventId = `test_${randomUUID()}`;
  const payload = {
    event_name: "Lead",
    event_time: Math.floor(eventTime.getTime() / 1000),
    event_id: eventId,
    action_source: "website",
    event_source_url: `${process.env.NEXT_PUBLIC_APP_URL ?? "https://haikuform.com"}/f/${form.slug}`,
    user_data: {
      em: [sha256("test@example.com")],
      ...(context.ip ? { client_ip_address: context.ip } : {}),
      client_user_agent: context.userAgent?.slice(0, 500) || "Haikuform test event",
    },
  };
  const { result, body } = await postEvents(
    form.meta_pixel_id,
    token,
    [payload],
    settings.test_event_code,
  );
  await admin.from("meta_capi_deliveries").insert({
    form_id: formId,
    event_name: "Lead",
    event_id: eventId,
    event_time: eventTime.toISOString(),
    payload: payload as Json,
    status: result.kind === "sent" ? "test" : "failed",
    attempts: 1,
    http_status: result.httpStatus,
    fbtrace_id: result.kind === "sent" ? result.fbtraceId : null,
    error_code: result.kind === "sent" ? null : result.code,
    error_message: result.kind === "sent" ? "Test event" : result.message,
    meta_response: body,
    sent_at: result.kind === "sent" ? eventTime.toISOString() : null,
  });
  if (result.kind === "sent") return { ok: true };
  if (result.kind === "token") {
    await tokenExpired(admin, formId, result.message);
    return { ok: false, message: "Meta says this token is invalid or expired." };
  }
  return { ok: false, message: `Meta said: ${result.message}` };
}
