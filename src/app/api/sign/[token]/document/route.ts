import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { documentFor } from "@/domains/signatures/engine";
import { looksLikeToken } from "@/domains/signatures/tokens";

/** The document a signer is signing (P3 spec 28), for the signing page
 * only while it can be signed. Never cached; 30 a minute per link. */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  if (!looksLikeToken(token)) return new NextResponse("Not found", { status: 404 });
  const admin = createAdminClient();
  if (
    !(await hitRateLimit(admin, `sign-doc:${token.slice(0, 16)}`, 30, 60_000)).allowed
  ) {
    return new NextResponse("Too many requests", { status: 429 });
  }
  const bytes = await documentFor(admin, token);
  if (!bytes) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "content-type": "application/pdf",
      "cache-control": "private, no-store",
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex",
    },
  });
}
