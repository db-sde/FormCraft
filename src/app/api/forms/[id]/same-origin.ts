import type { NextRequest } from "next/server";

/**
 * A cookie-authenticated JSON request from our own pages. Server actions
 * get this check from Next.js; these routes do it themselves. Browsers
 * send Origin on every POST, so a missing or foreign one is refused.
 */
export function sameOriginRequest(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const allowed = new Set([request.nextUrl.origin]);
  const app = process.env.NEXT_PUBLIC_APP_URL;
  if (app) {
    try {
      allowed.add(new URL(app).origin);
    } catch {
      // A malformed setting only narrows what's allowed.
    }
  }
  return allowed.has(origin);
}
