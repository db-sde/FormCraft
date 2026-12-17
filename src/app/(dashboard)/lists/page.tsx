import type { Metadata } from "next";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canEdit } from "@/domains/workspaces";
import { listSummaries } from "@/domains/choice-lists/manage";
import { MAX_LISTS } from "@/domains/choice-lists/model";
import { ListsManager } from "@/components/lists/lists-manager";

export const metadata: Metadata = { title: "Lists" };

/** The workspace's lists for dependent dropdowns (P3 spec 57): pasted,
 * from a CSV or from a Google Sheet, shared by every form. */
export default async function ListsPage() {
  const { supabase, workspace } = await getCurrentWorkspace();
  const lists = await listSummaries(supabase, workspace.id);
  return (
    <div className="flex flex-col gap-[22px]">
      <div>
        <h1 className="font-heading text-[38px] leading-none font-bold tracking-[-0.015em] sm:text-[56px] sm:tracking-[-0.015em]">
          Lists
        </h1>
        <p className="text-muted-foreground mt-2.5 max-w-2xl text-[15px]">
          Choices for dependent dropdowns, such as product then model. Lists are shared by
          every form in {workspace.name}. Up to {MAX_LISTS} lists, 50,000 rows each.
        </p>
      </div>
      <ListsManager lists={lists} canEdit={canEdit(workspace.role)} />
    </div>
  );
}
