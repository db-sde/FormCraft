import { adminOnlySurface, adminSurfaceEnabled, isAdminPath } from "@/lib/admin/surface";
import { newRequestId, REQUEST_ID_HEADER } from "@/lib/http/request-id";
import {
  isSignedVisitor,
  VISITOR_SIG_COOKIE,
  visitorSignature,
} from "@/domains/experiments/visitor-signature";
import { NextRequest, NextResponse, type NextFetchEvent } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/lib/supabase/database.types";
import { resolveClientIp } from "@/lib/http/ip";
import { blockedPageHtml, type BlockedPageTheme } from "@/domains/geo/blocked-page";
import { countryName, headerCountry } from "@/domains/geo/countries";
import {
  DEFAULT_BLOCKED_MESSAGE,
  isBlocked,
  readGeoRule,
  textFor,
} from "@/domains/geo/rule";
import { logCountryBlock } from "@/domains/geo/visit";
import { updateSession } from "@/lib/supabase/middleware";
import { sessionCookieOptions, supabaseEnv } from "@/lib/supabase/env";
import { CUSTOM_DOMAIN_HEADER } from "@/lib/http/custom-domain";
import {
  APP_HOST_HEADER,
  blockedOnAppHost,
  signAppHostHeader,
  verifyAppHostHeader,
} from "@/lib/http/app-host";
import {
  CURRENCY_COOKIE,
  parseCurrency,
  visitorCurrency,
} from "@/domains/billing/currency";
import { API_CSP, buildCsp, newNonce, siteCsp } from "@/lib/http/csp";
import { hasSessionCookie, siteRoute } from "@/lib/site/route";
import { blocksOrigin } from "@/domains/custom-code/block-page";
import {
  VISITOR_COOKIE,
  VISITOR_ID_PATTERN,
  VISITOR_MAX_AGE_SECONDS,
} from "@/domains/experiments/visitor";

/** A page's Content-Security-Policy with a fresh nonce: set on the
 * request (Next.js reads the nonce from it and adds it to its own
 * scripts; layouts read `x-nonce`) and on the response. */
function pageCsp(
  request: NextRequest,
  publicForm: boolean,
  frameAncestors: string[] | null = null,
  admin = false,
  customCodeHosts: string[] | null = null,
) {
  const nonce = newNonce();
  const policy = buildCsp({
    nonce,
    supabaseUrl: supabaseEnv.url,
    publicForm,
    frameAncestors,
    admin,
    dev: process.env.NODE_ENV === "development",
    https: request.nextUrl.protocol === "https:",
    sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN ?? null,
    customCodeHosts,
    blocksOrigin: blocksOrigin(),
  });
  return { nonce, policy };
}

/** An HTML block's page (P2 spec 7): /b/<version>/<block> or a draft's
 * /b/draft/<form>/<block>. Its route sets its own sandboxed policy. */
const BLOCK_PAGE = /^\/b\/(?:draft\/)?[0-9a-f-]{36}\/[A-Za-z0-9_-]{1,64}\/?$/;

function blockPage(headers: Headers): NextResponse {
  return NextResponse.next({ request: { headers } });
}

