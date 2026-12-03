import { rateLimit } from "@/domains/abuse/limit";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";

/**
 * Browser error reports, passed on to Sentry (QA AR1-16). The browser
 * sends them here, to its own site, so every page's Content-Security-
 * Policy can keep `connect-src 'self'` (the staff portal talks to nothing
 * else). Only envelopes for this deployment's own DSN are forwarded, to
 * that DSN's Sentry host, and each address is rate-limited.
 */
const MAX_BYTES = 512 * 1024;

export async function POST(request: Request) {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) return new Response(null, { status: 404 });
  let ours: URL;
  try {
    ours = new URL(dsn);
  } catch {
    return new Response(null, { status: 404 });
  }
  if (ours.protocol !== "https:" || !/(^|\.)sentry\.io$/.test(ours.hostname)) {
    return new Response(null, { status: 404 });
  }
  const ip = await getClientIpFromHeaders();
  if (!(await rateLimit(`sentry-tunnel:${ip}`, 60, 60 * 1000)).allowed) {
    return new Response(null, { status: 429 });
  }
  const body = await request.text();
  if (body.length === 0 || body.length > MAX_BYTES) {
    return new Response(null, { status: 413 });
  }
  // The envelope's first line names the DSN it's for: only ours.
  let header: { dsn?: unknown };
  try {
    header = JSON.parse(body.slice(0, body.indexOf("\n") >>> 0));
  } catch {
    return new Response(null, { status: 400 });
  }
  let theirs: URL;
  try {
    theirs = new URL(String(header.dsn ?? ""));
  } catch {
    return new Response(null, { status: 400 });
  }
  if (theirs.hostname !== ours.hostname || theirs.pathname !== ours.pathname) {
    return new Response(null, { status: 400 });
  }
  const project = ours.pathname.replace(/^\//, "");
  if (!/^\d+$/.test(project)) return new Response(null, { status: 404 });
  try {
    const sent = await fetch(`https://${ours.hostname}/api/${project}/envelope/`, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope" },
      body,
      signal: AbortSignal.timeout(5000),
    });
    return new Response(null, { status: sent.ok ? 200 : 502 });
  } catch {
    return new Response(null, { status: 502 });
  }
}
