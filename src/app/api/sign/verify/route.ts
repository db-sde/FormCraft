import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { getClientIp } from "@/app/api/responses/shared";
import { verifyHash } from "@/domains/signatures/manage";

const Body = z.object({ sha256: z.string().regex(/^[0-9a-f]{64}$/) });

/**
 * The verify page's check (P3 spec 28): the browser hashes the file and
 * sends only its SHA-256; the answer is the sealing date or nothing.
 * 30 a minute per IP.
 */
export async function POST(request: NextRequest) {
  const admin = createAdminClient();
  if (
    !(await hitRateLimit(admin, `sign-verify:${getClientIp(request)}`, 30, 60_000))
      .allowed
  ) {
    return NextResponse.json(
      { ok: false, message: "Too many checks. Wait a minute." },
      { status: 429 },
    );
  }
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ ok: false, message: "Invalid request." }, { status: 400 });
  const found = await verifyHash(admin, parsed.data.sha256);
  return NextResponse.json(
    { ok: true, found: Boolean(found), sealedAt: found?.sealedAt ?? null },
    { headers: { "cache-control": "no-store" } },
  );
}
