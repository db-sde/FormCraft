import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { Entitlements } from "@/domains/billing/entitlements";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { cleanAddress, defaultSender, type Send } from "@/domains/notifications/mailer";
import { checkTemplate, type Problem } from "./language";
import { inspectDocx, renameInDocx } from "./docx";
import {
  answerQuestions,
  freezeKeys,
  KEY_PATTERN,
  knownTags,
  renameInTemplate,
  tagKeys,
  type SavedKeys,
} from "./keys";
import {
  DocPage,
  DocTemplateSettings,
  HTML_MAX_BYTES,
  type DocPage as DocPageType,
  type DocTemplateSettings as Settings,
} from "./settings";
import { TEMPLATES_BUCKET, type TemplateRow } from "./jobs";

type Client = SupabaseClient<Database>;

/**
 * Document templates on a form (P3 spec 29): saving (tags checked against
 * the form's questions, keys frozen), deleting, renaming a tag key, and
 * the one email when a template uses a question no longer on the form.
 * The service role writes after the caller checked the member is an
 * editor; members read through RLS.
 */

export type Saved =
  | { ok: true; id: string; version: number; warnings: string[] }
  | { ok: false; message: string; problems?: Problem[] };

export async function savedKeysOf(client: Client, formId: string): Promise<SavedKeys> {
  const { data } = await client
    .from("forms")
    .select("document_tag_keys")
    .eq("id", formId)
    .maybeSingle();
  return (data?.document_tag_keys ?? {}) as SavedKeys;
}

/** Saves the form's keys for every current question (so titles changed
 * later keep them). */
async function freeze(
  admin: Client,
  formId: string,
  schema: FormSchemaV1,
): Promise<SavedKeys> {
  const saved = await savedKeysOf(admin, formId);
  const frozen = freezeKeys(schema, saved);
  if (JSON.stringify(frozen) !== JSON.stringify(saved)) {
    await admin
      .from("forms")
      .update({ document_tag_keys: frozen as Json })
      .eq("id", formId);
  }
  return frozen;
}

function hasEmailQuestion(schema: FormSchemaV1): boolean {
  return schema.questions.some(
    (q) =>
      q.type === "email" ||
      (q.type === "contact_info" && q.settings.fields.includes("email")),
  );
}

/** Rules that settings must follow whatever the template. */
function settingsProblem(
  kind: "html" | "docx",
  settings: Settings,
  schema: FormSchemaV1,
): string | null {
  if (kind === "html" && settings.output !== "pdf")
    return "HTML templates make PDFs only.";
  if (settings.trigger === "matching" && !settings.condition) {
    return "Choose which responses make this document, or make it for every response.";
  }
  if (settings.attachConfirmation && !hasEmailQuestion(schema)) {
    return "Attaching it to the confirmation email needs an email question on the form.";
  }
  return null;
}

export type TemplateInput = {
  id?: string;
  name: string;
  kind: "html" | "docx";
  html?: string;
  page: unknown;
  settings: unknown;
  /** A Word file just uploaded (already stored), replacing the old one. */
  docx?: { path: string; name: string; bytes: Uint8Array };
};

