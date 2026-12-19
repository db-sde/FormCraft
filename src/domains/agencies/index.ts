import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

import { clientWorkspaceAddonPrice } from "@/domains/billing/catalog";

type Client = SupabaseClient<Database>;

/** One extra client workspace for a billing period, in minor units
 * (before GST): dollars on Stripe, rupees on Razorpay. */
export function slotAmountMinor(
  provider: "stripe" | "razorpay",
  interval: "month" | "year",
): number {
  return clientWorkspaceAddonPrice(provider === "stripe" ? "usd" : "inr", interval) * 100;
}

/**
 * Agencies (P1 spec 1, migration 116): a workspace on the Agency plan
 * (its home) and the client workspaces it runs. The database keeps the
 * agency team inside each client workspace, the plan of every client
 * workspace and the shared limits; this module reads them for the app
 * and turns the database's refusals into words.
 */

export type WorkspaceKind = "standard" | "agency_home" | "client";

export type Agency = {
  id: string;
  name: string;
  status: "active" | "ended";
  homeWorkspaceId: string;
  ownerUserId: string;
  extraSlots: number;
  supportEmail: string | null;
};

export type ClientRow = {
  workspaceId: string;
  name: string;
  kind: WorkspaceKind;
  archivedAt: string | null;
  forms: number;
  responses: number;
  emails: number;
  aiCredits: number;
  addressLookups: number;
  storageBytes: number;
  customDomain: string | null;
  lastActivity: string | null;
  handoverPending: boolean;
};

export type Slots = { used: number; allowed: number; extra: number };

/** How long a handover link works (spec: 14 days). */
export const HANDOVER_DAYS = 14;
/** An archived client workspace can be deleted after this many days. */
export const DELETE_AFTER_ARCHIVED_DAYS = 30;
/** The switcher gets a search box past this many workspaces. */
export const SWITCHER_SEARCH_FROM = 8;

/** The agency a workspace belongs to (its home or a client), active or
 * not. Service-role client: the caller has checked membership. */
export async function agencyOf(
  admin: Client,
  workspaceId: string,
): Promise<{ agency: Agency; kind: WorkspaceKind } | null> {
  const { data: ws } = await admin
    .from("workspaces")
    .select("kind, agency_id")
    .eq("id", workspaceId)
    .maybeSingle();
  if (!ws?.agency_id) return null;
  const { data: a } = await admin
    .from("agencies")
    .select(
      "id, name, status, home_workspace_id, owner_user_id, extra_slots, support_email",
    )
    .eq("id", ws.agency_id)
    .maybeSingle();
  if (!a) return null;
  return {
    kind: ws.kind as WorkspaceKind,
    agency: {
      id: a.id,
      name: a.name,
      status: a.status as Agency["status"],
      homeWorkspaceId: a.home_workspace_id,
      ownerUserId: a.owner_user_id,
      extraSlots: a.extra_slots,
      supportEmail: a.support_email,
    },
  };
}

/** The person's role in the agency's home workspace (the agency team),
 * from their own row, never from a row the agency keeps. */
export async function agencyRole(
  admin: Client,
  agency: Agency,
  userId: string,
): Promise<"owner" | "admin" | "editor" | "viewer" | null> {
  const { data } = await admin
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", agency.homeWorkspaceId)
    .eq("user_id", userId)
    .is("via_agency_id", null)
    .maybeSingle();
  return (data?.role as "owner" | "admin" | "editor" | "viewer" | undefined) ?? null;
}

export async function agencySlots(admin: Client, agencyId: string): Promise<Slots> {
  const { data, error } = await admin.rpc("agency_slots", { p_agency_id: agencyId });
  if (error) throw error;
  const row = data?.[0];
  return { used: row?.used ?? 0, allowed: row?.allowed ?? 0, extra: row?.extra ?? 0 };
}

