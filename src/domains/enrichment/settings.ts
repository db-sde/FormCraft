import { z } from "zod";
import { readableTitle } from "@/domains/logic/recall-pattern";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";

/**
 * Lead enrichment (P3 spec 59): the rules shared by the settings page,
 * the response pages and the server. No I/O here.
 */

export const PROVIDERS = ["apollo", "peopledatalabs", "hunter"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const SOURCES = ["website", ...PROVIDERS] as const;
export type Source = (typeof SOURCES)[number];

export function isProvider(value: unknown): value is Provider {
  return (PROVIDERS as readonly unknown[]).includes(value);
}

export const SOURCE_LABEL: Record<Source, string> = {
  website: "The company's website",
  apollo: "Apollo",
  peopledatalabs: "People Data Labs",
  hunter: "Hunter",
};

/** Under each choice on the settings page. */
export const SOURCE_HELP: Record<Source, string> = {
  website: "No key. Name, description, logo, LinkedIn. Rarely size or industry.",
  apollo: "Your API key. Company enrichment by domain.",
  peopledatalabs: "Your API key. Company enrichment by website.",
  hunter: "Your API key. Company enrichment by domain.",
};

export const KEY_BOX_TEXT =
  "Paste your API key. Haikuform uses it only for company lookups on your forms.";

export const DETAILS = [
  "name",
  "size",
  "industry",
  "location",
  "linkedin",
  "logo",
  "website",
] as const;
export type Detail = (typeof DETAILS)[number];
export const DETAIL_LABEL: Record<Detail, string> = {
  name: "Company name",
  size: "Size",
  industry: "Industry",
  location: "Location",
  linkedin: "LinkedIn",
  logo: "Logo",
  website: "Website",
};

export const DEFAULT_MONTHLY_LIMIT = 500;
export const MAX_MONTHLY_LIMIT = 100_000;
export const DEFAULT_WAIT_SECONDS = 20;
/** Free reader lookups a workspace may make a month (our servers). */
export const WEBSITE_MONTHLY_CAP = 2_000;
/** A found answer is reused this long; a "not found" this long. */
export const CACHE_FOUND_MS = 30 * 86_400_000;
export const CACHE_NOT_FOUND_MS = 7 * 86_400_000;
export const PROVIDER_TIMEOUT_MS = 6_000;
/** Retries on network errors only: 1 and 5 minutes. */
export const RETRY_MINUTES = [1, 5] as const;
/** "Look up again": this many an hour per member. */
export const LOOKUPS_AGAIN_PER_HOUR = 10;
/** The admins hear at this share of the limit. */
export const WARN_AT = 0.8;

export const EnrichmentSettings = z.object({
  on: z.boolean(),
  /** The email question (or contact question with an email part). */
  questionId: z.string().min(1).max(100).nullable(),
  source: z.enum(SOURCES),
  details: z
    .array(z.enum(DETAILS))
    .max(DETAILS.length)
    .transform((list) => DETAILS.filter((d) => list.includes(d))),
  skipFree: z.boolean(),
  fillGaps: z.boolean(),
  monthlyLimit: z.number().int().min(0).max(MAX_MONTHLY_LIMIT),
  wait: z.boolean(),
  waitSeconds: z.number().int().min(5).max(60),
});
export type EnrichmentSettings = z.infer<typeof EnrichmentSettings>;

export const DEFAULT_SETTINGS: EnrichmentSettings = {
  on: false,
  questionId: null,
  source: "website",
  details: [...DETAILS],
  skipFree: true,
  fillGaps: true,
  monthlyLimit: DEFAULT_MONTHLY_LIMIT,
  wait: true,
  waitSeconds: DEFAULT_WAIT_SECONDS,
};

/** A form's saved settings, or the defaults (off). */
export function readSettings(raw: unknown): EnrichmentSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SETTINGS };
  const parsed = EnrichmentSettings.safeParse({
    ...DEFAULT_SETTINGS,
    ...(raw as Record<string, unknown>),
  });
  return parsed.success ? parsed.data : { ...DEFAULT_SETTINGS };
}

/** The questions that hold an email: email questions, and contact
 * questions that ask for one. In the builder's order. */
export function emailQuestions(schema: FormSchemaV1): { id: string; label: string }[] {
  return [...schema.questions]
    .sort((a, b) => a.order - b.order)
    .filter(isEmailQuestion)
    .map((q) => ({ id: q.id, label: readableTitle(q.label, schema.questions) }));
}

