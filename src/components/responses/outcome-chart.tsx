"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { recalculateOutcomesAction } from "@/app/(form)/forms/[id]/(sections)/responses/actions";
import type { OutcomeChart } from "@/domains/quiz/outcome-results";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { toast } from "@/lib/toast";
import { useViewerZone } from "@/components/local-time";
import { formatDateTime } from "@/lib/time/format";

/**
 * An outcome quiz's results (P3 spec 56): how many got each outcome,
 * each bar a link to those responses. Shared reports draw the same bars
 * without links.
 */
export function OutcomeChartCard({
  chart,
  filterHrefs,
  scoring,
}: {
  chart: OutcomeChart;
  /** The table filtered to each outcome, by key ("none": no clear
   * outcome). */
  filterHrefs?: Record<string, string>;
  scoring?: ScoringNoteProps | null;
}) {
  return (
    <section
      aria-labelledby="outcome-chart-heading"
      data-testid="outcome-chart"
      className="border-ink bg-card flex min-w-0 flex-col gap-3 rounded-lg border p-[18px]"
    >
      <div className="flex flex-col gap-1">
        <h2 id="outcome-chart-heading" className="font-heading text-base font-bold">
          Outcomes
        </h2>
        <span className="text-muted-foreground text-[12.5px]">
          From {chart.total.toLocaleString()} scored{" "}
          {chart.total === 1 ? "response" : "responses"}
        </span>
      </div>
      {scoring && scoring.staleCount > 0 && <ScoringNote {...scoring} />}
      <ul className="flex flex-col gap-2.5">
        {chart.bars.map((bar) => {
          const name = (
            <span className="flex min-w-0 items-center gap-1.5 font-semibold">
              {bar.emoji && <span aria-hidden>{bar.emoji}</span>}
              <span className="truncate">{bar.label}</span>
            </span>
          );
          return (
            <li key={bar.key ?? "none"} className="flex flex-col gap-1 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                {filterHrefs?.[bar.key ?? "none"] ? (
                  <Link
                    href={filterHrefs[bar.key ?? "none"]}
                    className="min-w-0 hover:underline"
                    aria-label={`See the ${bar.count.toLocaleString()} ${bar.count === 1 ? "response" : "responses"} with ${bar.label}`}
                  >
                    {name}
                  </Link>
                ) : (
                  name
                )}
                <span className="text-muted-foreground shrink-0 tabular-nums">
                  {bar.count.toLocaleString()} · {bar.percent}%
                </span>
              </div>
              <div className="bg-muted h-2.5 overflow-hidden rounded-full">
                <div
                  className="bg-primary h-full rounded-full"
                  style={{ width: `${bar.percent}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

type ScoringNoteProps = {
  formId: string;
  staleCount: number;
  changedAt: string | null;
  /** Editors can recalculate; viewers only read the note. */
  canRecalculate: boolean;
};

/** "Scoring changed on 12 Dec. 340 responses were scored with the older
 * points." */
function ScoringNote({
  formId,
  staleCount,
  changedAt,
  canRecalculate,
}: ScoringNoteProps) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const zone = useViewerZone();
  const when = changedAt
    ? ` on ${formatDateTime(changedAt, { ...zone, style: "dayMonth" })}`
    : "";
  return (
    <div
      data-testid="scoring-changed"
      className="border-border bg-muted/50 flex flex-wrap items-center justify-between gap-2.5 rounded-md border px-3 py-2.5 text-[13px]"
    >
      <span>
        Scoring changed{when}. {staleCount.toLocaleString()}{" "}
        {staleCount === 1 ? "response was" : "responses were"} scored with the older
        points.
      </span>
      {canRecalculate && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const result = await recalculateOutcomesAction(formId);
              if (!result.ok) {
                toast.error(result.message);
                return;
              }
              toast.success(
                `Recalculated ${result.updated.toLocaleString()} ${result.updated === 1 ? "outcome" : "outcomes"}.`,
              );
              router.refresh();
            })
          }
        >
          {pending ? <ButtonSpinner /> : <RefreshCw aria-hidden />}
          Recalculate outcomes
        </Button>
      )}
    </div>
  );
}
