import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { takeQuota } from "@/domains/billing/quotas";
import { conditionHolds, type ResponseContext } from "@/domains/responses/context";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { cleanAddress, defaultSender, type Send } from "@/domains/notifications/mailer";
import { ownerEmailRecipients } from "@/domains/notifications/owner-queue";
import { workspaceEmailBrand } from "@/domains/notifications/branding";
import { respondentEmails, startApproval } from "@/domains/approvals/engine";
import { createRequest, processSignatureJobs } from "@/domains/signatures/engine";
import {
  DOCUMENTS_BUCKET,
  processDocuments,
  queueManual,
  responseScope,
  signedDocumentUrl,
} from "@/domains/doc-templates/jobs";
import { EMAIL_LINK_SECONDS, shownDocumentError } from "@/domains/doc-templates/settings";
import { decryptJson, encryptJson, type EncryptedPayload } from "@/lib/crypto/encryption";
import { sheetsContext } from "@/domains/sheets/queries";
import {
  needsRefresh,
  refreshAccessToken,
  type OAuthTokens,
} from "@/domains/sheets/oauth";
import {
  appendRowToSheet,
  SheetsApiError,
  updateSheetRow,
} from "@/domains/sheets/append";
import { buildResponseRowForSheet } from "@/domains/sheets/row";
import { contactProperties, type HubspotMapping } from "@/domains/integrations/hubspot";
import {
  loadCredential,
  markCredentialInvalid,
} from "@/domains/integrations/credentials";
import { buildWebhookPayload, serializeWebhookPayload } from "@/domains/webhooks/payload";
import { signatureHeaders, withLegacyNames } from "@/domains/webhooks/signing";
import { outboundUrlProblem, safeFetch } from "@/domains/webhooks/url-safety";
import {
  enqueueJob,
  findConnection,
  dispatchConnectorJobs,
} from "@/domains/connectors/framework";
import { getLink } from "@/domains/connectors/links";
import { appInfo } from "@/domains/connectors/catalog";
import { configOf, STEP_LABELS, TAG_PATTERN, type Step } from "./definition";
import { dateWaitUntil, minutesLabel } from "./schedule";

type Client = SupabaseClient<Database>;

/**
 * The steps of an automation (P3 spec 27), one function each. A step
 * returns what happened; the engine (engine.ts) records it, retries it or
 * moves on. Steps keep ids and links in their outputs, never answer
 * values, and say what they sent as field names and sizes.
 */

export type AutomationDeps = {
  fetch?: typeof fetch;
  /** null: no email provider (tests pass a fake). */
  send?: Send | null;
  now?: Date;
  sheetsApiBase?: string;
  tokenEndpoint?: string;
};

export type StepRecord = {
  id: string;
  kind: string;
  status: "done" | "failed" | "skipped" | "waiting" | "retrying" | "would_send";
  attempts: number;
  started_at: string;
  ended_at: string | null;
  /** What happened, in words ("row 214 updated"). */
  detail: string | null;
  error: string | null;
  /** Field names and sizes, never values. */
  input: string | null;
  output: Record<string, string>;
  /** "Skip and carry on" let the run go past this failure. */
  skipped_failure?: boolean;
};

export type StepContext = {
  admin: Client;
  runId: string;
  depth: number;
  automation: { id: string; name: string; workspace_id: string; form_id: string };
  ctx: ResponseContext;
  records: Map<string, StepRecord>;
  deps: AutomationDeps;
  deliveryId: string;
  /** A test run: emails go to the tester, apps only with callApps. */
  test: { email: string | null; callApps: boolean } | null;
  /** What a test would have sent, by step (kept in memory, not stored). */
  payloads: Map<string, unknown>;
  now: Date;
};

export type StepOutcome =
  | {
      ok: true;
      detail: string;
      output?: Record<string, string>;
      branch?: "yes" | "no";
      wait?: { until: Date; on?: Record<string, string> };
      input?: string;
      /** A test that called nothing: "Would send". */
      would?: boolean;
    }
  | {
      ok: false;
      retry: boolean;
      error: string;
      retryAfterMs?: number;
      input?: string;
      /** The tries so far, when another queue keeps count (apps). */
      attempts?: number;
    };

const fail = (error: string, retry = false, extra: Partial<StepOutcome> = {}) =>
  ({ ok: false, retry, error, ...extra }) as StepOutcome;

