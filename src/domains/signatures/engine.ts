import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { takeQuota } from "@/domains/billing/quotas";
import { loadResponseContext, type ResponseContext } from "@/domains/responses/context";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { cleanAddress, defaultSender, type Send } from "@/domains/notifications/mailer";
import { ownerEmailRecipients } from "@/domains/notifications/owner-queue";
import { workspaceEmailBrand } from "@/domains/notifications/branding";
import { appBaseUrlFor } from "@/domains/white-label/app-host";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { documentContent } from "@/domains/documents/issue";
import { renderDocumentPdf } from "@/domains/documents/pdf";
import { parseDocumentSettings } from "@/domains/documents/settings";
import { deliverQueuedNow, enqueueSignatureUpdated } from "@/domains/webhooks/queries";
import {
  ATTACH_LIMIT,
  clampPage,
  checkValues,
  CODE_MINUTES,
  CODE_TRIES,
  LINK_DAYS,
  MAX_PAGES,
  MIN_DECLINE,
  ordered,
  parseRequestSettings,
  parseSetup,
  quotaMessage,
  requestSettings,
  respondentSignsOnEnding,
  SOURCE_LABEL,
  STATUS_LABEL,
  type FieldKind,
  type RequestSettings,
  type SigningSetup,
} from "./setup";
import {
  deviceOf,
  markSignBoxes,
  markWordSignBoxes,
  sha256Hex,
  stampDocument,
  takeTagFields,
  type PlacedField,
} from "./pdf";
import { sealPdf } from "./seal";
import { hashCode, hashToken, looksLikeToken, newCode, signerToken } from "./tokens";

/**
 * E-signature workflows (P3 spec 28): starting a request, preparing its
 * document, signing in order, sealing, and the job that sends reminders
 * and expires requests. The database functions (migration 148) make
 * each signing change under a lock on the request and keep the audit
 * trail chained; this module builds the PDFs and sends the emails.
 */

type Client = SupabaseClient<Database>;
type RequestRow = Database["public"]["Tables"]["signature_requests"]["Row"];
type SignerRow = Database["public"]["Tables"]["signers"]["Row"];

export const SIGN_PATH = "/s/";
export const BUCKET = "signatures";

/** How emails go; tests pass their own. */
export type SignDeps = { send?: Send | null; now?: Date };
const senderOf = (deps: SignDeps) =>
  deps.send === undefined ? defaultSender() : deps.send;

const RETRY_MINUTES = [1, 5, 30];
const SEAL_DEADLINE_MS = 60_000;

export type Result<T = object> =
  ({ ok: true } & T) | { ok: false; status: number; message: string };
const fail = (status: number, message: string) => ({
  ok: false as const,
  status,
  message,
});

// ---------------------------------------------------------------------
// Loading.
// ---------------------------------------------------------------------

export async function formSetup(
  admin: Client,
  formId: string,
): Promise<{ setup: SigningSetup; workspaceId: string; title: string } | null> {
  const { data } = await admin
    .from("forms")
    .select("workspace_id, title, signing_setup")
    .eq("id", formId)
    .maybeSingle();
  if (!data) return null;
  return {
    setup: parseSetup(data.signing_setup),
    workspaceId: data.workspace_id,
    title: data.title,
  };
}

export async function signUrl(
  admin: Client,
  workspaceId: string,
  signer: Pick<SignerRow, "id" | "token_version">,
) {
  return `${await appBaseUrlFor(admin, workspaceId)}${SIGN_PATH}${signerToken(signer.id, signer.token_version)}`;
}

function answerText(
  ctx: ResponseContext,
  questionId: string,
  part: "name" | "email",
): string {
  const v = ctx.answers[questionId];
  const q = ctx.schema.questions.find((x) => x.id === questionId);
  if (q?.type === "contact_info" && v && typeof v === "object") {
    const c = v as Record<string, unknown>;
    if (part === "email") return cleanAddress(c.email) ?? "";
    const name =
      typeof c.name === "string"
        ? c.name
        : [c.firstName, c.lastName].filter((x) => typeof x === "string").join(" ");
    return name.trim().slice(0, 120);
  }
  if (part === "email") return cleanAddress(v) ?? "";
  return typeof v === "string" ? v.trim().slice(0, 120) : "";
}

type Resolved = {
  slot: number;
  position: number;
  name: string;
  email: string;
  label: string;
  isRespondent: boolean;
  onEnding: boolean;
};

/** Each signer's name and email for this response, or what's missing. */
export function resolveSigners(
  setup: SigningSetup,
  ctx: ResponseContext | null,
): { ok: true; signers: Resolved[] } | { ok: false; message: string } {
  const out: Resolved[] = [];
  const onEnding = respondentSignsOnEnding(setup);
  const first = ordered(setup.signers)[0];
  for (const s of ordered(setup.signers)) {
    const pick = (
      from: SigningSetup["signers"][number]["name"],
      part: "name" | "email",
    ) =>
      from.kind === "fixed"
        ? part === "email"
          ? (cleanAddress(from.value) ?? "")
          : from.value.trim()
        : ctx
          ? answerText(ctx, from.questionId, part)
          : "";
    const email = pick(s.email, "email");
    const name = pick(s.name, "name") || email.split("@")[0] || "";
    if (!email) {
      return {
        ok: false,
        message: `Signer ${s.slot} has no email in this response.`,
      };
    }
    out.push({
      slot: s.slot,
      position: s.position,
      name: name.slice(0, 120) || "Signer",
      email,
      label: s.label,
      isRespondent: s.respondent,
      onEnding: onEnding && s === first,
    });
  }
  return { ok: true, signers: out };
}

function respondentName(ctx: ResponseContext | null, signers: Resolved[]): string {
  const r = signers.find((s) => s.isRespondent);
  if (r) return r.name;
  return ctx ? "" : "";
}

async function audit(
  admin: Client,
  requestId: string,
  signerId: string | null,
  event: string,
  detail: string,
  ip?: string | null,
  ua?: string | null,
) {
  const { error } = await admin.rpc("signature_audit_add", {
    p_request: requestId,
    p_signer: signerId as string,
    p_event: event,
    p_detail: detail,
    p_ip: (ip ?? null) as string,
    p_ua: (ua ?? null) as string,
  });
  if (error) throw new Error(`audit: ${error.message}`);
}

// ---------------------------------------------------------------------
// Starting a request.
// ---------------------------------------------------------------------

/**
 * Starts a request for a response: checks the plan, the month's count
 * and the signers, then saves the request (document still to prepare).
 * `signUrl` is the respondent's link when they sign on the ending page;
 * `alone` when nobody else signs.
 */
