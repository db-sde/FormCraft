import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { hasPermission } from "@/domains/workspaces/permissions";
import { recordAudit } from "@/domains/audit/record";
import { BUCKET } from "@/domains/signatures/engine";

/** The sealed PDF (P3 spec 28): members who see responses; a signed
 * link valid 10 minutes. */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; requestId: string }> },
) {
  const { id: formId, requestId } = await params;
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!(await hasPermission(supabase, workspace.id, "view_responses"))) {
    return new NextResponse("Not found", { status: 404 });
  }
  const { data: row } = await supabase
    .from("signature_requests")
    .select("id, sealed_path, title")
    .eq("id", requestId)
    .eq("form_id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!row?.sealed_path) return new NextResponse("Not found", { status: 404 });
  const admin = createAdminClient();
  const { data } = await admin.storage
    .from(BUCKET)
    .createSignedUrl(row.sealed_path, 600, {
      download: `${row.title.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 100)} (signed).pdf`,
    });
  if (!data?.signedUrl) return new NextResponse("Not found", { status: 404 });
  await recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action: "signature.downloaded",
    target: { type: "signature_request", id: requestId },
  });
  return NextResponse.redirect(data.signedUrl, { status: 303 });
}
