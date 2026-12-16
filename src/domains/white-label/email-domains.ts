import { reportError } from "@/lib/observability/report";
import { resolveTxt } from "node:dns/promises";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { DomainError, normalizeHostname } from "@/domains/domains/custom-domains";
import type { Send } from "@/domains/notifications/mailer";
import { renderEmailHtml } from "@/domains/notifications/email-layout";

type Client = SupabaseClient<Database>;
type Row = Database["public"]["Tables"]["email_domains"]["Row"];

/**
 * Emails from the agency's own domain (P1 spec 3, phase B). The agency
 * enters a domain it owns; Haikuform registers it with the email
 * provider (Resend's Domains API) and shows the DNS records it returns.
 * Once the provider has verified them, a white-labelled workspace's
 * emails go from "<sender name> <forms@that-domain>"; until then, or
 * while sending is paused for bounces, they go from Haikuform's address
 * with the agency's sender name. Service-role client only.
 */

export type EmailDomainStatus = "pending" | "verified" | "failed";

export type DnsRecord = {
  /** What it's for: SPF, DKIM, DMARC. */
  purpose: string;
  type: string;
  name: string;
  value: string;
  priority?: number;
  status: "found" | "missing" | "failed";
  optional?: boolean;
};

export type EmailDomain = {
  id: string;
  agencyId: string;
  /** Null: shared by every workspace of the agency. */
  workspaceId: string | null;
  domain: string;
  fromAddress: string;
  status: EmailDomainStatus;
  records: DnsRecord[];
  lastError: string | null;
  lastCheckedAt: string | null;
  verifiedAt: string | null;
  pausedAt: string | null;
  pausedReason: string | null;
};

export function fromRow(row: Row): EmailDomain {
  return {
    id: row.id,
    agencyId: row.agency_id,
    workspaceId: row.workspace_id,
    domain: row.domain,
    fromAddress: `${row.from_local}@${row.domain}`,
    status: row.status as EmailDomainStatus,
    records: Array.isArray(row.records) ? (row.records as unknown as DnsRecord[]) : [],
    lastError: row.last_error,
    lastCheckedAt: row.last_checked_at,
    verifiedAt: row.verified_at,
    pausedAt: row.paused_at,
    pausedReason: row.paused_reason,
  };
}

// --- the provider -----------------------------------------------------------

export type ProviderRecord = {
  record?: string;
  type: string;
  name: string;
  value: string;
  priority?: number;
  status?: string;
};
export type ProviderDomain = { id: string; status: string; records: ProviderRecord[] };

/** Resend's Domains API, or a stand-in in tests. */
export interface DomainProvider {
  create(name: string): Promise<ProviderDomain>;
  verify(id: string): Promise<void>;
  get(id: string): Promise<ProviderDomain>;
  remove(id: string): Promise<void>;
}

/** Shown when the site's email provider key can't add domains. */
export const SENDING_DOMAINS_OFF =
  "Sending from your own domain isn't available on this site yet. Our team has been told; please try again later.";

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

