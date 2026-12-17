import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAudit } from "@/domains/audit/record";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { editableFormForDocs } from "@/domains/doc-templates/access";
import { uploadPdf } from "@/domains/fillable-pdfs/manage";
import { MAX_PDF_BYTES } from "@/domains/fillable-pdfs/fields";

// Reading a PDF has 30 seconds (spec 30, server rule 1).
export const maxDuration = 45;

const fail = (message: string, status = 400) =>
  NextResponse.json({ ok: false, message }, { status });

/**
 * Uploads a fillable PDF (P3 spec 30), multipart: the file, and `id` to
 * replace an existing one's file with a new version. The file is read
 * and checked before anything is stored. Editors only, on Pro and up,
 * 10 uploads an hour each.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: formId } = await params;
  if (Number(request.headers.get("content-length") ?? 0) > MAX_PDF_BYTES + 512 * 1024) {
    return fail("This PDF is larger than 20 MB. Upload a smaller file.", 413);
  }
  const access = await editableFormForDocs(formId);
  if (!access) return fail("Only editors can change fillable PDFs.", 403);
  const admin = createAdminClient();
  if (
    !(await hitRateLimit(admin, `pdf-upload:${access.user.id}`, 10, 3_600_000)).allowed
  ) {
    return fail("That's 10 uploads in an hour. Try again later.", 429);
  }
  const body = await request.formData().catch(() => null);
  if (!body) return fail("Invalid request.");
  const file = body.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("Choose a PDF to upload.");
  if (file.size > MAX_PDF_BYTES)
    return fail("This PDF is larger than 20 MB. Upload a smaller file.", 413);
  const idRaw = body.get("id");
  const id = typeof idRaw === "string" && idRaw ? idRaw : undefined;
  if (id && !z.string().uuid().safeParse(id).success)
    return fail("That PDF is gone.", 404);

  const uploaded = await uploadPdf(
    admin,
    {
      workspaceId: access.workspace.id,
      formId,
      userId: access.user.id,
      schema: access.schema,
      entitlements: access.entitlements,
    },
    { id, fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) },
  );
  if (!uploaded.ok) return fail(uploaded.message);
  await recordAudit({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    action: "pdf_template.uploaded",
    target: { type: "pdf_template", id: uploaded.id },
    metadata: {
      form_id: formId,
      version: uploaded.version,
      fields: uploaded.fields,
      replaced: Boolean(id),
    },
  });
  return NextResponse.json(uploaded);
}
