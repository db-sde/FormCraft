import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { signingKey } from "@/lib/crypto/keys";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { takeQuota } from "@/domains/billing/quotas";
import { conditionHolds, loadResponseContext } from "@/domains/responses/context";
import { reportError } from "@/lib/observability/report";
import { renderHtml, renderText, type Scope } from "./language";
import { fillDocx } from "./docx";
import { DOCUMENT_FAILED, docxToHtml, printPdf, RenderError } from "./render";
import {
  ATTACH_MAX_BYTES,
  EMAIL_LINK_SECONDS,
  DEFAULT_FILE_NAME,
  ENDING_LINK_MS,
  formatsFor,
  OVER_LIMIT_DAYS,
  parseDocPage,
  parseDocSettings,
  RETRY_MINUTES,
  safeFileName,
  type DocTemplateSettings,
} from "./settings";
import { buildScope } from "./values";
import { tagKeys, type SavedKeys } from "./keys";
import {
  answerKey,
  parseFields,
  parseLinks,
  parsePdfSettings,
  type MetaSource,
  type PdfTemplateSettings,
} from "@/domains/fillable-pdfs/fields";
import { fillPdf, type FillValue } from "@/domains/fillable-pdfs/fill";
import { PdfReadError } from "@/domains/fillable-pdfs/read";

type Client = SupabaseClient<Database>;
export type TemplateRow = Database["public"]["Tables"]["document_templates"]["Row"];
export type DocumentRow = Database["public"]["Tables"]["generated_documents"]["Row"];
export type PdfTemplateRow = Database["public"]["Tables"]["pdf_templates"]["Row"];

/**
 * A template of either kind as the queue sees it: a document template
 * (spec 29) or a fillable PDF (spec 30). Both make documents for the
 * same responses, counted and delivered the same way.
 */
type Source = {
  kind: "doc" | "pdf";
  id: string;
  workspace_id: string;
  name: string;
  version: number;
  formats: ("pdf" | "docx")[];
  settings: DocTemplateSettings | PdfTemplateSettings;
};

function docSource(t: TemplateRow): Source {
  const settings = parseDocSettings(t.settings);
  return {
    kind: "doc",
    id: t.id,
    workspace_id: t.workspace_id,
    name: t.name,
    version: t.version,
    formats: formatsFor(t.kind as "html" | "docx", settings.output),
    settings,
  };
}

function pdfSource(t: PdfTemplateRow): Source {
  return {
    kind: "pdf",
    id: t.id,
    workspace_id: t.workspace_id,
    name: t.name,
    version: t.version,
    formats: ["pdf"],
    settings: parsePdfSettings(t.settings),
  };
}

/** The template a document was made from (either kind). */
export function templateIdOf(
  row: Pick<DocumentRow, "document_template_id" | "pdf_template_id">,
): string | null {
  return row.document_template_id ?? row.pdf_template_id ?? null;
}

function madeFrom(row: DocumentRow, source: Source): boolean {
  return source.kind === "doc"
    ? row.document_template_id === source.id
    : row.pdf_template_id === source.id;
}

/** Delivery settings of the templates behind some documents, by id. */
export async function deliverySettings(
  admin: Client,
  rows: Pick<DocumentRow, "document_template_id" | "pdf_template_id">[],
): Promise<Map<string, DocTemplateSettings | PdfTemplateSettings>> {
  const docIds = [
    ...new Set(rows.map((r) => r.document_template_id).filter(Boolean)),
  ] as string[];
  const pdfIds = [
    ...new Set(rows.map((r) => r.pdf_template_id).filter(Boolean)),
  ] as string[];
  const [{ data: docs }, { data: pdfs }] = await Promise.all([
    docIds.length
      ? admin.from("document_templates").select("id, settings").in("id", docIds)
      : Promise.resolve({ data: [] as { id: string; settings: unknown }[] }),
    pdfIds.length
      ? admin.from("pdf_templates").select("id, settings").in("id", pdfIds)
      : Promise.resolve({ data: [] as { id: string; settings: unknown }[] }),
  ]);
  const out = new Map<string, DocTemplateSettings | PdfTemplateSettings>();
  for (const t of docs ?? []) out.set(t.id, parseDocSettings(t.settings));
  for (const t of pdfs ?? []) out.set(t.id, parsePdfSettings(t.settings));
  return out;
}