/** Creates or updates a template. Unknown tags block saving. */
export async function saveTemplate(
  admin: Client,
  ctx: {
    workspaceId: string;
    formId: string;
    userId: string;
    schema: FormSchemaV1;
    entitlements: Entitlements;
  },
  input: TemplateInput,
  hooks: { store?: () => Promise<void> } = {},
): Promise<Saved> {
  if (!ctx.entitlements.document_templates) {
    return { ok: false, message: "Documents from your own templates are on Pro and up." };
  }
  const name = input.name.trim().slice(0, 80);
  if (!name) return { ok: false, message: "Give the template a name." };
  const page = DocPage.safeParse(input.page ?? {});
  if (!page.success) return { ok: false, message: "Check the page settings." };
  const settings = DocTemplateSettings.safeParse(input.settings ?? {});
  if (!settings.success) return { ok: false, message: "Check the template's settings." };
  const settingsError = settingsProblem(input.kind, settings.data, ctx.schema);
  if (settingsError) return { ok: false, message: settingsError };

  const existing = input.id
    ? (
        await admin
          .from("document_templates")
          .select("*")
          .eq("id", input.id)
          .eq("form_id", ctx.formId)
          .maybeSingle()
      ).data
    : null;
  if (input.id && !existing) return { ok: false, message: "That template is gone." };
  if (existing && existing.kind !== input.kind) {
    return {
      ok: false,
      message: "A template's kind can't change. Make a new template instead.",
    };
  }
  if (!existing) {
    const { count } = await admin
      .from("document_templates")
      .select("id", { count: "exact", head: true })
      .eq("form_id", ctx.formId);
    const limit = ctx.entitlements.document_templates_per_form;
    if (limit !== null && (count ?? 0) >= limit) {
      return {
        ok: false,
        message: `A form can have ${limit} document templates on this plan. Delete one first.`,
      };
    }
  }

  const keys = await freeze(admin, ctx.formId, ctx.schema);
  const known = knownTags(ctx.schema, keys);
  // Header and footer lines take tags too.
  const marginCheck = checkTemplate(
    `${page.data.header}\n${page.data.footer}\n${settings.data.fileName}`,
    known,
  );
  if (marginCheck.problems.length) {
    return {
      ok: false,
      message: "The file name, header or footer has a tag Haikuform doesn't know.",
      problems: marginCheck.problems.map((p) => ({
        ...p,
        message: p.message.replace(/ on line \d+/, ""),
      })),
    };
  }

  let used: string[] = [];
  let warnings: string[] = (existing?.warnings as string[] | null) ?? [];
  let html: string | null = null;
  let docxPath = existing?.docx_path ?? null;
  let docxName = existing?.docx_name ?? null;
  if (input.kind === "html") {
    html = input.html ?? "";
    if (new TextEncoder().encode(html).byteLength > HTML_MAX_BYTES) {
      return { ok: false, message: "The template is over 200 KB. Make it shorter." };
    }
    if (!html.trim()) return { ok: false, message: "The template is empty." };
    const check = checkTemplate(html, known);
    if (check.problems.length) {
      return { ok: false, message: check.problems[0].message, problems: check.problems };
    }
    used = check.used;
    warnings = [];
  } else {
    let bytes = input.docx?.bytes ?? null;
    if (!bytes && docxPath) {
      const { data } = await admin.storage.from(TEMPLATES_BUCKET).download(docxPath);
      bytes = data ? new Uint8Array(await data.arrayBuffer()) : null;
    }
    if (!bytes) return { ok: false, message: "Upload a Word file (.docx)." };
    const inspection = inspectDocx(bytes, known);
    if (inspection.problems.length) {
      return {
        ok: false,
        message: inspection.problems[0].message,
        problems: inspection.problems,
      };
    }
    used = inspection.check.used;
    warnings = inspection.warnings;
    if (input.docx) {
      docxPath = input.docx.path;
      docxName = input.docx.name;
    }
  }

  // A new Word file is stored only once it passed every check.
  if (input.docx && hooks.store) await hooks.store();

  const contentChanged =
    !existing ||
    existing.html !== html ||
    existing.docx_path !== docxPath ||
    Boolean(input.docx) ||
    JSON.stringify(existing.page) !== JSON.stringify(page.data);
  const row = {
    name,
    kind: input.kind,
    html,
    docx_path: docxPath,
    docx_name: docxName,
    page: page.data as unknown as Json,
    settings: settings.data as unknown as Json,
    tags_used: used,
    warnings: warnings as unknown as Json,
    updated_by: ctx.userId,
    updated_at: new Date().toISOString(),
  };
  if (existing) {
    const version = contentChanged ? existing.version + 1 : existing.version;
    const { error } = await admin
      .from("document_templates")
      .update({ ...row, version, missing_notified: [] })
      .eq("id", existing.id);
    if (error) throw error;
    // The old Word file, replaced by a new upload.
    if (input.docx && existing.docx_path && existing.docx_path !== docxPath) {
      await admin.storage.from(TEMPLATES_BUCKET).remove([existing.docx_path]);
    }
    return { ok: true, id: existing.id, version, warnings };
  }
  const { data, error } = await admin
    .from("document_templates")
    .insert({
      ...row,
      workspace_id: ctx.workspaceId,
      form_id: ctx.formId,
      created_by: ctx.userId,
    })
    .select("id, version")
    .single();
  if (error) throw error;
  return { ok: true, id: data.id, version: data.version, warnings };
}

export async function deleteTemplate(
  admin: Client,
  formId: string,
  id: string,
): Promise<boolean> {
  const { data } = await admin
    .from("document_templates")
    .delete()
    .eq("id", id)
    .eq("form_id", formId)
    .select("docx_path")
    .maybeSingle();
  if (!data) return false;
  if (data.docx_path) await admin.storage.from(TEMPLATES_BUCKET).remove([data.docx_path]);
  return true;
}

/**
 * Renames a question's tag key and updates the form's templates to
 * match. A Word file where Word split the tag into pieces can't be
 * rewritten; those are named so the owner can fix them in Word.
 */
