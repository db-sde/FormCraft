import "server-only";
import { isIP } from "node:net";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { CUSTOM_DOMAIN_HEADER } from "@/lib/http/custom-domain";
import { resolveClientIp } from "@/lib/http/ip";
import { loadPortal, sessionFor, type Portal, type PortalSession } from "./portal";
import { PORTAL_COOKIE } from "./tokens";

/**
 * A portal request's portal and session (P3 spec 31). `_d` is the
 * portal of the form domain the proxy found (it sets the header and
 * drops any copy a caller sent); anything else is a workspace slug.
 */
export const ON_DOMAIN = "_d";

export async function portalOf(slug: string) {
  const admin = createAdminClient();
  const h = await headers();
  const domainId = h.get(CUSTOM_DOMAIN_HEADER);
  if (slug === ON_DOMAIN && !domainId) return null;
  if (slug !== ON_DOMAIN && !/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) return null;
  const portal = await loadPortal(
    admin,
    slug === ON_DOMAIN ? { domainId: domainId! } : { slug },
  );
  return portal ? { admin, portal } : null;
}

export async function currentSession(
  admin: ReturnType<typeof createAdminClient>,
  portal: Portal,
): Promise<PortalSession | null> {
  const token = (await cookies()).get(PORTAL_COOKIE)?.value;
  return sessionFor(admin, portal, token);
}

export async function clientIp(): Promise<{ raw: string; ip: string | null }> {
  const h = await headers();
  const raw = resolveClientIp((name) => h.get(name));
  return { raw, ip: isIP(raw) ? raw : null };
}

/** POSTs only from the portal's own page: the Origin must be this host. */
export async function sameOrigin(): Promise<boolean> {
  const h = await headers();
  const origin = h.get("origin");
  const host = h.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export const json = (body: object, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

/** Sets (or clears) the portal cookie, scoped to the portal's path. */
export function withCookie(
  response: NextResponse,
  portal: Portal,
  value: { token: string; maxAgeSeconds: number | null } | null,
): NextResponse {
  const secure = process.env.NODE_ENV === "production";
  response.cookies.set(PORTAL_COOKIE, value?.token ?? "", {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: portal.basePath,
    ...(value === null
      ? { maxAge: 0 }
      : value.maxAgeSeconds !== null
        ? { maxAge: value.maxAgeSeconds }
        : {}),
  });
  return response;
}

/** `attachment; filename="…"; filename*=UTF-8''…` */
export function attachment(name: string): string {
  const plain = name.replace(/[^\x20-\x7e]|["\\]/g, "_").slice(0, 150) || "download";
  return `attachment; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(name.slice(0, 150))}`;
}
