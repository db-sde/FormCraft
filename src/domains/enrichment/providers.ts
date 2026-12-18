import {
  joinLocation,
  linkedinUrl,
  normaliseSize,
  PROVIDER_TIMEOUT_MS,
  sizeFromCount,
  titleCase,
  bareWebsite,
  type CompanyData,
  type Provider,
} from "./settings";

/**
 * One adapter per provider (P3 spec 59). Only company-level endpoints,
 * and only the email's domain is ever sent. Field names were written
 * against each provider's public docs (Dec 2026) and are mapped here,
 * in one place, so a renamed field is a one-line fix:
 *
 * - Apollo: GET /api/v1/organizations/enrich?domain= (X-Api-Key header),
 *   `{ organization: { name, estimated_num_employees, industry, city,
 *   state, country, linkedin_url, website_url, logo_url,
 *   short_description } }`. No balance in its replies.
 * - People Data Labs: GET /v5/company/enrich?website= (X-Api-Key),
 *   `{ display_name|name, size, employee_count, industry, location:
 *   { locality, region, country }, linkedin_url, website, summary }`;
 *   404 when it has nothing. Credits left in the `x-totallimit-remaining`
 *   header (check). No logo: the free reader adds one.
 * - Hunter: GET /v2/companies/find?domain= (X-API-KEY), `{ data: { name,
 *   metrics: { employees | employeesRange }, category: { industry },
 *   geo: { city, country }, linkedin: { handle }, domain, logo,
 *   description } }`; 404 when it has nothing. Balance from GET
 *   /v2/account.
 */

export type LookupOutcome =
  | {
      kind: "found";
      data: CompanyData;
      /** A logo to download (never shown from their server). */
      logoUrl: string | null;
      balance: number | null;
    }
  | { kind: "not_found"; balance: number | null }
  /** The key was refused (401/403): the connection needs attention. */
  | { kind: "auth"; message: string }
  /** 402, or 429 with no credits left. */
  | { kind: "credits"; message: string }
  /** Timeouts, 5xx and rate limits: tried again later. */
  | { kind: "network"; message: string };

export type ProviderInfo = {
  label: string;
  /** Whether replies say what's left; Apollo's don't. */
  reportsBalance: boolean;
};

export const PROVIDER_INFO: Record<Provider, ProviderInfo> = {
  apollo: { label: "Apollo", reportsBalance: false },
  peopledatalabs: { label: "People Data Labs", reportsBalance: true },
  hunter: { label: "Hunter", reportsBalance: true },
};

