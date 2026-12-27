"use client";

import { confirmDialog } from "@/components/ui/confirm";

import Link from "next/link";

import { useTransition } from "react";
import { History } from "lucide-react";
import { useRouter } from "next/navigation";
import { countOf } from "@/lib/format/count";
import { restoreVersionAction } from "@/app/(form)/forms/[id]/(sections)/settings/actions";
import type { VersionSummary } from "@/domains/forms/versions/history";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { Button } from "@/components/ui/button";
import { toast } from "@/lib/toast";
import { LocalTime } from "@/components/local-time";

/** Version history (P3.10): every published version, who published it,
 * how many responses it collected, and restoring one into the draft. */
export function VersionHistory({
  formId,
  versions,
}: {
  formId: string;
  versions: VersionSummary[];
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <SettingsSection
      title="Version history"
      description="Each publish is kept as it was, and every response stays linked to the version it was given on. Restoring copies a version into your draft; publish it to make it live."
      wide
    >
      {versions.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nothing published yet.</p>
      ) : (
        <ol className="border-ink bg-card overflow-hidden rounded-lg border">
          {versions.map((v, index) => {
            // Numbered in publish order: the first publish is Version 1,
            // whatever the stored row number (QA FC15-24).
            const number = versions.length - index;
            return (
              <li
                key={v.id}
                className="border-border flex flex-wrap items-center gap-3 border-b px-3.5 py-3 text-sm last:border-b-0"
              >
                <History className="text-muted-foreground size-4" aria-hidden />
                <b>Version {number}</b>
                {v.status === "published" && (
                  <span className="rounded-full bg-[var(--chip-live-bg)] px-2 py-0.5 text-[11.5px] font-bold text-[var(--chip-live-fg)]">
                    Live
                  </span>
                )}
                {/* Its own full line until there's room beside the buttons
                    (round-four retest: one word a line at 1280 px). */}
                <span className="text-muted-foreground order-last min-w-0 grow basis-full text-[12.5px] @[560px]:order-none @[560px]:basis-0">
                  {v.publishedAt ? <LocalTime iso={v.publishedAt} /> : ""}
                  {` · ${v.publishedBy ?? "Unknown"}`} ·{" "}
                  {countOf(v.responseCount, "response")}
                  {v.changes.map((c) => (
                    <span key={`${c.label}-${c.hidden}`} className="block">
                      {c.hidden ? "Hid" : "Showed again"} “{c.label}”
                    </span>
                  ))}
                </span>
                <span className="ml-auto flex items-center gap-3">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pending}
                    onClick={async () => {
                      if (
                        await confirmDialog({
                          title: `Replace your draft with version ${number}? Unpublished changes in the draft will be lost.`,
                          confirmLabel: "Replace draft",
                          destructive: true,
                        })
                      ) {
                        start(async () => {
                          const result = await restoreVersionAction(formId, v.id);
                          if (result.ok) {
                            toast.success(`Version ${number} is now your draft.`);
                            // The header's state follows at once (HF-125).
                            router.refresh();
                          } else toast.error(result.message);
                        });
                      }
                    }}
                  >
                    Restore to draft
                  </Button>
                  <Button asChild variant="ghost" size="sm">
                    <Link href={`/forms/${formId}/settings/versions/${v.id}`}>View</Link>
                  </Button>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </SettingsSection>
  );
}
