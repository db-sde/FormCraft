import { NextResponse, type NextRequest } from "next/server";
import { hitRateLimit } from "@/domains/abuse";
import { buildSdkSnippet } from "@/domains/forms/embed-sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClientIp } from "../responses/shared";

/**
 * oEmbed for form links (P1 spec 6): WordPress, and anything else that
 * speaks oEmbed, turns a pasted form link into an inline form. Answers a
 * `rich` embed whose HTML is the embed script's inline snippet, loaded
 * from the link's own host (a custom domain stays on that domain).
 *
 * Links: `https://<app>/f/<slug>`, or `https://<custom domain>/<slug>`
 * for a verified domain of the form's workspace. Closed, scheduled and
 * archived forms still embed (the frame shows the right screen); a form
 * that doesn't exist, or was never published, is a 404. `?source=` (the
 * plugin sends "wordpress") tags the embed's analytics. JSON only.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if ((params.get("format") ?? "json") !== "json") {
    return json({ error: "Only JSON is supported." }, 501);
  }
  const link = parseLink(params.get("url") ?? "");
  if (!link) return json({ error: "That isn't a form link." }, 404);

  const admin = createAdminClient();
  const limited = await hitRateLimit(
    admin,
    `oembed:${getClientIp(request)}`,
    120,
    10 * 60 * 1000,
  );
  if (!limited.allowed) return json({ error: "Too many requests." }, 429);

  const { data: form } = await admin
    .from("forms")
    .select("id, title, slug, workspace_id, archived_at, form_versions(status)")
    .eq("slug", link.slug)
    .is("deleted_at", null)
    .maybeSingle();
  const everLive =
    form &&
    (form.archived_at !== null ||
      (form.form_versions ?? []).some((v) => v.status === "published"));
  if (!form || !everLive) return json({ error: "Form not found." }, 404);

  if (!isAppHost(link.host, request)) {
    // A custom domain: it must be a verified one of this form's workspace.
    const { data: domain } = await admin
      .from("custom_domains")
      .select("id")
      .eq("hostname", link.host)
      .eq("workspace_id", form.workspace_id)
      .eq("status", "verified")
      .maybeSingle();
    if (!domain) return json({ error: "Form not found." }, 404);
  }

  const maxWidth = clamp(Number(params.get("maxwidth")), 200, 1200, 720);
  const maxHeight = clamp(Number(params.get("maxheight")), 200, 4000, 600);
  const source = params.get("source") ?? "";
  const html = buildSdkSnippet({
    origin: `https://${link.host}`.replace(
      /^https:\/\/(localhost|127\.0\.0\.1)/,
      "http://$1",
    ),
    slug: form.slug,
    mode: "inline",
    source: /^[a-z]{1,20}$/.test(source) ? source : undefined,
  });
  return json(
    {
      version: "1.0",
      type: "rich",
      provider_name: "Haikuform",
      provider_url: appOrigin(request),
      title: form.title,
      width: maxWidth,
      height: Math.min(600, maxHeight),
      html,
      cache_age: 3600,
    },
    200,
  );
}

const SLUG = "[a-z0-9][a-z0-9-]{0,80}";

/** The host and slug of a form link, or null. */
function parseLink(raw: string): { host: string; slug: string } | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || url.port) {
    // A local app on a port (development) is the only one allowed.
    if (url.username || url.password || !isLocal(url.hostname)) return null;
  }
  const match =
    new RegExp(`^/f/(${SLUG})/?$`).exec(url.pathname) ??
    new RegExp(`^/(${SLUG})/?$`).exec(url.pathname);
  if (!match) return null;
  return {
    host: url.port ? `${url.hostname}:${url.port}` : url.hostname,
    slug: match[1],
  };
}

const isLocal = (host: string) => host === "localhost" || host === "127.0.0.1";

function appOrigin(request: NextRequest): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? request.nextUrl.origin).replace(/\/$/, "");
}

/** Haikuform's own hosts: the app's address, the one this request came
 * to, APP_HOSTS and local development. Not every *.vercel.app, as the
 * proxy allows: the snippet would load a script from that host. */
function isAppHost(hostWithPort: string, request: NextRequest): boolean {
  const host = hostWithPort.split(":")[0];
  if (isLocal(host) || host === request.nextUrl.hostname) return true;
  try {
    if (new URL(appOrigin(request)).hostname === host) return true;
  } catch {
    // a malformed setting can't match
  }
  return (process.env.APP_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .includes(host);
}

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.round(Math.min(Math.max(value, min), max));
}

function json(body: unknown, status: number) {
  return NextResponse.json(body, {
    status,
    headers: { "access-control-allow-origin": "*" },
  });
}
