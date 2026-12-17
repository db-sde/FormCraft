import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { editableFormForDocs } from "@/domains/doc-templates/access";
import { uploadFixedPdf } from "@/domains/signatures/manage";
import { MAX_UPLOAD_BYTES } from "@/domains/signatures/setup";

/** A fixed PDF to sign (P3 spec 28): 20 MB, 50 pages; editors, 10 an hour. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: formId } = await params;
  const access = await editableFormForDocs(formId);
  if (!access) {
    return NextResponse.json(
      { ok: false, message: "Only editors can upload." },
      { status: 403 },
    );
  }
  if (!access.entitlements.signatures) {
    return NextResponse.json(
      { ok: false, message: "E-signature workflows are on Pro and up." },
      { status: 403 },
    );
  }
  const admin = createAdminClient();
  if (
    !(await hitRateLimit(admin, `sign-upload:${access.user.id}`, 10, 3_600_000)).allowed
  ) {
    return NextResponse.json(
      { ok: false, message: "That's 10 uploads in an hour. Try again later." },
      { status: 429 },
    );
  }
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_UPLOAD_BYTES + 64 * 1024) {
    return NextResponse.json(
      { ok: false, message: "The PDF is over 20 MB." },
      { status: 413 },
    );
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ ok: false, message: "Choose a PDF." }, { status: 400 });
  }
  const result = await uploadFixedPdf(admin, {
    workspaceId: access.workspace.id,
    formId,
    name: file.name,
    bytes: new Uint8Array(await file.arrayBuffer()),
  });
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
