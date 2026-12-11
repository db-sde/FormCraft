import { randomBytes } from "node:crypto";
import { resolveTxt } from "node:dns/promises";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import {
  DomainError,
  dnsInstructions,
  normalizeHostname,
  provisionCertificate,
  type TxtResolver,
} from "@/domains/domains/custom-domains";
import { effectiveWhiteLabel, type WhiteLabel } from "./index";

type Client = SupabaseClient<Database>;
type Row = Database["public"]["Tables"]["app_hosts"]["Row"];

/**
 * Client sign-in on the agency's own domain (P1 spec 3, phase C). The
 * agency points a host it owns (forms.acme.agency) at Haikuform with a
 * CNAME and proves it with a TXT record, the same records as a form
 * domain. Once verified (and the certificate is set up), that host serves
 * the app, in the agency's brand, showing only the agency's workspaces.
 * One host per agency. Service-role client only.
 */

export type AppHostStatus = "pending" | "verified" | "error";

export type AppHost = {
  id: string;
  agencyId: string;
  host: string;
  status: AppHostStatus;
  verificationToken: string;
  lastCheckedAt: string | null;
  verifiedAt: string | null;
  lastError: string | null;
};

function fromRow(row: Row): AppHost {
  return {
    id: row.id,
    agencyId: row.agency_id,
    host: row.host,
    status: row.status as AppHostStatus,
    verificationToken: row.verification_token,
    lastCheckedAt: row.last_checked_at,
    verifiedAt: row.verified_at,
    lastError: row.last_error,
  };
}

/** The CNAME and TXT records, as for a form domain. */
export function appHostRecords(h: Pick<AppHost, "host" | "verificationToken">) {
  return dnsInstructions({ hostname: h.host, verificationToken: h.verificationToken });
}

export async function appHostForAgency(
  admin: Client,
  agencyId: string,
): Promise<AppHost | null> {
  const { data, error } = await admin
    .from("app_hosts")
    .select("*")
    .eq("agency_id", agencyId)
    .maybeSingle();
  if (error) throw error;
  return data ? fromRow(data) : null;
}

export async function addAppHost(
  admin: Client,
  agencyId: string,
  input: string,
): Promise<AppHost> {
  const host = normalizeHostname(input);
  if (await appHostForAgency(admin, agencyId)) {
    throw new DomainError("Remove the current sign-in address before adding another.");
  }
  const { data, error } = await admin
    .from("app_hosts")
    .insert({
      agency_id: agencyId,
      host,
      verification_token: randomBytes(16).toString("hex"),
    })
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505")
      throw new DomainError("That address is already in use, here or as a form domain.");
    throw error;
  }
  return fromRow(data);
}

/** Looks up the TXT record; once it's there, asks the host for the
 * certificate. A verified host whose record vanished goes to "error"
 * and stops being served. */
export async function verifyAppHost(
  admin: Client,
  id: string,
  resolver: TxtResolver = resolveTxt,
  now = new Date(),
): Promise<AppHost> {
  const { data: row, error } = await admin
    .from("app_hosts")
    .select("*")
    .eq("id", id)
    .single();
  if (error) throw error;
  const current = fromRow(row);
  const expected = appHostRecords(current).txt;
  let found = false;
  let problem: string | null = null;
  try {
    const records = await resolver(expected.name);
    found = records.some((chunks) => chunks.join("") === expected.value);
    if (!found) problem = `The TXT record ${expected.name} doesn't have the value yet.`;
  } catch {
    problem = `No TXT record at ${expected.name} yet. DNS changes can take a while.`;
  }
  let status: AppHostStatus = found
    ? "verified"
    : current.status === "pending"
      ? "pending"
      : "error";
  if (found && current.status !== "verified") {
    const tls = await provisionCertificate(current.host);
    if (!tls.ok) {
      status = "error";
      problem = tls.message;
    }
  }
  const { data: updated, error: updateError } = await admin
    .from("app_hosts")
    .update({
      status,
      last_checked_at: now.toISOString(),
      last_error: status === "verified" ? null : problem,
      verified_at:
        status === "verified"
          ? (current.verifiedAt ?? now.toISOString())
          : current.verifiedAt,
    })
    .eq("id", id)
    .select("*")
    .single();
  if (updateError) throw updateError;
  return fromRow(updated);
}

export async function removeAppHost(admin: Client, id: string): Promise<void> {
  const { error } = await admin.from("app_hosts").delete().eq("id", id);
  if (error) throw error;
}

/** Scheduled with the form domains: every host, so a removed record is
 * noticed and a pending one picked up. */
export async function recheckAppHosts(
  admin: Client,
  resolver: TxtResolver = resolveTxt,
): Promise<{ checked: number; verified: number }> {
  const { data, error } = await admin.from("app_hosts").select("id").limit(1000);
  if (error) throw error;
  let verified = 0;
  for (const { id } of data ?? []) {
    if ((await verifyAppHost(admin, id, resolver)).status === "verified") verified += 1;
  }
  return { checked: data?.length ?? 0, verified };
}

// --- what the app host shows ------------------------------------------------

export type AppHostBrand = {
  agencyId: string;
  agencyName: string;
  homeWorkspaceId: string;
  host: string;
  whiteLabel: WhiteLabel;
};

/** The brand a verified app host shows: the agency's own workspace's
 * white-label, while it's on and the plan has it. Null otherwise. */
export async function appHostBrand(
  admin: Client,
  agencyId: string,
): Promise<AppHostBrand | null> {
  const { data: agency } = await admin
    .from("agencies")
    .select("id, name, home_workspace_id, status")
    .eq("id", agencyId)
    .maybeSingle();
  if (!agency || agency.status !== "active") return null;
  const [host, whiteLabel] = await Promise.all([
    appHostForAgency(admin, agencyId),
    effectiveWhiteLabel(admin, agency.home_workspace_id),
  ]);
  if (!host || host.status !== "verified" || !whiteLabel) return null;
  return {
    agencyId,
    agencyName: agency.name,
    homeWorkspaceId: agency.home_workspace_id,
    host: host.host,
    whiteLabel,
  };
}

/** https://host, or, on a local build, the app's own scheme and port
 * (tests use hosts like wl-x.localhost:3007). */
export function hostUrl(host: string): string {
  try {
    const app = new URL(process.env.NEXT_PUBLIC_APP_URL ?? "");
    if (app.protocol === "http:")
      return `http://${host}${app.port ? `:${app.port}` : ""}`;
  } catch {
    // no app URL: https
  }
  return `https://${host}`;
}

/** Where a workspace's people sign in: its agency's app host, when that's
 * verified and white-label is on, else Haikuform's own address. For
 * invitation and sign-in links. */
export async function appBaseUrlFor(admin: Client, workspaceId: string): Promise<string> {
  const fallback = process.env.NEXT_PUBLIC_APP_URL ?? "";
  try {
    const { data: ws } = await admin
      .from("workspaces")
      .select("agency_id")
      .eq("id", workspaceId)
      .maybeSingle();
    if (!ws?.agency_id) return fallback;
    const brand = await appHostBrand(admin, ws.agency_id);
    return brand ? hostUrl(brand.host) : fallback;
  } catch {
    return fallback;
  }
}