export async function createRequest(
  admin: Client,
  input: {
    formId: string;
    responseId: string | null;
    madeBy: "trigger" | "automation" | "manual" | "edit";
    createdBy?: string | null;
    automationRunId?: string | null;
  },
  deps: SignDeps = {},
): Promise<Result<{ requestId: string; signUrl: string | null; alone: boolean }>> {
  const form = await formSetup(admin, input.formId);
  if (!form) return fail(404, "That form is gone.");
  const { setup, workspaceId } = form;
  const { entitlements } = await getWorkspacePlan(admin, workspaceId);
  if (!entitlements.signatures)
    return fail(403, "E-signature workflows are on Pro and up.");
  if (
    input.madeBy === "trigger" &&
    !(setup.enabled && setup.startWhen === "every_response")
  ) {
    return fail(409, "Signing doesn't start on new responses for this form.");
  }
  if (setup.signers.length === 0) return fail(409, "Set up signing first.");
  const limit = entitlements.signers_per_request as number | null;
  if (limit !== null && setup.signers.length > limit) {
    return fail(409, `This plan allows ${limit} signers.`);
  }
  const ctx = input.responseId
    ? await loadResponseContext(admin, input.responseId)
    : null;
  if (input.responseId && (!ctx || ctx.status !== "completed")) {
    return fail(404, "That response isn't complete.");
  }
  const resolved = resolveSigners(setup, ctx);
  if (!resolved.ok) {
    if (input.madeBy === "trigger" && input.responseId) {
      await noteFailure(admin, input.formId, input.responseId, resolved.message);
    }
    return fail(409, resolved.message);
  }
  const isTest = Boolean(ctx?.isTest);
  if (!isTest && !(await takeQuota(admin, workspaceId, "signing_requests"))) {
    const max = (entitlements.signing_requests_per_month as number | null) ?? 0;
    return fail(429, quotaMessage(max));
  }
  const now = deps.now ?? new Date();
  const docName =
    setup.title.trim() || (setup.source.name ?? "") || form.title || "Document";
  const who = respondentName(ctx, resolved.signers);
  const requestId = randomUUID();
  const settings = requestSettings(setup);
  const { error } = await admin.from("signature_requests").insert({
    id: requestId,
    workspace_id: workspaceId,
    form_id: input.formId,
    response_id: input.responseId,
    title: (who ? `${docName}, ${who}` : docName).slice(0, 200),
    source_kind: setup.source.kind,
    source_ref: setup.source.ref,
    fields: setup.fields as unknown as Json,
    settings: settings as unknown as Json,
    status: "preparing",
    made_by: input.madeBy,
    created_by: input.createdBy ?? null,
    automation_run_id: input.automationRunId ?? null,
    expires_at: new Date(now.getTime() + setup.expiryDays * 86_400_000).toISOString(),
    is_test: isTest,
  });
  if (error) {
    if (error.code === "23505")
      return fail(409, "This response already has a signing request.");
    throw error;
  }
  const rows = resolved.signers.map((s) => {
    const id = randomUUID();
    return {
      id,
      workspace_id: workspaceId,
      request_id: requestId,
      position: s.position,
      slot: s.slot,
      name: s.name,
      email: s.email,
      label: s.label || null,
      is_respondent: s.isRespondent,
      on_ending: s.onEnding,
      token_version: 1,
      token_hash: hashToken(signerToken(id, 1)),
    };
  });
  const { error: signersError } = await admin.from("signers").insert(rows);
  if (signersError) {
    await admin.from("signature_requests").delete().eq("id", requestId);
    throw signersError;
  }
  const how =
    input.madeBy === "manual"
      ? "Sent for signing by hand"
      : input.madeBy === "edit"
        ? "Started again after the answers changed"
        : input.madeBy === "automation"
          ? "Started by an automation"
          : "Started by a new response";
  await audit(
    admin,
    requestId,
    null,
    "created",
    `${how}, from ${SOURCE_LABEL[setup.source.kind].replace(/^\w/, (c) => c.toLowerCase())}`,
  );
  const ending = rows.find((r) => r.on_ending);
  return {
    ok: true,
    requestId,
    signUrl: ending ? await signUrl(admin, workspaceId, ending) : null,
    alone: rows.length === 1,
  };
}

/** A request that couldn't start after a response: the owners hear. */
async function noteFailure(
  admin: Client,
  formId: string,
  responseId: string,
  message: string,
) {
  console.error(
    JSON.stringify({
      event: "signature_request_not_started",
      formId,
      responseId,
      message,
    }),
  );
}

/** After a response (submit effects): starts its request when the form
 * asks for one on every new response. Never throws. */
export async function startForResponse(
  admin: Client,
  responseId: string,
  deps: SignDeps = {},
): Promise<{ requestId: string; signUrl: string | null; alone: boolean } | null> {
  try {
    const { data: response } = await admin
      .from("responses")
      .select("form_id")
      .eq("id", responseId)
      .maybeSingle();
    if (!response) return null;
    const form = await formSetup(admin, response.form_id);
    if (!form?.setup.enabled || form.setup.startWhen !== "every_response") return null;
    const { data: existing } = await admin
      .from("signature_requests")
      .select("id")
      .eq("response_id", responseId)
      .eq("made_by", "trigger")
      .maybeSingle();
    if (existing) {
      const { data: signers } = await admin
        .from("signers")
        .select("id, token_version, status, on_ending")
        .eq("request_id", existing.id);
      const ending = signers?.find((s) => s.on_ending);
      return {
        requestId: existing.id,
        signUrl:
          ending && ending.status !== "signed"
            ? await signUrl(admin, form.workspaceId, ending)
            : null,
        alone: signers?.length === 1,
      };
    }
    const made = await createRequest(
      admin,
      { formId: response.form_id, responseId, madeBy: "trigger" },
      deps,
    );
    return made.ok
      ? { requestId: made.requestId, signUrl: made.signUrl, alone: made.alone }
      : null;
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "signature_start_failed",
        responseId,
        error: String(error),
      }),
    );
    return null;
  }
}

// ---------------------------------------------------------------------
// The job: preparing documents and sealing.
// ---------------------------------------------------------------------

async function claim(admin: Client, requestId?: string): Promise<RequestRow[]> {
  const now = new Date().toISOString();
  let q = admin
    .from("signature_requests")
    .select("id")
    .in("status", ["preparing", "sealing"])
    .lte("next_attempt_at", now)
    .or(`locked_until.is.null,locked_until.lt.${now}`)
    .order("next_attempt_at")
    .limit(5);
  if (requestId) q = q.eq("id", requestId);
  const { data } = await q;
  const out: RequestRow[] = [];
  for (const { id } of data ?? []) {
    const { data: row } = await admin
      .from("signature_requests")
      .update({ locked_until: new Date(Date.now() + 120_000).toISOString() })
      .eq("id", id)
      .in("status", ["preparing", "sealing"])
      .or(`locked_until.is.null,locked_until.lt.${now}`)
      .select("*")
      .maybeSingle();
    if (row) out.push(row);
  }
  return out;
}

