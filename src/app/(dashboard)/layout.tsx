import { WorkspaceShell } from "@/components/app-shell/workspace-shell";
import {
  WorkspaceBrand,
  workspaceBrandMetadata,
} from "@/lib/white-label/workspace-brand";
import { ViewerZone } from "@/lib/time/viewer-server";

/** The agency's product name in titles when white-label is on (HF-21). */
export const generateMetadata = workspaceBrandMetadata;

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceBrand>
      <ViewerZone>
        <WorkspaceShell>{children}</WorkspaceShell>
      </ViewerZone>
    </WorkspaceBrand>
  );
}
