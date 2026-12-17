import { NextResponse } from "next/server";
import { DOCUMENTS_BUCKET } from "@/domains/doc-templates/jobs";
import { ownDocument } from "@/domains/portal/submissions";
import { attachment, currentSession, portalOf } from "@/domains/portal/request";

type Params = { params: Promise<{ slug: string; documentId: string }> };

/** A document made for the respondent, streamed through the portal (P3 spec 31). */
export async function GET(_request: Request, { params }: Params) {
  const { slug, documentId } = await params;
  const notFound = () => new NextResponse("Not found", { status: 404 });
  const found = await portalOf(slug);
  if (!found) return notFound();
  const session = await currentSession(found.admin, found.portal);
  if (!session) return notFound();
  const doc = await ownDocument(found.admin, found.portal, session, documentId);
  if (!doc?.storage_path) return notFound();
  const { data } = await found.admin.storage
    .from(DOCUMENTS_BUCKET)
    .download(doc.storage_path);
  if (!data) return notFound();
  return new NextResponse(data.stream(), {
    headers: {
      "Content-Type":
        doc.format === "docx"
          ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          : "application/pdf",
      "Content-Disposition": attachment(doc.file_name),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
