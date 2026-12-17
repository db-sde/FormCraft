import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { TEMPLATES_BUCKET } from "@/domains/doc-templates/jobs";

/**
 * The uploaded PDF itself, for the mapper's page view (pdf.js). Served
 * from here rather than a storage link so the page reads it from its own
 * origin. Any member of the workspace (the template row is read through
 * RLS first); never cached.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; templateId: string }> },
) {
  const { id: formId, templateId } = await params;
  const notFound = () =>
    NextResponse.json({ ok: false, message: "That PDF is gone." }, { status: 404 });
  if (!z.string().uuid().safeParse(templateId).success) return notFound();
  const { supabase, workspace } = await getCurrentWorkspace();
  const { data: template } = await supabase
    .from("pdf_templates")
    .select("source_path, source_name")
    .eq("id", templateId)
    .eq("form_id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!template) return notFound();
  const { data: file } = await createAdminClient()
    .storage.from(TEMPLATES_BUCKET)
    .download(template.source_path);
  if (!file) return notFound();
  return new NextResponse(file.stream(), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(template.source_name)}`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