/** Prepares and seals what's due (the cron, and right after a change). */
export async function processSignatureJobs(
  admin: Client,
  deps: SignDeps = {},
  options: { requestId?: string } = {},
): Promise<{ prepared: number; sealed: number; failed: number }> {
  const counts = { prepared: 0, sealed: 0, failed: 0 };
  for (const row of await claim(admin, options.requestId)) {
    try {
      if (row.status === "preparing") {
        await prepare(admin, row, deps);
        counts.prepared += 1;
      } else {
        await withDeadline(seal(admin, row, deps), SEAL_DEADLINE_MS);
        counts.sealed += 1;
      }
    } catch (error) {
      counts.failed += 1;
      const attempts = row.attempts + 1;
      const message =
        error instanceof Error ? error.message.slice(0, 300) : "Something went wrong.";
      const final =
        attempts > RETRY_MINUTES.length || (error as { final?: boolean }).final;
      await admin
        .from("signature_requests")
        .update({
          attempts,
          locked_until: null,
          error: message,
          ...(final && row.status === "preparing"
            ? { status: "failed" }
            : {
                next_attempt_at: new Date(
                  Date.now() +
                    RETRY_MINUTES[Math.min(attempts - 1, RETRY_MINUTES.length - 1)] *
                      60_000,
                ).toISOString(),
              }),
        })
        .eq("id", row.id);
      console.error(
        JSON.stringify({
          event: "signature_job_failed",
          requestId: row.id,
          error: message,
        }),
      );
    }
  }
  return counts;
}

class FinalError extends Error {
  final = true;
}

async function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Sealing took longer than 60 seconds.")),
          ms,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** The document to sign, as PDF bytes, and fields its tags placed. */
export async function buildSource(
  admin: Client,
  input: {
    formId: string;
    kind: SigningSetup["source"]["kind"];
    ref: string | null;
    responseId: string | null;
  },
): Promise<{ bytes: Uint8Array; tagFields: PlacedField[] }> {
  if (input.kind === "upload") {
    if (!input.ref) throw new FinalError("Upload the PDF to sign.");
    const { data } = await admin.storage.from(BUCKET).download(input.ref);
    if (!data) throw new FinalError("The uploaded PDF is missing. Upload it again.");
    return { bytes: new Uint8Array(await data.arrayBuffer()), tagFields: [] };
  }
  const jobs = await import("@/domains/doc-templates/jobs");
  if (input.kind === "pdf_template") {
    const { data: tpl } = await admin
      .from("pdf_templates")
      .select("source_path, fields, links, settings")
      .eq("id", input.ref ?? "")
      .eq("form_id", input.formId)
      .maybeSingle();
    if (!tpl) throw new FinalError("The fillable PDF was deleted.");
    if (!input.responseId) {
      const { data } = await admin.storage
        .from(jobs.TEMPLATES_BUCKET)
        .download(tpl.source_path);
      if (!data) throw new FinalError("The fillable PDF's file is missing.");
      return { bytes: new Uint8Array(await data.arrayBuffer()), tagFields: [] };
    }
    const values = await jobs.pdfValuesForResponse(admin, input.responseId);
    const scope = await jobs.scopeForResponse(admin, input.responseId, false);
    const made = await jobs.fillPdfTemplate(admin, tpl, values, scope);
    return { bytes: made.bytes, tagFields: [] };
  }
  if (input.kind === "generated_document") {
    const { data: tpl } = await admin
      .from("document_templates")
      .select("kind, html, docx_path, page, settings")
      .eq("id", input.ref ?? "")
      .eq("form_id", input.formId)
      .maybeSingle();
    if (!tpl) throw new FinalError("The document template was deleted.");
    let scope;
    if (input.responseId) {
      scope = await jobs.scopeForResponse(admin, input.responseId, tpl.kind === "html");
    } else {
      const [{ sampleScope }, { tagCatalog }, { savedKeysOf }, { data: draft }] =
        await Promise.all([
          import("@/domains/doc-templates/values"),
          import("@/domains/doc-templates/keys"),
          import("@/domains/doc-templates/manage"),
          admin
            .from("form_versions")
            .select("schema")
            .eq("form_id", input.formId)
            .eq("status", "draft")
            .maybeSingle(),
        ]);
      const keys = await savedKeysOf(admin, input.formId);
      scope = sampleScope(
        tagCatalog((draft?.schema ?? { questions: [] }) as never, keys),
      );
    }
    const made = await jobs.fillTemplate(admin, tpl, scope, "pdf", {
      markSignBoxes,
      markWordBoxes: markWordSignBoxes,
    });
    const tagged = await takeTagFields(made.bytes);
    return { bytes: tagged.bytes, tagFields: tagged.fields };
  }
  // The response as a PDF: the response summary document.
  if (!input.responseId) throw new FinalError("The response is no longer there.");
  const ctx = await loadResponseContext(admin, input.responseId);
  if (!ctx) throw new FinalError("The response is no longer there.");
  const { data: number } = await admin.rpc("response_number", {
    p_response_id: input.responseId,
  });
  const content = await documentContent(
    admin,
    ctx,
    { kind: "summary", settings: parseDocumentSettings({}) },
    {
      number: typeof number === "number" ? number : 0,
      issuedAt: ctx.completedAt ?? new Date().toISOString(),
    },
  );
  return { bytes: await renderDocumentPdf(content), tagFields: [] };
}

async function prepare(admin: Client, row: RequestRow, deps: SignDeps) {
  const source = await buildSource(admin, {
    formId: row.form_id,
    kind: row.source_kind as SigningSetup["source"]["kind"],
    ref: row.source_ref,
    responseId: row.response_id,
  });
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.load(source.bytes, { updateMetadata: false }).catch(
    () => {
      throw new FinalError("The document isn't a PDF that can be signed.");
    },
  );
  const pages = doc.getPageCount();
  if (pages > MAX_PAGES)
    throw new FinalError(`The document has more than ${MAX_PAGES} pages.`);
  const dragged = (Array.isArray(row.fields)
    ? row.fields
    : []) as unknown as PlacedField[];
  const fields = [...dragged, ...source.tagFields].map((f) => ({
    ...f,
    page: clampPage(f.page, pages),
  }));
  const path = `${row.workspace_id}/${row.id}/original.pdf`;
  const { error: uploadError } = await admin.storage
    .from(BUCKET)
    .upload(path, source.bytes, { contentType: "application/pdf", upsert: true });
  if (uploadError) throw new Error(`upload: ${uploadError.message}`);
  await admin
    .from("signature_requests")
    .update({
      original_path: path,
      original_sha256: sha256Hex(source.bytes),
      page_count: pages,
      fields: fields as unknown as Json,
    })
    .eq("id", row.id);
  const { data: first, error } = await admin.rpc("signature_start", {
    p_request: row.id,
  });
  if (error) throw new Error(`start: ${error.message}`);
  await emailSigners(admin, row.id, (first ?? []) as string[], "invite", deps);
  await signatureUpdated(admin, row.id);
}

/** Emails signers their link (not the respondent signing on the ending
 * page), sets their first reminder and records "Sent to …". */
