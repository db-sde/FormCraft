import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAudit } from "@/domains/audit/record";
import { editableFormForDocs } from "@/domains/doc-templates/access";
import { makeFormFromPdf } from "@/domains/fillable-pdfs/manage";
import { cannotCreate } from "@/domains/workspaces/status";
import { trackEvent } from "@/lib/analytics/track";

const fail = (message: string, status = 400) =>
  NextResponse.json({ ok: false, message }, { status });

/**
 * "Make a form from this PDF" (P3 spec 30): a new draft form with one
 * question per field and the PDF linked to them. Editors only, in a
 * workspace that may make forms.
 */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; templateId: string }> },
) {
  const { id: formId, templateId } = await params;
  if (!z.string().uuid().safeParse(templateId).success)
    return fail("That PDF is gone.", 404);
  const access = await editableFormForDocs(formId);
  if (!access) return fail("Only editors can make forms.", 403);
  const blocked = cannotCreate(access.workspace);
  if (blocked) return fail(blocked, 403);
  const made = await makeFormFromPdf(
    createAdminClient(),
    access.supabase,
    {
      workspaceId: access.workspace.id,
      formId,
      userId: access.user.id,
      schema: access.schema,
      entitlements: access.entitlements,
    },
    templateId,
  );
  if (!made.ok) return fail(made.message);
  await recordAudit({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    action: "pdf_template.form_made",
    target: { type: "form", id: made.formId },
    metadata: { from_form_id: formId, pdf_template_id: templateId },
  });
  trackEvent({
    formId: made.formId,
    eventType: "form_created",
    actorId: access.user.id,
    metadata: { source: "pdf" },
  });
  return NextResponse.json(made);
}