const senderOf = (deps: AutomationDeps) =>
  deps.send === undefined ? defaultSender() : deps.send;

// --- tags ------------------------------------------------------------------------

export type TagScope = Map<string, string>;

/** Answers, response and form tags (spec 29's), plus earlier steps' outputs. */
export async function tagScope(s: StepContext): Promise<TagScope> {
  const scope: TagScope = new Map();
  try {
    const { scope: base } = await responseScope(s.admin, s.ctx.id, false);
    for (const [k, v] of Object.entries(base)) scope.set(k, v.text);
  } catch {
    // A response that can't be read fills nothing.
  }
  for (const record of s.records.values()) {
    for (const [k, v] of Object.entries(record.output)) scope.set(`${record.id}.${k}`, v);
  }
  return scope;
}

/** Fills `{{…}}` tags; unknown ones print nothing. */
export function fillTags(text: string, scope: TagScope): string {
  return text.replace(TAG_PATTERN, (_, path: string) => scope.get(path) ?? "");
}

/** "email (24 chars), firstname (5)": names and sizes, for the log. */
export function sizes(fields: Record<string, unknown>): string {
  return Object.entries(fields)
    .map(([k, v], i) => {
      const n = (typeof v === "string" ? v : JSON.stringify(v ?? "")).length;
      return i === 0 ? `${k} (${n} chars)` : `${k} (${n})`;
    })
    .join(", ");
}

/** HTTP status → retry or a plain reason (spec: 400, 401, 403, 404, 422 fail at once). */
function httpOutcome(
  app: string,
  status: number,
  retryAfter: string | null,
): StepOutcome {
  const after = retryAfterMs(retryAfter);
  if (status === 429)
    return fail(`${app} asked us to slow down (429)`, true, { retryAfterMs: after });
  if (status >= 500)
    return fail(`${app} had a problem (${status})`, true, { retryAfterMs: after });
  if (status === 401)
    return fail(`${status}: ${app} sign-in expired. Reconnect ${app}, then retry.`);
  if (status === 403)
    return fail(`${status}: ${app} refused access. Check its permissions, then retry.`);
  if (status === 404)
    return fail(`${status}: ${app} couldn't find what this step points at.`);
  if (status === 400 || status === 422)
    return fail(`${status}: ${app} didn't accept what we sent.`);
  return fail(`${app} answered ${status}`, false);
}

function retryAfterMs(header: string | null): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.min(seconds * 1000, 12 * 3600_000);
  const at = Date.parse(header);
  return Number.isFinite(at)
    ? Math.max(0, Math.min(at - Date.now(), 12 * 3600_000))
    : undefined;
}

async function timed(
  fetcher: typeof fetch,
  url: string,
  init: RequestInit,
  ms = 15_000,
): Promise<Response> {
  return fetcher(url, { ...init, signal: AbortSignal.timeout(ms) });
}

// --- the steps -----------------------------------------------------------------------

export async function runStep(step: Step, s: StepContext): Promise<StepOutcome> {
  switch (step.kind) {
    case "send_email":
      return sendEmail(step, s);
    case "sheets_row":
      return sheetsRow(step, s);
    case "hubspot":
      return hubspot(step, s);
    case "webhook":
      return webhook(step, s);
    case "send_to_app":
      return sendToApp(step, s);
    case "create_document":
      return createDocument(step, s);
    case "start_approval":
      return approval(step, s);
    case "ask_signatures":
      return signatures(step, s);
    case "wait":
      return wait(step, s);
    case "if_else":
      return ifElse(step, s);
  }
}