export async function renameTagKey(
  admin: Client,
  input: { formId: string; schema: FormSchemaV1; questionId: string; key: string },
): Promise<{ ok: true; notUpdated: string[] } | { ok: false; message: string }> {
  const key = input.key.trim();
  if (!KEY_PATTERN.test(key)) {
    return {
      ok: false,
      message:
        "Keys start with a letter and use lowercase letters, numbers and _ (up to 40).",
    };
  }
  if (!answerQuestions(input.schema).some((q) => q.id === input.questionId)) {
    return { ok: false, message: "That question isn't on the form." };
  }
  const saved = freezeKeys(input.schema, await savedKeysOf(admin, input.formId));
  const old = tagKeys(input.schema, saved).get(input.questionId);
  if (!old) return { ok: false, message: "That question isn't on the form." };
  if (old === key) return { ok: true, notUpdated: [] };
  if (Object.entries(saved).some(([id, k]) => k === key && id !== input.questionId)) {
    return { ok: false, message: `Another question already uses “${key}”.` };
  }
  await admin
    .from("forms")
    .update({ document_tag_keys: { ...saved, [input.questionId]: key } as Json })
    .eq("id", input.formId);

  const notUpdated: string[] = [];
  const { data: templates } = await admin
    .from("document_templates")
    .select("*")
    .eq("form_id", input.formId);
  for (const template of templates ?? []) {
    if (!template.tags_used.includes(`answer.${old}`)) continue;
    const tags = template.tags_used.map((t) =>
      t === `answer.${old}` ? `answer.${key}` : t,
    );
    if (template.kind === "html") {
      await admin
        .from("document_templates")
        .update({
          html: renameInTemplate(template.html ?? "", old, key),
          tags_used: tags,
        })
        .eq("id", template.id);
      continue;
    }
    const { data: file } = template.docx_path
      ? await admin.storage.from(TEMPLATES_BUCKET).download(template.docx_path)
      : { data: null };
    const renamed = file
      ? renameInDocx(new Uint8Array(await file.arrayBuffer()), old, key)
      : null;
    const stillOld =
      !renamed ||
      inspectDocx(renamed, [`answer.${key}`]).check.used.includes(`answer.${old}`);
    if (renamed && template.docx_path) {
      await admin.storage.from(TEMPLATES_BUCKET).update(template.docx_path, renamed, {
        contentType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        upsert: true,
      });
    }
    if (stillOld) notUpdated.push(template.name);
    else {
      await admin
        .from("document_templates")
        .update({ tags_used: tags })
        .eq("id", template.id);
    }
  }
  return { ok: true, notUpdated };
}

/** Tags a template uses that the form no longer has. */
export function missingTags(
  template: Pick<TemplateRow, "tags_used">,
  known: readonly string[],
): string[] {
  const set = new Set(known);
  return template.tags_used.filter((t) => !set.has(t));
}

/**
 * After a publish: a template using a question that's gone gets one
 * email to whoever last saved it (until it's saved again). Documents
 * print those tags empty meanwhile.
 */
export async function notifyMissingTags(
  admin: Client,
  formId: string,
  schema: FormSchemaV1,
  send: Send | null = defaultSender(),
): Promise<number> {
  const { data: templates } = await admin
    .from("document_templates")
    .select("id, name, tags_used, missing_notified, updated_by, created_by")
    .eq("form_id", formId);
  if (!templates?.length) return 0;
  const keys = await savedKeysOf(admin, formId);
  const known = knownTags(schema, keys);
  const { data: form } = await admin
    .from("forms")
    .select("title")
    .eq("id", formId)
    .maybeSingle();
  let sent = 0;
  for (const template of templates) {
    const missing = missingTags(template, known).filter(
      (t) => !template.missing_notified.includes(t),
    );
    if (!missing.length) continue;
    // Recorded first: one email, even if two publishes race.
    await admin
      .from("document_templates")
      .update({ missing_notified: [...template.missing_notified, ...missing] })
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
    const list = missing.map((t) => `{{${t}}}`).join(", ");
    const title = form?.title ?? "your form";
    const text = `The document template “${template.name}” on “${title}” uses ${list}, which ${missing.length === 1 ? "is" : "are"} no longer on the form. Documents print ${missing.length === 1 ? "it" : "them"} empty until you change the template.`;
    const result = await send({
      to: [to],
      subject: `A document template uses a question that's gone`,
      html: renderEmailHtml({
        tag: "Document templates",
        tagColor: "#fdecc8",
        title: "A template needs a look",
        body: text,
        fine: "You get this once per missing question. Saving the template again resets it.",
      }),
      text,
      idempotencyKey: `doc-missing:${template.id}:${missing.join(",")}`.slice(0, 250),
    });
    if (result.ok) sent += 1;
  }
  return sent;
}

export type DocPageValue = DocPageType;