/**
 * Making documents (P3 spec 29). A response's documents are queued as
 * rows in generated_documents (never made inside the submit request),
 * then made by whoever runs the queue: right after a submit, the ending
 * page asking for its document, "Make again", and the connectors cron.
 * At most 3 are made at once per workspace (claim_documents). A failure
 * retries at 1, 5 and 30 minutes, then shows as Failed with the reason.
 */

export const DOCUMENTS_BUCKET = "documents";
export const TEMPLATES_BUCKET = "document-templates";

const MIME = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

export function documentPath(
  row: Pick<DocumentRow, "workspace_id" | "form_id" | "response_id" | "id" | "format">,
) {
  return `${row.workspace_id}/${row.form_id}/${row.response_id}/${row.id}.${row.format}`;
}

// --- queueing -----------------------------------------------------------------

/** Whether a template makes a document for this response by itself. */
function triggers(
  settings: Pick<DocTemplateSettings, "trigger" | "condition">,
  holds: (s: Pick<DocTemplateSettings, "trigger" | "condition">) => boolean,
): boolean {
  if (settings.trigger === "every") return true;
  if (settings.trigger === "matching")
    return Boolean(settings.condition) && holds(settings);
  return false;
}

/**
 * Queues a completed response's documents. "trigger": every template set
 * to make one on its own (once each, however often this runs). "edit":
 * a new copy of each document already made, for templates that remake
 * on edit. Nothing on confidential forms, or without the plan. Returns
 * the response's automatic documents (new or already queued).
 */
export async function queueDocuments(
  admin: Client,
  responseId: string,
  madeBy: "trigger" | "edit",
): Promise<DocumentRow[]> {
  // Cheap checks first: most forms have no templates.
  const { data: response } = await admin
    .from("responses")
    .select("form_id, status, forms!inner(confidential)")
    .eq("id", responseId)
    .maybeSingle();
  if (!response || response.status !== "completed") return [];
  if ((response.forms as { confidential: unknown } | null)?.confidential) return [];
  const [{ data: docTemplates }, { data: pdfTemplates }] = await Promise.all([
    admin
      .from("document_templates")
      .select("*")
      .eq("form_id", response.form_id)
      .order("created_at"),
    admin
      .from("pdf_templates")
      .select("*")
      .eq("form_id", response.form_id)
      .order("created_at"),
  ]);
  const templates = [
    ...(docTemplates ?? []).map(docSource),
    ...(pdfTemplates ?? []).map(pdfSource),
  ];
  if (!templates.length) return [];
  const ctx = await loadResponseContext(admin, responseId);
  if (!ctx) return [];
  const { entitlements } = await getWorkspacePlan(admin, ctx.form.workspaceId);
  if (!entitlements.document_templates) return [];

  const { data: existing } = await admin
    .from("generated_documents")
    .select("*")
    .eq("response_id", responseId);
  const made = existing ?? [];
  const rows: Database["public"]["Tables"]["generated_documents"]["Insert"][] = [];
  for (const template of templates) {
    const settings = template.settings;
    for (const format of template.formats) {
      if (madeBy === "trigger") {
        if (!triggers(settings, (s) => conditionHolds(ctx, s.condition!))) continue;
        if (
          made.some(
            (d) =>
              d.made_by === "trigger" && madeFrom(d, template) && d.format === format,
          )
        ) {
          continue;
        }
      } else {
        if (!settings.remakeOnEdit) continue;
        if (!made.some((d) => madeFrom(d, template) && d.format === format)) continue;
      }
      rows.push(newRow(template, ctx.form.id, responseId, format, madeBy, ctx.isTest));
    }
  }
  if (rows.length) {
    // Two submits at once: the unique index keeps one automatic copy.
    const { error } = await admin.from("generated_documents").insert(rows);
    if (error && error.code !== "23505") throw error;
  }
  const { data: after } = await admin
    .from("generated_documents")
    .select("*")
    .eq("response_id", responseId)
    .eq("made_by", "trigger")
    .order("created_at");
  return after ?? [];
}

