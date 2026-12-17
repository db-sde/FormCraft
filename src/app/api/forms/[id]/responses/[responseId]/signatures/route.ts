import { after, NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canEdit } from "@/domains/workspaces";
import { recordAudit } from "@/domains/audit/record";
import { createRequest, processSignatureJobs } from "@/domains/signatures/engine";

const fail = (message: string, status = 400) =>
  NextResponse.json({ ok: false, message }, { status });

/** "Send for signing" on a response (P3 spec 28): editors, by hand. */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; responseId: string }> },
) {
  const { id: formId, responseId } = await params;
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role))
    return fail("Only editors can send documents for signing.", 403);
  const { data: response } = await supabase
    .from("responses")
    .select("id, forms!inner(workspace_id)")
    .eq("id", responseId)
    .eq("form_id", formId)
    .eq("forms.workspace_id", workspace.id)
    .maybeSingle();
  if (!response) return fail("Response not found.", 404);
  const admin = createAdminClient();
  const made = await createRequest(admin, {
    formId,
    responseId,
    madeBy: "manual",
    createdBy: user.id,
  });
  if (!made.ok) return fail(made.message, made.status);
  await recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action: "signature.sent_by_hand",
    target: { type: "response", id: responseId },
    metadata: { request_id: made.requestId },
  });
  after(() =>
    processSignatureJobs(admin, {}, { requestId: made.requestId }).then(() => undefined),
  );
  return NextResponse.json({ ok: true, requestId: made.requestId });
}
