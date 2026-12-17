import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { auditCsv, requestPage } from "@/domains/signatures/manage";

/** A signing request's audit trail as CSV (P3 spec 28): members. */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; requestId: string }> },
) {
  const { id: formId, requestId } = await params;
  const { supabase, workspace } = await getCurrentWorkspace();
  const { data: row } = await supabase
    .from("signature_requests")
    .select("id")
    .eq("id", requestId)
    .eq("form_id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!row) return new NextResponse("Not found", { status: 404 });
  const page = await requestPage(createAdminClient(), formId, requestId);
  if (!page) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(auditCsv(page), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="audit-trail-${requestId.slice(0, 8)}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
