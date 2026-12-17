import { z } from "zod";
import { signOut } from "@/domains/portal/portal";
import {
  currentSession,
  json,
  portalOf,
  sameOrigin,
  withCookie,
} from "@/domains/portal/request";

type Params = { params: Promise<{ slug: string }> };

/** Sign out here, or "Sign out on all devices" (P3 spec 31). */
export async function POST(request: Request, { params }: Params) {
  const { slug } = await params;
  if (!(await sameOrigin()))
    return json({ ok: false, message: "Open the portal and try again." }, 403);
  const found = await portalOf(slug);
  if (!found) return json({ ok: false, message: "This portal isn't here." }, 404);
  const body = z
    .object({ everywhere: z.boolean().default(false) })
    .safeParse(await request.json().catch(() => ({})));
  const session = await currentSession(found.admin, found.portal);
  if (session) {
    await signOut(
      found.admin,
      found.portal,
      session,
      body.success && body.data.everywhere,
    );
  }
  return withCookie(json({ ok: true }), found.portal, null);
}