async function sendEmail(step: Step, s: StepContext): Promise<StepOutcome> {
  const c = configOf(step as Step & { kind: "send_email" });
  const scope = await tagScope(s);
  let to: string[];
  if (s.test) {
    to = s.test.email ? [s.test.email] : [];
  } else if (c.to === "respondent") {
    to = respondentEmails(s.ctx).slice(0, 1);
  } else if (c.to === "members") {
    to =
      (await ownerEmailRecipients(s.admin, s.automation.form_id, { evenWhenOff: true }))
        ?.recipients ?? [];
  } else {
    to = fillTags(c.address, scope)
      .split(/[,;\s]+/)
      .map((a) => cleanAddress(a))
      .filter((a): a is string => Boolean(a))
      .slice(0, 20);
  }
  to = [...new Set(to)];
  if (!to.length) {
    return fail(
      c.to === "respondent" && !s.test
        ? "The response has no email address to send to."
        : "There's no one to send this email to.",
    );
  }
  const subject = fillTags(c.subject, scope).replace(/\s+/g, " ").trim().slice(0, 200);
  const body = fillTags(c.body, scope).slice(0, 20_000);
  const input = `subject (${subject.length}), message (${body.length}), ${to.length} recipient${to.length === 1 ? "" : "s"}`;

  // Documents from earlier steps: attached up to 10 MB, linked beyond.
  const attachments: { filename: string; content: Uint8Array }[] = [];
  const links: string[] = [];
  let total = 0;
  for (const id of c.attach) {
    const docId = s.records.get(id)?.output.document;
    if (!docId) continue;
    const { data: row } = await s.admin
      .from("generated_documents")
      .select("storage_path, file_name, status")
      .eq("id", docId)
      .maybeSingle();
    if (!row?.storage_path || row.status !== "ready") continue;
    const { data: file } = await s.admin.storage
      .from(DOCUMENTS_BUCKET)
      .download(row.storage_path);
    const bytes = file ? new Uint8Array(await file.arrayBuffer()) : null;
    if (bytes && total + bytes.length <= 10 * 1024 * 1024) {
      total += bytes.length;
      attachments.push({ filename: row.file_name, content: bytes });
    } else {
      const url = await signedDocumentUrl(s.admin, row, EMAIL_LINK_SECONDS);
      if (url) links.push(`${row.file_name}: ${url}`);
    }
  }
  const send = senderOf(s.deps);
  if (!send) return fail("Email isn't set up on this server.");
  if (
    !s.test &&
    !(await takeQuota(s.admin, s.automation.workspace_id, "emails", to.length))
  ) {
    return fail("Your plan's emails for this month are used up.", false, { input });
  }
  const { brand, fromName, from } = await workspaceEmailBrand(
    s.admin,
    s.automation.workspace_id,
  );
  const text = [body, ...(links.length ? ["", ...links] : [])].join("\n");
  const result = await send({
    to,
    subject: s.test ? `[Test] ${subject}` : subject,
    html: renderEmailHtml({
      tag: s.ctx.form.title.slice(0, 40) || "Update",
      tagColor: "#e8f0e3",
      title: subject,
      body: text,
      fine: s.test
        ? "A test of an automation: it went only to you."
        : "Sent by an automation on this form.",
      brand,
    }),
    text,
    attachments: attachments.length ? attachments : undefined,
    fromName,
    from,
    idempotencyKey: `automation:${s.deliveryId}`.slice(0, 250),
  });
  if (!result.ok)
    return fail(result.error || "The email provider didn't take the email", true, {
      input,
    });
  return {
    ok: true,
    detail: s.test
      ? "Sent to you (test)"
      : `Sent to ${to.length === 1 ? "1 address" : `${to.length} addresses`}`,
    input,
  };
}

async function sheetsAccess(
  s: StepContext,
): Promise<
  { ok: true; token: string; spreadsheetId: string } | { ok: false; outcome: StepOutcome }
> {
  const { data: conn } = await s.admin
    .from("sheets_connections")
    .select("id, encrypted_tokens, spreadsheet_id, enabled")
    .eq("form_id", s.automation.form_id)
    .maybeSingle();
  if (!conn)
    return { ok: false, outcome: fail("Google Sheets isn't connected to this form.") };
  if (!conn.spreadsheet_id)
    return {
      ok: false,
      outcome: fail("Choose a spreadsheet in Integrations → Google Sheets."),
    };
  let tokens: OAuthTokens;
  try {
    tokens = decryptJson<OAuthTokens>(
      conn.encrypted_tokens as unknown as EncryptedPayload,
      sheetsContext(s.automation.form_id),
    );
  } catch {
    return {
      ok: false,
      outcome: fail(
        "Google Sheets sign-in expired. Reconnect Google Sheets, then retry.",
      ),
    };
  }
  if (needsRefresh(tokens.expiresAt)) {
    try {
      const fresh = await refreshAccessToken(tokens.refreshToken, s.deps.tokenEndpoint);
      tokens = { ...tokens, accessToken: fresh.accessToken, expiresAt: fresh.expiresAt };
      await s.admin
        .from("sheets_connections")
        .update({
          encrypted_tokens: encryptJson(
            tokens,
            sheetsContext(s.automation.form_id),
          ) as unknown as Json,
        })
        .eq("id", conn.id);
    } catch {
      return {
        ok: false,
        outcome: fail(
          "Google Sheets sign-in expired. Reconnect Google Sheets, then retry.",
        ),
      };
    }
  }
  return { ok: true, token: tokens.accessToken, spreadsheetId: conn.spreadsheet_id };
}

