import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { cannotEdit, statusNotice } from "@/domains/workspaces/status";
import { canEdit, getWorkspaceOverview } from "@/domains/workspaces";
import { isGoogleOAuthConfigured } from "@/domains/sheets/oauth";
import { getWorkspacePlan, responsesThisMonth } from "@/domains/billing";
import { AppShell } from "./app-shell";

/** The signed-in app frame (sidebar + content) with the current
 * workspace's data — shared by the dashboard pages and a form's
 * Responses / Integrations / Settings / Share pages. */
export async function WorkspaceShell({
  children,
  phoneHeader,
  phoneFooter,
}: {
  children: React.ReactNode;
  /** A form's own phone header and tab bar (phone fixes P1-3). */
  phoneHeader?: React.ReactNode;
  phoneFooter?: React.ReactNode;
}) {
  const { supabase, workspace, workspaces, user } = await getCurrentWorkspace();
  const [overview, plan, responses] = await Promise.all([
    getWorkspaceOverview(supabase, workspace.id, {
      sheetsAvailable: isGoogleOAuthConfigured(),
    }),
    getWorkspacePlan(supabase, workspace.id),
    responsesThisMonth(supabase, workspace.id),
  ]);

  return (
    <AppShell
      workspaceName={workspace.name}
      workspaceId={workspace.id}
      workspaces={workspaces.map((w) => ({ id: w.id, name: w.name, role: w.role }))}
      // Suspended by Haikuform: read-only (the database enforces it too).
      canEdit={canEdit(workspace.role) && !cannotEdit(workspace)}
      memberCount={overview.memberCount}
      formCount={overview.formCount}
      steps={overview.steps}
      userName={(user.user_metadata?.full_name as string | undefined) ?? ""}
      userEmail={user.email ?? ""}
      phoneHeader={phoneHeader}
      phoneFooter={phoneFooter}
      plan={{
        name: plan.planName,
        free: plan.planId === "free",
        aiLocked: !plan.entitlements.ai_form_tools,
        responses,
        responseLimit: plan.entitlements.responses_per_month,
      }}
    >
      {statusNotice(workspace) && (
        <div
          role="status"
          className="mx-4 mt-4 rounded-sm border border-[var(--alert-warning-border)] bg-[var(--alert-warning-bg)] px-3 py-2.5 text-[13.5px] text-[var(--alert-warning-fg)] sm:mx-8"
        >
          {statusNotice(workspace)}
        </div>
      )}
      {children}
    </AppShell>
  );
}
