import type { NextRequest } from "next/server";

const HOST = /^[a-z0-9.-]{1,253}(:\d{1,5})?$/i;

/**
 * The address the request came to, for links that must stay on it (a
 * form's own domain, P2 spec 6). Only hosts the proxy let through get
 * here: the app's own, a verified form domain or an agency's app host.
 * Anything odd falls back to the app's address.
 */
export function requestOrigin(request: NextRequest): string {
  const host = request.headers.get("host") ?? "";
  if (!HOST.test(host)) return process.env.NEXT_PUBLIC_APP_URL ?? request.nextUrl.origin;
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const proto = local ? request.nextUrl.protocol.replace(":", "") || "http" : "https";
  return `${proto}://${host.toLowerCase()}`;
}