/** The stand-in server for tests (`<base>/<host><path>`), else the URL. */
function providerUrl(url: string): string {
  const base = process.env.CONNECTOR_API_BASE;
  if (!base) return url;
  const u = new URL(url);
  return `${base.replace(/\/$/, "")}/${u.host}${u.pathname}${u.search}`;
}

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function httpsUrl(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Hunter's "1K-5K" or "51-200" as a band. */
function hunterSize(v: unknown): string | null {
  if (typeof v === "number") return sizeFromCount(v);
  const s = str(v);
  if (!s) return null;
  const k = s.replace(/(\d+)\s*[kK]/g, (_, n: string) => String(Number(n) * 1000));
  return normaliseSize(k);
}

// --- mapping (pure) -------------------------------------------------------------

export function mapApollo(body: unknown, domain: string): CompanyData | null {
  const o = obj(obj(body).organization);
  if (!str(o.name)) return null;
  return {
    name: str(o.name),
    size:
      typeof o.estimated_num_employees === "number"
        ? sizeFromCount(o.estimated_num_employees)
        : normaliseSize(o.estimated_num_employees),
    industry: titleCase(o.industry),
    location: joinLocation(o.city, o.country ?? o.state),
    linkedin: linkedinUrl(o.linkedin_url),
    website: bareWebsite(str(o.website_url) ?? str(o.primary_domain)) ?? domain,
    description: str(o.short_description)?.slice(0, 500) ?? null,
  };
}

export function apolloLogo(body: unknown): string | null {
  return httpsUrl(obj(obj(body).organization).logo_url);
}

export function mapPeopleDataLabs(body: unknown, domain: string): CompanyData | null {
  const o = obj(body);
  const name = str(o.display_name) ?? titleCase(o.name);
  if (!name) return null;
  const loc = obj(o.location);
  return {
    name,
    size:
      normaliseSize(o.size) ??
      (typeof o.employee_count === "number" ? sizeFromCount(o.employee_count) : null),
    industry: titleCase(o.industry),
    location: joinLocation(loc.locality, loc.country ?? loc.region),
    linkedin: linkedinUrl(o.linkedin_url),
    website: bareWebsite(str(o.website)) ?? domain,
    description: str(o.summary)?.slice(0, 500) ?? null,
  };
}

export function mapHunter(body: unknown, domain: string): CompanyData | null {
  const d = obj(obj(body).data);
  if (!str(d.name)) return null;
  const metrics = obj(d.metrics);
  const geo = obj(d.geo);
  const handle = str(obj(d.linkedin).handle);
  return {
    name: str(d.name),
    size: hunterSize(metrics.employeesRange ?? metrics.employees),
    industry: titleCase(obj(d.category).industry ?? obj(d.category).sector),
    location: joinLocation(geo.city, geo.country),
    linkedin: handle
      ? linkedinUrl(
          handle.includes("linkedin.com")
            ? handle
            : `linkedin.com/${handle.startsWith("company/") ? handle : `company/${handle}`}`,
        )
      : null,
    website: bareWebsite(str(d.domain)) ?? domain,
    description: str(d.description)?.slice(0, 500) ?? null,
  };
}

export function hunterLogo(body: unknown): string | null {
  return httpsUrl(obj(obj(body).data).logo);
}

/** People Data Labs' credits left, from its headers (check the name). */
export function pdlBalance(headers: Headers): number | null {
  const raw =
    headers.get("x-totallimit-remaining") ?? headers.get("x-ratelimit-remaining-total");
  const n = raw === null ? NaN : Number(raw);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;
}

/** Hunter's account: requests (or credits) left this period. */
export function hunterBalance(body: unknown): number | null {
  const requests = obj(obj(obj(body).data).requests);
  for (const key of ["credits", "searches"]) {
    const r = obj(requests[key]);
    if (typeof r.available === "number" && typeof r.used === "number")
      return Math.max(0, Math.floor(r.available - r.used));
  }
  return null;
}

// --- calls -------------------------------------------------------------------------

type Request = { url: string; headers: Record<string, string> };

export function lookupRequest(provider: Provider, key: string, domain: string): Request {
  const d = encodeURIComponent(domain);
  switch (provider) {
    case "apollo":
      return {
        url: `https://api.apollo.io/api/v1/organizations/enrich?domain=${d}`,
        headers: { "X-Api-Key": key, Accept: "application/json" },
      };
    case "peopledatalabs":
      return {
        url: `https://api.peopledatalabs.com/v5/company/enrich?website=${d}`,
        headers: { "X-Api-Key": key, Accept: "application/json" },
      };
    case "hunter":
      return {
        url: `https://api.hunter.io/v2/companies/find?domain=${d}`,
        headers: { "X-API-KEY": key, Accept: "application/json" },
      };
  }
}

function describe(provider: Provider, status: number): string {
  return `${PROVIDER_INFO[provider].label} said HTTP ${status}`;
}

/** What a provider's reply means. */
export async function readReply(
  provider: Provider,
  res: Response,
  domain: string,
): Promise<LookupOutcome> {
  const label = PROVIDER_INFO[provider].label;
  const balance = provider === "peopledatalabs" ? pdlBalance(res.headers) : null;
  if (res.status === 401 || res.status === 403)
    return { kind: "auth", message: `${label} refused the API key.` };
  if (res.status === 402)
    return { kind: "credits", message: `Out of credits at ${label}` };
  if (res.status === 429) {
    const text = await res.text().catch(() => "");
    return balance === 0 || /credit|quota|plan|limit reached/i.test(text)
      ? { kind: "credits", message: `Out of credits at ${label}` }
      : { kind: "network", message: `${label} is rate limiting lookups` };
  }
  if (res.status === 404) return { kind: "not_found", balance };
  if (res.status >= 500)
    return { kind: "network", message: describe(provider, res.status) };
  if (!res.ok) {
    // Apollo answers a domain it can't use with 422: nothing to find.
    if (res.status === 422 || res.status === 400) return { kind: "not_found", balance };
    return { kind: "network", message: describe(provider, res.status) };
  }
  const body: unknown = await res.json().catch(() => null);
  const data =
    provider === "apollo"
      ? mapApollo(body, domain)
      : provider === "peopledatalabs"
        ? mapPeopleDataLabs(body, domain)
        : mapHunter(body, domain);
  if (!data) return { kind: "not_found", balance };
  return {
    kind: "found",
    data,
    logoUrl:
      provider === "apollo"
        ? apolloLogo(body)
        : provider === "hunter"
          ? hunterLogo(body)
          : null,
    balance,
  };
}

/** One company lookup by domain, 6 seconds at most. */
export async function lookupCompany(
  provider: Provider,
  key: string,
  domain: string,
  fetcher: typeof fetch = fetch,
  timeoutMs = PROVIDER_TIMEOUT_MS,
): Promise<LookupOutcome> {
  const req = lookupRequest(provider, key, domain);
  try {
    const res = await fetcher(providerUrl(req.url), {
      headers: req.headers,
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "error",
      cache: "no-store",
    });
    return await readReply(provider, res, domain);
  } catch (error) {
    const timedOut =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    return {
      kind: "network",
      message: timedOut
        ? `${PROVIDER_INFO[provider].label} didn't answer within ${Math.round(timeoutMs / 1000)} seconds`
        : `Couldn't reach ${PROVIDER_INFO[provider].label}`,
    };
  }
}

/** Hunter's balance (its account endpoint); others report it in replies. */
export async function checkBalance(
  provider: Provider,
  key: string,
  fetcher: typeof fetch = fetch,
): Promise<number | null> {
  if (provider !== "hunter") return null;
  try {
    const res = await fetcher(providerUrl("https://api.hunter.io/v2/account"), {
      headers: { "X-API-KEY": key, Accept: "application/json" },
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return null;
    return hunterBalance(await res.json().catch(() => null));
  } catch {
    return null;
  }
}

/** The domain a new key is tried on when it's saved. */
export const TEST_DOMAIN = "haikuform.com";

/** Tries a key with one lookup of haikuform.com: ok unless refused. */
export async function testKey(
  provider: Provider,
  key: string,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true; balance: number | null } | { ok: false; message: string }> {
  const outcome = await lookupCompany(provider, key, TEST_DOMAIN, fetcher);
  switch (outcome.kind) {
    case "found":
    case "not_found":
      return {
        ok: true,
        balance:
          outcome.balance ??
          (provider === "hunter" ? await checkBalance(provider, key, fetcher) : null),
      };
    case "auth":
      return {
        ok: false,
        message: `${PROVIDER_INFO[provider].label} didn't accept that API key.`,
      };
    case "credits":
      // The key works; the account just has nothing left.
      return { ok: true, balance: 0 };
    default:
      return {
        ok: false,
        message: `Couldn't reach ${PROVIDER_INFO[provider].label} to check the key. Try again in a minute.`,
      };
  }
}

/** A pasted key, tidied, or why it can't be one. */
export function keyProblem(raw: string): string | null {
  const key = raw.trim();
  if (!key) return "Paste your API key.";
  if (key.length < 8 || key.length > 300 || /\s/.test(key))
    return "That doesn't look like an API key.";
  return null;
}

/** The last four characters, which is all the page ever shows. */
export function keyEnding(key: string): string {
  return key.trim().slice(-4);
}
