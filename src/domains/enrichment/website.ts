import { lookup as dnsLookup } from "node:dns/promises";
import { classifyAddress, safeFetch } from "@/domains/webhooks/url-safety";
import {
  bareWebsite,
  joinLocation,
  linkedinUrl,
  normaliseSize,
  sizeFromCount,
  type CompanyData,
} from "./settings";

/**
 * The free website reader (P3 spec 59): what a company says about itself
 * on its own home page. A respondent picks the domain, so every step is
 * guarded: the name is resolved first and private, loopback and
 * link-local addresses are refused (on every redirect too, and again at
 * connect time by safeFetch), at most 3 redirects, 5 seconds, 1 MB, HTML
 * only, and robots.txt is respected.
 */

export const BOT_AGENT = "HaikuformBot/1.0 (+https://www.haikuform.com/bot)";
const BOT_TOKEN = "haikuformbot";
export const PAGE_TIMEOUT_MS = 5_000;
export const PAGE_MAX_BYTES = 1_000_000;
export const LOGO_MAX_BYTES = 200_000;
const ROBOTS_MAX_BYTES = 100_000;
const MAX_REDIRECTS = 3;

export type Resolve = (host: string) => Promise<string[]>;

export type ReaderDeps = {
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  resolve?: Resolve;
};

const defaultResolve: Resolve = async (host) =>
  (await dnsLookup(host, { all: true, verbatim: true })).map((a) => a.address);

export class RefusedHostError extends Error {
  constructor(host: string, address: string) {
    super(`${host} resolves to a private address (${address}); not fetched`);
    this.name = "RefusedHostError";
  }
}

/** Throws unless every address the host resolves to is public. */
export async function assertPublicHost(host: string, resolve: Resolve = defaultResolve) {
  const literal = classifyAddress(host.replace(/^\[|\]$/g, ""));
  if (literal !== null) {
    if (literal !== "public") throw new RefusedHostError(host, host);
    return;
  }
  if (/(^|\.)(localhost|local|internal)$/i.test(host))
    throw new RefusedHostError(host, host);
  const addresses = await resolve(host);
  if (addresses.length === 0) throw new Error(`${host} doesn't resolve`);
  for (const address of addresses) {
    if (classifyAddress(address) !== "public") throw new RefusedHostError(host, address);
  }
}

// --- robots.txt -------------------------------------------------------------------

/** Whether robots.txt lets HaikuformBot read the home page ("/"). */
export function robotsAllowsHome(text: string): boolean {
  type Group = { agents: string[]; rules: { allow: boolean; path: string }[] };
  const groups: Group[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((field === "allow" || field === "disallow") && current) {
      lastWasAgent = false;
      current.rules.push({ allow: field === "allow", path: value });
    } else {
      lastWasAgent = false;
    }
  }
  const ours = groups.filter((g) => g.agents.some((a) => a.split("/")[0] === BOT_TOKEN));
  const group = ours.length ? ours : groups.filter((g) => g.agents.includes("*"));
  const rules = group.flatMap((g) => g.rules).filter((r) => r.path !== "");
  // The longest matching rule wins; Allow wins a tie.
  let best: { allow: boolean; length: number } | null = null;
  for (const r of rules) {
    // Only rules that cover the home page itself: "/", "/*", "/$".
    const pattern = r.path.replace(/\$$/, "");
    if (pattern !== "/" && pattern !== "/*" && pattern !== "*") continue;
    const length = r.path.length;
    if (!best || length > best.length || (length === best.length && r.allow))
      best = { allow: r.allow, length };
  }
  return best ? best.allow : true;
}

// --- HTML ---------------------------------------------------------------------------

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag))) {
    out[m[1].toLowerCase()] = decodeEntities(m[3] ?? m[4] ?? m[5] ?? "");
  }
  return out;
}