function withCsp(response: NextResponse, policy: string): NextResponse {
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

/** API responses: data, never framed or loaded as a page, and never
 * kept by a browser or shared cache (exports and responses are private). */
/** Public files, the same for everyone, that keep the cache their route
 * gives them: video posters (P1 spec 2), the embed script and its
 * settings (P3 spec 52), places left per option (P2 spec 12, counts
 * only, 5 seconds), and a dependent dropdown's choices (P3 spec 57: a
 * published version's are public; the route marks a draft's private). */
const CACHEABLE_API =
  /^\/api\/(responses\/media\/thumb\/|embed\/sdk\.js$|embed\/config\/[a-z0-9-]+$|responses\/limits$|f\/[0-9a-f-]{36}\/choices\/[^/]+$)/;

function apiResponse(response: NextResponse, path = ""): NextResponse {
  if (!CACHEABLE_API.test(path))
    response.headers.set("Cache-Control", "private, no-store");
  return withCsp(response, API_CSP);
}

/** Gives a public form page's visitor a random id (A/B tests, P3.9), on
 * this request too so the first render can use it. Returns the new id
 * to set on the response, or null when there already is one. */
function ensureVisitor(request: NextRequest, headers: Headers): string | null {
  const existing = request.cookies.get(VISITOR_COOKIE)?.value ?? "";
  if (VISITOR_ID_PATTERN.test(existing)) {
    // Signed already, or signed now (an id from before signatures, kept so
    // the visitor keeps their A/B arm): see visitor-signature.ts.
    return isSignedVisitor(existing, request.cookies.get(VISITOR_SIG_COOKIE)?.value)
      ? null
      : existing;
  }
  const id = crypto.randomUUID();
  const cookie = headers.get("cookie");
  headers.set("cookie", `${cookie ? `${cookie}; ` : ""}${VISITOR_COOKIE}=${id}`);
  return id;
}

function withVisitor(
  response: NextResponse,
  request: NextRequest,
  id: string | null,
): NextResponse {
  if (!id) return response;
  const secure = request.nextUrl.protocol === "https:";
  const options = {
    httpOnly: true,
    path: "/",
    maxAge: VISITOR_MAX_AGE_SECONDS,
    // Embeds load the form in a third-party iframe.
    sameSite: secure ? ("none" as const) : ("lax" as const),
    secure,
  };
  response.cookies.set(VISITOR_COOKIE, id, options);
  response.cookies.set(VISITOR_SIG_COOKIE, visitorSignature(id), options);
  return response;
}

/** Hosts that are Haikuform itself (everything else may be a customer's
 * custom domain, P2.2). */
function isAppHost(host: string): boolean {
  if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") return true;
  if (host.endsWith(".vercel.app")) return true;
  const extra = (process.env.APP_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase());
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  try {
    if (appUrl && new URL(appUrl).hostname === host) return true;
  } catch {
    // a malformed setting can't match
  }
  return extra.includes(host);
}

/** Headers for an anonymous PostgREST call. A legacy anon key is a JWT
 * and also goes in Authorization; a new `sb_publishable_` key is not a
 * JWT and must travel in `apikey` alone. */
function restHeaders(): Record<string, string> {
  const key = supabaseEnv.anonKey;
  return {
    apikey: key,
    ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}),
    "Content-Type": "application/json",
  };
}

type Resolved = { domainId: string; defaultSlug: string | null } | null;
const cache = new Map<string, { value: Resolved; until: number }>();

/** Verified custom domain → its id and default form (cached briefly; a
 * domain that stops verifying stops routing within a minute). */
async function resolveDomain(host: string): Promise<Resolved> {
  const hit = cache.get(host);
  if (hit && hit.until > Date.now()) return hit.value;
  let value: Resolved = null;
  try {
    const res = await fetch(`${supabaseEnv.url}/rest/v1/rpc/resolve_custom_domain`, {
      method: "POST",
      headers: restHeaders(),
      body: JSON.stringify({ p_hostname: host }),
    });
    const rows = res.ok
      ? ((await res.json()) as { domain_id: string; default_slug: string | null }[])
      : [];
    value = rows[0]
      ? { domainId: rows[0].domain_id, defaultSlug: rows[0].default_slug }
      : null;
  } catch {
    value = null;
  }
  cache.set(host, { value, until: Date.now() + (value ? 60_000 : 15_000) });
  return value;
}

type AppHostHit = { agencyId: string; on: boolean } | null;
const appHostCache = new Map<string, { value: AppHostHit; until: number }>();

/** An agency's verified app host (white-label phase C) → its agency and
 * whether white-label is on, cached for a minute like form domains. */
async function resolveAppHost(host: string): Promise<AppHostHit> {
  const hit = appHostCache.get(host);
  if (hit && hit.until > Date.now()) return hit.value;
  let value: AppHostHit = null;
  try {
    const res = await fetch(`${supabaseEnv.url}/rest/v1/rpc/resolve_app_host`, {
      method: "POST",
      headers: restHeaders(),
      body: JSON.stringify({ p_host: host }),
    });
    const rows = res.ok
      ? ((await res.json()) as { agency_id: string; white_label_on: boolean }[])
      : [];
    value = rows[0] ? { agencyId: rows[0].agency_id, on: rows[0].white_label_on } : null;
  } catch {
    value = null;
  }
  if (appHostCache.size > 5000) appHostCache.clear();
  appHostCache.set(host, { value, until: Date.now() + 60_000 });
  return value;
}

/** An app host while the agency's white-label is off: nothing, and no
 * brand either way. */