async function emailSigners(
  admin: Client,
  requestId: string,
  signerIds: string[],
  kind: "invite" | "reminder" | "resend",
  deps: SignDeps,
) {
  if (signerIds.length === 0) return;
  const { data: req } = await admin
    .from("signature_requests")
    .select("*")
    .eq("id", requestId)
    .single();
  if (!req) return;
  const { data: signers } = await admin.from("signers").select("*").in("id", signerIds);
  const settings = parseRequestSettings(req.settings);
  const send = senderOf(deps);
  const now = deps.now ?? new Date();
  const { brand, fromName, from } = await workspaceEmailBrand(admin, req.workspace_id);
  const { data: ws } = await admin
    .from("workspaces")
    .select("name")
    .eq("id", req.workspace_id)
    .maybeSingle();
  const workspaceName = ws?.name || "Someone";
  for (const s of signers ?? []) {
    if (
      kind === "invite" &&
      s.on_ending &&
      s.reminders_sent === 0 &&
      !s.last_message_id
    ) {
      // Signs on the ending page; a reminder email follows if they don't.
      await admin
        .from("signers")
        .update({ next_reminder_at: nextReminder(now, settings) })
        .eq("id", s.id);
      await audit(
        admin,
        requestId,
        s.id,
        "sent",
        `Ready for ${s.name} on the ending page`,
      );
      continue;
    }
    const url = await signUrl(admin, req.workspace_id, s);
    const subject =
      kind === "reminder"
        ? `Reminder: ${workspaceName} asked you to sign ${req.title}`
        : `${workspaceName} asked you to sign ${req.title}`;
    const expires = new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(req.expires_at));
    let messageId: string | null = null;
    if (send) {
      await takeQuota(admin, req.workspace_id, "emails", 1, { countOnly: true });
      const sent = await send({
        to: [s.email],
        subject,
        html: renderEmailHtml({
          tag: "Signature",
          tagColor: "#fde9e2",
          title: subject,
          body: `Hi ${s.name}, please review and sign the document. The link works until ${expires}.`,
          button: { label: "Review and sign", href: url },
          fine: "Opening this link signs nothing: you review the document first and sign on the page.",
          brand,
        }),
        text: [
          subject,
          "",
          `Hi ${s.name}, please review and sign the document. The link works until ${expires}.`,
          "",
          `Review and sign: ${url}`,
        ].join("\n"),
        fromName,
        from,
        // A resend goes once per ten minutes, so a double click sends one.
        idempotencyKey:
          kind === "resend"
            ? `sign-resend:${s.id}:${s.token_version}:${Math.floor(now.getTime() / 600_000)}`
            : `sign-${kind}:${s.id}:${s.token_version}:${s.reminders_sent}`,
      });
      if (sent.ok) messageId = sent.id ?? null;
    }
    const remindersSent = kind === "reminder" ? s.reminders_sent + 1 : s.reminders_sent;
    await admin
      .from("signers")
      .update({
        last_message_id: messageId,
        reminders_sent: remindersSent,
        next_reminder_at:
          remindersSent < settings.reminderMax ? nextReminder(now, settings) : null,
      })
      .eq("id", s.id);
    await audit(
      admin,
      requestId,
      s.id,
      kind === "reminder" ? "reminded" : kind === "resend" ? "resent" : "sent",
      kind === "reminder"
        ? `Reminder sent to ${s.name}`
        : kind === "resend"
          ? `Email sent again to ${s.name}`
          : `Sent to ${s.name}`,
    );
  }
}

function nextReminder(now: Date, settings: RequestSettings): string | null {
  if (settings.reminderMax <= 0) return null;
  return new Date(now.getTime() + settings.reminderDays * 86_400_000).toISOString();
}

function b64(data: string | null): Uint8Array | null {
  if (!data) return null;
  return new Uint8Array(Buffer.from(data, "base64"));
}

