import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { workspaceProductBrand } from "@/lib/white-label/workspace-brand";
import { titleWithWorkspace } from "@/domains/white-label/names";
import { canAdmin, canEdit } from "@/domains/workspaces";
import { listTrash } from "@/domains/trash";
import { TrashView } from "@/components/dashboard/trash-view";

export async function generateMetadata(): Promise<Metadata> {
  const [{ workspace }, brand] = await Promise.all([
    getCurrentWorkspace(),
    workspaceProductBrand(),
  ]);
  return { title: titleWithWorkspace("Trash", workspace.name, brand?.name) };
}

/** Trash (P1 spec 11): what was deleted in the last 30 days. Admins see
 * the workspace's; editors their own deletes; viewers have no Trash. */
export default async function TrashPage() {
  const { supabase, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) redirect("/dashboard");
  const items = await listTrash(supabase, workspace.id);
  return (
    <TrashView
      items={items}
      readOnly={workspace.status === "suspended"}
      description={
        canAdmin(workspace.role)
          ? "Deleted forms, folders and responses stay here for 30 days, then they're deleted for good."
          : "What you deleted stays here for 30 days, then it's deleted for good."
      }
    />
  );
}