/** Resend when its key is set (RESEND_BASE_URL points tests at a fake). */
export function resendDomains(fetchImpl: typeof fetch = fetch): DomainProvider | null {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  const base = (process.env.RESEND_BASE_URL || "https://api.resend.com").replace(
    /\/$/,
    "",
  );
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetchImpl(`${base}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const message =
        json && typeof json === "object" && "message" in json
          ? String((json as { message: unknown }).message)
          : `The email provider answered ${res.status}.`;
      throw new ProviderError(message.slice(0, 300), res.status);
    }
    return json;
  };
  const domain = (json: unknown): ProviderDomain => {
    const d = (json ?? {}) as { id?: unknown; status?: unknown; records?: unknown };
    if (typeof d.id !== "string")
      throw new ProviderError("No domain in the answer.", 502);
    return {
      id: d.id,
      status: typeof d.status === "string" ? d.status : "pending",
      records: Array.isArray(d.records)
        ? d.records
            .filter(
              (r): r is ProviderRecord =>
                !!r && typeof r === "object" && typeof r.type === "string",
            )
            .map((r) => ({
              record: typeof r.record === "string" ? r.record : undefined,
              type: String(r.type),
              name: String(r.name ?? ""),
              value: String(r.value ?? ""),
              priority: typeof r.priority === "number" ? r.priority : undefined,
              status: typeof r.status === "string" ? r.status : undefined,
            }))
        : [],
    };
  };
  return {
    create: async (name) => domain(await call("POST", "/domains", { name })),
    verify: async (id) => {
      await call("POST", `/domains/${encodeURIComponent(id)}/verify`);
    },
    get: async (id) => domain(await call("GET", `/domains/${encodeURIComponent(id)}`)),
    remove: async (id) => {
      await call("DELETE", `/domains/${encodeURIComponent(id)}`);
    },
  };
}

// --- pure helpers -----------------------------------------------------------

/** The domain Haikuform itself sends from (EMAIL_FROM). */
function ownSendingDomain(): string | null {
  const from = process.env.EMAIL_FROM ?? "";
  const address = /<([^>]+)>/.exec(from)?.[1] ?? from;
  return address.includes("@") ? address.split("@")[1]!.trim().toLowerCase() : null;
}

/** "Mail.Acme.Agency" → "mail.acme.agency", or a DomainError. */
export function normalizeEmailDomain(input: string): string {
  const domain = normalizeHostname(input.replace(/^.*@/, ""));
  const own = ownSendingDomain();
  if (
    (own && (domain === own || domain.endsWith(`.${own}`))) ||
    /(^|\.)haikuform\./.test(domain)
  ) {
    throw new DomainError("That's Haikuform's own sending domain.");
  }
  return domain;
}

export const FROM_LOCAL = /^[a-z0-9]([a-z0-9._-]{0,62}[a-z0-9])?$/;

/** The provider's records, plus the optional DMARC record. */
export function recordsFrom(
  provider: ProviderRecord[],
  dmarcFound: boolean,
  domain: string,
): DnsRecord[] {
  const records: DnsRecord[] = provider.map((r) => ({
    purpose: r.record ?? (r.name.includes("_domainkey") ? "DKIM" : "SPF"),
    type: r.type,
    name: r.name,
    value: r.value,
    ...(r.priority !== undefined ? { priority: r.priority } : {}),
    status:
      r.status === "verified"
        ? "found"
        : r.status === "failed" || r.status === "temporary_failure"
          ? "failed"
          : "missing",
    // Click and open tracking: off unless the agency asks for it.
    ...(r.record === "Tracking" ? { optional: true } : {}),
  }));
  records.push({
    purpose: "DMARC",
    type: "TXT",
    name: `_dmarc.${domain}`,
    value: "v=DMARC1; p=none;",
    status: dmarcFound ? "found" : "missing",
    optional: true,
  });
  return records;
}

/** Only "verified" sends from the domain; partly verified or a record
 * that went missing (temporary_failure) waits, as pending. */
export function statusFrom(providerStatus: string): EmailDomainStatus {
  if (providerStatus === "verified") return "verified";
  if (providerStatus === "failed") return "failed";
  return "pending";
}

/** Every 10 minutes for 72 hours after it was added, then every 6 hours
 * (a verified domain too, so a removed record is noticed). */
export function nextCheckAt(createdAt: Date, status: EmailDomainStatus, now: Date): Date {
  const young = now.getTime() - createdAt.getTime() < 72 * 3_600_000;
  const minutes = status !== "verified" && young ? 10 : 360;
  return new Date(now.getTime() + minutes * 60_000);
}

/** Which required records aren't found yet, in words. */
export function missingMessage(records: DnsRecord[]): string | null {
  const missing = records.filter((r) => !r.optional && r.status !== "found");
  if (missing.length === 0) return null;
  return `Not found yet: ${missing.map((r) => `${r.purpose} ${r.type} ${r.name}`).join(", ")}.`;
}

export type TxtResolver = (name: string) => Promise<string[][]>;

/** A DMARC policy at the domain or a parent (the organisational domain). */
async function hasDmarc(domain: string, resolver: TxtResolver): Promise<boolean> {
  const labels = domain.split(".");
  for (let i = 0; i <= labels.length - 2; i++) {
    const name = `_dmarc.${labels.slice(i).join(".")}`;
    const found = await resolver(name)
      .then((rows) => rows.some((chunks) => chunks.join("").startsWith("v=DMARC1")))
      .catch(() => false);
    if (found) return true;
  }
  return false;
}

// --- reading ----------------------------------------------------------------

/** The domain a workspace's own settings show, and the agency's shared one. */
export async function emailDomainsFor(
  admin: Client,
  workspaceId: string,
  agencyId: string,
): Promise<{ own: EmailDomain | null; shared: EmailDomain | null }> {
  const { data, error } = await admin
    .from("email_domains")
    .select("*")
    .eq("agency_id", agencyId)
    .or(`workspace_id.eq.${workspaceId},workspace_id.is.null`);
  if (error) throw error;
  const rows = (data ?? []).map(fromRow);
  return {
    own: rows.find((d) => d.workspaceId === workspaceId) ?? null,
    shared: rows.find((d) => d.workspaceId === null) ?? null,
  };
}

/** The verified, unpaused domain a workspace sends from, if any: its own,
 * else its agency's shared one. */
export async function sendingDomainFor(
  admin: Client,
  workspaceId: string,
): Promise<EmailDomain | null> {
  const { data: ws } = await admin
    .from("workspaces")
    .select("agency_id")
    .eq("id", workspaceId)
    .maybeSingle();
  if (!ws?.agency_id) return null;
  const { own, shared } = await emailDomainsFor(admin, workspaceId, ws.agency_id);
  const usable = (d: EmailDomain | null) => !!d && d.status === "verified" && !d.pausedAt;
  if (usable(own)) return own;
  // A client's own domain that isn't ready yet: the shared one meanwhile.
  return usable(shared) ? shared : null;
}

/** Emails per domain today: delivered, bounced and complaints. */
export async function sendingHealth(
  admin: Client,
  domainId: string,
  now = new Date(),
): Promise<{ sent: number; bounced: number; complained: number }> {
  const since = new Date(now.getTime() - 30 * 86_400_000).toISOString().slice(0, 10);
  const { data } = await admin
    .from("email_domain_days")
    .select("delivered, bounced, complained")
    .eq("domain_id", domainId)
    .gte("day", since);
  return (data ?? []).reduce(
    (sum, d) => ({
      sent: sum.sent + d.delivered + d.bounced,
      bounced: sum.bounced + d.bounced,
      complained: sum.complained + d.complained,
    }),
    { sent: 0, bounced: 0, complained: 0 },
  );
}

// --- changing ---------------------------------------------------------------

/** Registers the domain with the provider and saves it. */
export async function addEmailDomain(
  admin: Client,
  provider: DomainProvider,
  input: {
    agencyId: string;
    workspaceId: string | null;
    domain: string;
    fromLocal?: string;
  },
  resolver: TxtResolver = resolveTxt,
  now = new Date(),
): Promise<EmailDomain> {
  const domain = normalizeEmailDomain(input.domain);
  const fromLocal = (input.fromLocal ?? "forms").trim().toLowerCase();
  if (!FROM_LOCAL.test(fromLocal)) {
    throw new DomainError("Use letters, numbers, dots or dashes before the @.");
  }
  const { data: taken } = await admin
    .from("email_domains")
    .select("agency_id, workspace_id")
    .eq("domain", domain)
    .maybeSingle();
  if (taken) {
    throw new DomainError(
      taken.agency_id === input.agencyId
        ? "That domain is already added for another of your workspaces."
        : "That domain is already in use on another account.",
    );
  }
  const slot = admin.from("email_domains").select("id").eq("agency_id", input.agencyId);
  const { data: existing } = await (
    input.workspaceId
      ? slot.eq("workspace_id", input.workspaceId)
      : slot.is("workspace_id", null)
  ).maybeSingle();
  if (existing) throw new DomainError("Remove the current domain before adding another.");

  let created: ProviderDomain;
  try {
    created = await provider.create(domain);
  } catch (error) {
    // 401/403: the site's key can't manage domains (a send-only key,
    // QA BUG-55). That's ours to fix, not the customer's: say so plainly
    // and report it, rather than passing the provider's wording on.
    if (
      error instanceof ProviderError &&
      (error.status === 401 || error.status === 403)
    ) {
      reportError(error, {
        operation: "white_label.email_domain_add",
        workspaceId: input.workspaceId ?? undefined,
      });
      throw new DomainError(SENDING_DOMAINS_OFF);
    }
    throw new DomainError(
      error instanceof ProviderError
        ? `The email provider didn't take that domain: ${error.message}`
        : "Couldn't reach the email provider. Try again in a minute.",
    );
  }
  const records = recordsFrom(created.records, await hasDmarc(domain, resolver), domain);
  const status = statusFrom(created.status);
  const { data: row, error } = await admin
    .from("email_domains")
    .insert({
      agency_id: input.agencyId,
      workspace_id: input.workspaceId,
      domain,
      from_local: fromLocal,
      resend_domain_id: created.id,
      status,
      records: records as unknown as Json,
      last_checked_at: now.toISOString(),
      next_check_at: nextCheckAt(now, status, now).toISOString(),
      verified_at: status === "verified" ? now.toISOString() : null,
    })
    .select("*")
    .single();
  if (error) {
    await provider.remove(created.id).catch(() => undefined);
    throw error;
  }
  return fromRow(row);
}

