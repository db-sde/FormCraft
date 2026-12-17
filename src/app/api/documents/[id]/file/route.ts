import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { hasPermission } from "@/domains/workspaces/permissions";
import { signedDocumentUrl, verifyDocumentToken } from "@/domains/doc-templates/jobs";

const notFound = () =>
  NextResponse.json(
    { error: { code: "not_found", message: "This document isn't available." } },
    { status: 404, headers: { "cache-control": "no-store" } },
  );

/**
 * Downloads a document made from the owner's template (P3 spec 29): for
 * the respondent with the ending page's link (24 hours), or for a member
 * who may see responses. A short-lived signed storage link does the
 * download; nothing is cached on the way.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return notFound();
  const admin = createAdminClient();
  const { data: doc } = await admin
    .from("generated_documents")
    .select("id, workspace_id, response_id, status, storage_path, file_name")
    .eq("id", id)
    .maybeSingle();
  if (!doc || doc.status !== "ready" || !doc.response_id) return notFound();

  const token = request.nextUrl.searchParams.get("t");
  let allowed = token ? verifyDocumentToken(token, doc.id, doc.response_id) : false;
  if (!allowed && !token) {
    const supabase = await createServerSupabaseClient();
    const { data: visible } = await supabase
      .from("generated_documents")
      .select("id")
      .eq("id", doc.id)
      .maybeSingle();
    allowed =
      Boolean(visible) &&
      (await hasPermission(supabase, doc.workspace_id, "view_responses"));
  }
  if (!allowed) return notFound();
  const url = await signedDocumentUrl(admin, doc, 60);
  if (!url) return notFound();
  return NextResponse.redirect(url, {
    status: 303,
    headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" },
  });
}
