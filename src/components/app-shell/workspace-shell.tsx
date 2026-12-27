import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { agencyUpsellFor } from "@/domains/workspaces/agency-upsell";
import { cannotEdit, statusNotice } from "@/domains/workspaces/status";
import { canEdit, getWorkspaceOverview } from "@/domains/workspaces";
import { isGoogleOAuthConfigured } from "@/domains/sheets/oauth";
import { getWorkspacePlan, responsesThisMonth } from "@/domains/billing";
import { minimumPlan } from "@/domains/billing/entitlements";
import { createAdminClient } from "@/lib/supabase/admin";
import { agencySlots, pooledUsageNumbers } from "@/domains/agencies";
import { AppShell } from "./app-shell";
import type { AgencyChoice } from "./workspace-switcher";
import { trashCount } from "@/domains/trash";
import { cookies } from "next/headers";
import { RECOVERY_NOTICE_COOKIE } from "@/lib/auth/recovery-notice";
import { RecoveryNotice } from "./recovery-notice";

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
  const [overview, plan, responses, agencies, pooled, trash] = await Promise.all([
    getWorkspaceOverview(supabase, workspace.id, {
      sheetsAvailable: isGoogleOAuthConfigured(),
    }),
    getWorkspacePlan(supabase, workspace.id),
    responsesThisMonth(supabase, workspace.id),
    agenciesFor(workspaces),
    workspace.agencyId ? pooledUsageNumbers(createAdminClient(), workspace.id) : null,
    canEdit(workspace.role) ? trashCount(supabase, workspace.id) : 0,
  ]);
  // Signed in with a recovery code: how many are left (bug list HF-01).
  const recoveryLeft = (await cookies()).get(RECOVERY_NOTICE_COOKIE)?.value;
  // Client users see who manages their plan, not the plan (P1 spec 1).
  const clientUser = workspace.kind === "client" && !workspace.viaAgency;

  return (
    <AppShell
      workspaceName={workspace.name}
      workspaceId={workspace.id}
      workspaces={workspaces.map((w) => ({
        id: w.id,
        name: w.name,
        role: w.role,
        kind: w.kind,
        agencyId: w.agencyId,
        archived: w.archived,
        viaAgency: w.viaAgency,
      }))}
      agencies={agencies}
      isAgencyHome={workspace.kind === "agency_home"}
      agencyUpsell={agencyUpsellFor(workspace, workspaces)}
      // Suspended by Haikuform: read-only (the database enforces it too).
      canEdit={canEdit(workspace.role) && !cannotEdit(workspace)}
      memberCount={overview.memberCount}
      formCount={overview.formCount}
      trashCount={trash}
      steps={overview.steps}
      userName={(user.user_metadata?.full_name as string | undefined) ?? ""}
      userEmail={user.email ?? ""}
      phoneHeader={phoneHeader}
      phoneFooter={phoneFooter}
      plan={
        clientUser
          ? undefined
          : {
              name: plan.planName,
              free: plan.planId === "free",
              aiLocked: !plan.entitlements.ai_form_tools,
              blocksNeed: plan.entitlements.block_library
                ? null
                : minimumPlan("block_library"),
              // An agency's workspaces share one count.
              responses: pooled?.completedResponses ?? responses,
              responseLimit: plan.entitlements.responses_per_month,
            }
      }
    >
      {statusNotice(workspace) && (
        <div
          role="status"
          className="mx-4 mt-4 rounded-sm border border-[var(--alert-warning-border)] bg-[var(--alert-warning-bg)] px-3 py-2.5 text-[13.5px] text-[var(--alert-warning-fg)] sm:mx-8"
        >
          {statusNotice(workspace)}
        </div>
      )}
      {recoveryLeft !== undefined && /^\d+$/.test(recoveryLeft) && (
        <RecoveryNotice left={Number(recoveryLeft)} />
      )}
      {children}
    </AppShell>
  );
}

/** The agencies behind the listed workspaces: names for "Managed by",
 * and slots for the agency team's "Clients · 7 of 10". */
async function agenciesFor(
  workspaces: { agencyId: string | null; kind: string }[],
): Promise<AgencyChoice[]> {
  const ids = [...new Set(workspaces.map((w) => w.agencyId).filter(Boolean))] as string[];
  if (ids.length === 0) return [];
  const admin = createAdminClient();
  const { data } = await admin.from("agencies").select("id, name, status").in("id", ids);
  const team = new Set(
    workspaces.filter((w) => w.kind === "agency_home").map((w) => w.agencyId),
  );
  return Promise.all(
    (data ?? []).map(async (a) => ({
      id: a.id,
      name: a.name,
      slots:
        team.has(a.id) && a.status === "active"
          ? await agencySlots(admin, a.id)
              .then((s) => ({ used: s.used, allowed: s.allowed }))
              .catch(() => null)
          : null,
    })),
  );
}