/** Asks the provider to look at DNS again and records what it says. */
export async function checkEmailDomain(
  admin: Client,
  provider: DomainProvider,
  domainId: string,
  resolver: TxtResolver = resolveTxt,
  now = new Date(),
): Promise<EmailDomain> {
  const { data: row, error } = await admin
    .from("email_domains")
    .select("*")
    .eq("id", domainId)
    .single();
  if (error) throw error;
  let update: Database["public"]["Tables"]["email_domains"]["Update"];
  try {
    await provider.verify(row.resend_domain_id);
    const found = await provider.get(row.resend_domain_id);
    const records = recordsFrom(
      found.records,
      await hasDmarc(row.domain, resolver),
      row.domain,
    );
    const status = statusFrom(found.status);
    update = {
      status,
      records: records as unknown as Json,
      last_error: status === "verified" ? null : missingMessage(records),
      verified_at: status === "verified" ? (row.verified_at ?? now.toISOString()) : null,
      next_check_at: nextCheckAt(new Date(row.created_at), status, now).toISOString(),
    };
  } catch (error) {
    update = {
      last_error:
        error instanceof ProviderError
          ? `The email provider said: ${error.message}`
          : "Couldn't reach the email provider; we'll try again.",
      next_check_at: nextCheckAt(
        new Date(row.created_at),
        row.status as EmailDomainStatus,
        now,
      ).toISOString(),
    };
  }
  const { data: updated, error: updateError } = await admin
    .from("email_domains")
    .update({ ...update, last_checked_at: now.toISOString() })
    .eq("id", domainId)
    .select("*")
    .single();
  if (updateError) throw updateError;
  return fromRow(updated);
}