/** The home and every client workspace, with this month's usage. */
export async function agencyClients(
  admin: Client,
  agencyId: string,
): Promise<ClientRow[]> {
  const { data, error } = await admin.rpc("agency_usage", { p_agency_id: agencyId });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    workspaceId: r.workspace_id,
    name: r.name,
    kind: r.kind as WorkspaceKind,
    archivedAt: r.archived_at,
    forms: r.forms,
    responses: Number(r.responses),
    emails: Number(r.emails),
    aiCredits: Number(r.ai_credits),
    addressLookups: Number(r.address_lookups),
    storageBytes: Number(r.storage_bytes),
    customDomain: r.custom_domain,
    lastActivity: r.last_activity,
    handoverPending: r.handover_pending,
  }));
}

/** What a client user is told about who runs their workspace. */
export async function workspaceManager(
  supabase: Client,
  workspaceId: string,
): Promise<{
  agencyName: string;
  supportEmail: string | null;
  homeWorkspaceId: string;
} | null> {
  const { data } = await supabase.rpc("workspace_manager", {
    p_workspace_id: workspaceId,
  });
  const row = data?.[0];
  return row
    ? {
        agencyName: row.agency_name,
        supportEmail: row.support_email ?? row.owner_email,
        homeWorkspaceId: row.home_workspace_id,
      }
    : null;
}

/** The database's refusals, in words. */
export function agencyErrorMessage(error: { message?: string } | null): string {
  switch (error?.message) {
    case "no_free_slot":
      return "Every client slot is in use. Buy another slot, or archive or hand over a client first.";
    case "not_agency_admin":
      return "Only the agency's owner and admins can do that.";
    case "agency_not_active":
      return "The Agency plan isn't active on this workspace.";
    case "not_a_client":
      return "That isn't one of your client workspaces.";
    case "not_owner_of_both":
      return "You need to own both workspaces to bring one in.";
    case "cannot_attach":
      return "That workspace can't be brought in: it's already part of an agency or on a contract.";
    case "not_archived_long_enough":
      return `A client workspace can be deleted once it has been archived for ${DELETE_AFTER_ARCHIVED_DAYS} days.`;
    case "name_mismatch":
      return "Type the workspace's name exactly to delete it.";
    case "handover_not_open":
      return "This handover link has expired or was cancelled. Ask the agency for a new one.";
    default:
      return "Something went wrong. Please try again.";
  }
}

/** A workspace address from a client's name: lowercase words and
 * hyphens, at most 40 characters before the random suffix. */
export function clientSlugBase(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/g, "") || "client"
  );
}

/** Two letters for a workspace's tile ("Lotus Dental" → "LD"). */
export function workspaceInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters =
    words.length >= 2 ? words[0][0] + words[1][0] : (words[0] ?? "W").slice(0, 2);
  return letters.toUpperCase();
}

/** A steady colour per workspace for its tile and its share of a meter. */
const TILE_COLOURS = [
  "#2f6f5e",
  "#8a4b2a",
  "#5a4632",
  "#2e5a87",
  "#6b3fa0",
  "#7a6a12",
  "#b0412e",
  "#2f6f8a",
  "#8a2f5a",
  "#4a6b2f",
];
export function workspaceColour(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TILE_COLOURS[h % TILE_COLOURS.length];
}

/** "18.2 GB", "640 MB". */
export function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
  if (bytes >= 1_000_000) return `${Math.round(bytes / 1_000_000)} MB`;
  if (bytes > 0) return `${Math.max(1, Math.round(bytes / 1000))} KB`;
  return "0 MB";
}

/** This month's shared totals for an agency workspace, in the shape of
 * the plan page's usage (null when the workspace's limits aren't
 * shared). Service-role client; the caller has checked membership. */
