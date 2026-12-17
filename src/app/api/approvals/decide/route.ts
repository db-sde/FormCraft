import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { getClientIp } from "@/app/api/responses/shared";
import { decide } from "@/domains/approvals/engine";
import { DECISIONS } from "@/domains/approvals/flow";
import { hashToken, looksLikeToken } from "@/domains/approvals/tokens";

const Body = z.object({
  token: z.string(),
  decision: z.enum(DECISIONS),
  comment: z.string().max(2000).default(""),
  share: z.boolean().default(true),
});

const fail = (message: string, status = 400) =>
  NextResponse.json({ ok: false, message }, { status });

/**
 * An approver's decision from their emailed link (P3 spec 26). Only a
 * POST decides: opening the link (a mail scanner) changes nothing. 30 a
 * minute per link and per address.
 */
export async function POST(request: NextRequest) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Invalid request.");
  const { token, decision, comment, share } = parsed.data;
  if (!looksLikeToken(token)) return fail("This link isn't valid.", 404);
  const admin = createAdminClient();
  const ip = getClientIp(request);
  const [byToken, byIp] = await Promise.all([
    hitRateLimit(admin, `approval-decide:${hashToken(token).slice(0, 32)}`, 30, 60_000),
    hitRateLimit(admin, `approval-decide-ip:${ip}`, 30, 60_000),
  ]);
  if (!byToken.allowed || !byIp.allowed)
    return fail("Too many tries. Wait a minute and try again.", 429);
  const { data: row } = await admin
    .from("approval_decisions")
    .select("id")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  if (!row) return fail("This link isn't valid.", 404);
  const result = await decide(admin, {
    decisionId: row.id,
    decision,
    comment,
    shareComment: decision !== "approved" && share,
    actorId: null,
  });
  if (!result.ok) return fail(result.message, result.status);
  return NextResponse.json({ ok: true, status: result.responseStatus });
}