const notInUsePage = () =>
  new NextResponse(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Not in use</title></head><body style="margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#ffffff;color:#17181c"><main style="max-width:420px;padding:2rem;text-align:center"><h1 style="font-size:1.6rem;margin:0 0 .5rem">This address is not in use</h1><p style="margin:0;color:#5e626b">There\'s nothing to sign in to here at the moment.</p></main></body></html>',
    {
      status: 404,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-robots-tag": "noindex, nofollow",
      },
    },
  );

const embedCache = new Map<string, { value: string[] | null; until: number }>();

/** The sites a form allows to embed it (null: any), cached for a
 * minute. A lookup that fails allows embedding as before rather than
 * breaking every embed. */
async function embedOrigins(slug: string | null): Promise<string[] | null> {
  if (!slug) return null;
  const hit = embedCache.get(slug);
  if (hit && hit.until > Date.now()) return hit.value;
  let value: string[] | null = null;
  try {
    const res = await fetch(`${supabaseEnv.url}/rest/v1/rpc/form_embed_origins`, {
      method: "POST",
      headers: restHeaders(),
      body: JSON.stringify({ p_slug: slug }),
    });
    const data = res.ok ? ((await res.json()) as unknown) : null;
    value = Array.isArray(data)
      ? data.filter((o): o is string => typeof o === "string")
      : null;
  } catch {
    value = null;
  }
  if (embedCache.size > 5000) embedCache.clear();
  embedCache.set(slug, { value, until: Date.now() + 60_000 });
  return value;
}

const codeHostsCache = new Map<string, { value: string[] | null; until: number }>();

/** The domains a form on a custom domain allows for its owner's custom
 * code, or null when none runs there (P2 spec 7), cached for a minute.
 * A failed lookup is null: no custom code rather than a looser page. */
async function customCodeHosts(slug: string | null, domainId: string) {
  if (!slug) return null;
  const key = `${domainId}:${slug}`;
  const hit = codeHostsCache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  let value: string[] | null = null;
  try {
    const res = await fetch(`${supabaseEnv.url}/rest/v1/rpc/form_custom_code_hosts`, {
      method: "POST",
      headers: restHeaders(),
      body: JSON.stringify({ p_slug: slug, p_domain_id: domainId }),
    });
    const data = res.ok ? ((await res.json()) as unknown) : null;
    value = Array.isArray(data)
      ? data.filter((h): h is string => typeof h === "string")
      : null;
  } catch {
    value = null;
  }
  if (codeHostsCache.size > 5000) codeHostsCache.clear();
  codeHostsCache.set(key, { value, until: Date.now() + 60_000 });
  return value;
}

/** What the proxy needs to know about a form before its page: whether
 * it's archived (developer spec item 4) and its country rule, with what
 * the blocked page shows (P3 spec 54). */
type FormGate = {
  archived: boolean;
  geo: {
    form_id: string;
    rule: unknown;
    title: string;
    language: string;
    theme: BlockedPageTheme | null;
  } | null;
};
const OPEN_GATE: FormGate = { archived: false, geo: null };
const gateCache = new Map<string, { value: FormGate; until: number }>();

/** The form's gate, cached for a few seconds. A failed lookup lets the
 * page decide (an archived form shows as unavailable there too; the
 * respondent API checks the country rule itself). */
async function formGate(slug: string | null): Promise<FormGate> {
  if (!slug) return OPEN_GATE;
  const hit = gateCache.get(slug);
  if (hit && hit.until > Date.now()) return hit.value;
  let value = OPEN_GATE;
  try {
    const res = await fetch(`${supabaseEnv.url}/rest/v1/rpc/form_public_gate`, {
      method: "POST",
      headers: restHeaders(),
      body: JSON.stringify({ p_slug: slug }),
    });
    const body = res.ok ? ((await res.json()) as FormGate | null) : null;
    if (body) value = { archived: body.archived === true, geo: body.geo ?? null };
  } catch {
    value = OPEN_GATE;
  }
  if (gateCache.size > 5000) gateCache.clear();
  // Seconds, not a minute: a restored and republished form must answer
  // every visitor again straight away (QA FC17-02), and a changed country
  // rule applies at once.
  gateCache.set(slug, { value, until: Date.now() + 5_000 });
  return value;
}

/** Whether the signed-in visitor (if any) is a member of the form's
 * workspace: members are never blocked, so owners abroad can test.
 * Asked only for a visitor the rule would block who has a session. */
