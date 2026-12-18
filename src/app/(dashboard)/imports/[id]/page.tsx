import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canAdmin, canEdit } from "@/domains/workspaces";
import { loadImport } from "@/domains/importers/manage";
import { ImportReview } from "@/components/imports/import-review";

export const metadata: Metadata = { title: "Import review" };
export const maxDuration = 60;

/** What was and wasn't imported (P3 spec 60, screen imp-02). */
export default async function ImportReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, workspace, user } = await getCurrentWorkspace();
  const loaded = await loadImport(supabase, workspace.id, id);
  if (!loaded) notFound();
  return (
    <div className="flex flex-col gap-3">
      <Link
        href="/imports"
        className="fc-focus text-muted-foreground inline-flex w-fit items-center gap-1.5 rounded-xs text-[13.5px] hover:underline"
      >
        <ArrowLeft className="size-3.5" /> All imports
      </Link>
      <ImportReview
        row={loaded.row}
        items={loaded.items}
        batch={loaded.batch}
        canEdit={canEdit(workspace.role)}
        canUndoImport={
          canEdit(workspace.role) &&
          (canAdmin(workspace.role) || loaded.row.created_by === user.id)
        }
      />
    </div>
  );
}