function absolute(href: string | undefined, base: string): string | null {
  if (!href) return null;
  try {
    const u = new URL(href.trim(), base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function oneLine(text: string | undefined | null, max: number): string | null {
  if (!text) return null;
  const t = decodeEntities(text).replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

/** "Brightloom Analytics | Home" → "Brightloom Analytics". */
export function nameFromTitle(title: string): string | null {
  const first = title.split(/\s+[|·•–—-]\s+|\s*[|·•]\s*/)[0]?.trim();
  return first && first.length <= 120 ? first : null;
}

type Org = Record<string, unknown>;

function organizations(json: unknown, out: Org[] = []): Org[] {
  if (Array.isArray(json)) {
    for (const item of json) organizations(item, out);
    return out;
  }
  if (!json || typeof json !== "object") return out;
  const o = json as Org;
  const type = o["@type"];
  const types = Array.isArray(type) ? type : [type];
  if (
    types.some(
      (t) =>
        typeof t === "string" &&
        /^(Organization|Corporation|LocalBusiness|Company)$/i.test(t),
    )
  )
    out.push(o);
  if (o["@graph"]) organizations(o["@graph"], out);
  return out;
}

function ldText(v: unknown): string | null {
  if (typeof v === "string") return v;
  if (v && typeof v === "object" && typeof (v as Org).url === "string")
    return (v as Org).url as string;
  return null;
}

function ldEmployees(v: unknown): string | null {
  if (typeof v === "number") return sizeFromCount(v);
  if (typeof v === "string") return normaliseSize(v);
  if (v && typeof v === "object") {
    const o = v as Org;
    if (typeof o.value === "number") return sizeFromCount(o.value);
    if (typeof o.minValue === "number" && typeof o.maxValue === "number")
      return normaliseSize(`${o.minValue}-${o.maxValue}`);
    if (typeof o.value === "string") return normaliseSize(o.value);
  }
  return null;
}

export type PageReading = { data: CompanyData; logoUrl: string | null };

/** What a home page says about the company. */
export function readCompanyHtml(
  html: string,
  pageUrl: string,
  domain: string,
): PageReading {
  const head = html.slice(0, PAGE_MAX_BYTES);
  const metas = new Map<string, string>();
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attributes(m[0]);
    const key = (a.property ?? a.name ?? "").toLowerCase();
    if (key && a.content && !metas.has(key)) metas.set(key, a.content);
  }
  const icons: { rel: string; href: string }[] = [];
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) {
    const a = attributes(m[0]);
    if (a.rel && a.href) icons.push({ rel: a.rel.toLowerCase(), href: a.href });
  }
  const title = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1];

  const orgs: Org[] = [];
  for (const m of head.matchAll(
    /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      organizations(JSON.parse(m[1].trim()), orgs);
    } catch {
      // Broken JSON-LD is common; skip it.
    }
  }
  const org = orgs[0] ?? null;

  let linkedin: string | null = null;
  const sameAs = org?.sameAs;
  for (const s of Array.isArray(sameAs) ? sameAs : [sameAs]) {
    linkedin ??= linkedinUrl(s);
  }
  if (!linkedin) {
    for (const m of head.matchAll(
      /href\s*=\s*["']([^"']*linkedin\.com\/company\/[^"']*)["']/gi,
    )) {
      linkedin = linkedinUrl(m[1]);
      if (linkedin) break;
    }
  }

  let location: string | null = null;
  const address = org?.address;
  const addr = Array.isArray(address) ? address[0] : address;
  if (addr && typeof addr === "object") {
    const a = addr as Org;
    location = joinLocation(a.addressLocality, a.addressCountry);
  }

  const name =
    oneLine(typeof org?.name === "string" ? org.name : null, 120) ??
    oneLine(metas.get("og:site_name"), 120) ??
    (title ? nameFromTitle(oneLine(title, 200) ?? "") : null);

  const appleIcon = icons.find((i) =>
    i.rel.split(/\s+/).includes("apple-touch-icon"),
  )?.href;
  const logoUrl =
    absolute(ldText(org?.logo) ?? undefined, pageUrl) ??
    absolute(appleIcon, pageUrl) ??
    absolute(metas.get("og:image"), pageUrl);

  return {
    data: {
      name,
      size: ldEmployees(org?.numberOfEmployees),
      industry: null,
      location,
      linkedin,
      website: bareWebsite(new URL(pageUrl).host) ?? domain,
      description:
        oneLine(metas.get("description") ?? metas.get("og:description"), 500) ??
        oneLine(typeof org?.description === "string" ? org.description : null, 500),
    },
    logoUrl,
  };
}

// --- fetching -------------------------------------------------------------------------

async function readCapped(res: Response, max: number): Promise<Uint8Array | null> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) {
    await res.body?.cancel().catch(() => undefined);
    return null;
  }
  if (!res.body) return new Uint8Array();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

/**
 * GET with the guards: each hop's host must resolve to public addresses,
 * redirects are followed by hand (at most 3), one deadline for all.
 */
export async function guardedGet(
  url: string,
  deps: ReaderDeps,
  options: { accept: string; signal: AbortSignal },
): Promise<{ res: Response; url: string }> {
  const fetcher = deps.fetch ?? ((u: string, init: RequestInit) => safeFetch(u, init));
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const u = new URL(current);
    if (u.protocol !== "https:" && u.protocol !== "http:")
      throw new Error("not a web address");
    if (u.port && u.port !== "80" && u.port !== "443")
      throw new Error("non-standard port");
    await assertPublicHost(u.hostname, deps.resolve);
    const res = await fetcher(current, {
      headers: { "User-Agent": BOT_AGENT, Accept: options.accept },
      redirect: "manual",
      signal: options.signal,
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel().catch(() => undefined);
      if (!location) throw new Error("redirect without a location");
      current = new URL(location, current).toString();
      continue;
    }
    return { res, url: current };
  }
  throw new Error("too many redirects");
}

