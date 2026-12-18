import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import {
  domainAndParents,
  emailBlockedMessage,
  emailDomainOf,
  inAllowedDomains,
  type EmailBlockReason,
  type EmailChecks,
} from "./checks";
import { dnsMailLookup, type MailLookup } from "./mail-lookup";

type Client = SupabaseClient<Database>;

/**
 * The server's email checks (P2 spec 5). The browser runs them on blur
 * for speed; on submit they run again here, and this is the rule. Lists
 * live in `email_domain_lists`; mail-server lookups are cached a day in
 * `email_domain_checks`.
 */

export type EmailCheckOutcome =
  | {
      ok: true;
      /** Whether the domain receives email, when it was looked up. */
      hasMail: boolean | null;
    }
  | { ok: false; reason: EmailBlockReason; message: string };

const FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CACHE_MS = 24 * 60 * 60 * 1000;

/** Whether `domain` receives email: from the day's cache, else looked up
 * (and kept, unless the lookup failed). */
export async function domainHasMail(
  admin: Client,
  domain: string,
  lookup: MailLookup = dnsMailLookup(),
  now = new Date(),
): Promise<boolean | null> {
  const { data: cached } = await admin
    .from("email_domain_checks")
    .select("accepts_mail, checked_at")
    .eq("domain", domain)
    .maybeSingle();
  if (cached && now.getTime() - new Date(cached.checked_at).getTime() < CACHE_MS) {
    return cached.accepts_mail;
  }
  const found = await lookup(domain);
  if (found !== null) {
    await admin
      .from("email_domain_checks")
      .upsert({ domain, accepts_mail: found, checked_at: now.toISOString() });
  }
  return found;
}

/** The kinds the lists give an address: its domain (or one it sits
 * under) and the part before the @. */
async function listedKinds(
  admin: Client,
  domain: string,
  local: string,
): Promise<Set<string>> {
  const names = [...domainAndParents(domain), `${local}`];
  const { data, error } = await admin
    .from("email_domain_lists")
    .select("domain, kind")
    .in("domain", names);
  if (error) throw error;
  const kinds = new Set<string>();
  for (const row of data ?? []) {
    // A team-address prefix only counts for the part before the @, and a
    // domain kind only for the domain.
    if (row.kind === "role_prefix" ? row.domain === local : row.domain !== local) {
      kinds.add(row.kind);
    }
  }
  return kinds;
}

export async function checkEmail(
  admin: Client,
  address: string,
  checks: EmailChecks,
  options: {
    /** The workspace has lead checks (Pro and up). */
    pro: boolean;
    lookup?: MailLookup;
    /** Look the domain's mail server up even with no mail check on, so a
     * typo suggestion can be dropped for a domain that's real. */
    probe?: boolean;
  },
): Promise<EmailCheckOutcome> {
  const trimmed = address.trim();
  if (!FORMAT.test(trimmed)) {
    return {
      ok: false,
      reason: "format",
      message: emailBlockedMessage(checks, "format"),
    };
  }
  const domain = emailDomainOf(trimmed)!;
  const local = trimmed
    .slice(0, trimmed.lastIndexOf("@"))
    .toLowerCase()
    .replace(/\+.*$/, "");
  const block = (reason: EmailBlockReason) => ({
    ok: false as const,
    reason,
    message: emailBlockedMessage(checks, reason),
  });

  if (
    checks.allowedDomains.length > 0 &&
    !inAllowedDomains(domain, checks.allowedDomains)
  ) {
    return block("not_allowed");
  }
  // Work email only is Pro and up too (bug list D-10).
  const wantsLists = options.pro && (checks.workOnly || checks.disposable || checks.role);
  if (wantsLists) {
    const kinds = await listedKinds(admin, domain, local);
    if (checks.workOnly && kinds.has("free")) return block("free");
    if (options.pro && checks.disposable && kinds.has("disposable"))
      return block("disposable");
    if (options.pro && checks.role && kinds.has("role_prefix")) return block("role");
  }
  const lookUp = (options.pro && checks.mx) || options.probe;
  if (!lookUp) return { ok: true, hasMail: null };
  const hasMail = await domainHasMail(admin, domain, options.lookup);
  if (options.pro && checks.mx && hasMail === false) return block("no_mail");
  return { ok: true, hasMail };
}
