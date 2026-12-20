import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import type { Entitlements } from "@/domains/billing/entitlements";
import { createOption, createQuestion } from "@/domains/forms/builder";
import { blankFormSchema, createFormWithDraft } from "@/domains/forms/queries";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { cleanAddress, defaultSender, type Send } from "@/domains/notifications/mailer";
import { checkTemplate } from "@/domains/doc-templates/language";
import { answerQuestions, freezeKeys, knownTags } from "@/domains/doc-templates/keys";
import { savedKeysOf } from "@/domains/doc-templates/manage";
import { TEMPLATES_BUCKET, type PdfTemplateRow } from "@/domains/doc-templates/jobs";
import {
  DRAWN_KINDS,
  MAX_FIELDS,
  PdfField,
  PdfLink,
  PdfTemplateSettings,
  parseFields,
  parseLinks,
  questionFits,
  readingOrder,
  titleFor,
  concept,
  fitHint,
  type PdfLinks,
} from "./fields";
import { carryLinks, PdfReadError, readPdf } from "./read";

type Client = SupabaseClient<Database>;

/**
 * Fillable PDFs on a form (P3 spec 30): uploading (and new versions that
 * keep their links), saving links, drawn fields and settings (each link
 * checked against the form's questions here, whatever the mapper sent),
 * deleting, "Make a form from this PDF", and the one email when a linked
 * question is deleted. The service role writes after the caller checked
 * the member is an editor; members read through RLS.
 */

export type PdfCtx = {
  workspaceId: string;
  formId: string;
  userId: string;
  schema: FormSchemaV1;
  entitlements: Entitlements;
};

export type Failed = { ok: false; message: string };

const PLAN_MESSAGE = "Fillable PDFs are on Pro and up.";

