import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import {
  ensureDefaultWorkspace,
  listWorkspacesForCurrentUser,
} from "@/domains/workspaces";
import { redirect } from "next/navigation";
import { workspacesNeedingSso } from "@/domains/identity/sso";
import { requireUser } from "./require-user";
import { currentAppHost } from "@/lib/white-label/current-app-host";

/** Which of the user's workspaces they're working in (set by the
 * workspace switcher). Only a preference: membership is re-checked on
 * every request, and RLS scopes every query regardless. */
export const WORKSPACE_COOKIE = "fc_workspace";

/** Dedupes within a single request (React `cache`) so layout + page
 * both calling this only hit the DB once. */
export const getCurrentWorkspace = cache(async () => {
  const { supabase, user } = await requireUser();
  const fullName = (user.user_metadata?.full_name as string | undefined) ?? null;
  const all = await listWorkspacesForCurrentUser(supabase, user.id);
  // On an agency's own sign-in address (white-label phase C) the app is
  // that agency's: only its workspaces, and never a new personal one.
  const { brand } = await currentAppHost();
  const workspaces = brand ? all.filter((w) => w.agencyId === brand.agencyId) : all;
  if (brand && workspaces.length === 0) redirect("/switch-account");
  // Their only workspaces require SSO (P3.12) and this isn't an SSO
  // session: send them to sign in that way instead of quietly creating
  // an empty personal workspace.
  if (workspaces.length === 0 && (await workspacesNeedingSso(supabase)) > 0) {
    redirect("/login/sso?notice=required");
  }
  const chosen = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  let workspace = workspaces.find((w) => w.id === chosen) ?? workspaces[0];
  if (!workspace) {
    // A session that can't have a workspace (a Haikuform staff account:
    // the database refuses them one) goes to "switch account" instead
    // of an error page that loops back here (phone fixes P0-4).
    const created = await ensureDefaultWorkspace(supabase, fullName, user.id).catch(
      (error: unknown) => {
        console.error(
          JSON.stringify({
            event: "workspace_unavailable",
            error: error instanceof Error ? error.message : String(error),
          }),
        );
        return null;
      },
    );
    if (!created) redirect("/switch-account");
    workspace = created;
  }
  // The workspace's own security settings (P2 spec 13): how long a
  // sign-in lasts, "sign out everyone", and 2FA for every member.
  const { data: check } = await supabase.rpc("workspace_session_check", {
    p_workspace_id: workspace.id,
  });
  if (check === "session_ended") redirect("/auth/session-ended");
  if (check === "mfa_required") redirect("/two-factor/required");
  return {
    supabase,
    user,
    workspace,
    workspaces: workspaces.length ? workspaces : [workspace],
  };
});
