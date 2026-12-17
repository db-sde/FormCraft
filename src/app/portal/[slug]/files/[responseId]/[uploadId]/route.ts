import { NextResponse } from "next/server";
import { UPLOADS_BUCKET } from "@/domains/uploads/cleanup";
import { ownUpload } from "@/domains/portal/submissions";
import { attachment, currentSession, portalOf } from "@/domains/portal/request";

type Params = { params: Promise<{ slug: string; responseId: string; uploadId: string }> };

/** A file the respondent uploaded, back to them as a download (P3 spec 31). */
export async function GET(_request: Request, { params }: Params) {
  const { slug, responseId, uploadId } = await params;
  const notFound = () => new NextResponse("Not found", { status: 404 });
  const found = await portalOf(slug);
  if (!found) return notFound();
  const session = await currentSession(found.admin, found.portal);
  if (!session) return notFound();
  const file = await ownUpload(found.admin, found.portal, session, responseId, uploadId);
  if (!file?.storage_path) return notFound();
  const { data } = await found.admin.storage
    .from(UPLOADS_BUCKET)
    .download(file.storage_path);
  if (!data) return notFound();
  return new NextResponse(data.stream(), {
    headers: {
      // Never rendered here: a respondent's file is served as a download.
      "Content-Type": "application/octet-stream",
      "Content-Disposition": attachment(file.original_filename ?? "file"),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
