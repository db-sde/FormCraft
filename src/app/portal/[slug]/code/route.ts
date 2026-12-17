import { z } from "zod";
import { requestCode } from "@/domains/portal/portal";
import { clientIp, json, portalOf, sameOrigin } from "@/domains/portal/request";

type Params = { params: Promise<{ slug: string }> };

const Body = z.object({ email: z.string().trim().max(254).email() });

/** "Email me a code" (P3 spec 31): the same answer whether or not a code went. */
export async function POST(request: Request, { params }: Params) {
  const { slug } = await params;
  if (!(await sameOrigin()))
    return json({ ok: false, message: "Open the portal and try again." }, 403);
  const found = await portalOf(slug);
  if (!found) return json({ ok: false, message: "This portal isn't here." }, 404);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return json({ ok: false, message: "Enter your email, like priya@example.com." }, 400);
  }
  const { raw } = await clientIp();
  const result = await requestCode(found.admin, found.portal, parsed.data.email, raw);
  if (!result.ok) return json(result, result.status);
  return json({
    ok: true,
    message: `If we have anything from you, a 6-digit code is on its way to ${parsed.data.email.trim().toLowerCase()}.`,
  });
}