function newRow(
  template: Source,
  formId: string,
  responseId: string,
  format: "pdf" | "docx",
  madeBy: DocumentRow["made_by"],
  isTest: boolean,
): Database["public"]["Tables"]["generated_documents"]["Insert"] {
  return {
    workspace_id: template.workspace_id,
    form_id: formId,
    response_id: responseId,
    document_template_id: template.kind === "doc" ? template.id : null,
    pdf_template_id: template.kind === "pdf" ? template.id : null,
    template_version: template.version,
    template_name: template.name,
    format,
    file_name: safeFileName(template.name, format),
    made_by: madeBy,
    is_test: isTest,
  };
}

/** "Make again" (or "Make now" for a by-hand template): a new copy. */
export async function queueManual(
  admin: Client,
  input: { responseId: string; templateId: string },
): Promise<DocumentRow[]> {
  const ctx = await loadResponseContext(admin, input.responseId);
  if (!ctx || ctx.status !== "completed") return [];
  const [{ data: doc }, { data: pdf }] = await Promise.all([
    admin
      .from("document_templates")
      .select("*")
      .eq("id", input.templateId)
      .eq("form_id", ctx.form.id)
      .maybeSingle(),
    admin
      .from("pdf_templates")
      .select("*")
      .eq("id", input.templateId)
      .eq("form_id", ctx.form.id)
      .maybeSingle(),
  ]);
  const template = doc ? docSource(doc) : pdf ? pdfSource(pdf) : null;
  if (!template) return [];
  const rows = template.formats.map((format) =>
    newRow(template, ctx.form.id, input.responseId, format, "manual", ctx.isTest),
  );
  const { data, error } = await admin
    .from("generated_documents")
    .insert(rows)
    .select("*");
  if (error) throw error;
  return data ?? [];
}

// --- making -------------------------------------------------------------------

/** Makes the due documents (of one response, or one, or any). */
export async function processDocuments(
  admin: Client,
  options: { responseId?: string; documentId?: string; limit?: number } = {},
): Promise<number> {
  const { data, error } = await admin.rpc("claim_documents", {
    p_response_id: options.responseId ?? (null as unknown as string),
    p_limit: options.limit ?? 10,
    p_document_id: options.documentId ?? (null as unknown as string),
  });
  if (error) throw error;
  for (const row of data ?? []) {
    await makeDocument(admin, row);
  }
  return data?.length ?? 0;
}

async function finish(
  admin: Client,
  id: string,
  patch: Database["public"]["Tables"]["generated_documents"]["Update"],
) {
  await admin
    .from("generated_documents")
    .update({ ...patch, locked_until: null })
    .eq("id", id);
}

/** What the tags mean for a response (its own form version). */
export async function scopeForResponse(
  admin: Client,
  responseId: string,
  images: boolean,
): Promise<Scope> {
  return (await responseScope(admin, responseId, images)).scope;
}

/** The scope and each question's tag key (question id -> key). */
export async function responseScope(
  admin: Client,
  responseId: string,
  images: boolean,
): Promise<{
  scope: Scope;
  keys: Map<string, string>;
  ctx: NonNullable<Awaited<ReturnType<typeof loadResponseContext>>>;
}> {
  const ctx = await loadResponseContext(admin, responseId);
  if (!ctx) throw new RenderError("The response is no longer there.", false);
  const [{ data: form }, { data: workspace }, { data: response }, { data: number }] =
    await Promise.all([
      admin.from("forms").select("document_tag_keys").eq("id", ctx.form.id).maybeSingle(),
      admin
        .from("workspaces")
        .select("name")
        .eq("id", ctx.form.workspaceId)
        .maybeSingle(),
      admin.from("responses").select("calculations").eq("id", responseId).maybeSingle(),
      admin.rpc("response_number", { p_response_id: responseId }),
    ]);
  const savedKeys = (form?.document_tag_keys ?? {}) as SavedKeys;
  const scope = await buildScope(admin, ctx, {
    savedKeys,
    number: typeof number === "number" ? number : null,
    workspaceName: workspace?.name ?? "",
    calculations: (response?.calculations ?? {}) as Record<string, unknown>,
    images,
  });
  return { scope, keys: tagKeys(ctx.schema, savedKeys), ctx };
}