function sha256(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

/** "Scholarship application.pdf" -> "Scholarship application". */
export function nameFromFile(fileName: string): string {
  return (
    fileName
      .replace(/\.pdf$/i, "")
      .replace(/[\u0000-\u001f]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "PDF"
  );
}

export type Uploaded =
  | {
      ok: true;
      id: string;
      version: number;
      fields: number;
      noFields: boolean;
      added: string[];
      removed: string[];
    }
  | Failed;

/**
 * A new fillable PDF, or a new version of one (`id`): read and checked
 * before anything is stored. A new version keeps the links of fields
 * with the same name and kind, and the boxes the owner drew.
 */
export async function uploadPdf(
  admin: Client,
  ctx: PdfCtx,
  input: { id?: string; fileName: string; bytes: Uint8Array },
): Promise<Uploaded> {
  if (!ctx.entitlements.document_templates) return { ok: false, message: PLAN_MESSAGE };
  const existing = input.id
    ? (
        await admin
          .from("pdf_templates")
          .select("*")
          .eq("id", input.id)
          .eq("form_id", ctx.formId)
          .maybeSingle()
      ).data
    : null;
  if (input.id && !existing) return { ok: false, message: "That PDF is gone." };
  if (!existing) {
    const { count } = await admin
      .from("pdf_templates")
      .select("id", { count: "exact", head: true })
      .eq("form_id", ctx.formId);
    const limit = ctx.entitlements.pdf_templates_per_form;
    if (limit !== null && (count ?? 0) >= limit) {
      return {
        ok: false,
        message: `A form can have ${limit} fillable PDFs on this plan. Delete one first.`,
      };
    }
  }
  let info;
  try {
    info = await readPdf(input.bytes);
  } catch (error) {
    if (error instanceof PdfReadError) return { ok: false, message: error.message };
    throw error;
  }

  const path = `${ctx.workspaceId}/${ctx.formId}/${randomUUID()}.pdf`;
  const { error: storeError } = await admin.storage
    .from(TEMPLATES_BUCKET)
    .upload(path, input.bytes, { contentType: "application/pdf" });
  if (storeError) throw storeError;
  const sourceName =
    input.fileName.replace(/[\u0000-\u001f]/g, "").slice(0, 200) || "PDF.pdf";
  const source = {
    source_path: path,
    source_name: sourceName,
    source_sha256: sha256(input.bytes),
    source_bytes: input.bytes.byteLength,
    page_count: info.pageCount,
    page_sizes: info.pageSizes as unknown as Json,
  };
  try {
    if (!existing) {
      const { data, error } = await admin
        .from("pdf_templates")
        .insert({
          workspace_id: ctx.workspaceId,
          form_id: ctx.formId,
          name: nameFromFile(sourceName),
          ...source,
          fields: info.fields as unknown as Json,
          links: {},
          settings: PdfTemplateSettings.parse({}) as unknown as Json,
          created_by: ctx.userId,
          updated_by: ctx.userId,
        })
        .select("id, version")
        .single();
      if (error) throw error;
      return {
        ok: true,
        id: data.id,
        version: data.version,
        fields: info.fields.length,
        noFields: info.noFields,
        added: [],
        removed: [],
      };
    }
    const before = parseFields(existing.fields);
    // Drawn boxes stay, on pages the new file still has.
    const drawn = before.filter((f) => f.drawn && f.page < info.pageCount);
    const after = [...info.fields, ...drawn];
    if (after.length > MAX_FIELDS) {
      await admin.storage.from(TEMPLATES_BUCKET).remove([path]);
      return {
        ok: false,
        message: `This PDF and your drawn boxes make ${after.length} fields. We can fill up to ${MAX_FIELDS}.`,
      };
    }
    const carried = carryLinks(before, after, parseLinks(existing.links));
    const { data, error } = await admin
      .from("pdf_templates")
      .update({
        ...source,
        fields: after as unknown as Json,
        links: carried.links as unknown as Json,
        version: existing.version + 1,
        updated_by: ctx.userId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .select("id, version")
      .single();
    if (error) throw error;
    return {
      ok: true,
      id: data.id,
      version: data.version,
      fields: after.length,
      noFields: after.length === 0,
      added: carried.added,
      removed: carried.removed,
    };
  } catch (error) {
    // The row wasn't written: the file isn't kept.
    await admin.storage.from(TEMPLATES_BUCKET).remove([path]);
    throw error;
  }
}

function hasEmailQuestion(schema: FormSchemaV1): boolean {
  return schema.questions.some(
    (q) =>
      q.type === "email" ||
      (q.type === "contact_info" && q.settings.fields.includes("email")),
  );
}

export type SaveInput = {
  id: string;
  name: string;
  /** The boxes the owner drew (built-in fields come from the file). */
  drawn: unknown;
  links: unknown;
  settings: unknown;
};

export type SavedPdf = { ok: true; id: string; version: number } | Failed;

/** Saves links, drawn boxes and settings, all checked here. */
export async function savePdfTemplate(
  admin: Client,
  ctx: PdfCtx,
  input: SaveInput,
): Promise<SavedPdf> {
  if (!ctx.entitlements.document_templates) return { ok: false, message: PLAN_MESSAGE };
  const { data: existing } = await admin
    .from("pdf_templates")
    .select("*")
    .eq("id", input.id)
    .eq("form_id", ctx.formId)
    .maybeSingle();
  if (!existing) return { ok: false, message: "That PDF is gone." };
  const name = input.name.trim().slice(0, 80);
  if (!name) return { ok: false, message: "Give the PDF a name." };

  const settings = PdfTemplateSettings.safeParse(input.settings ?? {});
  if (!settings.success) return { ok: false, message: "Check the PDF's settings." };
  if (settings.data.trigger === "matching" && !settings.data.condition)
    return {
      ok: false,
      message: "Choose which responses fill this PDF, or fill it for every response.",
    };
  if (settings.data.attachConfirmation && !hasEmailQuestion(ctx.schema))
    return {
      ok: false,
      message:
        "Attaching it to the confirmation email needs an email question on the form.",
    };

  // Drawn boxes: checked one by one against the file's pages.
  const sizes = (existing.page_sizes as [number, number][] | null) ?? [];
  const builtIn = parseFields(existing.fields).filter((f) => !f.drawn);
  const drawnRaw = Array.isArray(input.drawn) ? input.drawn : [];
  const drawn: PdfField[] = [];
  for (const raw of drawnRaw) {
    const parsed = PdfField.safeParse(raw);
    if (!parsed.success) return { ok: false, message: "A drawn box couldn't be read." };
    const f = { ...parsed.data, drawn: true };
    const size = sizes[f.page];
    if (
      !/^d_[A-Za-z0-9_-]{4,40}$/.test(f.id) ||
      !(DRAWN_KINDS as readonly string[]).includes(f.kind) ||
      !size ||
      f.rect[2] < 4 ||
      f.rect[3] < 4 ||
      f.rect[0] < 0 ||
      f.rect[1] < 0 ||
      f.rect[0] + f.rect[2] > size[0] + 1 ||
      f.rect[1] + f.rect[3] > size[1] + 1
    ) {
      return { ok: false, message: `The drawn box “${f.pdfName}” isn't on its page.` };
    }
    delete f.options;
    delete f.more;
    drawn.push(f);
  }
  const fields = [...builtIn, ...drawn];
  if (fields.length > MAX_FIELDS)
    return { ok: false, message: `A PDF can have up to ${MAX_FIELDS} fields.` };
  if (new Set(fields.map((f) => f.id)).size !== fields.length)
    return { ok: false, message: "Two fields have the same name." };

  // Links: each to a field of this PDF, and an answer that fits it.
  const byId = new Map(fields.map((f) => [f.id, f]));
  const questions = new Map(answerQuestions(ctx.schema).map((q) => [q.id, q]));
  const links: PdfLinks = {};
  const rawLinks =
    input.links && typeof input.links === "object"
      ? (input.links as Record<string, unknown>)
      : {};
  for (const [fieldId, raw] of Object.entries(rawLinks)) {
    const field = byId.get(fieldId);
    if (!field) continue; // a field that's gone with a new version
    const parsed = PdfLink.safeParse(raw);
    if (!parsed.success)
      return { ok: false, message: `Check what fills ${field.pdfName}.` };
    const link = parsed.data;
    if (link.source.kind === "question") {
      const q = questions.get(link.source.questionId);
      if (!q)
        return {
          ok: false,
          message: `${field.pdfName} is linked to a question that isn't on the form.`,
        };
      if (!questionFits(field, q.type))
        return {
          ok: false,
          message: `“${q.label}” can't fill ${field.pdfName}. ${fitHint(field)}`,
        };
    }
    if (link.source.kind === "meta" && field.kind === "signature")
      return { ok: false, message: fitHint(field) };
    links[fieldId] = link;
  }

  // The file name takes tags, like a document template's.
  const keys = freezeKeys(ctx.schema, await savedKeysOf(admin, ctx.formId));
  const fileCheck = checkTemplate(settings.data.fileName, knownTags(ctx.schema, keys));
  if (fileCheck.problems.length)
    return {
      ok: false,
      message: fileCheck.problems[0].message.replace(/ on line \d+/, ""),
    };
  await admin
    .from("forms")
    .update({ document_tag_keys: keys as Json })
    .eq("id", ctx.formId);

  const changed =
    JSON.stringify(parseLinks(existing.links)) !== JSON.stringify(links) ||
    JSON.stringify(parseFields(existing.fields)) !== JSON.stringify(fields) ||
    JSON.stringify(existing.settings) !== JSON.stringify(settings.data);
  const version = changed ? existing.version + 1 : existing.version;
  const { error } = await admin
    .from("pdf_templates")
    .update({
      name,
      fields: fields as unknown as Json,
      links: links as unknown as Json,
      settings: settings.data as unknown as Json,
      version,
      // Saving again resets the "question gone" email.
      missing_notified: [],
      updated_by: ctx.userId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", existing.id);
  if (error) throw error;
  return { ok: true, id: existing.id, version };
}

export async function deletePdfTemplate(
  admin: Client,
  formId: string,
  id: string,
): Promise<boolean> {
  const { data } = await admin
    .from("pdf_templates")
    .delete()
    .eq("id", id)
    .eq("form_id", formId)
    .select("id");
  return Boolean(data?.length);
}

// --- "Make a form from this PDF" ---------------------------------------------------

/** About three lines of text: a box taller than this asks a long answer. */
const LONG_TEXT_HEIGHT = 40;

/** The question a field asks. */
export function questionForField(field: PdfField, order: number): QuestionV1 {
  const title = titleFor(field);
  const make = (type: Parameters<typeof createQuestion>[0]) => {
    const q = createQuestion(type, order);
    q.label = title;
    return q;
  };
  switch (field.kind) {
    case "checkbox":
      return make("yes_no");
    case "radio":
    case "dropdown":
    case "list": {
      const q = make("single_select");
      const options = (field.options ?? []).filter((o) => o.trim()).slice(0, 200);
      if (q.type === "single_select" && options.length) {
        q.settings = { ...q.settings, options: options.map((o) => createOption(o)) };
      }
      return q;
    }
    case "date":
      return make("date");
    case "signature":
      return make("signature");
    default: {
      // An email field asks for an email, so "Attach to the confirmation
      // email" has an address to use (bug list HF-104); a phone field a
      // phone number, a date of birth a date.
      const means =
        concept(field.pdfName) ?? (field.tooltip ? concept(field.tooltip) : null);
      if (means === "email") return make("email");
      if (means === "phone" && !field.combCells) return make("phone");
      if (means === "dob") return make("date");
      if (field.multiline || field.rect[3] > LONG_TEXT_HEIGHT) return make("long_text");
      return make("short_text");
    }
  }
}

/**
 * A form's schema from a PDF's fields: one question per field the owner
 * hasn't filled another way (fixed text, a response detail or left
 * empty), in reading order, one classic page per PDF page. Returns the
 * schema and each field's question.
 */
export function schemaFromPdf(
  title: string,
  pageCount: number,
  fields: PdfField[],
  links: PdfLinks,
): { schema: FormSchemaV1; questionOf: Map<string, string> } {
  const base = blankFormSchema(title);
  const asked = readingOrder(
    fields.filter((f) => {
      const source = links[f.id]?.source;
      return !source || source.kind === "question";
    }),
  );
  const questions: QuestionV1[] = [];
  const questionOf = new Map<string, string>();
  let page = -1;
  for (const field of asked) {
    if (field.page !== page) {
      if (page !== -1) {
        const brk = createQuestion("page_break", questions.length);
        brk.label = "";
        questions.push(brk);
      }
      page = field.page;
    }
    const q = questionForField(field, questions.length);
    questions.push(q);
    questionOf.set(field.id, q.id);
  }
  void pageCount;
  return {
    schema: {
      ...base,
      meta: { ...base.meta, title, layout: "classic" },
      // "Page 1 of 3" above each page.
      theme: { ...base.theme, progressLabel: "count" },
      questions,
    },
    questionOf,
  };
}

export type Made = { ok: true; formId: string } | Failed;

/**
 * "Make a form from this PDF": a new draft form whose every response
 * fills a copy of the PDF (respondent download on, with the note at the
 * top). Making it twice makes two forms; the first is never changed.
 * The form, its questions and the PDF's links are made together: if any
 * part fails, the new form is removed again.
 */
export async function makeFormFromPdf(
  admin: Client,
  user: Client,
  ctx: PdfCtx,
  templateId: string,
): Promise<Made> {
  if (!ctx.entitlements.document_templates) return { ok: false, message: PLAN_MESSAGE };
  const { data: template } = await admin
    .from("pdf_templates")
    .select("*")
    .eq("id", templateId)
    .eq("form_id", ctx.formId)
    .maybeSingle();
  if (!template) return { ok: false, message: "That PDF is gone." };
  const fields = parseFields(template.fields);
  const links = parseLinks(template.links);
  const { schema, questionOf } = schemaFromPdf(
    template.name,
    template.page_count,
    fields,
    links,
  );
  if (questionOf.size === 0)
    return {
      ok: false,
      message:
        "This PDF has no fields to ask about. Draw boxes where the answers should go.",
    };

  const { id: formId } = await createFormWithDraft(
    user,
    ctx.workspaceId,
    ctx.userId,
    template.name,
    schema,
  );
  const path = `${ctx.workspaceId}/${formId}/${randomUUID()}.pdf`;
  try {
    const { error: copyError } = await admin.storage
      .from(TEMPLATES_BUCKET)
      .copy(template.source_path, path);
    if (copyError) throw copyError;
    const madeLinks: PdfLinks = {};
    for (const field of fields) {
      const questionId = questionOf.get(field.id);
      const own = links[field.id];
      if (questionId) {
        madeLinks[field.id] = {
          source: { kind: "question", questionId },
          fontSize: own?.fontSize ?? "auto",
          align: own?.align ?? "left",
          caps: own?.caps ?? false,
          ...(field.kind === "checkbox" ? { checkedWhen: "Yes" } : {}),
        };
      } else if (own) {
        madeLinks[field.id] = own;
      }
    }
    const settings = PdfTemplateSettings.parse({
      ...((template.settings as object | null) ?? {}),
      trigger: "every",
      condition: undefined,
      respondentDownload: true,
      showNote: true,
      // A new form has no email question yet.
      attachConfirmation: false,
    });
    const { error } = await admin.from("pdf_templates").insert({
      workspace_id: ctx.workspaceId,
      form_id: formId,
      name: template.name,
      source_path: path,
      source_name: template.source_name,
      source_sha256: template.source_sha256,
      source_bytes: template.source_bytes,
      page_count: template.page_count,
      page_sizes: template.page_sizes,
      fields: fields as unknown as Json,
      links: madeLinks as unknown as Json,
      settings: settings as unknown as Json,
      created_by: ctx.userId,
      updated_by: ctx.userId,
    });
    if (error) throw error;
    await admin
      .from("pdf_templates")
      .update({ made_form_id: formId })
      .eq("id", template.id);
    return { ok: true, formId };
  } catch (error) {
    await admin.storage.from(TEMPLATES_BUCKET).remove([path]);
    await admin.from("forms").delete().eq("id", formId);
    throw error;
  }
}

// --- the note on a form made from a PDF ----------------------------------------------

/** "This form fills in Scholarship application.pdf. …" for the runtime. */
export async function pdfNoteFor(admin: Client, formId: string): Promise<string | null> {
  const { data } = await admin
    .from("pdf_templates")
    .select("source_name, settings")
    .eq("form_id", formId)
    .order("created_at")
    .limit(5);
  for (const row of data ?? []) {
    const settings = PdfTemplateSettings.safeParse(row.settings ?? {});
    if (!settings.success || !settings.data.showNote) continue;
    return settings.data.respondentDownload
      ? `This form fills in ${row.source_name}. You can download the filled PDF at the end.`
      : `This form fills in ${row.source_name}.`;
  }
  return null;
}

// --- a linked question deleted ---------------------------------------------------------

/** Fields linked to questions no longer on the form. */
export function brokenLinks(
  template: Pick<PdfTemplateRow, "links" | "fields">,
  schema: FormSchemaV1,
): { fieldId: string; pdfName: string; questionId: string }[] {
  const present = new Set(answerQuestions(schema).map((q) => q.id));
  const names = new Map(parseFields(template.fields).map((f) => [f.id, f.pdfName]));
  const out: { fieldId: string; pdfName: string; questionId: string }[] = [];
  for (const [fieldId, link] of Object.entries(parseLinks(template.links))) {
    if (link.source.kind !== "question" || present.has(link.source.questionId)) continue;
    out.push({
      fieldId,
      pdfName: names.get(fieldId) ?? fieldId,
      questionId: link.source.questionId,
    });
  }
  return out;
}

/**
 * After a publish: a fillable PDF with a field linked to a question
 * that's gone gets one email to whoever last saved it (until it's saved
 * again). The field prints empty meanwhile and shows "Not linked".
 */
export async function notifyBrokenPdfLinks(
  admin: Client,
  formId: string,
  schema: FormSchemaV1,
  send: Send | null = defaultSender(),
): Promise<number> {
  const { data: templates } = await admin
    .from("pdf_templates")
    .select("id, name, fields, links, missing_notified, updated_by, created_by")
    .eq("form_id", formId);
  if (!templates?.length) return 0;
  const { data: form } = await admin
    .from("forms")
    .select("title")
    .eq("id", formId)
    .maybeSingle();
  let sent = 0;
  for (const template of templates) {
    const broken = brokenLinks(template, schema).filter(
      (b) => !template.missing_notified.includes(b.questionId),
    );
    if (!broken.length) continue;
    // Recorded first: one email, even if two publishes race.
    await admin
      .from("pdf_templates")
      .update({
        missing_notified: [
          ...template.missing_notified,
          ...broken.map((b) => b.questionId),
        ],
      })
      .eq("id", template.id);
    const userId = template.updated_by ?? template.created_by;
    if (!userId || !send) continue;
    const { data: profile } = await admin
      .from("profiles")
      .select("email")
      .eq("id", userId)
      .maybeSingle();
    const to = cleanAddress(profile?.email);
    if (!to) continue;
    const list = broken.map((b) => b.pdfName).join(", ");
    const title = form?.title ?? "your form";
    const text = `In the fillable PDF “${template.name}” on “${title}”, ${broken.length === 1 ? "the field" : "the fields"} ${list} ${broken.length === 1 ? "was" : "were"} linked to a question that's no longer on the form. ${broken.length === 1 ? "It prints" : "They print"} empty until you link ${broken.length === 1 ? "it" : "them"} again.`;
    const result = await send({
      to: [to],
      subject: "A fillable PDF has a field that's no longer linked",
      html: renderEmailHtml({
        tag: "Fillable PDFs",
        tagColor: "#fdecc8",
        title: "A PDF needs a look",
        body: text,
        fine: "You get this once per deleted question. Saving the PDF again resets it.",
      }),
      text,
      idempotencyKey:
        `pdf-missing:${template.id}:${broken.map((b) => b.questionId).join(",")}`.slice(
          0,
          250,
        ),
    });
    if (result.ok) sent += 1;
  }
  return sent;
}