export type WebsiteOutcome =
  | { kind: "found"; data: CompanyData; logoUrl: string | null }
  | { kind: "not_found"; why: string }
  | { kind: "refused"; why: string };

/** Reads https://{domain}, then https://www.{domain}. */
export async function readWebsite(
  domain: string,
  deps: ReaderDeps = {},
): Promise<WebsiteOutcome> {
  const signal = AbortSignal.timeout(PAGE_TIMEOUT_MS);
  let lastWhy = "nothing to read";
  for (const host of [domain, `www.${domain}`]) {
    try {
      await assertPublicHost(host, deps.resolve);
    } catch (error) {
      if (error instanceof RefusedHostError)
        return { kind: "refused", why: error.message };
      lastWhy = error instanceof Error ? error.message : "doesn't resolve";
      continue;
    }
    // robots.txt first: a site that asks us not to is skipped.
    try {
      const robots = await guardedGet(`https://${host}/robots.txt`, deps, {
        accept: "text/plain",
        signal,
      });
      if (robots.res.ok) {
        const bytes = await readCapped(robots.res, ROBOTS_MAX_BYTES);
        if (bytes && !robotsAllowsHome(new TextDecoder().decode(bytes)))
          return { kind: "not_found", why: "robots.txt asks us not to read it" };
      } else {
        await robots.res.body?.cancel().catch(() => undefined);
      }
    } catch (error) {
      if (error instanceof RefusedHostError)
        return { kind: "refused", why: error.message };
      // No robots.txt reachable: the page itself decides.
    }
    try {
      const { res, url } = await guardedGet(`https://${host}/`, deps, {
        accept: "text/html,application/xhtml+xml",
        signal,
      });
      if (!res.ok) {
        await res.body?.cancel().catch(() => undefined);
        lastWhy = `HTTP ${res.status}`;
        continue;
      }
      const type = (res.headers.get("content-type") ?? "").toLowerCase();
      if (!type.includes("text/html") && !type.includes("application/xhtml")) {
        await res.body?.cancel().catch(() => undefined);
        lastWhy = "not an HTML page";
        continue;
      }
      const bytes = await readCapped(res, PAGE_MAX_BYTES);
      if (!bytes) {
        lastWhy = "page over 1 MB";
        continue;
      }
      const reading = readCompanyHtml(new TextDecoder().decode(bytes), url, domain);
      if (!reading.data.name && !reading.data.linkedin)
        return { kind: "not_found", why: "the page doesn't name the company" };
      return { kind: "found", data: reading.data, logoUrl: reading.logoUrl };
    } catch (error) {
      if (error instanceof RefusedHostError)
        return { kind: "refused", why: error.message };
      lastWhy = error instanceof Error ? error.message : "couldn't read it";
    }
  }
  return { kind: "not_found", why: lastWhy };
}

// --- logos ---------------------------------------------------------------------------

const LOGO_TYPES = ["image/png", "image/jpeg", "image/svg+xml", "image/webp"];

/** An SVG with nothing that runs or reaches out: scripts, event
 * handlers, foreign content and outside references removed. */
export function sanitiseSvg(svg: string): string {
  return svg
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject\s*>/gi, "")
    .replace(/<(image|use|feImage)\b[^>]*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s(xlink:)?href\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*')/gi, "")
    .replace(/<!ENTITY[^>]*>/gi, "")
    .replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?>/gi, "");
}

/** Downloads a logo once (200 KB at most) and turns it into a small PNG.
 * SVGs are sanitised, then drawn; ICO files aren't used. */
export async function downloadLogo(
  url: string,
  deps: ReaderDeps = {},
): Promise<Buffer | null> {
  try {
    const { res } = await guardedGet(url, deps, {
      accept: LOGO_TYPES.join(","),
      signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
    });
    const type = (res.headers.get("content-type") ?? "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    if (!res.ok || !LOGO_TYPES.includes(type)) {
      await res.body?.cancel().catch(() => undefined);
      return null;
    }
    const bytes = await readCapped(res, LOGO_MAX_BYTES);
    if (!bytes || bytes.byteLength === 0) return null;
    const input =
      type === "image/svg+xml"
        ? Buffer.from(sanitiseSvg(new TextDecoder().decode(bytes)))
        : Buffer.from(bytes);
    const { default: sharp } = await import("sharp");
    return await sharp(input, { limitInputPixels: 4096 * 4096, failOn: "error" })
      .resize(128, 128, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
  } catch {
    return null;
  }
}
