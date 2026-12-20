import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { hasPermission } from "@/domains/workspaces/permissions";
import { editableFormForDocs } from "@/domains/doc-templates/access";
import { fillTemplate, scopeForResponse } from "@/domains/doc-templates/jobs";
import { savedKeysOf } from "@/domains/doc-templates/manage";
import { checkTemplate } from "@/domains/doc-templates/language";
import { knownTags, tagCatalog } from "@/domains/doc-templates/keys";
import { sampleScope } from "@/domains/doc-templates/values";
import {
  DocPage,
  DocTemplateSettings,
  HTML_MAX_BYTES,
} from "@/domains/doc-templates/settings";
import { RenderError } from "@/domains/doc-templates/render";
import { reportError } from "@/lib/observability/report";

// One PDF: 60 seconds at most, and a little to start the printer.
export const maxDuration = 90;

const Body = z.object({
  templateId: z.string().uuid().optional(),
  html: z.string().optional(),
  page: z.unknown().optional(),
  settings: z.unknown().optional(),
  responseId: z.string().uuid().nullable().optional(),
  // "values": a response's tag values, for the editor's live preview
  // pane (bug list HF-101), which fills them in as the owner types.
  format: z.enum(["pdf", "docx", "values"]).default("pdf"),
});

const fail = (message: string, status = 400) =>
  NextResponse.json(
    { ok: false, message },
    { status, headers: { "cache-control": "no-store" } },
  );

/**
 * The template editor's "Download preview" (P3 spec 29): the template as
 * it is in the editor (HTML) or as saved (Word), filled with a chosen
 * response or stand-in values. Nothing is stored or counted. Editors
 * only, 20 a minute each.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: formId } = await params;
  const access = await editableFormForDocs(formId);
  if (!access) return fail("Only editors can preview document templates.", 403);
  if (!access.entitlements.document_templates) {
    return fail("Documents from your own templates are on Pro and up.", 403);
  }
  const admin = createAdminClient();
  if (!(await hitRateLimit(admin, `doc-preview:${access.user.id}`, 20, 60_000)).allowed) {
    return fail("That's 20 previews in a minute. Wait a moment and try again.", 429);
  }
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail("Invalid request.");
  const input = body.data;

  if (input.format === "values") {
    if (!input.responseId) return fail("Pick a response.");
    const { data: response } = await admin
      .from("responses")
      .select("id")
      .eq("id", input.responseId)
      .eq("form_id", formId)
      .eq("status", "completed")
      .maybeSingle();
    if (
      !response ||
      !(await hasPermission(access.supabase, access.workspace.id, "view_responses"))
    ) {
      return fail("That response isn't available.", 404);
    }
    return NextResponse.json(
      { ok: true, scope: await scopeForResponse(admin, response.id, true) },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  let template;
  if (input.templateId) {
    const { data } = await admin
      .from("document_templates")
      .select("kind, html, docx_path, page, settings")
      .eq("id", input.templateId)
      .eq("form_id", formId)
      .maybeSingle();
    if (!data) return fail("That template is gone.", 404);
    template = data;
  } else {
    template = { kind: "html", html: null, docx_path: null, page: {}, settings: {} };
  }
  if (template.kind === "html" && input.html !== undefined) {
    if (new TextEncoder().encode(input.html).byteLength > HTML_MAX_BYTES) {
      return fail("The template is over 200 KB. Make it shorter.");
    }
    template = { ...template, html: input.html };
  }
  if (input.page !== undefined) {
    const page = DocPage.safeParse(input.page);
    if (page.success) template = { ...template, page: page.data };
  }
  if (input.settings !== undefined) {
    const settings = DocTemplateSettings.safeParse(input.settings);
    if (settings.success) template = { ...template, settings: settings.data };
  }
  const keys = await savedKeysOf(admin, formId);
  if (template.kind === "html") {
    const check = checkTemplate(template.html ?? "", knownTags(access.schema, keys));
    if (check.problems.length) return fail(check.problems[0].message);
  }

  let scope;
  if (input.responseId) {
    const { data: response } = await admin
      .from("responses")
      .select("id")
      .eq("id", input.responseId)
      .eq("form_id", formId)
      .eq("status", "completed")
      .maybeSingle();
    if (
      !response ||
      !(await hasPermission(access.supabase, access.workspace.id, "view_responses"))
    ) {
      return fail("That response isn't available.", 404);
    }
    scope = await scopeForResponse(admin, response.id, template.kind === "html");
  } else {
    scope = sampleScope(tagCatalog(access.schema, keys));
  }

  try {
    const format = template.kind === "html" ? "pdf" : input.format;
    const made = await fillTemplate(admin, template, scope, format);
    return new NextResponse(Buffer.from(made.bytes), {
      headers: {
        "content-type":
          format === "pdf"
            ? "application/pdf"
            : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(made.fileName)}`,
        "cache-control": "private, no-store",
        "x-document-pages": String(made.pages ?? ""),
      },
    });
  } catch (error) {
    if (error instanceof RenderError) {
      // The cause goes to the log; the owner sees a plain message (HF-101).
      if (error.detail)
        reportError(new Error(error.detail), { operation: "documents.preview", formId });
      return fail(error.message, 422);
    }
    throw error;
  }
}