function columnLetter(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

async function sheetsRow(step: Step, s: StepContext): Promise<StepOutcome> {
  const c = configOf(step as Step & { kind: "sheets_row" });
  const scope = await tagScope(s);
  const key = fillTags(c.matchValue, scope).trim();
  const row = await buildResponseRowForSheet(
    s.admin,
    s.automation.form_id,
    s.ctx.id,
    s.ctx.answers as never,
    s.ctx.endingId,
  );
  const input = `${row.values.length} columns, ${c.matchColumn} (${key.length})`;
  if (s.test && !s.test.callApps) {
    s.payloads.set(step.id, {
      match: { column: c.matchColumn, value: key },
      row: Object.fromEntries(row.header.map((h, i) => [h, row.values[i] ?? ""])),
    });
    return {
      ok: true,
      would: true,
      detail: `Would find the row where ${c.matchColumn} matches, ${c.addWhenMissing ? "else add one" : "else do nothing"}`,
      input,
    };
  }
  const access = await sheetsAccess(s);
  if (!access.ok) return access.outcome;
  const base = s.deps.sheetsApiBase ?? "https://sheets.googleapis.com";
  const fetcher = s.deps.fetch ?? fetch;
  let values: string[][] = [];
  try {
    const res = await timed(
      fetcher,
      `${base}/v4/spreadsheets/${encodeURIComponent(access.spreadsheetId)}/values/A1:ZZ`,
      { headers: { Authorization: `Bearer ${access.token}` } },
    );
    if (!res.ok)
      return {
        ...httpOutcome("Google Sheets", res.status, res.headers.get("retry-after")),
        input,
      } as StepOutcome;
    values = ((await res.json()) as { values?: string[][] }).values ?? [];
  } catch {
    return fail("Couldn't reach Google Sheets", true, { input });
  }
  try {
    if (values.length) {
      const col = values[0].findIndex(
        (h) => String(h).trim().toLowerCase() === c.matchColumn.trim().toLowerCase(),
      );
      if (col < 0)
        return fail(`The sheet has no "${c.matchColumn}" column.`, false, { input });
      const wanted = key.toLowerCase();
      const at = wanted
        ? values.findIndex(
            (r, i) =>
              i > 0 &&
              String(r[col] ?? "")
                .trim()
                .toLowerCase() === wanted,
          )
        : -1;
      if (at > 0) {
        const n = at + 1;
        const range = `A${n}:${columnLetter(Math.max(0, row.values.length - 1))}${n}`;
        await updateSheetRow(access.token, access.spreadsheetId, range, row.values, base);
        return {
          ok: true,
          detail: `row ${n} updated`,
          output: { row: String(n) },
          input,
        };
      }
    }
    if (!c.addWhenMissing)
      return { ok: true, detail: "No row matched; nothing added", input };
    const range = await appendRowToSheet(
      access.token,
      access.spreadsheetId,
      row.values,
      base,
      row.header,
    );
    const n = /(\d+)(?::[A-Z]+\d+)?$/.exec(range ?? "")?.[1] ?? "";
    return {
      ok: true,
      detail: n ? `row ${n} added` : "row added",
      output: { row: n },
      input,
    };
  } catch (error) {
    if (error instanceof SheetsApiError)
      return {
        ...httpOutcome("Google Sheets", error.status, null),
        input,
      } as StepOutcome;
    return fail("Couldn't reach Google Sheets", true, { input });
  }
}

const hubspotBase = () => process.env.HUBSPOT_API_BASE ?? "https://api.hubapi.com";

async function hubspot(step: Step, s: StepContext): Promise<StepOutcome> {
  const c = configOf(step as Step & { kind: "hubspot" });
  const { data: endpoint } = await s.admin
    .from("webhook_endpoints")
    .select("config")
    .eq("form_id", s.automation.form_id)
    .eq("kind", "hubspot")
    .maybeSingle();
  const mapping = ((endpoint?.config as { mapping?: HubspotMapping } | null)?.mapping ??
    {}) as HubspotMapping;
  const properties = contactProperties(
    s.ctx.schema,
    s.ctx.answers,
    mapping,
    s.ctx.enrichment?.status === "enriched" ? s.ctx.enrichment.company : null,
  );
  const input = Object.keys(properties).length
    ? `Sent: ${sizes(properties)}`
    : "Sent: nothing mapped";
  if (!properties.email)
    return fail("There's no email answer to match the HubSpot contact by.", false, {
      input,
    });
  const scope = await tagScope(s);
  const deal = c.deal
    ? {
        dealname: fillTags(c.deal.name, scope).slice(0, 200),
        pipeline: c.deal.pipeline,
        dealstage: c.deal.stage,
      }
    : null;
  if (s.test && !s.test.callApps) {
    s.payloads.set(step.id, { contact: properties, ...(deal ? { deal } : {}) });
    return {
      ok: true,
      would: true,
      detail: `Would create or update the contact${deal ? " and add a deal" : ""}`,
      input,
    };
  }
  const credential = await loadCredential<{ token: string }>(
    s.admin,
    s.automation.workspace_id,
    "hubspot",
  ).catch(() => null);
  if (!credential?.token)
    return fail(
      "HubSpot isn't connected. Connect it in Integrations, then retry.",
      false,
      { input },
    );
  const fetcher = s.deps.fetch ?? fetch;
  const headers = {
    Authorization: `Bearer ${credential.token}`,
    "Content-Type": "application/json",
  };
  const call = async (url: string, init: RequestInit) => {
    try {
      return await timed(fetcher, url, { ...init, headers });
    } catch {
      return null;
    }
  };
  const authFailed = async (status: number) => {
    if (status === 401)
      await markCredentialInvalid(s.admin, s.automation.workspace_id, "hubspot");
  };
  let res = await call(
    `${hubspotBase()}/crm/v3/objects/contacts/${encodeURIComponent(properties.email)}?idProperty=email`,
    { method: "PATCH", body: JSON.stringify({ properties }) },
  );
  if (res && res.status === 404) {
    res = await call(`${hubspotBase()}/crm/v3/objects/contacts`, {
      method: "POST",
      body: JSON.stringify({ properties }),
    });
  }
  if (!res) return fail("Couldn't reach HubSpot", true, { input });
  if (!res.ok) {
    await authFailed(res.status);
    return {
      ...httpOutcome("HubSpot", res.status, res.headers.get("retry-after")),
      input,
    } as StepOutcome;
  }
  const contactId = String(
    ((await res.json().catch(() => ({}))) as { id?: unknown }).id ?? "",
  );
  const output: Record<string, string> = { contact_id: contactId };
  // A deal made on an earlier try of this step isn't made twice.
  const earlier = s.records.get(step.id)?.output.deal_id;
  if (deal && earlier) output.deal_id = earlier;
  else if (deal) {
    const made = await call(`${hubspotBase()}/crm/v3/objects/deals`, {
      method: "POST",
      body: JSON.stringify({
        properties: deal,
        associations: contactId
          ? [
              {
                to: { id: contactId },
                types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: 3 }],
              },
            ]
          : [],
      }),
    });
    if (!made) return fail("Couldn't reach HubSpot", true, { input });
    if (!made.ok) {
      await authFailed(made.status);
      return {
        ...httpOutcome("HubSpot", made.status, made.headers.get("retry-after")),
        input,
      } as StepOutcome;
    }
    output.deal_id = String(
      ((await made.json().catch(() => ({}))) as { id?: unknown }).id ?? "",
    );
  }
  return {
    ok: true,
    detail: `Contact ${contactId ? `${contactId} ` : ""}created or updated${output.deal_id ? `, deal ${output.deal_id} added` : ""}`,
    output,
    input,
  };
}