export function isEmailQuestion(q: QuestionV1): boolean {
  if (q.type === "email") return true;
  if (q.type === "contact_info") return q.settings.fields.includes("email");
  return false;
}

/** The question enrichment reads: the chosen one while it's still an
 * email question on the form, else the first email question. */
export function pickEmailQuestion(
  schema: FormSchemaV1,
  settings: Pick<EnrichmentSettings, "questionId">,
): QuestionV1 | null {
  const list = [...schema.questions]
    .sort((a, b) => a.order - b.order)
    .filter(isEmailQuestion);
  return list.find((q) => q.id === settings.questionId) ?? list[0] ?? null;
}

/** The email address in an answer to that question, or null. */
export function emailFromAnswer(q: QuestionV1, raw: unknown): string | null {
  const value =
    q.type === "contact_info"
      ? raw && typeof raw === "object"
        ? (raw as Record<string, unknown>).email
        : null
      : raw;
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(email) ? email : null;
}

/** What a saved setting must also satisfy against the form. */
export function settingsProblem(
  settings: EnrichmentSettings,
  schema: FormSchemaV1 | null,
): string | null {
  if (!settings.on) return null;
  if (!schema || emailQuestions(schema).length === 0)
    return "Add an email question first: enrichment reads the email's domain.";
  if (
    settings.questionId &&
    !emailQuestions(schema).some((q) => q.id === settings.questionId)
  )
    return "Pick one of the form's email questions.";
  if (settings.details.length === 0) return "Pick at least one detail to add.";
  return null;
}

// --- company data --------------------------------------------------------------

/** What a lookup found about a company. Company data only, never people. */
export type CompanyData = {
  name?: string | null;
  size?: string | null;
  industry?: string | null;
  location?: string | null;
  linkedin?: string | null;
  website?: string | null;
  description?: string | null;
  /** Where the logo is kept in our own storage. */
  logo_path?: string | null;
  /** The details the free reader added to a provider's answer. */
  fromWebsite?: string[];
};

const TEXT_MAX = 300;

function clean(value: unknown, max = TEXT_MAX): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  return text ? text.slice(0, max) : null;
}

/** A company's data from storage, tidied. */
export function readCompany(raw: unknown): CompanyData | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  return {
    name: clean(r.name),
    size: clean(r.size, 60),
    industry: clean(r.industry, 120),
    location: clean(r.location, 200),
    linkedin: clean(r.linkedin, 300),
    website: clean(r.website, 300),
    description: clean(r.description, 500),
    logo_path: clean(r.logo_path, 300),
    fromWebsite: Array.isArray(r.fromWebsite)
      ? r.fromWebsite.filter((x): x is string => typeof x === "string")
      : [],
  };
}

/** Whether a lookup found anything worth calling the company. */
export function hasCompany(data: CompanyData | null): boolean {
  return !!data && !!(data.name || data.size || data.industry || data.linkedin);
}

/** Only the details the form asked for (the logo stays with "logo"). */
export function keepDetails(data: CompanyData, details: readonly Detail[]): CompanyData {
  const want = new Set(details);
  return {
    name: want.has("name") ? (data.name ?? null) : null,
    size: want.has("size") ? (data.size ?? null) : null,
    industry: want.has("industry") ? (data.industry ?? null) : null,
    location: want.has("location") ? (data.location ?? null) : null,
    linkedin: want.has("linkedin") ? (data.linkedin ?? null) : null,
    website: want.has("website") ? (data.website ?? null) : null,
    logo_path: want.has("logo") ? (data.logo_path ?? null) : null,
    description: data.description ?? null,
    fromWebsite: data.fromWebsite ?? [],
  };
}

/** Gaps in a provider's answer filled from the website's. */
export function fillGaps(
  primary: CompanyData | null,
  site: CompanyData | null,
): CompanyData {
  const out: CompanyData = { ...(primary ?? {}) };
  const added: string[] = [...(primary?.fromWebsite ?? [])];
  if (!site) return out;
  for (const key of [
    "name",
    "size",
    "industry",
    "location",
    "linkedin",
    "website",
    "description",
    "logo_path",
  ] as const) {
    if (!out[key] && site[key]) {
      out[key] = site[key];
      if (primary) added.push(key === "logo_path" ? "logo" : key);
    }
  }
  if (added.length) out.fromWebsite = [...new Set(added)];
  return out;
}

