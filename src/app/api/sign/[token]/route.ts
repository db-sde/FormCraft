import { isIP } from "node:net";
import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { getClientIp } from "@/app/api/responses/shared";
import {
  checkCode,
  declineSignature,
  processSignatureJobs,
  sendCode,
  submitSignature,
} from "@/domains/signatures/engine";
import { looksLikeToken } from "@/domains/signatures/tokens";

export const maxDuration = 90;

const Body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("sign"),
    consent: z.boolean(),
    kind: z.enum(["typed", "drawn"]),
    signature: z.string().max(450_000).nullable(),
    svg: z.string().max(200_000).optional(),
    initials: z.string().max(300_000).nullable().optional(),
    values: z
      .record(z.string().max(60), z.union([z.string().max(400), z.boolean()]))
      .default({}),
  }),
  z.object({ action: z.literal("decline"), reason: z.string().max(500) }),
  z.object({ action: z.literal("send_code") }),
  z.object({ action: z.literal("check_code"), code: z.string().max(10) }),
]);

const fail = (message: string, status = 400) =>
  NextResponse.json({ ok: false, message }, { status });

/**
 * The signer's actions on their private link (P3 spec 28): finish
 * signing, decline, or ask for and check an email code. 30 requests a
 * minute per link; codes 3 an hour per signer.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  if (!looksLikeToken(token)) return fail("This link isn't valid.", 404);
  const admin = createAdminClient();
  const rawIp = getClientIp(request);
  const ip = isIP(rawIp) ? rawIp : null;
  const [byToken, byIp] = await Promise.all([
    hitRateLimit(admin, `sign-token:${token.slice(0, 16)}`, 30, 60_000),
    hitRateLimit(admin, `sign-ip:${rawIp}`, 60, 60_000),
  ]);
  if (!byToken.allowed || !byIp.allowed)
    return fail("Too many requests. Wait a minute.", 429);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Invalid request.");
  const body = parsed.data;
  const ua = request.headers.get("user-agent");
  if (body.action === "sign") {
    const result = await submitSignature(admin, { token, ...body, ip, ua });
    if (!result.ok) return fail(result.message, result.status);
    if (result.sealing) after(() => processSignatureJobs(admin).then(() => undefined));
    return NextResponse.json({ ok: true, sealing: result.sealing });
  }
  if (body.action === "decline") {
    const result = await declineSignature(admin, { token, reason: body.reason, ip, ua });
    return result.ok
      ? NextResponse.json({ ok: true })
      : fail(result.message, result.status);
  }
  if (body.action === "send_code") {
    const result = await sendCode(admin, token);
    return result.ok
      ? NextResponse.json({ ok: true })
      : fail(result.message, result.status);
  }
  const result = await checkCode(admin, { token, code: body.code, ip, ua });
  return result.ok
    ? NextResponse.json({ ok: true })
    : fail(result.message, result.status);
}
