import { WorkspaceShell } from "@/components/app-shell/workspace-shell";
import {
  WorkspaceBrand,
  workspaceBrandMetadata,
} from "@/lib/white-label/workspace-brand";
import { ViewerZone } from "@/lib/time/viewer-server";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { myPermissions } from "@/domains/workspaces/permissions";
import { MemberPermissionsProvider } from "@/components/shared/member-permissions";

/** The agency's product name in titles when white-label is on (HF-21). */
export const generateMetadata = workspaceBrandMetadata;

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // What this member may do, so the dashboard's form menus offer only
  // that (retest HF-25). The server checks again on every action.
  const { supabase, workspace, user } = await getCurrentWorkspace();
  const permissions = await myPermissions(supabase, workspace, user.id);
  return (
    <WorkspaceBrand>
      <MemberPermissionsProvider value={permissions}>
        <ViewerZone>
          <WorkspaceShell>{children}</WorkspaceShell>
        </ViewerZone>
      </MemberPermissionsProvider>
    </WorkspaceBrand>
  );
}