async function isFormMember(request: NextRequest, formId: string): Promise<boolean> {
  if (!request.cookies.getAll().some((c) => /^sb-.*-auth-token/.test(c.name)))
    return false;
  try {
    const supabase = createServerClient<Database>(supabaseEnv.url, supabaseEnv.anonKey, {
      cookieOptions: sessionCookieOptions,
      cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} },
    });
    const { data } = await supabase.rpc("is_form_member", { p_form_id: formId });
    return data === true;
  } catch {
    return false;
  }
}

/** The language for the blocked page: ?lang=, else the browser's first
 * that the owner wrote a message in, else the form's own. */
function pageLanguage(
  request: NextRequest,
  messages: Record<string, string>,
  fallback: string,
) {
  const asked = request.nextUrl.searchParams.get("lang");
  if (asked && messages[asked]) return asked;
  for (const part of (request.headers.get("accept-language") ?? "").split(",")) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if (messages[code]) return code;
  }
  return fallback;
}

/**
 * Restrict by country (P3 spec 54): a visitor from a country the form
 * keeps out gets the blocked page (403, never cached or indexed) instead
 * of the form, before any page is rendered or served from a cache.
 * `?country_preview=1` shows it to anyone, and isn't logged. Null: show
 * the form.
 */
async function countryBlockedPage(
  request: NextRequest,
  slug: string,
  geo: FormGate["geo"],
  event: NextFetchEvent,
): Promise<NextResponse | null> {
  const rule = geo ? readGeoRule(geo.rule) : null;
  if (!geo || !rule) return null;
  const preview = request.nextUrl.searchParams.get("country_preview") === "1";
  const country = headerCountry(request.headers.get(COUNTRY_HEADER));
  if (!preview) {
    if (!isBlocked(rule, country)) return null;
    if (await isFormMember(request, geo.form_id)) return null;
    event.waitUntil(
      logCountryBlock({
        formId: geo.form_id,
        country,
        kind: "view",
        ip: resolveClientIp((name) => request.headers.get(name)),
        userAgent: request.headers.get("user-agent"),
      }),
    );
  }
  const lang = pageLanguage(request, rule.message, geo.language);
  const origins = await embedOrigins(slug);
  return new NextResponse(
    blockedPageHtml({
      title: geo.title,
      message: textFor(rule.message, lang, geo.language, DEFAULT_BLOCKED_MESSAGE),
      countryLine:
        rule.show_country && country
          ? `We think you're in ${countryName(country, lang)}.`
          : null,
      theme: geo.theme,
      lang,
    }),
    {
      status: 403,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "private, no-store",
        "x-robots-tag": "noindex, nofollow",
        "content-security-policy": `default-src 'none'; img-src https:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors ${
          origins?.length ? ["'self'", ...origins].join(" ") : "*"
        }`,
        "permissions-policy": PERMISSIONS_POLICY,
      },
    },
  );
}

/** /f/<slug> itself (with any query): the form, not its payment page. */
function isFormPage(path: string): boolean {
  return /^\/f\/[a-z0-9][a-z0-9-]{0,80}\/?$/.test(path);
}

/** An archived form's link, custom domain, embed and resume links: gone
 * (HTTP 410) and never indexed. Nothing about the form is shown. */
const archivedPage = () =>
  new NextResponse(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>No longer available</title></head><body style="margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#ffffff;color:#17181c"><main style="max-width:420px;padding:2rem;text-align:center"><h1 style="font-size:1.6rem;margin:0 0 .5rem">This form is no longer available</h1><p style="margin:0;color:#6b5d50">Its owner has archived it, so it isn\'t taking responses.</p></main></body></html>',
    {
      status: 410,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-robots-tag": "noindex, nofollow",
      },
    },
  );

/** The visitor's country, set by Vercel on every request (P3 spec 54). */
const COUNTRY_HEADER = "x-vercel-ip-country";

/** The form a public path is for: /f/<slug>[/…]. */
function slugOf(path: string): string | null {
  return /^\/f\/([a-z0-9][a-z0-9-]{0,80})(?:\/|$)/.exec(path)?.[1] ?? null;
}

const notConnected = () =>
  new NextResponse(
    '<!doctype html><title>Not found</title><p style="font-family:system-ui;padding:2rem">There\'s no form here.</p>',
    { status: 404, headers: { "content-type": "text/html; charset=utf-8" } },
  );

/** A request on a customer's domain: their published forms and the
 * respondent API only — never the app (no sign-in on customer domains). */