/** Removes it from the provider and from Haikuform. */
export async function removeEmailDomain(
  admin: Client,
  provider: DomainProvider | null,
  domainId: string,
): Promise<void> {
  const { data: row } = await admin
    .from("email_domains")
    .select("resend_domain_id")
    .eq("id", domainId)
    .maybeSingle();
  if (!row) return;
  if (provider) {
    await provider.remove(row.resend_domain_id).catch((error) => {
      // Already gone at the provider is fine; anything else is retried by hand.
      if (!(error instanceof ProviderError && error.status === 404)) throw error;
    });
  }
  const { error } = await admin.from("email_domains").delete().eq("id", domainId);
  if (error) throw error;
}

/** Scheduled (ops cron, every 5 minutes): checks the domains that are due. */
export async function checkDueEmailDomains(
  admin: Client,
  provider: DomainProvider | null,
  resolver: TxtResolver = resolveTxt,
  now = new Date(),
): Promise<{ checked: number; verified: number }> {
  if (!provider) return { checked: 0, verified: 0 };
  const { data, error } = await admin
    .from("email_domains")
    .select("id")
    .lte("next_check_at", now.toISOString())
    .order("next_check_at")
    .limit(25);
  if (error) throw error;
  let verified = 0;
  for (const { id } of data ?? []) {
    const d = await checkEmailDomain(admin, provider, id, resolver, now);
    if (d.status === "verified") verified += 1;
  }
  return { checked: data?.length ?? 0, verified };
}

