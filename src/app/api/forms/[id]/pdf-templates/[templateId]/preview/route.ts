import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { hasPermission } from "@/domains/workspaces/permissions";
import { editableFormForDocs } from "@/domains/doc-templates/access";
import {
  fillPdfTemplate,
  pdfValuesForResponse,
  scopeForResponse,
} from "@/domains/doc-templates/jobs";
import { RenderError } from "@/domains/doc-templates/render";
import { answerQuestions } from "@/domains/doc-templates/keys";
import { formatDate, type Scope } from "@/domains/doc-templates/language";
import {
  answerKey,
  parseFields,
  parseLinks,
  type MetaSource,
} from "@/domains/fillable-pdfs/fields";
import { CONTACT_FIELD_LABELS } from "@/domains/forms/schema/question-types";
import type { FillValue } from "@/domains/fillable-pdfs/fill";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";

export const maxDuration = 45;

const Body = z.object({
  /** The mapper's unsaved boxes and links (saved ones when left out). */
  drawn: z.unknown().optional(),
  links: z.unknown().optional(),
  /** A response, or the newest one when left out. */
  responseId: z.string().uuid().nullable().optional(),
});

const fail = (message: string, status = 400) =>
  NextResponse.json(
    { ok: false, message },
    { status, headers: { "cache-control": "no-store" } },
  );

/** Stand-in values when the form has no responses yet. */
function sampleValues(schema: FormSchemaV1) {
  const today = new Date().toISOString().slice(0, 10);
  const answers = new Map<string, FillValue>();
  for (const q of answerQuestions(schema)) {
    if (q.type === "yes_no") answers.set(q.id, { text: "Yes", truthy: true });
    else if (q.type === "date" || q.type === "datetime")
      answers.set(q.id, { text: formatDate(today), truthy: true, date: today });
    else if (
      "options" in q.settings &&
      Array.isArray(q.settings.options) &&
      q.settings.options[0]
    )
      answers.set(q.id, {
        text: q.settings.options[0].label,
        truthy: true,
        items: [q.settings.options[0].label],
      });
    else answers.set(q.id, { text: `[${q.label}]`, truthy: true });
    if (q.type === "contact_info")
      for (const part of q.settings.fields)
        answers.set(answerKey(q.id, part), {
          text: `[${CONTACT_FIELD_LABELS[part]}]`,
          truthy: true,
        });
  }
  const meta: Record<MetaSource, FillValue> = {
    "response.number": { text: "1", truthy: true },
    "response.date": { text: formatDate(today), truthy: true, date: today },
    "form.title": { text: schema.meta.title, truthy: true },
    "workspace.name": { text: "[Workspace name]", truthy: true },
  };
  return { answers, meta };
}

/**
 * "Preview with a response" (P3 spec 30): the PDF as the mapper has it
 * now, filled with the newest response (or a chosen one, or stand-in
 * values on a form with none), and opened. Nothing is stored or
 * counted. Editors only, 20 a minute each.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; templateId: string }> },
) {
  const { id: formId, templateId } = await params;
  if (!z.string().uuid().safeParse(templateId).success)
    return fail("That PDF is gone.", 404);
  const access = await editableFormForDocs(formId);
  if (!access) return fail("Only editors can preview fillable PDFs.", 403);
  if (!access.entitlements.document_templates)
    return fail("Fillable PDFs are on Pro and up.", 403);
  const admin = createAdminClient();
  if (!(await hitRateLimit(admin, `pdf-preview:${access.user.id}`, 20, 60_000)).allowed) {
    return fail("That's 20 previews in a minute. Wait a moment and try again.", 429);
  }
  const body = Body.safeParse(await request.json().catch(() => ({})));
  if (!body.success) return fail("Invalid request.");
  const { data: template } = await admin
    .from("pdf_templates")
    .select("source_path, fields, links, settings")
    .eq("id", templateId)
    .eq("form_id", formId)
    .maybeSingle();
  if (!template) return fail("That PDF is gone.", 404);

  // Built-in fields from the file; drawn boxes as the mapper has them.
  const builtIn = parseFields(template.fields).filter((f) => !f.drawn);
  const drawn =
    body.data.drawn !== undefined
      ? parseFields(body.data.drawn).map((f) => ({ ...f, drawn: true }))
      : parseFields(template.fields).filter((f) => f.drawn);
  const links =
    body.data.links !== undefined ? parseLinks(body.data.links) : template.links;

  const mayRead = await hasPermission(
    access.supabase,
    access.workspace.id,
    "view_responses",
  );
  let responseId: string | null = null;
  let label = "stand-in values";
  if (mayRead) {
    let query = admin
      .from("responses")
      .select("id")
      .eq("form_id", formId)
      .eq("status", "completed");
    if (body.data.responseId) query = query.eq("id", body.data.responseId);
    const { data } = await query
      .order("completed_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (body.data.responseId && !data) return fail("That response isn't available.", 404);
    responseId = data?.id ?? null;
  }

  try {
    let values;
    let scope: Scope;
    if (responseId) {
      values = await pdfValuesForResponse(admin, responseId);
      scope = await scopeForResponse(admin, responseId, false);
      const number = values.meta["response.number"].text;
      label = number ? `response #${number}` : "the newest response";
    } else {
      values = sampleValues(access.schema);
      // A comb's stand-in fills its boxes ("123456"), not "[PIN code]".
      const fieldLinks = parseLinks(links);
      for (const field of [...builtIn, ...drawn]) {
        const link = fieldLinks[field.id];
        if (!field.combCells || link?.source.kind !== "question") continue;
        const digits = "1234567890".repeat(5).slice(0, field.combCells);
        values.answers.set(link.source.questionId, { text: digits, truthy: true });
      }
      scope = {
        "form.title": values.meta["form.title"],
        "response.number": values.meta["response.number"],
      };
    }
    const made = await fillPdfTemplate(
      admin,
      { ...template, fields: [...builtIn, ...drawn], links },
      values,
      scope,
    );
    return new NextResponse(Buffer.from(made.bytes), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(made.fileName)}`,
        "cache-control": "private, no-store",
        "x-preview-with": encodeURIComponent(label),
        "x-fill-log": encodeURIComponent(made.log.slice(0, 20).join("\n")),
      },
    });
  } catch (error) {
    if (error instanceof RenderError) return fail(error.message, 422);
    throw error;
  }
}
