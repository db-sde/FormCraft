import type { FormSchemaV1, SummaryLineV1 } from "@/domains/forms/schema/v1";
import { formatCalculation, type CalcValues } from "@/domains/logic/calculations";
import { cn } from "@/lib/utils";

type Summary = { lines: SummaryLineV1[]; total?: SummaryLineV1 };

/**
 * A summary screen's lines and bold total (Formflow features, stage 2):
 * calculation values as the respondent answered, worked out again in the
 * browser on every change. Display only: what's charged and stored is
 * the server's own sum. The total is announced once when it changes.
 */
export function SummaryCard({
  summary,
  schema,
  values,
  recall,
}: {
  summary: Summary;
  schema: FormSchemaV1;
  values: CalcValues;
  recall: (text: string) => string;
}) {
  const calcs = new Map((schema.calculations ?? []).map((c) => [c.id, c]));
  const rows = [...summary.lines, ...(summary.total ? [summary.total] : [])].filter(
    (line) => calcs.has(line.calcId),
  );
  if (rows.length === 0) return null;
  // A quote: when the total is money, plain-number lines are amounts in
  // the same currency (QA NF26-18; the spec's screens show ₹ on each).
  const totalFormat = summary.total ? calcs.get(summary.total.calcId)?.format : undefined;
  const money =
    totalFormat?.kind === "currency" && totalFormat.currency ? totalFormat : null;
  return (
    <dl className="fc-summary w-full max-w-[560px] overflow-hidden rounded-(--st-tile-br) border border-(--st-line)">
      {rows.map((line) => {
        const calc = calcs.get(line.calcId)!;
        const total = line.id === summary.total?.id;
        return (
          <div
            key={line.id}
            className={cn(
              "flex items-baseline justify-between gap-4 px-[18px] py-3",
              total
                ? "fc-summary-total bg-(--st-hover) text-[20px] font-bold"
                : "border-b border-(--st-line) text-[15px] last:border-b-0",
            )}
          >
            <dt className="min-w-0">{recall(line.label) || calc.name}</dt>
            <dd
              className="shrink-0 tabular-nums"
              aria-live={total ? "polite" : undefined}
            >
              {formatCalculation(
                values[calc.id] ?? 0,
                money && calc.format.kind === "number"
                  ? { ...calc.format, kind: "currency", currency: money.currency }
                  : calc.format,
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