async function seal(admin: Client, row: RequestRow, deps: SignDeps) {
  if (!row.original_path || !row.original_sha256)
    throw new FinalError("The document is missing.");
  const [
    { data: file },
    { data: signers },
    { data: events },
    { data: ws },
    { data: form },
  ] = await Promise.all([
    admin.storage.from(BUCKET).download(row.original_path),
    admin
      .from("signers")
      .select("*")
      .eq("request_id", row.id)
      .order("position")
      .order("slot"),
    admin.from("signature_audit_events").select("*").eq("request_id", row.id).order("id"),
    admin.from("workspaces").select("name").eq("id", row.workspace_id).maybeSingle(),
    admin
      .from("form_versions")
      .select("schema")
      .eq("form_id", row.form_id)
      .eq("status", "published")
      .order("version_number", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (!file) throw new Error("The original document couldn't be read.");
  const timeZone =
    ((form?.schema as { meta?: { timezone?: string } } | null)?.meta
      ?.timezone as string) || "Asia/Kolkata";
  const names = new Map((signers ?? []).map((s) => [s.id, s.name]));
  const now = deps.now ?? new Date();
  const base = await appBaseUrlFor(admin, row.workspace_id);
  const stamped = await stampDocument(new Uint8Array(await file.arrayBuffer()), {
    requestId: row.id,
    title: row.title,
    workspaceName: ws?.name ?? "",
    originalSha256: row.original_sha256,
    timeZone,
    verifyUrl: `${base}/verify`,
    fields: (row.fields as unknown as PlacedField[]) ?? [],
    signers: (signers ?? []).map((s) => ({
      slot: s.slot,
      name: s.name,
      email: s.email,
      label: s.label,
      signedAt: s.signed_at,
      signatureKind: s.signature_kind as "typed" | "drawn" | null,
      signaturePng: b64(s.signature_png),
      initialsPng: b64(s.initials_png),
      values: (s.values ?? {}) as Record<string, string | boolean>,
      ip: s.sign_ip as string | null,
      device: deviceOf(s.sign_user_agent),
    })),
    events: (events ?? []).map((e) => ({
      at: e.at,
      who: e.signer_id ? (names.get(e.signer_id) ?? "Signer") : "System",
      event: e.detail ?? e.event,
      ip: (e.ip as string | null) ?? null,
    })),
    sealedAt: now.toISOString(),
  });
  const sealed = await sealPdf(admin, stamped, {
    reason: `Signed by ${(signers ?? []).map((s) => s.name).join(", ")}`.slice(0, 200),
    location: "Haikuform",
  });
  const sha = sha256Hex(sealed);
  const path = `${row.workspace_id}/${row.id}/signed.pdf`;
  const { error: uploadError } = await admin.storage
    .from(BUCKET)
    .upload(path, sealed, { contentType: "application/pdf", upsert: true });
  if (uploadError) throw new Error(`upload: ${uploadError.message}`);
  const { data: done } = await admin
    .from("signature_requests")
    .update({
      status: "completed",
      sealed_path: path,
      sealed_sha256: sha,
      sealed_bytes: sealed.byteLength,
      sealed_at: now.toISOString(),
      completed_at: now.toISOString(),
      locked_until: null,
      error: null,
    })
    .eq("id", row.id)
    .eq("status", "sealing")
    .select("*")
    .maybeSingle();
  if (!done) return;
  await audit(admin, row.id, null, "sealed", `Sealed, SHA-256 ${sha.slice(0, 16)}`);
  const settings = parseRequestSettings(row.settings);
  if (settings.sendCopies) await sendCopies(admin, done, signers ?? [], sealed, deps);
  if (settings.drive) await queueDriveCopy(admin, done);
  await signatureUpdated(admin, row.id);
}

async function sendCopies(
  admin: Client,
  row: RequestRow,
  signers: SignerRow[],
  bytes: Uint8Array,
  deps: SignDeps,
) {
  const send = senderOf(deps);
  if (!send || signers.length === 0) return;
  const { brand, fromName, from } = await workspaceEmailBrand(admin, row.workspace_id);
  const fileName = `${row.title.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 100)} (signed).pdf`;
  let link: string | null = null;
  if (bytes.byteLength >= ATTACH_LIMIT && row.sealed_path) {
    const { data } = await admin.storage
      .from(BUCKET)
      .createSignedUrl(row.sealed_path, LINK_DAYS * 86_400);
    link = data?.signedUrl ?? null;
  }
  const to = [...new Set(signers.map((s) => s.email))];
  await takeQuota(admin, row.workspace_id, "emails", to.length, { countOnly: true });
  const body = link
    ? `Everyone has signed. Download the signed copy (the link works for ${LINK_DAYS} days).`
    : "Everyone has signed. The signed copy is attached.";
  let sentCount = 0;
  for (const address of to) {
    const sent = await send({
      to: [address],
      subject: `Signed: ${row.title}`,
      html: renderEmailHtml({
        tag: "Signed",
        tagColor: "#e3f1dd",
        title: `Signed: ${row.title}`,
        body,
        ...(link ? { button: { label: "Download the signed PDF", href: link } } : {}),
        fine: `SHA-256 of the signed file: ${row.sealed_sha256}`,
        brand,
      }),
      text: [
        `Signed: ${row.title}`,
        "",
        body,
        ...(link ? [link] : []),
        "",
        `SHA-256: ${row.sealed_sha256}`,
      ].join("\n"),
      ...(link ? {} : { attachments: [{ filename: fileName, content: bytes }] }),
      fromName,
      from,
      idempotencyKey: `sign-copy:${row.id}:${address}`,
    });
    if (sent.ok) sentCount += 1;
  }
  await admin
    .from("signature_requests")
    .update({ copies_sent_at: new Date().toISOString() })
    .eq("id", row.id);
  await audit(
    admin,
    row.id,
    null,
    "emailed",
    `Signed copy emailed to ${sentCount} ${sentCount === 1 ? "signer" : "signers"}`,
  );
}

async function queueDriveCopy(admin: Client, row: RequestRow) {
  const { data: link } = await admin
    .from("connector_links")
    .select("id")
    .eq("form_id", row.form_id)
    .eq("provider", "google_drive")
    .eq("enabled", true)
    .limit(1)
    .maybeSingle();
  if (!link) return;
  const { findConnection, enqueueJob, dispatchConnectorJobs } =
    await import("@/domains/connectors/framework");
  const connection = await findConnection(admin, row.workspace_id, "google_drive");
  await enqueueJob(admin, {
    connectionId: connection && connection.status !== "revoked" ? connection.id : null,
    workspaceId: row.workspace_id,
    provider: "google_drive",
    action: "save_signed_pdf",
    idempotencyKey: `google_drive:${link.id}:signed:${row.id}`,
    responseId: row.response_id,
    linkId: link.id,
    payload: { requestId: row.id },
  });
  await dispatchConnectorJobs(admin, { responseId: row.response_id });
}

/** signature.updated for the response's webhooks (never throws). */
async function signatureUpdated(admin: Client, requestId: string) {
  try {
    const { data: row } = await admin
      .from("signature_requests")
      .select("id, response_id, status, title, sealed_sha256, completed_at")
      .eq("id", requestId)
      .maybeSingle();
    if (!row?.response_id) return;
    const { data: signers } = await admin
      .from("signers")
      .select("position, name, status, signed_at")
      .eq("request_id", requestId)
      .order("position");
    const ids = await enqueueSignatureUpdated(admin, row.response_id, {
      requestId: row.id,
      title: row.title,
      status: row.status,
      sealedSha256: row.sealed_sha256,
      completedAt: row.completed_at,
      signers: (signers ?? []).map((s) => ({
        position: s.position,
        name: s.name,
        status: s.status,
        signedAt: s.signed_at,
      })),
    });
    if (ids.length) await deliverQueuedNow(admin, ids);
    // Automations (P3 spec 27): "Signing finished", and runs waiting on
    // this request carry on (a cancelled one too).
    if (["completed", "declined", "expired", "voided"].includes(row.status)) {
      const { onSigningEnded } = await import("@/domains/automations/events");
      const { wakeWaiting } = await import("@/domains/automations/engine");
      if (row.status === "voided")
        await wakeWaiting(admin, { signature_request_id: row.id });
      else
        await onSigningEnded(
          admin,
          row.id,
          row.status as "completed" | "declined" | "expired",
        );
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "signature_webhook_failed",
        requestId,
        error: String(error),
      }),
    );
  }
}

// ---------------------------------------------------------------------
// The signer's page.
// ---------------------------------------------------------------------

export async function signerByToken(
  admin: Client,
  token: string,
): Promise<{ signer: SignerRow; request: RequestRow } | null> {
  if (!looksLikeToken(token)) return null;
  const { data: signer } = await admin
    .from("signers")
    .select("*")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  if (!signer) return null;
  const { data: request } = await admin
    .from("signature_requests")
    .select("*")
    .eq("id", signer.request_id)
    .maybeSingle();
  return request ? { signer, request } : null;
}

const dateWords = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date(iso));
const timeWords = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }).format(new Date(iso));

export type SigningView =
  | { state: "invalid" | "preparing" | "failed" }
  | { state: "closed"; title: string; message: string }
  | {
      state: "sign";
      title: string;
      workspaceName: string;
      signerName: string;
      requireCode: boolean;
      codeOk: boolean;
      signatureTypes: RequestSettings["signatureTypes"];
      pages: number;
      fields: (PlacedField & { mine: boolean; color: string })[];
      signedAt?: undefined;
    };

