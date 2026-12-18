import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canEdit } from "@/domains/workspaces";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { listImports } from "@/domains/importers/manage";
import { TOOLS, type ImportTool } from "@/domains/importers/tools";
import { ImportChooser, ToolBadge } from "@/components/imports/import-chooser";
import { LocalTime } from "@/components/local-time";

export const metadata: Metadata = { title: "Import from another tool" };
// The first steps of an import run right after the action replies.
export const maxDuration = 60;

const STATUS_WORDS: Record<string, string> = {
  queued: "Queued",
  running: "Importing",
  paused_limit: "Paused",
  done: "Done",
  failed: "Stopped",
  undone: "Undone",
};

/** Forms → New form → "Import from another tool" (P3 spec 60, imp-01):
 * the eight tools, and the workspace's recent imports. */
export default async function ImportsPage() {
  const { supabase, workspace } = await getCurrentWorkspace();
  const [{ entitlements }, imports] = await Promise.all([
    getWorkspacePlan(supabase, workspace.id),
    listImports(supabase, workspace.id),
  ]);
  return (
    <div className="flex flex-col gap-[18px]">
      <div className="flex items-center gap-3">
        <Link
          href="/dashboard"
          aria-label="Back"
          className="fc-focus border-input bg-card grid size-9 place-items-center rounded-full border"
        >
          <ArrowLeft className="size-4" />
        </Link>
        <h1 className="font-heading text-[26px] leading-none font-bold sm:text-[32px]">
          Import from another tool
        </h1>
      </div>
      <p className="text-muted-foreground max-w-2xl text-[15px]">
        Bring your forms over with their pages, endings and, where it maps, logic. Past
        responses come too where the tool&apos;s API allows.
      </p>
      <ImportChooser
        canEdit={canEdit(workspace.role)}
        allowResponses={entitlements.import_responses}
        allowSync={entitlements.import_sync}
      />
      {imports.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-muted-foreground text-[11.5px] font-bold tracking-[0.1em] uppercase">
            Recent imports
          </h2>
          <ul className="bg-card border-input divide-input flex flex-col divide-y rounded-lg border">
            {imports.map((row) => (
              <li key={row.id}>
                <Link
                  href={`/imports/${row.id}`}
                  className="fc-focus flex items-center gap-3 px-4 py-2.5 hover:bg-[var(--muted)]"
                >
                  <ToolBadge tool={row.tool as ImportTool} size={28} />
                  <span className="min-w-0 grow">
                    <b className="block truncate text-[14px]">
                      {row.source_name || row.source_form_id}
                    </b>
                    <span className="text-muted-foreground text-[12.5px]">
                      {TOOLS[row.tool as ImportTool]?.name} ·{" "}
                      <LocalTime iso={row.created_at} variant="relative" />
                    </span>
                  </span>
                  <span className="text-muted-foreground text-[12.5px] font-semibold">
                    {STATUS_WORDS[row.status] ?? row.status}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