async function customDomain(request: NextRequest, host: string, event: NextFetchEvent) {
  const domain = await resolveDomain(host);
  if (!domain) return notConnected();
  const path = request.nextUrl.pathname;
  const headers = new Headers(request.headers);
  headers.set(CUSTOM_DOMAIN_HEADER, domain.domainId);

  if (
    path.startsWith("/_next/") ||
    path.startsWith("/api/responses/") ||
    // The embed script and its counts, so a form on a custom domain is
    // embedded from that domain alone (WordPress plugin, P1 spec 6).
    path === "/api/embed/sdk.js" ||
    // …and with no brand in it, for white-label forms (P1 spec 3).
    path === "/embed.js" ||
    path === "/api/embed/events" ||
    // …and the form's embed settings (exit intent, P3 spec 52).
    path.startsWith("/api/embed/config/") ||
    // …and a dependent dropdown's choices (P3 spec 57).
    path.startsWith("/api/f/") ||
    // …and the ending page's document from the owner's template (P3
    // spec 29), with the link the submit gave it.
    /^\/api\/documents\/[0-9a-f-]{36}(\/file)?$/.test(path) ||
    // …and a survey email's unsubscribe and open pixel (P3 spec 40),
    // and an answer tapped in one (P3 spec 41).
    path === "/api/surveys/unsubscribe" ||
    path === "/api/surveys/open" ||
    path === "/api/surveys/inmail" ||
    // …and a recovery email's opt-out (P3 spec 62), `/u/f/<token>`.
    path === "/api/recovery/unsubscribe" ||
    path === "/favicon.ico"
  ) {
    const response = NextResponse.next({ request: { headers } });
    return path.startsWith("/api/") ? apiResponse(response, path) : response;
  }
  if (EDIT_PAGE.test(path)) return editPage(request, headers);
  // The respondent portal on the form's own domain (P3 spec 31): `/portal`
  // here is the workspace's portal; the page finds it by the domain.
  const portal = /^\/portal(\/.*)?$/.exec(path);
  if (portal)
    return portalPage(request, headers, `${PORTAL_ON_DOMAIN}${portal[1] ?? ""}`);
  // A respondent's approval status page (P3 spec 26).
  if (APPROVAL_PAGE.test(path)) return reportPage(request, headers);
  if (TEST_PAGE.test(path) || INVITE_PAGE.test(path)) return testPage(request, headers);
  if (UNSUBSCRIBE_PAGE.test(path)) return reportPage(request, headers);
  if (BLOCK_PAGE.test(path)) return blockPage(headers);
  // Stripe brings respondents back to /f/<slug>/payment (P2.17).
  const payment = /^\/f\/([a-z0-9][a-z0-9-]{0,80})\/payment\/?$/.exec(path);
  let slug: string | null = null;
  if (payment) slug = payment[1];
  else if (path === "/") slug = domain.defaultSlug;
  else {
    const match = /^\/(?:f\/)?([a-z0-9][a-z0-9-]{0,80})\/?$/.exec(path);
    slug = match ? match[1] : null;
  }
  const gate = await formGate(slug);
  if (gate.archived) return archivedPage();
  if (slug && !payment) {
    const blocked = await countryBlockedPage(request, slug, gate.geo, event);
    if (blocked) return blocked;
  }
  // The owner's custom code runs on their own domain only (P2 spec 7),
  // and never on the payment return page.
  const codeHosts = payment ? null : await customCodeHosts(slug, domain.domainId);
  const { nonce, policy } = pageCsp(
    request,
    true,
    await embedOrigins(slug),
    false,
    codeHosts,
  );
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  if (payment) {
    const url = request.nextUrl.clone();
    url.pathname = `/f/${payment[1]}/payment`;
    return asFormPage(
      withCsp(NextResponse.rewrite(url, { request: { headers } }), policy),
    );
  }
  if (!slug) return notConnected();
  const url = request.nextUrl.clone();
  url.pathname = `/f/${slug}`;
  const visitor = ensureVisitor(request, headers);
  return asFormPage(
    withCsp(
      withVisitor(NextResponse.rewrite(url, { request: { headers } }), request, visitor),
      policy,
    ),
  );
}

/** No page may use the camera, microphone or location… */
// No "browsing-topics": browsers no longer know it and logged an error on
// every page (QA FC24-P09).
const PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=()";
/** …except a form, for its own video and audio answers (roadmap #21):
 * this site only, and an embedding page must allow it on its iframe too. */
const FORM_PERMISSIONS_POLICY = "camera=(self), microphone=(self), geolocation=()";

