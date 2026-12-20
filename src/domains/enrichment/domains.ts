import { COMMON_EMAIL_DOMAINS } from "@/domains/leads/email-typos";
import { domainAndParents } from "@/domains/leads/checks";

/**
 * Which email domains enrichment skips (P3 spec 59): free mailbox
 * providers and throwaway domains. The built-in list below always
 * applies; the server also reads P2 spec 5's `email_domain_lists`
 * (free and disposable kinds), which is the longer, maintained list.
 */

/** The spec's own names, plus the common mailbox domains. */
export const FREE_EMAIL_DOMAINS = new Set<string>([
  "gmail.com",
  "yahoo.com",
  "outlook.com",
  "hotmail.com",
  "rediffmail.com",
  "icloud.com",
  "proton.me",
  ...COMMON_EMAIL_DOMAINS,
]);

const DOMAIN = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** The lower-cased domain of an address, or null when it isn't one. */
export function emailDomain(address: string | null | undefined): string | null {
  if (!address) return null;
  const at = address.trim().lastIndexOf("@");
  if (at < 1) return null;
  const domain = address
    .trim()
    .slice(at + 1)
    .toLowerCase()
    .replace(/\.$/, "");
  return DOMAIN.test(domain) ? domain : null;
}

/**
 * Public suffixes of more than one label, the common ones from the Public
 * Suffix List: under these the company's domain has three labels
 * (team.example.co.uk is example.co.uk). Single-label suffixes (.com,
 * .io, .in) need no list.
 */
const MULTI_LABEL_SUFFIXES = new Set<string>(
  [
    ["uk", ["co", "org", "ac", "gov", "ltd", "plc", "me", "net", "nhs", "sch"]],
    ["in", ["co", "net", "org", "ac", "edu", "gov", "res", "firm", "gen", "ind"]],
    ["au", ["com", "net", "org", "edu", "gov", "asn", "id"]],
    ["nz", ["co", "org", "net", "ac", "govt", "school"]],
    ["za", ["co", "org", "net", "ac", "gov", "web"]],
    ["jp", ["co", "or", "ne", "ac", "go", "ed"]],
    ["kr", ["co", "or", "ne", "ac", "go"]],
    ["br", ["com", "net", "org", "gov", "edu"]],
    ["mx", ["com", "org", "gob", "edu", "net"]],
    ["sg", ["com", "org", "edu", "gov", "net"]],
    ["my", ["com", "org", "edu", "gov", "net"]],
    ["cn", ["com", "net", "org", "edu", "gov"]],
    ["hk", ["com", "org", "edu", "gov", "net"]],
    ["tw", ["com", "org", "edu", "gov", "net"]],
    ["id", ["co", "or", "ac", "go", "web"]],
    ["th", ["co", "or", "ac", "go", "in"]],
    ["ph", ["com", "org", "edu", "gov", "net"]],
    ["pk", ["com", "org", "edu", "gov", "net"]],
    ["bd", ["com", "org", "edu", "gov", "net"]],
    ["lk", ["com", "org", "edu", "gov"]],
    ["np", ["com", "org", "edu", "gov"]],
    ["ae", ["co", "net", "org", "ac", "gov"]],
    ["sa", ["com", "org", "edu", "gov", "net"]],
    ["tr", ["com", "org", "edu", "gov", "net"]],
    ["eg", ["com", "org", "edu", "gov"]],
    ["ng", ["com", "org", "edu", "gov"]],
    ["ke", ["co", "or", "ac", "go"]],
    ["ar", ["com", "org", "gob", "edu"]],
    ["co", ["com", "org", "edu", "gov"]],
    ["il", ["co", "org", "ac", "gov"]],
  ].flatMap(([tld, seconds]) => (seconds as string[]).map((s) => `${s}.${tld}`)),
);

/**
 * The company's domain for an email domain (bug list HF-121): the
 * registrable part, one label under its public suffix. mail.example.com
 * is example.com, team.example.co.uk is example.co.uk.
 */
export function registrableDomain(domain: string): string {
  const labels = domain.toLowerCase().replace(/\.$/, "").split(".");
  if (labels.length <= 2) return labels.join(".");
  const lastTwo = labels.slice(-2).join(".");
  const keep = MULTI_LABEL_SUFFIXES.has(lastTwo) ? 3 : 2;
  return labels.slice(-keep).join(".");
}

/** Whether the built-in list calls this domain (or one it sits under) a
 * free mailbox provider. */
export function isBuiltInFree(domain: string): boolean {
  return domainAndParents(domain).some((d) => FREE_EMAIL_DOMAINS.has(d));
}

export type DomainKind = "free" | "disposable" | null;

/** The kind from the lists' rows for a domain and its parents. */
export function kindFromRows(
  domain: string,
  rows: { domain: string; kind: string }[],
): DomainKind {
  if (isBuiltInFree(domain)) return "free";
  const names = new Set(domainAndParents(domain));
  const kinds = new Set(rows.filter((r) => names.has(r.domain)).map((r) => r.kind));
  if (kinds.has("disposable")) return "disposable";
  if (kinds.has("free")) return "free";
  return null;
}