// --- bounces ------------------------------------------------------------------

/** The domain part of a From header: "Acme <forms@mail.acme.agency>" →
 * "mail.acme.agency". */
export function senderDomain(from: unknown): string | null {
  if (typeof from !== "string") return null;
  const address = /<([^>]+)>/.exec(from)?.[1] ?? from;
  const at = address.lastIndexOf("@");
  if (at < 0) return null;
  const domain = address
    .slice(at + 1)
    .trim()
    .toLowerCase();
  return /^[a-z0-9.-]{4,253}$/.test(domain) ? domain : null;
}

/** Counts one delivery event against the domain it was sent from; when it
 * pauses the domain, the agency owner gets an email. */
export async function recordDomainEvent(
  admin: Client,
  send: Send | null,
  from: unknown,
  kind: "delivered" | "bounced" | "complained",
): Promise<{ paused: boolean }> {
  const domain = senderDomain(from);
  if (!domain || domain === ownSendingDomain()) return { paused: false };
  const { data, error } = await admin.rpc("email_domain_event", {
    p_domain: domain,
    p_kind: kind,
  });
  if (error) throw error;
  const hit = data?.[0];
  if (!hit?.paused) return { paused: false };
  await sendPausedEmail(admin, send, hit.domain_id).catch((e) =>
    console.error(
      JSON.stringify({ event: "email_domain_paused_email_failed", error: String(e) }),
    ),
  );
  return { paused: true };
}

async function sendPausedEmail(admin: Client, send: Send | null, domainId: string) {
  if (!send) return;
  const { data } = await admin
    .from("email_domains")
    .select(
      "domain, paused_reason, agencies!inner(name, owner:profiles!agencies_owner_user_id_fkey(email))",
    )
    .eq("id", domainId)
    .single();
  const agency = data?.agencies as unknown as {
    name: string;
    owner: { email: string | null } | null;
  } | null;
  const to = agency?.owner?.email;
  if (!data || !to) return;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  const body = `Too many emails from ${data.domain} bounced today (${data.paused_reason ?? "more than 5%"}), so we've paused sending from it. Emails from your workspaces still go out, from our address with your sender name. Check the addresses your forms collect, then resume sending in Settings → White-label.`;
  await send({
    to: [to],
    subject: `Sending from ${data.domain} is paused`,
    text: `${body}\n\n${appUrl}/settings?tab=white-label`,
    html: renderEmailHtml({
      tag: "Email domain",
      tagColor: "#fdf0d5",
      title: `Sending from ${data.domain} is paused`,
      body,
      button: {
        label: "Open white-label settings",
        href: `${appUrl}/settings?tab=white-label`,
      },
      fine: "Sending pauses when more than 5% of a day's emails bounce, to protect delivery for everyone.",
      sentTo: to,
    }),
    idempotencyKey: `email-domain-paused:${domainId}:${new Date().toISOString().slice(0, 10)}`,
  });
}
