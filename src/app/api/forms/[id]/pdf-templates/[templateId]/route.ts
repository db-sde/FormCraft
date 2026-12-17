import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAudit } from "@/domains/audit/record";
import { editableFormForDocs } from "@/domains/doc-templates/access";
import { deletePdfTemplate, savePdfTemplate } from "@/domains/fillable-pdfs/manage";

const fail = (message: string, status = 400) =>
  NextResponse.json({ ok: false, message }, { status });

const Body = z.object({
  name: z.string().max(200),
  drawn: z.unknown(),
  links: z.unknown(),
  settings: z.unknown(),
});

/**
 * Saves a fillable PDF's links, drawn boxes and settings (P3 spec 30).
 * Each link is checked against the form's questions here: a question
 * that isn't on the form, or whose answer can't fill the field, blocks
 * saving. Editors only.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; templateId: string }> },
) {
  const { id: formId, templateId } = await params;
  if (!z.string().uuid().safeParse(templateId).success)
    return fail("That PDF is gone.", 404);
  const access = await editableFormForDocs(formId);
  if (!access) return fail("Only editors can change fillable PDFs.", 403);
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail("Invalid request.");
  const saved = await savePdfTemplate(
    createAdminClient(),
    {
      workspaceId: access.workspace.id,
      formId,
      userId: access.user.id,
      schema: access.schema,
      entitlements: access.entitlements,
    },
    { id: templateId, ...body.data },
  );
  if (!saved.ok) return fail(saved.message);
  await recordAudit({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    action: "pdf_template.saved",
    target: { type: "pdf_template", id: templateId },
    metadata: { form_id: formId, version: saved.version },
  });
  return NextResponse.json(saved);
}

/** Deletes a fillable PDF; documents already made stay. */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; templateId: string }> },
) {
  const { id: formId, templateId } = await params;
  if (!z.string().uuid().safeParse(templateId).success)
    return fail("That PDF is gone.", 404);
  const access = await editableFormForDocs(formId);
  if (!access) return fail("Only editors can change fillable PDFs.", 403);
  if (!(await deletePdfTemplate(createAdminClient(), formId, templateId)))
    return fail("That PDF is gone.", 404);
  await recordAudit({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    action: "pdf_template.deleted",
    target: { type: "pdf_template", id: templateId },
    metadata: { form_id: formId },
  });
  return NextResponse.json({ ok: true });
}
