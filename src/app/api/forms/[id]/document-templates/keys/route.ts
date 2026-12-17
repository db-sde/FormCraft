import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAudit } from "@/domains/audit/record";
import { editableFormForDocs } from "@/domains/doc-templates/access";
import { renameTagKey } from "@/domains/doc-templates/manage";

const Body = z.object({
  questionId: z.string().min(1).max(100),
  key: z.string().max(60),
});

/**
 * Renames a question's tag key ({{answer.key}}) and updates the form's
 * document templates to use the new one (P3 spec 29). Editors only.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: formId } = await params;
  const access = await editableFormForDocs(formId);
  if (!access) {
    return NextResponse.json(
      { ok: false, message: "Only editors can rename keys." },
      { status: 403 },
    );
  }
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success)
    return NextResponse.json({ ok: false, message: "Invalid request." }, { status: 400 });
  const renamed = await renameTagKey(createAdminClient(), {
    formId,
    schema: access.schema,
    ...body.data,
  });
  if (!renamed.ok) return NextResponse.json(renamed, { status: 400 });
  await recordAudit({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    action: "document_template.key_renamed",
    target: { type: "form", id: formId },
    metadata: { question_id: body.data.questionId, key: body.data.key },
  });
  return NextResponse.json(renamed);
}