const SIZE_BUCKETS: [number, number | null][] = [
  [1, 10],
  [11, 50],
  [51, 200],
  [201, 500],
  [501, 1000],
  [1001, 5000],
  [5001, 10000],
  [10001, null],
];

function bucketLabel(lo: number, hi: number | null): string {
  const f = (n: number) => n.toLocaleString("en-US");
  return hi === null ? `${f(lo)}+` : `${f(lo)} to ${f(hi)}`;
}

/** A headcount as one of the usual bands: "51 to 200". */
export function sizeFromCount(count: number): string | null {
  if (!Number.isFinite(count) || count < 1) return null;
  const n = Math.round(count);
  const band = SIZE_BUCKETS.find(([lo, hi]) => n >= lo && (hi === null || n <= hi));
  return band ? bucketLabel(band[0], band[1]) : null;
}

/** A provider's range ("51-200", "10001+", "1,001-5,000") as a band. */
export function normaliseSize(raw: unknown): string | null {
  if (typeof raw === "number") return sizeFromCount(raw);
  if (typeof raw !== "string") return null;
  const text = raw.replace(/,/g, "").trim();
  const range = /^(\d+)\s*(?:-|–|to)\s*(\d+)$/.exec(text);
  if (range) return bucketLabel(Number(range[1]), Number(range[2]));
  const plus = /^(\d+)\s*\+$/.exec(text);
  if (plus) return bucketLabel(Number(plus[1]), null);
  if (/^\d+$/.test(text)) return sizeFromCount(Number(text));
  return null;
}

/** "Software", "Computer Software": provider words in title case. */
export function titleCase(raw: unknown): string | null {
  const text = clean(raw, 120);
  if (!text) return null;
  if (/[A-Z]/.test(text)) return text;
  return text.replace(
    /(^|[\s/&(-])([a-z])/g,
    (_, gap: string, c: string) => gap + c.toUpperCase(),
  );
}

/** "Bengaluru, India" from its parts, skipping empty ones. */
export function joinLocation(...parts: unknown[]): string | null {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const t = titleCase(p);
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      out.push(t);
    }
  }
  return out.length ? out.join(", ") : null;
}

/** A LinkedIn company page, as https://www.linkedin.com/company/x, or null. */
export function linkedinUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const m = /(?:^|\/\/|\.)linkedin\.com\/company\/([A-Za-z0-9_.%-]{1,100})/i.exec(
    raw.trim(),
  );
  if (!m) {
    const bare = /^linkedin\.com\/company\/([A-Za-z0-9_.%-]{1,100})/i.exec(raw.trim());
    if (!bare) return null;
    return `https://www.linkedin.com/company/${bare[1]}`;
  }
  return `https://www.linkedin.com/company/${m[1]}`;
}

/** A website as a bare host ("brightloom.io"), for display. */
export function bareWebsite(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return (
    raw
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .replace(/[/?#].*$/, "")
      .toLowerCase() || null
  );
}

/** "Brightloom Analytics · 51 to 200 people · Bengaluru": the line under
 * a respondent's name in the new-response email. */
export function companyLine(data: CompanyData | null): string | null {
  if (!data?.name) return null;
  const city = data.location?.split(",")[0]?.trim();
  return [data.name, data.size ? `${data.size} people` : null, city || null]
    .filter(Boolean)
    .join(" · ");
}

// --- status ------------------------------------------------------------------------

export type EnrichmentStatus =
  "pending" | "enriched" | "not_found" | "skipped" | "failed";

/** One line for a response's enrichment, as lists show it. */
export function statusLine(row: {
  status: string;
  reason: string | null;
  domain: string | null;
  data: CompanyData | null;
}): string {
  switch (row.status) {
    case "enriched":
      return [row.data?.name, row.data?.size].filter(Boolean).join(" · ") || "Enriched";
    case "pending":
      return "Looking up the company…";
    case "not_found":
      return row.domain ? `Not found: ${row.domain}` : "Not found";
    case "skipped":
      return skipText(row.reason, row.domain);
    default:
      return failText(row.reason);
  }
}

export function skipText(reason: string | null, domain: string | null): string {
  switch (reason) {
    case "free_domain":
      return `Skipped: ${domain ?? "this"} is a free email provider`;
    case "disposable_domain":
      return `Skipped: ${domain ?? "this"} is a throwaway email domain`;
    case "no_email":
      return "Skipped: no valid email";
    case "limit_reached":
      return "Skipped: the month's lookup limit was reached";
    case "website_limit":
      return "Skipped: the month's free website lookups are used up";
    case "test":
      return "Skipped: test response";
    default:
      return "Skipped";
  }
}

export function failText(reason: string | null): string {
  switch (reason) {
    case "provider_401":
      return "Couldn't look up: the provider refused the API key";
    case "out_of_credits":
      return "Couldn't look up: the provider is out of credits";
    case "disconnected":
      return "Couldn't look up: the provider isn't connected";
    default:
      return "Couldn't look up the company";
  }
}

/** The 1st of next month, as "1 Jan". */
export function resetDay(now: number): string {
  const d = new Date(now);
  const next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  return next.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** "Paused: monthly limit of 500 reached. Resets on 1 Jan." */
export function pausedText(limit: number, now: number): string {
  return `Paused: monthly limit of ${limit.toLocaleString("en-US")} reached. Resets on ${resetDay(now)}.`;
}

/** The first day of this month (UTC), as the counter keys it. */
export function monthKey(now: number): string {
  const d = new Date(now);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10);
}

/** "People Data Labs · 14 Dec, 7:12 PM". */
export function sourceLine(
  source: string | null,
  finishedAt: string | null,
  timeZone?: string,
): string {
  const label = source && source in SOURCE_LABEL ? SOURCE_LABEL[source as Source] : null;
  const when = finishedAt
    ? new Date(finishedAt).toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
        timeZone,
      })
    : null;
  return [label === SOURCE_LABEL.website ? "Company website" : label, when]
    .filter(Boolean)
    .join(" · ");
}