export async function pooledUsageNumbers(
  admin: Client,
  workspaceId: string,
): Promise<{
  completedResponses: number;
  aiCredits: number;
  emails: number;
  addressLookups: number;
  storageMb: number;
} | null> {
  const found = await agencyOf(admin, workspaceId);
  if (!found || found.agency.status !== "active") return null;
  const metric = async (m: string) => {
    const { data } = await admin.rpc("pooled_usage", {
      p_workspace_id: workspaceId,
      p_metric: m,
    });
    return Number(data ?? 0);
  };
  const [completedResponses, aiCredits, emails, addressLookups, storage] =
    await Promise.all([
      metric("completed_responses"),
      metric("ai_credits"),
      metric("emails"),
      metric("address_lookups"),
      admin.rpc("pooled_storage_bytes", { p_workspace_id: workspaceId }),
    ]);
  return {
    completedResponses,
    aiCredits,
    emails,
    addressLookups,
    storageMb: Math.round((Number(storage.data ?? 0) / 1_048_576) * 10) / 10,
  };
}

/** Whether a handover link still works. */
export function handoverOpen(h: { status: string; expires_at: string }): boolean {
  return h.status === "pending" && new Date(h.expires_at).getTime() > Date.now();
}

const HANDOVER_COLUMNS =
  "id, workspace_id, agency_id, to_email, status, expires_at, claimed_by, keep_agency_access";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha256 = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * A handover by its link's token (stored hashed), or by its id from the
 * new owner's dashboard (bug list HF-23): an id finds it only for the
 * address it was sent to, signed in. Service role.
 */
export async function findHandover(
  admin: Client,
  ref: string,
  viewerEmail?: string | null,
) {
  if (UUID_RE.test(ref)) {
    if (!viewerEmail) return null;
    const { data } = await admin
      .from("workspace_handovers")
      .select(HANDOVER_COLUMNS)
      .eq("id", ref)
      .eq("to_email", viewerEmail.trim().toLowerCase())
      .maybeSingle();
    return data;
  }
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(ref)) return null;
  const { data } = await admin
    .from("workspace_handovers")
    .select(HANDOVER_COLUMNS)
    .eq("token_hash", sha256(ref))
    .maybeSingle();
  return data;
}

/** Whether a link that doesn't work was replaced by a newer one. */
export async function handoverReplaced(admin: Client, token: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return false;
  const { data } = await admin
    .from("workspace_handovers")
    .select("id")
    .contains("replaced_token_hashes", [sha256(token)])
    .eq("status", "pending")
    .limit(1);
  return (data ?? []).length > 0;
}

/** A fresh link for a pending handover; the old one says it was
 * replaced. The caller checked it's this agency's admin. */
export async function renewHandover(
  admin: Client,
  agencyId: string,
  workspaceId: string,
  days: number,
): Promise<{ token: string; toEmail: string } | null> {
  const { data: row } = await admin
    .from("workspace_handovers")
    .select("id, token_hash, replaced_token_hashes, to_email")
    .eq("workspace_id", workspaceId)
    .eq("agency_id", agencyId)
    .eq("status", "pending")
    .maybeSingle();
  if (!row) return null;
  const token = randomBytes(32).toString("base64url");
  const { error } = await admin
    .from("workspace_handovers")
    .update({
      token_hash: sha256(token),
      replaced_token_hashes: [...row.replaced_token_hashes, row.token_hash].slice(-20),
      expires_at: new Date(Date.now() + days * 86_400_000).toISOString(),
    })
    .eq("id", row.id)
    .eq("token_hash", row.token_hash);
  if (error) throw error;
  return { token, toEmail: row.to_email };
}

export type WaitingHandover = {
  id: string;
  workspaceName: string;
  agencyName: string;
  expiresAt: string;
};

/** Handovers waiting for the signed-in person's address. */
export async function handoversWaitingFor(
  admin: Client,
  email: string,
): Promise<WaitingHandover[]> {
  const { data } = await admin
    .from("workspace_handovers")
    .select(
      "id, expires_at, workspaces!workspace_handovers_workspace_id_fkey(name), agencies(name)",
    )
    .eq("to_email", email.trim().toLowerCase())
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(10);
  return (data ?? []).map((h) => ({
    id: h.id,
    workspaceName:
      (h.workspaces as unknown as { name: string } | null)?.name ?? "A workspace",
    agencyName: (h.agencies as unknown as { name: string } | null)?.name ?? "An agency",
    expiresAt: h.expires_at,
  }));
}
