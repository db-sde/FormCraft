import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAudit } from "@/domains/audit/record";
import { editableFormForDocs } from "@/domains/doc-templates/access";
import { saveFlow } from "@/domains/approvals/manage";

/**
 * Saves the form's approval flow (P3 spec 26). Editors only; turning it
 * on needs Pro and up, and the plan's step and approver limits.
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: formId } = await params;
  const access = await editableFormForDocs(formId);
  if (!access) {
    return NextResponse.json(
      { ok: false, message: "Only editors can change approvals." },
      { status: 403 },
    );
  }
  const body = await request.json().catch(() => null);
  const admin = createAdminClient();
  const { data: members } = await admin
    .from("workspace_members")
    .select("user_id")
    .eq("workspace_id", access.workspace.id);
  const result = await saveFlow(
    admin,
    {
      workspaceId: access.workspace.id,
      formId,
      userId: access.user.id,
      entitlements: access.entitlements,
      questionIds: new Set(access.schema.questions.map((q) => q.id)),
      memberIds: new Set((members ?? []).map((m) => m.user_id)),
    },
    body,
  );
  if (!result.ok) return NextResponse.json(result, { status: 400 });
  await recordAudit({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    action: "approval_flow.saved",
    target: { type: "form", id: formId },
    metadata: { version: result.version, new_version: result.newVersion },
  });
  return NextResponse.json(result);
}