/** What the signing page shows for a link. */
export async function signingView(
  admin: Client,
  token: string,
  now = new Date(),
): Promise<SigningView> {
  const found = await signerByToken(admin, token);
  if (!found) return { state: "invalid" };
  const { signer, request } = found;
  const title = request.title;
  if (request.status === "voided") {
    return {
      state: "closed",
      title,
      message: "This document was cancelled by the sender.",
    };
  }
  if (signer.status === "signed" && signer.signed_at) {
    return {
      state: "closed",
      title,
      message: `You signed this on ${dateWords(signer.signed_at)} at ${timeWords(signer.signed_at)}.`,
    };
  }
  if (request.status === "declined") {
    return {
      state: "closed",
      title,
      message:
        signer.status === "declined"
          ? "You declined to sign this document."
          : "Someone declined to sign this document, so it was stopped.",
    };
  }
  if (request.status === "expired" || new Date(request.expires_at) <= now) {
    return {
      state: "closed",
      title,
      message: "This signing link has expired. Ask the sender for a new one.",
    };
  }
  if (request.status === "preparing") return { state: "preparing" };
  if (request.status === "failed") return { state: "failed" };
  if (request.status === "paused") {
    return {
      state: "closed",
      title,
      message: "Signing is paused by the sender for now.",
    };
  }
  if (signer.status === "waiting") {
    return {
      state: "closed",
      title,
      message:
        "It isn't your turn yet. We'll email you when the people before you have signed.",
    };
  }
  if (request.status === "completed" || request.status === "sealing") {
    return { state: "closed", title, message: "Everyone has signed this document." };
  }
  const settings = parseRequestSettings(request.settings);
  const { data: ws } = await admin
    .from("workspaces")
    .select("name")
    .eq("id", request.workspace_id)
    .maybeSingle();
  const { SIGNER_COLORS } = await import("./setup");
  const fields = ((request.fields as unknown as PlacedField[]) ?? []).map((f) => ({
    ...f,
    mine: f.slot === signer.slot,
    color: SIGNER_COLORS[(f.slot - 1) % SIGNER_COLORS.length],
  }));
  return {
    state: "sign",
    title,
    workspaceName: ws?.name ?? "",
    signerName: signer.name,
    requireCode: settings.requireCode,
    codeOk: Boolean(signer.code_ok_at),
    signatureTypes: settings.signatureTypes,
    pages: request.page_count ?? 1,
    fields,
  };
}

