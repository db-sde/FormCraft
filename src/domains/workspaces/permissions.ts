import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

/**
 * Granular permissions (PRD P3.15): role defaults with per-member
 * overrides, decided in the database (`has_permission`, migration 34) so
 * row-level security and server checks agree. Owners and admins always
 * have everything.
 */

export const PERMISSIONS = [
  "view_responses",
  "export_responses",
  "publish",
  "manage_integrations",
  "edit_responses",
  // Comments in the builder (P3 spec 50): editors by default; a viewer
  // (an agency's client viewer too) only when an admin allows it.
  "comment_forms",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const PERMISSION_LABEL: Record<Permission, string> = {
  view_responses: "See responses",
  export_responses: "Export responses",
  publish: "Publish forms",
  manage_integrations: "Manage integrations",
  edit_responses: "Correct submitted answers",
  comment_forms: "Comment on forms",
};

/** What a member without a permission is told (bug list HF-25): plain,
 * with who can help, never a generic failure. */
export const INTEGRATIONS_DENIED =
  "You don't have permission to manage integrations on this form. Ask a workspace admin.";
export const PUBLISH_DENIED =
  "You don't have permission to publish this form. Ask a workspace admin.";

export type PermissionOverrides = Partial<Record<Permission, boolean>>;

export function effectivePermissions(
  role: string,
  overrides: PermissionOverrides,
): Record<Permission, boolean> {
  return Object.fromEntries(
    PERMISSIONS.map((p) => {
      if (role === "owner" || role === "admin") return [p, true];
      if (typeof overrides[p] === "boolean") return [p, overrides[p]];
      // Correcting answers is given, never assumed (roadmap #55).
      if (p === "edit_responses") return [p, false];
      return [p, role === "editor" ? true : p === "view_responses"];
    }),
  ) as Record<Permission, boolean>;
}

export function sanitizeOverrides(input: unknown): PermissionOverrides {
  if (!input || typeof input !== "object") return {};
  const out: PermissionOverrides = {};
  for (const p of PERMISSIONS) {
    const value = (input as Record<string, unknown>)[p];
    if (typeof value === "boolean") out[p] = value;
  }
  return out;
}

/** The signed-in user's permission in a workspace (server check). */
export async function hasPermission(
  supabase: Client,
  workspaceId: string,
  permission: Permission,
): Promise<boolean> {
  const { data } = await supabase.rpc("has_permission", {
    target_workspace_id: workspaceId,
    permission,
  });
  return data === true;
}

/** The signed-in member's permissions in their current workspace, from
 * their role and overrides (the same rule as `has_permission`). For
 * showing and hiding controls; the database still decides. */
export async function myPermissions(
  supabase: Client,
  workspace: { id: string; role: string },
  userId: string,
): Promise<Record<Permission, boolean>> {
  if (workspace.role === "owner" || workspace.role === "admin")
    return effectivePermissions(workspace.role, {});
  const { data } = await supabase
    .from("workspace_members")
    .select("permissions")
    .eq("workspace_id", workspace.id)
    .eq("user_id", userId)
    .maybeSingle();
  return effectivePermissions(workspace.role, sanitizeOverrides(data?.permissions));
}