/** What fills a PDF for a response: answers by question id, and details. */
export async function pdfValuesForResponse(
  admin: Client,
  responseId: string,
): Promise<{ answers: Map<string, FillValue>; meta: Record<MetaSource, FillValue> }> {
  const { scope, keys, ctx } = await responseScope(admin, responseId, true);
  const answers = new Map<string, FillValue>();
  for (const [questionId, key] of keys) {
    const value = scope[`answer.${key}`];
    if (value) answers.set(questionId, value);
  }
  // Each part of a contact question on its own (bug list HF-104).
  for (const q of ctx.schema.questions) {
    if (q.type !== "contact_info") continue;
    const raw = ctx.answers[q.id];
    const record =
      raw && typeof raw === "object" && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : {};
    for (const part of q.settings.fields) {
      const text =
        typeof record[part] === "string" ? (record[part] as string).trim() : "";
      answers.set(answerKey(q.id, part), { text, truthy: text !== "" });
    }
  }
  const blank: FillValue = { text: "", truthy: false };
  return {
    answers,
    meta: {
      "response.number": scope["response.number"] ?? blank,
      "response.date": scope["response.date"] ?? blank,
      "form.title": scope["form.title"] ?? blank,
      "workspace.name": scope["workspace.name"] ?? blank,
    },
  };
}

/** A fillable PDF filled with some values, and its file name. */
export async function fillPdfTemplate(
  admin: Client,
  template: Pick<PdfTemplateRow, "source_path" | "fields" | "links" | "settings">,
  values: Awaited<ReturnType<typeof pdfValuesForResponse>>,
  fileNameScope: Scope,
): Promise<{ bytes: Uint8Array; fileName: string; pages: number; log: string[] }> {
  const settings = parsePdfSettings(template.settings);
  const { data: file } = await admin.storage
    .from(TEMPLATES_BUCKET)
    .download(template.source_path);
  if (!file)
    throw new RenderError("The uploaded PDF is missing. Upload it again.", false);
  try {
    const filled = await withDeadline(
      fillPdf(new Uint8Array(await file.arrayBuffer()), {
        fields: parseFields(template.fields),
        links: parseLinks(template.links),
        settings,
        answers: values.answers,
        meta: values.meta,
      }),
      FILL_DEADLINE_MS,
    );
    return {
      bytes: filled.bytes,
      pages: filled.pages,
      log: filled.log,
      fileName: safeFileName(renderText(settings.fileName, fileNameScope), "pdf"),
    };
  } catch (error) {
    if (error instanceof PdfReadError) throw new RenderError(error.message, false);
    throw error;
  }
}

/** Spec 30: 30 seconds per PDF. */
const FILL_DEADLINE_MS = 30_000;

async function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new RenderError("Filling the PDF took longer than 30 seconds.")),
          ms,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** A template as it's being edited, or as saved. */
export type Printable = Pick<
  TemplateRow,
  "kind" | "html" | "docx_path" | "page" | "settings"
>;