/** The first open of a link (GET): recorded, nothing signed. */
export async function recordOpen(
  admin: Client,
  token: string,
  via: "email" | "ending",
  ip: string | null,
  ua: string | null,
) {
  const found = await signerByToken(admin, token);
  if (!found) return;
  await admin.rpc("signature_open", {
    p_signer: found.signer.id,
    p_via: via,
    p_ip: ip as string,
    p_ua: (ua ?? "").slice(0, 500),
  });
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** A data: URL holding a PNG of sane size, as base64; null otherwise. */
export function pngData(value: unknown, maxBytes = 300_000): string | null {
  if (typeof value !== "string") return null;
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(value);
  if (!m) return null;
  const bytes = Buffer.from(m[1], "base64");
  if (bytes.byteLength < 60 || bytes.byteLength > maxBytes) return null;
  if (!PNG_MAGIC.every((b, i) => bytes[i] === b)) return null;
  return m[1];
}

/** "Finish signing" (server rule 2). */
export async function submitSignature(
  admin: Client,
  input: {
    token: string;
    consent: boolean;
    kind: "typed" | "drawn";
    signature: unknown;
    svg?: unknown;
    initials?: unknown;
    values: Record<string, unknown>;
    ip: string | null;
    ua: string | null;
  },
  deps: SignDeps = {},
): Promise<Result<{ sealing: boolean; next: number }>> {
  const found = await signerByToken(admin, input.token);
  if (!found) return fail(404, "This link isn't valid.");
  const { signer, request } = found;
  const settings = parseRequestSettings(request.settings);
  if (!input.consent) return fail(400, "Tick the box to agree to sign electronically.");
  if (settings.signatureTypes !== "both" && settings.signatureTypes !== input.kind) {
    return fail(
      400,
      settings.signatureTypes === "typed"
        ? "Type your signature."
        : "Draw your signature.",
    );
  }
  const mine = ((request.fields as unknown as PlacedField[]) ?? []).filter(
    (f) => f.slot === signer.slot,
  );
  const png = pngData(input.signature);
  const initials = pngData(input.initials, 200_000);
  const needsSignature = mine.some((f) => f.kind === "signature");
  if (needsSignature && !png) return fail(400, "Add your signature.");
  const checked = checkValues(
    mine.map((f) => ({ id: f.id, kind: f.kind as FieldKind, required: f.required })),
    input.values ?? {},
    Boolean(png),
    Boolean(initials),
  );
  if (!checked.ok) return fail(400, checked.message);
  const svg =
    typeof input.svg === "string" && input.svg.length <= 200_000 ? input.svg : null;
  const { data, error } = await admin.rpc("signature_sign", {
    p_signer: signer.id,
    p_kind: input.kind,
    p_svg: svg as string,
    p_png: png as string,
    p_initials: initials as string,
    p_values: checked.values as unknown as Json,
    p_fields: mine.length,
    p_ip: input.ip as string,
    p_ua: (input.ua ?? "").slice(0, 500),
  });
  if (error) throw error;
  const result = data as { error?: string; next?: string[]; sealing?: boolean };
  if (result.error) {
    const words: Record<string, string> = {
      signed: "You already signed this.",
      expired: "This signing link has expired. Ask the sender for a new one.",
      voided: "This document was cancelled by the sender.",
      declined: "Someone declined to sign this document, so it was stopped.",
      not_your_turn: "It isn't your turn yet.",
      code_needed: "Enter the code we emailed you first.",
      paused: "Signing is paused by the sender for now.",
    };
    return fail(409, words[result.error] ?? "This document can't be signed now.");
  }
  await emailSigners(admin, request.id, result.next ?? [], "invite", deps);
  await signatureUpdated(admin, request.id);
  return { ok: true, sealing: Boolean(result.sealing), next: (result.next ?? []).length };
}

/** "Decline to sign", with a reason: the request stops; the owners and
 * the signers who already signed are told. */
export async function declineSignature(
  admin: Client,
  input: { token: string; reason: string; ip: string | null; ua: string | null },
  deps: SignDeps = {},
): Promise<Result> {
  const reason = input.reason.trim();
  if (reason.length < MIN_DECLINE)
    return fail(400, `Give a reason of at least ${MIN_DECLINE} characters.`);
  const found = await signerByToken(admin, input.token);
  if (!found) return fail(404, "This link isn't valid.");
  const { data, error } = await admin.rpc("signature_decline", {
    p_signer: found.signer.id,
    p_reason: reason.slice(0, 500),
    p_ip: input.ip as string,
    p_ua: (input.ua ?? "").slice(0, 500),
  });
  if (error) throw error;
  if (data !== "ok") return fail(409, "This document can't be declined now.");
  const { request, signer } = found;
  const send = senderOf(deps);
  if (send) {
    const owners = await ownerEmailRecipients(admin, request.form_id, {
      evenWhenOff: true,
    });
    const { data: earlier } = await admin
      .from("signers")
      .select("email")
      .eq("request_id", request.id)
      .eq("status", "signed");
    const to = [
      ...new Set([...(owners?.recipients ?? []), ...(earlier ?? []).map((e) => e.email)]),
    ];
    const base = await appBaseUrlFor(admin, request.workspace_id);
    const { brand, fromName, from } = await workspaceEmailBrand(
      admin,
      request.workspace_id,
    );
    const subject = `${signer.name} declined to sign ${request.title}`;
    for (const address of to) {
      await send({
        to: [address],
        subject,
        html: renderEmailHtml({
          tag: "Declined",
          tagColor: "#fbe0dc",
          title: subject,
          body: `Their reason: “${reason.slice(0, 500)}”. The request has stopped; no more emails go out for it.`,
          ...((owners?.recipients ?? []).includes(address)
            ? {
                button: {
                  label: "Open the request",
                  href: `${base}/forms/${request.form_id}/signatures/${request.id}`,
                },
              }
            : {}),
          fine: "Haikuform e-signatures",
          brand,
        }),
        text: `${subject}\n\nTheir reason: ${reason}`,
        fromName,
        from,
        idempotencyKey: `sign-declined:${request.id}:${address}`,
      });
    }
  }
  await signatureUpdated(admin, request.id);
  return { ok: true };
}

/** Emails a 6-digit code (3 an hour per signer). */
export async function sendCode(
  admin: Client,
  token: string,
  deps: SignDeps = {},
): Promise<Result> {
  const found = await signerByToken(admin, token);
  if (!found) return fail(404, "This link isn't valid.");
  const { signer, request } = found;
  if (
    !["sent", "in_progress"].includes(request.status) ||
    !["sent", "opened"].includes(signer.status)
  ) {
    return fail(409, "This document can't be signed now.");
  }
  if (!(await hitRateLimit(admin, `sign-code:${signer.id}`, 3, 3_600_000)).allowed) {
    return fail(429, "That's 3 codes in an hour. Use the last one or try again later.");
  }
  const code = newCode();
  await admin
    .from("signers")
    .update({
      code_hash: hashCode(signer.id, code),
      code_expires_at: new Date(Date.now() + CODE_MINUTES * 60_000).toISOString(),
      code_tries: 0,
    })
    .eq("id", signer.id);
  const send = senderOf(deps);
  if (send) {
    const { brand, fromName, from } = await workspaceEmailBrand(
      admin,
      request.workspace_id,
    );
    await send({
      to: [signer.email],
      subject: `Your code to sign ${request.title}: ${code}`,
      html: renderEmailHtml({
        tag: "Code",
        tagColor: "#fde9e2",
        title: `Your code is ${code}`,
        body: `Enter it on the signing page. It works for ${CODE_MINUTES} minutes.`,
        fine: "If you didn't ask for this code, ignore this email.",
        brand,
      }),
      text: `Your code to sign ${request.title} is ${code}. It works for ${CODE_MINUTES} minutes.`,
      fromName,
      from,
    });
  }
  await audit(admin, request.id, signer.id, "code_sent", `Code sent to ${signer.email}`);
  return { ok: true };
}

export async function checkCode(
  admin: Client,
  input: { token: string; code: string; ip: string | null; ua: string | null },
): Promise<Result> {
  const found = await signerByToken(admin, input.token);
  if (!found) return fail(404, "This link isn't valid.");
  const { signer, request } = found;
  if (!signer.code_hash || !signer.code_expires_at)
    return fail(400, "Ask for a code first.");
  if (new Date(signer.code_expires_at) <= new Date()) {
    return fail(400, "That code has expired. Ask for a new one.");
  }
  if (signer.code_tries >= CODE_TRIES)
    return fail(429, "Too many tries. Ask for a new code.");
  if (hashCode(signer.id, input.code.trim()) !== signer.code_hash) {
    const tries = signer.code_tries + 1;
    await admin.from("signers").update({ code_tries: tries }).eq("id", signer.id);
    const left = CODE_TRIES - tries;
    return fail(
      400,
      left > 0
        ? `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.`
        : "Too many tries. Ask for a new code.",
    );
  }
  await admin
    .from("signers")
    .update({ code_ok_at: new Date().toISOString(), code_hash: null })
    .eq("id", signer.id);
  await audit(
    admin,
    request.id,
    signer.id,
    "code_ok",
    "Email code checked",
    input.ip,
    input.ua,
  );
  return { ok: true };
}

/** A signed link (10 minutes) to the document a signer is signing. */
export async function documentFor(
  admin: Client,
  token: string,
): Promise<Uint8Array | null> {
  const found = await signerByToken(admin, token);
  if (!found?.request.original_path) return null;
  if (!["sent", "in_progress"].includes(found.request.status)) return null;
  const { data } = await admin.storage.from(BUCKET).download(found.request.original_path);
  return data ? new Uint8Array(await data.arrayBuffer()) : null;
}

// ---------------------------------------------------------------------
// The owner's actions.
// ---------------------------------------------------------------------

export async function voidRequest(
  admin: Client,
  requestId: string,
  reason: string,
  who: string,
): Promise<Result> {
  if (reason.trim().length < MIN_DECLINE)
    return fail(400, `Give a reason of at least ${MIN_DECLINE} characters.`);
  const { data } = await admin.rpc("signature_void", {
    p_request: requestId,
    p_reason: reason.trim(),
    p_who: who,
  });
  if (!data) return fail(409, "This request can't be cancelled now.");
  await signatureUpdated(admin, requestId);
  return { ok: true };
}

/**
 * Responses sent to Trash (P3 spec 28): their requests not yet signed
 * by everyone are cancelled, so the links stop asking anyone to sign.
 */
export async function voidForResponses(
  admin: Client,
  responseIds: string[],
  who: string,
) {
  for (let i = 0; i < responseIds.length; i += 500) {
    const { data } = await admin
      .from("signature_requests")
      .select("id")
      .in("response_id", responseIds.slice(i, i + 500))
      .in("status", ["preparing", "sent", "in_progress", "paused", "failed"]);
    for (const row of data ?? []) {
      await voidRequest(admin, row.id, "The response went to Trash", who);
    }
  }
}

/** Changes an unsigned signer's email: the old link stops working. */
export async function changeSignerEmail(
  admin: Client,
  input: { requestId: string; signerId: string; email: string; who: string },
  deps: SignDeps = {},
): Promise<Result> {
  const email = cleanAddress(input.email);
  if (!email) return fail(400, "Enter an email address.");
  const { data: signer } = await admin
    .from("signers")
    .select("*")
    .eq("id", input.signerId)
    .eq("request_id", input.requestId)
    .maybeSingle();
  if (!signer) return fail(404, "That signer is gone.");
  if (signer.status === "signed" || signer.status === "declined") {
    return fail(409, "Only a signer who hasn't signed can get a new email.");
  }
  const { data: request } = await admin
    .from("signature_requests")
    .select("*")
    .eq("id", input.requestId)
    .single();
  if (!request) return fail(404, "That request is gone.");
  if (!["preparing", "sent", "in_progress", "paused"].includes(request.status)) {
    return fail(409, "This request has finished.");
  }
  const version = signer.token_version + 1;
  await admin
    .from("signers")
    .update({
      email,
      token_version: version,
      token_hash: hashToken(signerToken(signer.id, version)),
      reminders_sent: 0,
      last_message_id: null,
      on_ending: false,
      code_hash: null,
      code_ok_at: null,
    })
    .eq("id", signer.id);
  await audit(
    admin,
    request.id,
    signer.id,
    "email_changed",
    `${input.who} changed ${signer.name}'s email from ${signer.email} to ${email}`,
  );
  if (request.status === "paused") {
    const anySigned = await admin
      .from("signers")
      .select("id")
      .eq("request_id", request.id)
      .eq("status", "signed")
      .limit(1);
    await admin
      .from("signature_requests")
      .update({
        status: (anySigned.data ?? []).length ? "in_progress" : "sent",
        pause_reason: null,
      })
      .eq("id", request.id);
  }
  if (signer.status === "sent" || signer.status === "opened") {
    await emailSigners(admin, request.id, [signer.id], "invite", deps);
  }
  await signatureUpdated(admin, request.id);
  return { ok: true };
}

/**
 * "Resend email" (bug list HF-105): the signing email again, with the
 * same link, to a signer whose turn it is. Their reminders carry on as
 * they were.
 */
export async function resendSignerEmail(
  admin: Client,
  input: { requestId: string; signerId: string; who: string },
  deps: SignDeps = {},
): Promise<Result> {
  const { data: signer } = await admin
    .from("signers")
    .select("id, status, name")
    .eq("id", input.signerId)
    .eq("request_id", input.requestId)
    .maybeSingle();
  if (!signer) return fail(404, "That signer is gone.");
  if (signer.status !== "sent" && signer.status !== "opened") {
    return fail(409, "Only a signer whose turn it is can get the email again.");
  }
  const { data: request } = await admin
    .from("signature_requests")
    .select("status")
    .eq("id", input.requestId)
    .maybeSingle();
  if (!request) return fail(404, "That request is gone.");
  if (request.status !== "sent" && request.status !== "in_progress") {
    return fail(409, "This request isn't waiting for anyone.");
  }
  await emailSigners(admin, input.requestId, [signer.id], "resend", deps);
  await signatureUpdated(admin, input.requestId);
  return { ok: true };
}

/** "Resend with new date": an expired request opens again. */
export async function resendWithNewDate(
  admin: Client,
  input: { requestId: string; days: number; who: string },
  deps: SignDeps = {},
): Promise<Result> {
  const days = Math.max(1, Math.min(90, Math.round(input.days)));
  const now = deps.now ?? new Date();
  const { data: request } = await admin
    .from("signature_requests")
    .select("*")
    .eq("id", input.requestId)
    .single();
  if (!request) return fail(404, "That request is gone.");
  if (request.status !== "expired")
    return fail(409, "Only an expired request can be sent again.");
  const { data: signers } = await admin
    .from("signers")
    .select("*")
    .eq("request_id", request.id);
  const anySigned = (signers ?? []).some((s) => s.status === "signed");
  const { data: opened } = await admin
    .from("signature_requests")
    .update({
      status: anySigned ? "in_progress" : "sent",
      expires_at: new Date(now.getTime() + days * 86_400_000).toISOString(),
      completed_at: null,
    })
    .eq("id", request.id)
    .eq("status", "expired")
    .select("id")
    .maybeSingle();
  if (!opened) return fail(409, "Only an expired request can be sent again.");
  const current = (signers ?? []).filter(
    (s) => s.status === "sent" || s.status === "opened",
  );
  await admin
    .from("signers")
    .update({ reminders_sent: 0 })
    .in(
      "id",
      current.map((s) => s.id),
    );
  await audit(
    admin,
    request.id,
    null,
    "resent",
    `${input.who} sent it again, open for ${days} days`,
  );
  await emailSigners(
    admin,
    request.id,
    current.map((s) => s.id),
    "invite",
    deps,
  );
  await signatureUpdated(admin, request.id);
  return { ok: true };
}

/** The respondent changed their answers (P2 spec 6) before everyone
 * signed: live requests are voided, and a new one starts when the form
 * starts one for every new response. */
export async function afterResponseEdit(
  admin: Client,
  responseId: string,
  deps: SignDeps = {},
) {
  const { data: live } = await admin
    .from("signature_requests")
    .select("id, form_id")
    .eq("response_id", responseId)
    .in("status", ["preparing", "sent", "in_progress", "paused", "failed"]);
  if (!live?.length) return;
  for (const r of live) {
    await admin.rpc("signature_void", {
      p_request: r.id,
      p_reason: "The answers changed after this was sent",
      p_who: null as unknown as string,
    });
    await signatureUpdated(admin, r.id);
  }
  const form = await formSetup(admin, live[0].form_id);
  if (form?.setup.enabled && form.setup.startWhen === "every_response") {
    const made = await createRequest(
      admin,
      { formId: live[0].form_id, responseId, madeBy: "edit" },
      deps,
    );
    if (made.ok) await processSignatureJobs(admin, deps, { requestId: made.requestId });
  }
}

/** A hard bounce on a signer's email pauses the request. */
export async function pauseForBounce(admin: Client, messageId: string): Promise<boolean> {
  const { data: signer } = await admin
    .from("signers")
    .select("id, request_id, position, name, slot")
    .eq("last_message_id", messageId)
    .maybeSingle();
  if (!signer) return false;
  const reason = `Email to signer ${signer.slot} bounced`;
  const { data: paused } = await admin
    .from("signature_requests")
    .update({ status: "paused", pause_reason: reason })
    .eq("id", signer.request_id)
    .in("status", ["sent", "in_progress"])
    .select("id")
    .maybeSingle();
  if (!paused) return false;
  await audit(admin, signer.request_id, signer.id, "paused", reason);
  await signatureUpdated(admin, signer.request_id);
  return true;
}

// ---------------------------------------------------------------------
// Reminders and expiry (every 5 minutes).
// ---------------------------------------------------------------------

export async function runSignatureJobs(admin: Client, deps: SignDeps = {}) {
  const now = deps.now ?? new Date();
  const jobs = await processSignatureJobs(admin, deps);
  // Expiry.
  const { data: expiring } = await admin
    .from("signature_requests")
    .select("id")
    .in("status", ["sent", "in_progress", "paused"])
    .lte("expires_at", now.toISOString())
    .limit(200);
  let expired = 0;
  for (const r of expiring ?? []) {
    const { data } = await admin
      .from("signature_requests")
      .update({ status: "expired", completed_at: now.toISOString() })
      .eq("id", r.id)
      .in("status", ["sent", "in_progress", "paused"])
      .select("id")
      .maybeSingle();
    if (!data) continue;
    expired += 1;
    await admin.from("signers").update({ next_reminder_at: null }).eq("request_id", r.id);
    await audit(admin, r.id, null, "expired", "The signing links expired");
    await signatureUpdated(admin, r.id);
  }
  // Reminders.
  const { data: due } = await admin
    .from("signers")
    .select(
      "id, request_id, next_reminder_at, signature_requests!inner(status, expires_at)",
    )
    .in("status", ["sent", "opened"])
    .lte("next_reminder_at", now.toISOString())
    .in("signature_requests.status", ["sent", "in_progress"])
    .limit(500);
  let reminded = 0;
  for (const s of due ?? []) {
    // Claim it: the next run won't send it again.
    const { data: claimed } = await admin
      .from("signers")
      .update({ next_reminder_at: null })
      .eq("id", s.id)
      .eq("next_reminder_at", s.next_reminder_at as string)
      .select("id")
      .maybeSingle();
    if (!claimed) continue;
    await emailSigners(admin, s.request_id, [s.id], "reminder", deps);
    reminded += 1;
  }
  return { ...jobs, expired, reminded };
}

export { STATUS_LABEL };