async function webhook(step: Step, s: StepContext): Promise<StepOutcome> {
  const c = configOf(step as Step & { kind: "webhook" });
  const { data: endpoint } = c.endpointId
    ? await s.admin
        .from("webhook_endpoints")
        .select("url, signing_secret, kind")
        .eq("id", c.endpointId)
        .eq("form_id", s.automation.form_id)
        .maybeSingle()
    : { data: null };
  if (!endpoint || endpoint.kind !== "webhook")
    return fail("The webhook this step sends to was removed.");
  const payload = {
    ...buildWebhookPayload({
      eventId: s.deliveryId,
      formId: s.automation.form_id,
      responseId: s.ctx.id,
      submittedAt: s.ctx.completedAt ?? s.now.toISOString(),
      endingId: s.ctx.endingId,
      answers: s.ctx.answers as never,
      variables: s.ctx.variables,
      hidden: s.ctx.hidden,
      test: Boolean(s.test) || s.ctx.isTest,
    }),
    automation: { id: s.automation.id, name: s.automation.name, step: step.id },
  };
  const body = serializeWebhookPayload(payload as never);
  const input = `JSON (${body.length} bytes), ${Object.keys(s.ctx.answers).length} answers`;
  if (s.test && !s.test.callApps) {
    s.payloads.set(step.id, payload);
    return { ok: true, would: true, detail: "Would POST the response, signed", input };
  }
  const problem = outboundUrlProblem(endpoint.url);
  if (problem)
    return fail(`The webhook address can't be used: ${problem}`, false, { input });
  try {
    const res = await safeFetch(endpoint.url, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(10_000),
      headers: {
        "Content-Type": "application/json",
        ...signatureHeaders(endpoint.signing_secret, body),
        ...withLegacyNames({
          "X-Haikuform-Event": "automation.step",
          "X-Haikuform-Delivery": s.deliveryId,
        }),
      },
    });
    if (!res.ok)
      return {
        ...httpOutcome("The webhook", res.status, res.headers.get("retry-after")),
        input,
      } as StepOutcome;
    return { ok: true, detail: `Delivered (${res.status})`, output: {}, input };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/disallowed|private|blocked/i.test(message))
      return fail("The webhook address points at a private network.", false, { input });
    return fail("Couldn't reach the webhook", true, { input });
  }
}