/** A template filled with a scope, as a PDF or Word file, and its name. */
export async function fillTemplate(
  admin: Client,
  template: Printable,
  scope: Scope,
  format: "pdf" | "docx",
  /** For signing (P3 spec 28): signing boxes print as links whose
   * places the signing request reads back (signatures/pdf.ts). */
  options: {
    markSignBoxes?: (html: string) => string;
    markWordBoxes?: (html: string) => string;
  } = {},
): Promise<{ bytes: Uint8Array; fileName: string; pages?: number }> {
  const settings = parseDocSettings(template.settings);
  const page = parseDocPage(template.page);
  const fileName = safeFileName(renderText(settings.fileName, scope), format);
  if (template.kind === "html") {
    const html = renderHtml(template.html ?? "", scope);
    const printed = await printPdf(
      options.markSignBoxes ? options.markSignBoxes(html) : html,
      {
        size: page.size,
        marginMm: page.marginMm,
        pageNumbers: page.pageNumbers,
        header: renderText(page.header, scope),
        footer: renderText(page.footer, scope),
      },
    );
    return { bytes: printed.bytes, fileName, pages: printed.pages };
  }
  const { data: file } = await admin.storage
    .from(TEMPLATES_BUCKET)
    .download(template.docx_path ?? "");
  if (!file)
    throw new RenderError("The Word template's file is missing. Upload it again.", false);
  const filled = fillDocx(new Uint8Array(await file.arrayBuffer()), scope);
  if (format === "docx") return { bytes: filled, fileName };
  const wordHtml = await docxToHtml(filled);
  const printed = await printPdf(
    options.markWordBoxes ? options.markWordBoxes(wordHtml) : wordHtml,
    {
      size: page.size,
      marginMm: page.marginMm,
      pageNumbers: page.pageNumbers,
    },
  );
  return { bytes: printed.bytes, fileName, pages: printed.pages };
}

/**
 * Two templates on one response made the same "Form name 2.pdf"
 * (round-two retest). With the default name, or a name another
 * template's file already has, the template's name is added:
 * "Form name 2 - Invoice.pdf". Both rows are queued together, so each
 * sees the other.
 */
async function distinctFileName(
  admin: Client,
  row: DocumentRow,
  fileName: string,
  template: { name: string; pattern: string },
): Promise<string> {
  if (!row.response_id || !template.name.trim()) return fileName;
  const own = templateIdOf(row);
  const { data: others } = await admin
    .from("generated_documents")
    .select("id, file_name, document_template_id, pdf_template_id")
    .eq("response_id", row.response_id)
    .neq("id", row.id);
  const fromOthers = (others ?? []).filter((o) => templateIdOf(o) !== own);
  if (fromOthers.length === 0) return fileName;
  const clash =
    template.pattern.trim() === DEFAULT_FILE_NAME ||
    fromOthers.some((o) => o.file_name === fileName);
  if (!clash) return fileName;
  const dot = fileName.lastIndexOf(".");
  const ext = fileName.slice(dot + 1) as "pdf" | "docx";
  return safeFileName(`${fileName.slice(0, dot)} - ${template.name.trim()}`, ext);
}

