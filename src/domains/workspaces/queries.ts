import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { customAlphabet } from "nanoid";
import { slugify } from "./validation";

type Client = SupabaseClient<Database>;

const slugSuffix = customAlphabet("abcdefghijklmnopqrstuvwxyz0123456789", 6);

export type WorkspaceSummary = {
  id: string;
  name: string;
  slug: string;
  role: "owner" | "admin" | "editor" | "viewer";
  /** Set by Haikuform staff (Super Admin): restricted means no new or
   * newly published forms; suspended means read-only and closed forms. */
  status: "active" | "restricted" | "suspended";
  /** What Haikuform told this workspace about it, if anything. */
  statusMessage: string | null;
  /** P1 spec 1: an agency's own workspace, one of its clients, or neither. */
  kind: "standard" | "agency_home" | "client";
  agencyId: string | null;
  /** An archived client workspace: read-only, its forms closed (the
   * database treats it as suspended). */
  archived: boolean;
  /** This person is here as part of the agency team (the agency keeps
   * their access), not as one of the client's own people. */
  viaAgency: boolean;
};

/** Returns the user's workspaces, oldest membership first — so the
 * first entry (what the app treats as "current") is the user's own
 * default workspace and stays put, rather than silently switching to
 * whichever workspace they were most recently added to.
 *
 * Row-level security lets a member read the whole roster of their
 * workspaces (so teammates can be listed), which means this must filter
 * to the caller's *own* membership rows: without that, a shared
 * workspace yields one entry per teammate, each wearing the caller's
 * role. The identity comes from the session, never from an argument. */
export async function listWorkspacesForCurrentUser(
  supabase: Client,
  /** The session's user id, when the caller has just had Supabase verify
   * it (requireUser) — saves asking again. Never a client-supplied id. */
  verifiedUserId?: string,
): Promise<WorkspaceSummary[]> {
  const userId = verifiedUserId ?? (await supabase.auth.getUser()).data.user?.id;
  if (!userId) return [];

  const { data, error } = await supabase
    .from("workspace_members")
    .select(
      "role, via_agency_id, workspaces(id, name, slug, status, status_message, kind, agency_id, archived_at)",
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: true });

  if (error) throw error;

  return (data ?? [])
    .filter(
      (
        row,
      ): row is typeof row & { workspaces: NonNullable<(typeof row)["workspaces"]> } =>
        Boolean(row.workspaces),
    )
    .map((row) => ({
      id: row.workspaces.id,
      name: row.workspaces.name,
      slug: row.workspaces.slug,
      role: row.role,
      // Archived reads as suspended, as the database's own rules do.
      status: (row.workspaces.archived_at
        ? "suspended"
        : row.workspaces.status) as WorkspaceSummary["status"],
      statusMessage: row.workspaces.status_message,
      kind: row.workspaces.kind as WorkspaceSummary["kind"],
      agencyId: row.workspaces.agency_id,
      archived: row.workspaces.archived_at !== null,
      viaAgency: row.via_agency_id !== null,
    }));
}

/** Ensures the current user has at least one workspace, creating a
 * default one (named after them) on first login if not. Workspace
 * slugs are globally unique, so each gets a random suffix — counting up
 * "-1", "-2"… would stop working after the fifth user sharing a name
 * (or the fifth with no name at all). Retries only cover the rare
 * random collision. */
export async function ensureDefaultWorkspace(
  supabase: Client,
  fullName: string | null,
  verifiedUserId?: string,
): Promise<WorkspaceSummary> {
  const existing = await listWorkspacesForCurrentUser(supabase, verifiedUserId);
  if (existing.length > 0) return existing[0];

  const baseName = fullName ? `${fullName}'s Workspace` : "My Workspace";
  const baseSlug = slugify(fullName ?? "").slice(0, 40) || "workspace";

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const slug = `${baseSlug}-${slugSuffix()}`;
    const { data, error } = await supabase.rpc("create_workspace_with_owner", {
      workspace_name: baseName,
      workspace_slug: slug,
    });

    if (!error && data) {
      return {
        id: data.id,
        name: data.name,
        slug: data.slug,
        role: "owner",
        status: "active",
        statusMessage: null,
        kind: "standard",
        agencyId: null,
        archived: false,
        viaAgency: false,
      };
    }
    if (error && !error.message.includes("duplicate key")) {
      throw error;
    }
  }

  throw new Error("failed to allocate a unique workspace slug after 5 attempts");
}