async function sendToApp(step: Step, s: StepContext): Promise<StepOutcome> {
  const c = configOf(step as Step & { kind: "send_to_app" });
  const link = c.linkId ? await getLink(s.admin, c.linkId) : null;
  if (!link || link.formId !== s.automation.form_id)
    return fail("The app this step sends to was removed from the form.");
  const app = appInfo(link.provider)?.label ?? link.provider;
  if (s.test && !s.test.callApps) {
    s.payloads.set(step.id, { app, link: link.id, response: s.ctx.id });
    return { ok: true, would: true, detail: `Would send the response to ${app}` };
  }
  const key = `automation:${s.deliveryId}`;
  const connection = await findConnection(
    s.admin,
    s.automation.workspace_id,
    link.provider,
  );
  // The connector queue (P2 spec 1) makes the call: its limits per minute
  // and retries apply. The same key never queues twice.
  await enqueueJob(s.admin, {
    connectionId: connection && connection.status !== "revoked" ? connection.id : null,
    workspaceId: s.automation.workspace_id,
    provider: link.provider,
    action: "sync_response",
    idempotencyKey: key,
    responseId: s.ctx.id,
    linkId: link.id,
    event: "response.created",
    payload: { linkId: link.id, automation: true },
  });
  await dispatchConnectorJobs(s.admin, {
    fetch: s.deps.fetch,
    responseId: s.ctx.id,
  }).catch(() => undefined);
  const { data: job } = await s.admin
    .from("connector_jobs")
    .select(
      "status, attempt_count, last_error, next_attempt_at, request_summary, held_reason",
    )
    .eq("idempotency_key", key)
    .maybeSingle();
  const input = job?.request_summary
    ? `Sent: ${String(job.request_summary).slice(0, 300)}`
    : undefined;
  if (!job) return fail(`Couldn't queue the call to ${app}`, true);
  switch (job.status) {
    case "succeeded":
      return { ok: true, detail: `Sent to ${app}`, input };
    case "skipped":
      return {
        ok: true,
        detail: job.last_error ? `Skipped: ${job.last_error}` : `Skipped by ${app}`,
        input,
      };
    case "held":
      return fail(
        job.held_reason === "paused"
          ? `The ${app} link is paused. Resume it in Integrations → Apps, then retry.`
          : `${app} sign-in expired. Reconnect ${app}, then retry.`,
        false,
        { input },
      );
    case "pending":
    case "failed": {
      const due = job.next_attempt_at
        ? new Date(job.next_attempt_at).getTime() - Date.now()
        : 60_000;
      return fail(job.last_error || `Waiting for ${app}`, true, {
        retryAfterMs: Math.max(30_000, due),
        attempts: job.attempt_count,
        input,
      });
    }
    default:
      return fail(job.last_error || `${app} didn't take it`, false, {
        input,
        attempts: job.attempt_count,
      });
  }
}

