import { z } from "zod";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { checkCode } from "@/domains/portal/portal";
import {
  clientIp,
  json,
  portalOf,
  sameOrigin,
  withCookie,
} from "@/domains/portal/request";
import { cleanCode, newSessionToken } from "@/domains/portal/tokens";

type Params = { params: Promise<{ slug: string }> };

const Body = z.object({
  email: z.string().trim().max(254).email(),
  code: z.string().max(20),
  keep: z.boolean().default(true),
});

/** Checks a code and opens a portal session (P3 spec 31). 10 a minute per IP. */
export async function POST(request: Request, { params }: Params) {
  const { slug } = await params;
  if (!(await sameOrigin()))
    return json({ ok: false, message: "Open the portal and try again." }, 403);
  const found = await portalOf(slug);
  if (!found) return json({ ok: false, message: "This portal isn't here." }, 404);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  const code = parsed.success ? cleanCode(parsed.data.code) : null;
  if (!parsed.success || !code) {
    return json({ ok: false, message: "Enter the 6-digit code from the email." }, 400);
  }
  const { raw, ip } = await clientIp();
  if (!(await hitRateLimit(found.admin, `portal-check:${raw}`, 10, 60_000)).allowed) {
    return json(
      { ok: false, message: "Too many tries. Wait a minute and try again." },
      429,
    );
  }
  const result = await checkCode(found.admin, found.portal, {
    email: parsed.data.email,
    code,
    keep: parsed.data.keep,
    token: newSessionToken(),
    ip,
    userAgent: request.headers.get("user-agent"),
  });
  if (!result.ok) return json({ ok: false, message: result.message }, result.status);
  return withCookie(json({ ok: true }), found.portal, {
    token: result.token,
    maxAgeSeconds: result.persistent ? result.maxAgeSeconds : null,
  });
}
