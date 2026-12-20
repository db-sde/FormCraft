import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { runDocumentsNow, verifyDocumentToken } from "@/domains/doc-templates/jobs";
import { formatBytes } from "@/domains/doc-templates/settings";

// A document still to make is made here (the ending page is waiting).
export const maxDuration = 90;

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

/**
 * The ending page asking after its document (P3 spec 29), with the link
 * the submit gave it (this document, this response, 24 hours):
 * preparing (with `retrying` once an attempt has failed), ready (with
 * its size), failed (no more tries), or unavailable (over this month's
 * limit: the button just goes away). Never the error itself (bug list
 * HF-101). A document waiting its turn is made now, after the reply.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const token = request.nextUrl.searchParams.get("t") ?? "";
  if (!z.string().uuid().safeParse(id).success)
    return json({ status: "unavailable" }, 404);
  const admin = createAdminClient();
  const { data: doc } = await admin
    .from("generated_documents")
    .select(
      "id, response_id, status, size_bytes, file_name, format, next_attempt_at, locked_until, attempts, error",
    )
    .eq("id", id)
    .maybeSingle();
  if (!doc?.response_id || !verifyDocumentToken(token, doc.id, doc.response_id)) {
    return json({ status: "unavailable" }, 404);
  }
  if (doc.status === "ready") {
    return json({
      status: "ready",
      fileName: doc.file_name,
      format: doc.format,
      size: formatBytes(doc.size_bytes ?? 0),
      url: `/api/documents/${doc.id}/file?t=${encodeURIComponent(token)}`,
    });
  }
  if (doc.status === "failed") return json({ status: "failed" });
  if (doc.status !== "queued") return json({ status: "unavailable" });
  const due =
    new Date(doc.next_attempt_at).getTime() <= Date.now() &&
    (!doc.locked_until || new Date(doc.locked_until).getTime() < Date.now());
  if (due) {
    after(() => runDocumentsNow(admin, { documentId: doc.id }, 70_000));
  }
  return json({
    status: "preparing",
    format: doc.format,
    retrying: doc.attempts > 0 && Boolean(doc.error),
  });
}