async function makeDocument(admin: Client, row: DocumentRow): Promise<void> {
  try {
    const [{ data: template }, { data: pdfTemplate }] = await Promise.all([
      row.document_template_id
        ? admin
            .from("document_templates")
            .select("*")
            .eq("id", row.document_template_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      row.pdf_template_id
        ? admin
            .from("pdf_templates")
            .select("*")
            .eq("id", row.pdf_template_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    if (!template && !pdfTemplate) {
      await finish(admin, row.id, {
        status: "failed",
        error: "The template was deleted.",
      });
      return;
    }
    if (!row.response_id) {
      await finish(admin, row.id, {
        status: "failed",
        error: "The response is no longer there.",
      });
      return;
    }
    // The month's documents (server rule 1): taken once, before making.
    // A test response (P3 spec 55) doesn't count.
    if (!row.counted && !row.is_test) {
      const taken = await takeQuota(admin, row.workspace_id, "documents");
      if (!taken) {
        const waited = Date.now() - new Date(row.created_at).getTime();
        if (waited > OVER_LIMIT_DAYS * 24 * 60 * 60_000) {
          await finish(admin, row.id, {
            status: "failed",
            error: "This month's documents were used up for 7 days, so it wasn't made.",
          });
        } else {
          await finish(admin, row.id, {
            status: "over_limit",
            error: "Waiting: this month's documents are used up.",
            // Back to the attempts it had: waiting isn't failing.
            attempts: Math.max(0, row.attempts - 1),
            next_attempt_at: new Date(Date.now() + 60 * 60_000).toISOString(),
          });
        }
        return;
      }
      await admin.from("generated_documents").update({ counted: true }).eq("id", row.id);
    }

    let bytes: Uint8Array;
    let fileName: string;
    let log: string[] = [];
    if (pdfTemplate) {
      const values = await pdfValuesForResponse(admin, row.response_id);
      const scope = await scopeForResponse(admin, row.response_id, false);
      ({ bytes, fileName, log } = await fillPdfTemplate(
        admin,
        pdfTemplate,
        values,
        scope,
      ));
    } else {
      const scope = await scopeForResponse(
        admin,
        row.response_id,
        template!.kind === "html",
      );
      ({ bytes, fileName } = await fillTemplate(
        admin,
        template!,
        scope,
        row.format as "pdf" | "docx",
      ));
    }
    fileName = await distinctFileName(admin, row, fileName, {
      name: (template ?? pdfTemplate)?.name ?? "",
      pattern: (template
        ? parseDocSettings(template.settings)
        : parsePdfSettings(pdfTemplate!.settings)
      ).fileName,
    });
    const path = documentPath(row);
    const { error: uploadError } = await admin.storage
      .from(DOCUMENTS_BUCKET)
      .upload(path, bytes, {
        contentType: MIME[row.format as "pdf" | "docx"],
        upsert: true,
      });
    if (uploadError)
      throw new RenderError(
        DOCUMENT_FAILED,
        true,
        `Couldn't store the document: ${uploadError.message}`,
      );
    await finish(admin, row.id, {
      status: "ready",
      storage_path: path,
      size_bytes: bytes.byteLength,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      file_name: fileName,
      ready_at: new Date().toISOString(),
      // What didn't fit or match ("Address didn't fit in its box on page 2").
      error: log.length ? log.slice(0, 20).join("\n") : null,
    });
    const settings = pdfTemplate
      ? parsePdfSettings(pdfTemplate.settings)
      : parseDocSettings(template!.settings);
    // Made after their confirmation email went: emailed on its own, once
    // (bug list HF-101; the ending page promised it).
    if (row.made_by === "trigger" && row.response_id && settings.attachConfirmation) {
      const responseId = row.response_id;
      await import("@/domains/notifications/confirmation")
        .then(({ sendDocumentFollowUp }) =>
          sendDocumentFollowUp(admin, responseId, row.id),
        )
        .catch((error) =>
          reportError(error, {
            operation: "documents.follow_up_email",
            responseId,
            formId: row.form_id,
          }),
        );
    }
    if (settings.drive) {
      await queueDriveCopy(
        admin,
        { ...row, storage_path: path, file_name: fileName },
        settings,
      ).catch((error) =>
        reportError(error, {
          operation: "documents.drive",
          responseId: row.response_id ?? undefined,
          formId: row.form_id,
        }),
      );
    }
  } catch (error) {
    const retry = !(error instanceof RenderError) || error.retry;
    // Owners see a message they can act on, or "Document failed. Try
    // again."; never a raw error (bug list HF-101).
    const message = error instanceof RenderError ? error.message : DOCUMENT_FAILED;
    if (retry && row.attempts <= RETRY_MINUTES.length) {
      const minutes = RETRY_MINUTES[Math.max(0, row.attempts - 1)];
      await finish(admin, row.id, {
        status: "queued",
        error: message,
        next_attempt_at: new Date(Date.now() + minutes * 60_000).toISOString(),
      });
    } else {
      await finish(admin, row.id, { status: "failed", error: message });
    }
    if (!(error instanceof RenderError) || error.detail) {
      reportError(error instanceof RenderError ? new Error(error.detail) : error, {
        operation: "documents.make",
        responseId: row.response_id ?? undefined,
        formId: row.form_id,
      });
    }
  }
}

/**
 * Makes due documents now and waits up to `waitMs`. On Vercel only the
 * printer's own function (/api/documents/run) carries Chromium, so it is
 * asked to (production at the app's address, a preview at its own; a
 * protected preview refuses and the documents wait for the next run).
 * Anywhere else (a local server, CI, tests) they're made right here.
 */
export async function runDocumentsNow(
  admin: Client,
  scope: { responseId?: string; documentId?: string },
  waitMs = 30_000,
): Promise<void> {
  const secret = process.env.CRON_SECRET;
  const base =
    process.env.VERCEL_ENV === "production"
      ? process.env.NEXT_PUBLIC_APP_URL
      : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : undefined;
  if (!process.env.VERCEL || !base || !secret) {
    await processDocuments(admin, scope);
    return;
  }
  try {
    await fetch(new URL("/api/documents/run", base), {
      method: "POST",
      headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: JSON.stringify(scope),
      signal: AbortSignal.timeout(waitMs),
    }).then((res) => res.body?.cancel());
  } catch {
    // Timed out or unreachable: the documents stay queued for the next run.
  }
}

// --- the respondent's download -------------------------------------------------

/** A link for the ending page: this document, this response, 24 hours. */
export function documentToken(
  documentId: string,
  responseId: string,
  now = Date.now(),
): string {
  const expires = Math.floor((now + ENDING_LINK_MS) / 1000);
  const sig = createHmac("sha256", signingKey("document-download"))
    .update(`${documentId}.${responseId}.${expires}`)
    .digest("base64url");
  return `${expires}.${sig}`;
}

export function verifyDocumentToken(
  token: string,
  documentId: string,
  responseId: string,
  now = Date.now(),
): boolean {
  const [exp, sig] = token.split(".");
  const expires = Number(exp);
  if (!Number.isInteger(expires) || !sig || expires * 1000 < now) return false;
  const expected = createHmac("sha256", signingKey("document-download"))
    .update(`${documentId}.${responseId}.${expires}`)
    .digest();
  let given: Buffer;
  try {
    given = Buffer.from(sig, "base64url");
  } catch {
    return false;
  }
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** What the ending page shows for its documents. */
export type EndingDocument = {
  id: string;
  token: string;
  buttonText: string;
  format: "pdf" | "docx";
  /** A confirmation email will carry it (the "taking longer" line). */
  emailed: boolean;
};

/** The documents a respondent may download on the ending page. */
export async function endingDocuments(
  admin: Client,
  rows: DocumentRow[],
  options: { confirmationEmail: boolean },
): Promise<EndingDocument[]> {
  if (!rows.some((r) => templateIdOf(r))) return [];
  const byId = await deliverySettings(admin, rows);
  const out: EndingDocument[] = [];
  for (const row of rows) {
    const id = templateIdOf(row);
    const settings = id ? byId.get(id) : null;
    if (!settings?.respondentDownload || !row.response_id) continue;
    out.push({
      id: row.id,
      token: documentToken(row.id, row.response_id),
      buttonText: settings.buttonText,
      format: row.format as "pdf" | "docx",
      emailed: options.confirmationEmail && settings.attachConfirmation,
    });
  }
  return out;
}

/** A signed storage link to a ready document. */
export async function signedDocumentUrl(
  admin: Client,
  row: Pick<DocumentRow, "storage_path" | "file_name">,
  seconds: number,
): Promise<string | null> {
  if (!row.storage_path) return null;
  const { data } = await admin.storage
    .from(DOCUMENTS_BUCKET)
    .createSignedUrl(row.storage_path, seconds, { download: row.file_name });
  return data?.signedUrl ?? null;
}

// --- emails -------------------------------------------------------------------

export type DocumentDelivery = {
  attachments: { filename: string; content: Uint8Array }[];
  /** Too big to attach: links valid 7 days. */
  links: { name: string; url: string }[];
  /** The documents it carries, to mark as emailed to the respondent. */
  ids: string[];
};

/** Attached up to 10 MB in all, as links beyond that. */
export async function deliverDocuments(
  admin: Client,
  picked: DocumentRow[],
): Promise<DocumentDelivery> {
  const delivery: DocumentDelivery = { attachments: [], links: [], ids: [] };
  const total = picked.reduce((sum, r) => sum + (r.size_bytes ?? 0), 0);
  for (const row of picked) {
    if (total <= ATTACH_MAX_BYTES && row.storage_path) {
      const { data } = await admin.storage
        .from(DOCUMENTS_BUCKET)
        .download(row.storage_path);
      if (data) {
        delivery.attachments.push({
          filename: row.file_name,
          content: new Uint8Array(await data.arrayBuffer()),
        });
        delivery.ids.push(row.id);
        continue;
      }
    }
    const url = await signedDocumentUrl(admin, row, EMAIL_LINK_SECONDS);
    if (url) {
      delivery.links.push({ name: row.file_name, url });
      delivery.ids.push(row.id);
    }
  }
  return delivery;
}

/** Records that the respondent has had these documents by email. */
export async function markEmailedToRespondent(admin: Client, ids: string[]) {
  if (!ids.length) return;
  await admin
    .from("generated_documents")
    .update({ respondent_emailed_at: new Date().toISOString() })
    .in("id", ids)
    .is("respondent_emailed_at", null);
}

/**
 * The ready documents an email should carry ("confirmation" for the
 * respondent, "owner" for new-response emails): the newest copy of each,
 * attached up to 10 MB in all, as links beyond that.
 */
export async function documentsForEmail(
  admin: Client,
  responseId: string,
  which: "confirmation" | "owner",
): Promise<DocumentDelivery> {
  const delivery: DocumentDelivery = { attachments: [], links: [], ids: [] };
  const { data: rows } = await admin
    .from("generated_documents")
    .select("*")
    .eq("response_id", responseId)
    .eq("status", "ready")
    .order("created_at", { ascending: false });
  if (!rows?.length) return delivery;
  const settings = await deliverySettings(admin, rows);
  const wanted = new Set(
    [...settings]
      .filter(([, s]) =>
        which === "confirmation" ? s.attachConfirmation : s.attachOwner,
      )
      .map(([id]) => id),
  );
  const newest = new Map<string, DocumentRow>();
  for (const row of rows) {
    const id = templateIdOf(row);
    if (!id || !wanted.has(id)) continue;
    const key = `${id}:${row.format}`;
    if (!newest.has(key)) newest.set(key, row);
  }
  return deliverDocuments(admin, [...newest.values()]);
}

// --- Google Drive ---------------------------------------------------------------

/**
 * Copies a ready document to the form's Google Drive folder (the form's
 * Drive app on its Integrations page), as a connectors job: retried like
 * any delivery, and never blocking the emails.
 */
async function queueDriveCopy(
  admin: Client,
  row: DocumentRow,
  settings: Pick<DocTemplateSettings, "driveByDate">,
): Promise<void> {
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
    action: "save_document",
    idempotencyKey: `google_drive:${link.id}:document:${row.id}`,
    responseId: row.response_id,
    linkId: link.id,
    payload: { documentId: row.id, byDate: settings.driveByDate },
  });
  await dispatchConnectorJobs(admin, { responseId: row.response_id });
}

/** An email with the documents' links (those too big to attach) added. */
export function withDocumentLinks<T extends { html: string; text: string }>(
  email: T,
  links: DocumentDelivery["links"],
): T {
  if (!links.length) return email;
  const esc = (t: string) =>
    t
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const items = links
    .map((l) => `<li><a href="${esc(l.url)}">${esc(l.name)}</a></li>`)
    .join("");
  const block = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#3d4048;padding:16px 0;"><p style="margin:0 0 6px 0;">Your documents (the links work for 7 days):</p><ul style="margin:0;padding-left:18px;">${items}</ul></div>`;
  const html = email.html.includes("</body>")
    ? email.html.replace("</body>", `${block}</body>`)
    : `${email.html}${block}`;
  const text = `${email.text}\n\nYour documents (the links work for 7 days):\n${links
    .map((l) => `${l.name}: ${l.url}`)
    .join("\n")}`;
  return { ...email, html, text };
}
