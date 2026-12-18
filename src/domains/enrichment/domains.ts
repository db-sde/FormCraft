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