function asFormPage(response: NextResponse): NextResponse {
  response.headers.set("Permissions-Policy", FORM_PERMISSIONS_POLICY);
  return response;
}

/** A respondent's edit link (P2 spec 6): `/e/<token>`. */
const EDIT_PAGE = /^\/e\/[A-Za-z0-9_-]{43}\/?$/;

/** The edit page, on the app or a form's own domain: a form page that
 * only this site may frame, sending no Referer (the token is in its
 * address: an embedded video or a link must never be told it), never
 * cached or indexed. */
function editPage(request: NextRequest, headers: Headers): NextResponse {
  const { nonce, policy } = pageCsp(request, true, []);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = asFormPage(
    withCsp(NextResponse.next({ request: { headers } }), policy),
  );
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

/** A test link (P3 spec 55): `/t/<token>`, and its blocked page (HF-108). */
const TEST_PAGE = /^\/t\/[A-Za-z0-9_-]{43}(?:\/blocked)?\/?$/;
/** A personal survey link (P3 spec 40): `/i/<token>`, a form page like a
 * test link's. Its Unsubscribe page `/u/<recipient>.<signature>`, and a
 * recovery email's opt-out page `/u/f/<email>.<signature>` (P3 spec 62). */
const INVITE_PAGE = /^\/i\/[A-Za-z0-9_-]{43}\/?$/;
const UNSUBSCRIBE_PAGE = /^\/u\/(?:f\/)?[0-9a-f-]{36}\.[A-Za-z0-9_-]{22}\/?$/;

/** A test link, on the app or a form's own domain: a form page (no
 * owner code, so the form's policy without its code hosts), sending no
 * Referer (the token is the key), never cached or indexed. */
function testPage(request: NextRequest, headers: Headers): NextResponse {
  return editPage(request, headers);
}

/** Approvals (P3 spec 26): the respondent's status page `/a/<token>`
 * (also on a form's own domain) and an approver's `/review/<token>`.
 * Pages like a shared report: the token is the key. */
const APPROVAL_PAGE = /^\/a\/[A-Za-z0-9_-]{43}(?:\/edit)?\/?$/;
const REVIEW_PAGE = /^\/review\/[A-Za-z0-9_-]{43}\/?$/;
/** A signer's signing page (P3 spec 28): private link, no Referer. */
const SIGN_PAGE = /^\/s\/[A-Za-z0-9_-]{43}\/?$/;

/** The respondent portal (P3 spec 31): `/portal/<workspace slug>` on the
 * app (and an agency's app host), `/portal` on a form's own domain,
 * served as `/portal/_d`. A workspace slug never starts with "_". */
const PORTAL_PAGE = /^\/portal\/[a-z0-9][a-z0-9-]{0,62}(\/.*)?$/;
const PORTAL_ON_DOMAIN = "/portal/_d";

/** Portal pages and their sign-in and download routes: no app session
 * work (the portal has its own cookie), no Referer, never cached,
 * indexed or framed. */
function portalPage(
  request: NextRequest,
  headers: Headers,
  rewrite?: string,
): NextResponse {
  const { nonce, policy } = pageCsp(request, false);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  let response: NextResponse;
  if (rewrite) {
    const url = request.nextUrl.clone();
    url.pathname = rewrite;
    response = NextResponse.rewrite(url, { request: { headers } });
  } else {
    response = NextResponse.next({ request: { headers } });
  }
  response = withCsp(response, policy);
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("X-Frame-Options", "DENY");
  return response;
}

/** A shared results report (P2 spec 9): `/r/<slug>`. */
const REPORT_PAGE = /^\/r\/[A-Za-z0-9]{22}\/?$/;

/** A shared report: no session work, no Referer (the link is the key),
 * never cached or indexed. */
function reportPage(request: NextRequest, headers: Headers): NextResponse {
  const { nonce, policy } = pageCsp(request, false);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = withCsp(NextResponse.next({ request: { headers } }), policy);
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

/** Every request gets an id (foundations §1): set here for the server
 * code behind it, and returned to the caller. */
export async function proxy(incoming: NextRequest, event: NextFetchEvent) {
  const requestId = newRequestId(incoming.headers);
  const headers = new Headers(incoming.headers);
  headers.set(REQUEST_ID_HEADER, requestId);
  // Only the proxy says a request is on an agency's app host: a copy it
  // signed survives (a server action's redirect, rendered by an internal
  // request), any other is dropped.
  if (!(await verifyAppHostHeader(headers.get(APP_HOST_HEADER)))) {
    headers.delete(APP_HOST_HEADER);
  }
  const request = new NextRequest(incoming, { headers });
  const response = await route(request, event);
  response.headers.set(REQUEST_ID_HEADER, requestId);
  if (!response.headers.has("Permissions-Policy")) {
    response.headers.set("Permissions-Policy", PERMISSIONS_POLICY);
  }
  return response;
}

async function route(incoming: NextRequest, event: NextFetchEvent) {
  let request = incoming;
  const path = request.nextUrl.pathname;
  // The Super Admin portal (docs/super-admin-design.md §3.1): the admin
  // deployment serves it and nothing else; with ADMIN_SURFACE=shared the
  // app serves it too, at /admin on its own host only (surface.ts).
  if (adminOnlySurface()) return adminRoute(request, path);
  const host = (request.headers.get("host") ?? "").split(":")[0].toLowerCase();
  if (isAdminPath(path)) {
    if (adminSurfaceEnabled() && isAppHost(host)) return adminRoute(request, path);
    return new NextResponse("Not found", { status: 404 });
  }

  // Font library stylesheets and files (public, cached, no session): on
  // the app and on custom domains, where forms load them too.
  if (path.startsWith("/fonts/")) return NextResponse.next();
  // Browser error reports (src/app/monitoring): no session, any host.
  if (path === "/monitoring") return NextResponse.next();
  if (isAppHost(host) && request.headers.has(APP_HOST_HEADER) && blockedOnAppHost(path)) {
    return new NextResponse("Not found", { status: 404 });
  }
  // A separate address for HTML blocks serves them and nothing else.
  const blocks = blocksOrigin();
  if (blocks && host === new URL(blocks).hostname) {
    if (!BLOCK_PAGE.test(path)) return new NextResponse("Not found", { status: 404 });
    const headers = new Headers(request.headers);
    headers.delete(CUSTOM_DOMAIN_HEADER);
    return blockPage(headers);
  }
  // The marketing website (website/, served from public/site): only on
  // Haikuform's own host, never on an agency's or a form domain.
  if (isAppHost(host) && !request.headers.has(APP_HOST_HEADER)) {
    const site = sitePage(request, path);
    if (site) return site;
  }
  if (!isAppHost(host)) {
    // An agency's own sign-in address (white-label phase C): the app,
    // in the agency's brand. Otherwise a form domain.
    const app = await resolveAppHost(host);
    if (!app) return customDomain(request, host, event);
    if (!app.on) return notInUsePage();
    if (blockedOnAppHost(path)) {
      return new NextResponse("Not found", {
        status: 404,
        headers: { "x-robots-tag": "noindex, nofollow" },
      });
    }
    if (path === "/") return NextResponse.redirect(new URL("/dashboard", request.url));
    // Client users are invited: sign-up only to accept an invitation, and
    // no SSO (it's set up with Haikuform).
    const next = request.nextUrl.searchParams.get("next") ?? "";
    if (
      path.startsWith("/login/sso") ||
      ((path === "/signup" || path === "/signup/") && !next.startsWith("/invite/"))
    ) {
      return NextResponse.redirect(new URL("/login", request.url));
    }
    const withAgency = new Headers(request.headers);
    withAgency.set(APP_HOST_HEADER, await signAppHostHeader(app.agencyId));
    request = new NextRequest(request, { headers: withAgency });
  }

  if (path.startsWith("/api/")) {
    // No session work here; just make sure nobody can send the
    // custom-domain header themselves.
    const headers = new Headers(request.headers);
    headers.delete(CUSTOM_DOMAIN_HEADER);
    return apiResponse(NextResponse.next({ request: { headers } }), path);
  }
  if (EDIT_PAGE.test(path)) {
    const headers = new Headers(request.headers);
    headers.delete(CUSTOM_DOMAIN_HEADER);
    return editPage(request, headers);
  }
  if (
    REPORT_PAGE.test(path) ||
    APPROVAL_PAGE.test(path) ||
    REVIEW_PAGE.test(path) ||
    SIGN_PAGE.test(path) ||
    UNSUBSCRIBE_PAGE.test(path)
  ) {
    const headers = new Headers(request.headers);
    headers.delete(CUSTOM_DOMAIN_HEADER);
    return reportPage(request, headers);
  }
  if (TEST_PAGE.test(path) || INVITE_PAGE.test(path)) {
    const headers = new Headers(request.headers);
    headers.delete(CUSTOM_DOMAIN_HEADER);
    return testPage(request, headers);
  }
  if (PORTAL_PAGE.test(path) || path.startsWith(`${PORTAL_ON_DOMAIN}`)) {
    // `/portal/_d` only exists behind a form domain's rewrite.
    if (!PORTAL_PAGE.test(path)) return new NextResponse("Not found", { status: 404 });
    const headers = new Headers(request.headers);
    headers.delete(CUSTOM_DOMAIN_HEADER);
    return portalPage(request, headers);
  }
  if (BLOCK_PAGE.test(path)) {
    const headers = new Headers(request.headers);
    headers.delete(CUSTOM_DOMAIN_HEADER);
    return blockPage(headers);
  }
  if (path.startsWith("/f/")) {
    const slug = slugOf(path);
    const gate = await formGate(slug);
    if (gate.archived) return archivedPage();
    if (slug && isFormPage(path)) {
      const blocked = await countryBlockedPage(request, slug, gate.geo, event);
      if (blocked) return blocked;
    }
    const headers = new Headers(request.headers);
    headers.delete(CUSTOM_DOMAIN_HEADER);
    const { nonce, policy } = pageCsp(request, true, await embedOrigins(slugOf(path)));
    headers.set("x-nonce", nonce);
    headers.set("Content-Security-Policy", policy);
    const visitor = ensureVisitor(request, headers);
    return asFormPage(
      withCsp(
        withVisitor(NextResponse.next({ request: { headers } }), request, visitor),
        policy,
      ),
    );
  }
  const { nonce, policy } = pageCsp(request, false);
  const response = await updateSession(request, {
    "x-nonce": nonce,
    "Content-Security-Policy": policy,
  });
  // A currency picked on Pricing (`?currency=inr`) is remembered, so
  // upgrade and checkout show the same one later (phone fixes P0-2).
  // The first visit to Pricing remembers the currency it showed, so it
  // doesn't flip when the visitor's network (and country) changes (QA
  // FC24-24).
  const currency =
    parseCurrency(request.nextUrl.searchParams.get("currency")) ??
    (path === "/pricing" && !parseCurrency(request.cookies.get(CURRENCY_COOKIE)?.value)
      ? visitorCurrency({
          country: request.headers.get("x-vercel-ip-country"),
          acceptLanguage: request.headers.get("accept-language"),
        })
      : null);
  if (currency && request.cookies.get(CURRENCY_COOKIE)?.value !== currency) {
    response.cookies.set(CURRENCY_COOKIE, currency, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
      httpOnly: true,
    });
  }
  return withCsp(response, policy);
}

/** A page or file of the marketing website, or null for the app's. */
function sitePage(request: NextRequest, path: string): NextResponse | null {
  const signedIn = hasSessionCookie(request.cookies.getAll().map((c) => c.name));
  const site = siteRoute(path, signedIn);
  if (!site) return null;
  if (site.kind === "hidden") return new NextResponse("Not found", { status: 404 });
  if (site.kind === "static") return NextResponse.next();
  if (site.kind === "redirect") {
    const to = new URL(site.to, request.url);
    to.search = request.nextUrl.search;
    return NextResponse.redirect(to, 308);
  }
  const response = NextResponse.rewrite(new URL(site.file, request.url));
  response.headers.set(
    "Content-Security-Policy",
    siteCsp(request.nextUrl.protocol === "https:"),
  );
  // Signed in, /templates is the app's gallery instead.
  if (path === "/templates") response.headers.set("Vary", "Cookie");
  return response;
}

/** The portal's pages. On the admin deployment, also everything else:
 * there it serves the portal, its static files and nothing more.
 * Pages are never cached or indexed. Authorization is not decided here:
 * every page and action asks the database (private.check_staff). */
async function adminRoute(request: NextRequest, path: string) {
  // The emailed link of a staff password reset (1 Dec 2026) signs in here.
  if (path === "/auth/confirm") return updateSession(request, {});
  // The portal's browser error reports (src/app/monitoring).
  if (path === "/monitoring") return NextResponse.next();
  if (!isAdminPath(path)) {
    if (path.startsWith("/api/")) return new NextResponse("Not found", { status: 404 });
    return NextResponse.redirect(new URL("/admin", request.url));
  }
  const { nonce, policy } = pageCsp(request, false, null, true);
  const response = await updateSession(request, {
    "x-nonce": nonce,
    "Content-Security-Policy": policy,
  });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return withCsp(response, policy);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2)$).*)",
  ],
};