async function createDocument(step: Step, s: StepContext): Promise<StepOutcome> {
  const c = configOf(step as Step & { kind: "create_document" });
  if (!c.templateId) return fail("Choose a template for this step.");
  if (s.test && !s.test.callApps) {
    return {
      ok: true,
      would: true,
      detail: "Would create the document",
      output: { document: "", document_link: "" },
    };
  }
  // A try that already queued documents waits for those, not new ones.
  const pending = s.records.get(step.id)?.output.pending;
  let ids = pending ? pending.split(",").filter(Boolean) : [];
  if (!ids.length) {
    const rows = await queueManual(s.admin, {
      responseId: s.ctx.id,
      templateId: c.templateId,
    });
    if (!rows.length)
      return fail("The template was deleted, or the response can't have documents.");
    ids = rows.map((r) => r.id);
    await s.admin
      .from("generated_documents")
      .update({ automation_run_id: s.runId })
      .in("id", ids);
    const record = s.records.get(step.id);
    if (record) record.output = { ...record.output, pending: ids.join(",") };
  }
  for (const id of ids)
    await processDocuments(s.admin, { documentId: id }).catch(() => 0);
  const { data: rows } = await s.admin
    .from("generated_documents")
    .select("id, status, storage_path, file_name, format, error")
    .in("id", ids);
  const ready = (rows ?? []).filter((r) => r.status === "ready");
  if (!ready.length) {
    const row = rows?.[0];
    if (row?.status === "over_limit")
      return fail("Your plan's documents for this month are used up.");
    if (row?.status === "failed")
      return fail(
        row.error ? shownDocumentError(row.error) : "The document couldn't be made.",
      );
    return fail("The document is still being made", true, { retryAfterMs: 60_000 });
  }
  const doc = ready.find((r) => r.format === "pdf") ?? ready[0];
  const link = (await signedDocumentUrl(s.admin, doc, EMAIL_LINK_SECONDS)) ?? "";
  return {
    ok: true,
    detail: `${doc.file_name} made`,
    output: { document: doc.id, document_link: link },
  };
}

async function approval(step: Step, s: StepContext): Promise<StepOutcome> {
  const c = configOf(step as Step & { kind: "start_approval" });
  if (s.test && !s.test.callApps) {
    return {
      ok: true,
      would: true,
      detail: c.wait
        ? "Would start the approval and wait for the decision"
        : "Would start the approval",
      output: { status: "approved" },
    };
  }
  const read = async () =>
    (
      await s.admin
        .from("responses")
        .select("approval_status")
        .eq("id", s.ctx.id)
        .maybeSingle()
    ).data?.approval_status ?? "none";
  let status = await read();
  if (status === "none") {
    await startApproval(s.admin, s.ctx.id, { automation: true });
    status = await read();
  }
  if (status === "none") {
    return fail(
      "Approvals aren't on for this form, or this response doesn't match the flow's start condition.",
    );
  }
  if (status === "approved" || status === "rejected") {
    return { ok: true, detail: `Already ${status}`, output: { status } };
  }
  if (!c.wait || s.test)
    return { ok: true, detail: "Approval started", output: { status } };
  return {
    ok: true,
    detail: "Waiting for the decision",
    output: { status },
    wait: { until: new Date(s.now.getTime() + 6 * 3600_000), on: { approval: s.ctx.id } },
  };
}

