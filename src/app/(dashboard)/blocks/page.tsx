import type { Metadata } from "next";
import Link from "next/link";
import { Library } from "lucide-react";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { listBlocks } from "@/domains/blocks/queries";
import { getWorkspacePlan } from "@/domains/billing";
import { notOnPlanMessage } from "@/domains/billing/entitlements";
import { EmptyState } from "@/components/shared/empty-state";
import { LocalTime } from "@/components/local-time";

export const metadata: Metadata = { title: "Question blocks" };

/** The workspace's library of shared question blocks (master spec F-09). */
export default async function BlocksPage() {
  const { supabase, workspace } = await getCurrentWorkspace();
  const [all, { entitlements }] = await Promise.all([
    listBlocks(supabase, workspace.id, { includeArchived: true }),
    getWorkspacePlan(supabase, workspace.id),
  ]);
  const blocks = all.filter((b) => !b.archived);
  // Still reachable, to delete once no form uses them (QA FC17-P13).
  const archived = all.filter((b) => b.archived);
  // Said up front when the plan lacks it (QA FC17-17). Blocks saved
  // before a downgrade stay listed and usable in their forms.
  const locked = entitlements.block_library ? null : notOnPlanMessage("block_library");

  return (
    <div className="flex flex-col gap-[22px]">
      <div>
        <h1 className="font-heading text-[38px] leading-none font-bold tracking-[-0.03em] sm:text-[56px] sm:tracking-[-0.035em]">
          Question blocks
        </h1>
        <p className="text-muted-foreground mt-2.5 max-w-2xl text-[15px]">
          Questions your team reuses across forms — a consent step, an address, a
          screening set. Edit a block once and each form using it is offered the update.
        </p>
      </div>
      {locked && (
        <p className="border-ink bg-accent rounded-sm border-[1.5px] px-3 py-2 text-sm">
          {locked}{" "}
          <Link href="/settings?tab=plan" className="font-semibold underline">
            See plans
          </Link>
        </p>
      )}
      {blocks.length === 0 ? (
        <EmptyState
          icon={Library}
          title="No blocks yet"
          description={
            locked
              ? "Saving questions as shared blocks starts on Pro."
              : "In the form builder, select a question and choose “Save to block library”."
          }
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="block-list">
          {blocks.map((block) => (
            <li key={block.id}>
              <Link
                href={`/blocks/${block.id}`}
                className="border-ink bg-card hover:bg-accent fc-focus flex h-full flex-col gap-1.5 rounded-lg border-[1.5px] p-4"
              >
                <b className="font-heading text-lg">{block.name}</b>
                {block.description && (
                  <span className="text-muted-foreground line-clamp-2 text-sm">
                    {block.description}
                  </span>
                )}
                <span className="text-muted-foreground mt-auto text-xs">
                  Version {block.currentVersion} · updated{" "}
                  <LocalTime iso={block.updatedAt} variant="relative" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {archived.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Archived blocks</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {archived.map((block) => (
              <li key={block.id}>
                <Link
                  href={`/blocks/${block.id}`}
                  className="underline underline-offset-2"
                >
                  {block.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
