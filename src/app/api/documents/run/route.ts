import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { rejectUnlessCron } from "@/lib/http/cron-auth";
import { reportError } from "@/lib/observability/report";
import { processDocuments } from "@/domains/doc-templates/jobs";
// Drive copies are connector jobs: their actions must be registered.
import "@/domains/connectors/registry";

// Each document has 60 seconds; a few in a row.
export const maxDuration = 300;

const Body = z
  .object({
    responseId: z.string().uuid().optional(),
    documentId: z.string().uuid().optional(),
  })
  .default({});

/**
 * Makes due documents from the owner's templates (P3 spec 29): one
 * response's (right after its submit, which waits for this), one
 * document's, or any (the connectors cron). This is the function that
 * carries the PDF printer (next.config.ts). Protected by CRON_SECRET.
 */
export async function POST(request: NextRequest) {
  const denied = rejectUnlessCron(request);
  if (denied) return denied;
  const body = Body.safeParse(await request.json().catch(() => ({})));
  if (!body.success) {
    return NextResponse.json({ error: { code: "bad_request" } }, { status: 400 });
  }
  const admin = createAdminClient();
  try {
    const made = await processDocuments(admin, {
      ...body.data,
      limit: body.data.responseId || body.data.documentId ? 10 : 25,
    });
    return NextResponse.json({ made });
  } catch (error) {
    reportError(error, { operation: "documents.run" });
    return NextResponse.json({ error: { code: "failed" } }, { status: 500 });
  }
}