/** The privacy notice's extra line on forms with enrichment on. */
export const PRIVACY_LINE =
  "We look up public details about your company from your email domain.";

/** Mapping sources for integrations ("Company details"). */
export const COMPANY_SOURCES: { value: string; label: string; key: keyof CompanyData }[] =
  [
    { value: "company:name", label: "Company name", key: "name" },
    { value: "company:size", label: "Company size", key: "size" },
    { value: "company:industry", label: "Company industry", key: "industry" },
    { value: "company:location", label: "Company location", key: "location" },
    { value: "company:linkedin", label: "Company LinkedIn", key: "linkedin" },
    { value: "company:website", label: "Company website", key: "website" },
  ];

/** A company field for a mapping source, or null. */
export function companyValue(
  data: CompanyData | null | undefined,
  ref: string,
): string | null {
  const s = COMPANY_SOURCES.find((x) => x.value === `company:${ref}`);
  if (!s || !data) return null;
  const v = data[s.key];
  return typeof v === "string" && v ? v : null;
}

/** The CSV export's columns, in order. */
export const CSV_COLUMNS = [
  "company_name",
  "company_size",
  "company_industry",
  "company_location",
  "company_linkedin",
  "company_website",
  "enrichment_source",
] as const;

export function csvCells(
  row: {
    status: string;
    source: string | null;
    data: CompanyData | null;
  } | null,
): Record<(typeof CSV_COLUMNS)[number], string> {
  const d = row?.status === "enriched" ? row.data : null;
  return {
    company_name: d?.name ?? "",
    company_size: d?.size ?? "",
    company_industry: d?.industry ?? "",
    company_location: d?.location ?? "",
    company_linkedin: d?.linkedin ?? "",
    company_website: d?.website ?? "",
    enrichment_source: d && row?.source ? row.source : "",
  };
}

/** The webhook payload's `enrichment` object. */
export type EnrichmentPayload = {
  status: EnrichmentStatus;
  domain: string | null;
  source: Source | null;
  company: {
    name: string | null;
    size: string | null;
    industry: string | null;
    location: string | null;
    linkedin: string | null;
    website: string | null;
  } | null;
};

export function enrichmentPayload(row: {
  status: string;
  domain: string | null;
  source: string | null;
  data: CompanyData | null;
}): EnrichmentPayload {
  const d = row.status === "enriched" ? row.data : null;
  return {
    status: row.status as EnrichmentStatus,
    domain: row.domain,
    source: (SOURCES as readonly string[]).includes(row.source ?? "")
      ? (row.source as Source)
      : null,
    company: d
      ? {
          name: d.name ?? null,
          size: d.size ?? null,
          industry: d.industry ?? null,
          location: d.location ?? null,
          linkedin: d.linkedin ?? null,
          website: d.website ?? null,
        }
      : null,
  };
}