async function signatures(step: Step, s: StepContext): Promise<StepOutcome> {
  const c = configOf(step as Step & { kind: "ask_signatures" });
  if (s.test && !s.test.callApps) {
    return {
      ok: true,
      would: true,
      detail: "Would send the document for signing",
      output: { status: "completed" },
    };
  }
  // One request per run: a retry finds the one it made.
  const { data: existing } = await s.admin
    .from("signature_requests")
    .select("id, status")
    .eq("automation_run_id", s.runId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  let requestId = existing?.id ?? null;
  if (!requestId) {
    const made = await createRequest(s.admin, {
      formId: s.automation.form_id,
      responseId: s.ctx.id,
      madeBy: "automation",
      automationRunId: s.runId,
    });
    if (!made.ok) return fail(made.message, made.status >= 500);
    requestId = made.requestId;
    await processSignatureJobs(s.admin, {}, { requestId }).catch(() => undefined);
  }
  const { data: request } = await s.admin
    .from("signature_requests")
    .select("status")
    .eq("id", requestId)
    .maybeSingle();
  const status = request?.status ?? "preparing";
  if (status === "failed") return fail("The document for signing couldn't be prepared.");
  if (
    !c.wait ||
    s.test ||
    ["completed", "declined", "expired", "voided"].includes(status)
  ) {
    return {
      ok: true,
      detail: c.wait ? `Signing ${status}` : "Sent for signing",
      output: { status, request: requestId },
    };
  }
  return {
    ok: true,
    detail: "Waiting until everyone signs",
    output: { status, request: requestId },
    wait: {
      until: new Date(s.now.getTime() + 6 * 3600_000),
      on: { signature_request_id: requestId },
    },
  };
}

async function wait(step: Step, s: StepContext): Promise<StepOutcome> {
  const c = configOf(step as Step & { kind: "wait" });
  if (s.test) return { ok: true, would: true, detail: "Skipped in a test" };
  if (c.mode === "delay") {
    return {
      ok: true,
      detail: `Waiting ${minutesLabel(c.minutes)}`,
      wait: { until: new Date(s.now.getTime() + c.minutes * 60_000) },
    };
  }
  const until = dateWaitUntil(
    s.ctx.answers[c.questionId],
    c.offsetMinutes,
    c.at,
    s.ctx.schema.meta.timezone ?? "Asia/Kolkata",
  );
  if (!until) return { ok: true, detail: "No date was answered, so it didn't wait" };
  if (until.getTime() <= s.now.getTime())
    return { ok: true, detail: "The date has passed, so it didn't wait" };
  return {
    ok: true,
    detail: `Waiting until ${until.toISOString().slice(0, 16).replace("T", " ")} UTC`,
    wait: { until },
  };
}

async function ifElse(step: Step, s: StepContext): Promise<StepOutcome> {
  const c = configOf(step as Step & { kind: "if_else" });
  let holds = false;
  const when = c.when;
  if (when.kind === "answers") holds = conditionHolds(s.ctx, when.condition);
  else if (when.kind === "approval") {
    const fromStep = [...s.records.values()]
      .reverse()
      .find((r) => r.kind === "start_approval")?.output.status;
    const { data } = await s.admin
      .from("responses")
      .select("approval_status")
      .eq("id", s.ctx.id)
      .maybeSingle();
    holds = (fromStep && s.test ? fromStep : data?.approval_status) === when.status;
  } else if (when.kind === "signing") {
    const fromStep = [...s.records.values()]
      .reverse()
      .find((r) => r.kind === "ask_signatures")?.output;
    let status = fromStep?.status ?? null;
    if (!s.test) {
      const query = s.admin
        .from("signature_requests")
        .select("status")
        .order("created_at", { ascending: false })
        .limit(1);
      const { data } = fromStep?.request
        ? await query.eq("id", fromStep.request).maybeSingle()
        : await query.eq("response_id", s.ctx.id).maybeSingle();
      status = data?.status ?? status;
    }
    holds = status === when.status;
  } else {
    const record = s.records.get(when.stepId);
    const outcome = record?.status === "failed" ? "failed" : record ? "done" : null;
    holds = outcome === when.outcome;
  }
  return {
    ok: true,
    branch: holds ? "yes" : "no",
    detail: holds ? "Took the Yes path" : "Took the No path",
  };
}

/** A label for a step in emails and the log: "3. HubSpot". */
export function stepTitle(step: Pick<Step, "kind">, number: number | undefined): string {
  return number ? `${number}. ${STEP_LABELS[step.kind]}` : STEP_LABELS[step.kind];
}
