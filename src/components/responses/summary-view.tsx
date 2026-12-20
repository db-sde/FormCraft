import Link from "next/link";
import { countOf } from "@/lib/format/count";
import type { QuizTimesSummary } from "@/domains/quiz/analytics";
import { encryptedLine } from "@/domains/responses/summary-line";
import { BarChart3, EyeOff, Lock, Star } from "lucide-react";
import type {
  OutcomeSummary,
  QuestionSummary,
  ResponseSummary,
} from "@/domains/responses";
import { SUMMARY_RESPONSE_LIMIT } from "@/domains/responses";
import { EmptyState } from "@/components/shared/empty-state";
import { LocalTime } from "@/components/local-time";
import { CountModeArea } from "./count-mode";
import { OutcomeChartCard } from "./outcome-chart";
import { cn } from "cn";

/** Counts hide when the summary shows percentages only, and the other
 * way round (see CountModeArea). */
const CNT = "in-data-[count-mode=pct]:hidden";
const PCT = "in-data-[count-mode=cnt]:hidden";

const fmt = (n: number | null, digits = 1) =>
  n === null ? "—" : Number.isInteger(n) ? String(n) : n.toFixed(digits);

/** Per-question charts for completed responses (Part 5 §B). */
/** The table column for a question, as a link target. */
export function responseColumnId(questionId: string): string {
  return `col-${questionId}`;
}

export function SummaryView({
  summary,
  tableHref,
  editHref,
  typeLabels = {},
  outcomeHref,
  scoring,
}: {
  summary: ResponseSummary;
  /** The table with the same filters — "See all N answers". */
  tableHref: string;
  /** The builder with a question open ("Edit question"), for editors. */
  editHref?: (questionId: string) => string;
  /** Each question's type, as the builder names it. */
  typeLabels?: Record<string, string>;
  /** An outcome quiz (P3 spec 56): the table filtered to an outcome. */
  outcomeHref?: (key: string) => string;
  /** An outcome quiz: responses scored with older points. */
  scoring?: React.ComponentProps<typeof OutcomeChartCard>["scoring"];
}) {
  if (summary.total === 0) {
    return (
      <EmptyState
        icon={BarChart3}
        title="Nothing to chart yet"
        description="Charts appear once people finish the form. Try a wider date range, or clear the filters."
      />
    );
  }
  return (
    <CountModeArea>
      {summary.capped && (
        <p className="text-muted-foreground text-sm">
          Based on the newest {SUMMARY_RESPONSE_LIMIT.toLocaleString()} of{" "}
          {countOf(summary.total, "response")}. Add a date filter to narrow it down.
        </p>
      )}
      {summary.outcomeChart && (
        <OutcomeChartCard
          chart={summary.outcomeChart}
          filterHrefs={
            outcomeHref
              ? Object.fromEntries(
                  summary.outcomeChart.bars.map((b) => [
                    b.key ?? "none",
                    outcomeHref(b.key ?? "none"),
                  ]),
                )
              : undefined
          }
          scoring={scoring}
        />
      )}
      <Outcomes outcomes={summary.outcomes} />
      {summary.quizTimes && <QuizTimes times={summary.quizTimes} />}
      <div className="grid gap-[18px] md:grid-cols-2">
        {summary.questions.map((q) => (
          <SummaryCard
            key={q.questionId}
            question={q}
            tableHref={tableHref}
            editHref={editHref?.(q.questionId)}
            typeLabel={typeLabels[q.questionId]}
          />
        ))}
      </div>
    </CountModeArea>
  );
}

function SummaryCard({
  question: q,
  tableHref,
  editHref,
  typeLabel,
}: {
  question: QuestionSummary;
  tableHref: string;
  editHref?: string;
  typeLabel?: string;
}) {
  const kind =
    q.kind === "rating" ? `${typeLabel ?? "Rating"} 1 to ${q.scale}` : typeLabel;
  return (
    <section className="border-ink bg-card flex min-w-0 flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-col gap-1">
        <h3 className="font-heading flex min-w-0 items-center gap-2 text-base font-bold">
          <span className="border-ink inline-flex size-[22px] shrink-0 items-center justify-center rounded-[5px] border text-[11.5px]">
            {q.number}
          </span>{" "}
          <span className="min-w-0">{q.label}</span>
        </h3>
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-2.5 text-[12.5px]">
          <span>
            {kind && `${kind} · `}
            {encryptedLine(q)}
            {q.kind === "text" &&
              q.domains !== undefined &&
              q.domains > 0 &&
              ` · ${q.domains.toLocaleString()} unique domain${q.domains === 1 ? "" : "s"}`}
          </span>
          {q.hiddenSince && (
            // P1 spec 10.
            <span className="inline-flex items-center gap-1" data-testid="hidden-since">
              <EyeOff className="size-3.5" aria-hidden />
              Hidden since <LocalTime iso={q.hiddenSince} variant="dayMonth" />
            </span>
          )}
          {q.keptDefault !== undefined && (
            // P1 spec 15.
            <span data-testid="kept-default">{q.keptDefault}% kept the default</span>
          )}
          {editHref && (
            <Link
              href={editHref}
              className="text-foreground ml-auto font-semibold underline underline-offset-2"
            >
              Edit question
              <span className="sr-only"> {q.number}</span>
            </Link>
          )}
        </div>
      </div>
      {q.answered === 0 && q.encrypted ? (
        // HF-107: encrypted answers are read on the Responses tab, unlocked.
        <p className="text-muted-foreground inline-flex items-center gap-1.5 text-sm">
          <Lock aria-hidden className="size-3.5" />
          Encrypted answers aren&apos;t summarized. Unlock them on the Responses tab.
        </p>
      ) : q.answered === 0 ? (
        <p className="text-muted-foreground text-sm">No answers yet.</p>
      ) : (
        <Body q={q} tableHref={`${tableHref}#${responseColumnId(q.questionId)}`} />
      )}
    </section>
  );
}

function Body({ q, tableHref }: { q: QuestionSummary; tableHref: string }) {
  switch (q.kind) {
    case "choice":
      return <Bars bars={q.bars} total={q.answered} />;

    case "rating": {
      const peak = Math.max(1, ...q.counts.map((c) => c.count));
      return (
        <>
          <div className="flex flex-wrap gap-5 text-[12.5px]">
            <div className="text-muted-foreground">
              <b className="font-heading text-foreground block text-[22px]">
                {fmt(q.average)}
              </b>
              Average
            </div>
            <div className="text-muted-foreground">
              <b className="font-heading text-foreground block text-[22px]">
                {fmt(q.median)}
              </b>
              Median
            </div>
            {q.scale >= 3 && (
              <div className="text-muted-foreground">
                <b className="font-heading text-foreground block text-[22px]">
                  {q.topShare}%
                </b>
                gave {q.scale} or {q.scale - 1}
              </div>
            )}
          </div>
          <ul className="flex h-[120px] items-end gap-2.5 px-1">
            {q.counts.map((c) => (
              <li
                key={c.value}
                aria-label={`${c.value} star${c.value === 1 ? "" : "s"}: ${c.count} of ${q.answered}`}
                className="flex h-full flex-1 flex-col items-center justify-end gap-1.5 text-[12.5px]"
              >
                <b className="text-xs tabular-nums" aria-hidden>
                  {c.count}
                </b>
                {c.count > 0 && (
                  <i
                    aria-hidden
                    className="border-ink block w-full rounded-t-[5px] border bg-[var(--qt-scale-bg)]"
                    style={{ height: `${Math.max(4, (c.count / peak) * 100)}%` }}
                  />
                )}
                <span aria-hidden className="flex items-center gap-0.5 whitespace-nowrap">
                  {c.value}
                  <Star className="fill-primary text-primary size-3" />
                </span>
              </li>
            ))}
          </ul>
        </>
      );
    }

    case "scale": {
      const peak = Math.max(1, ...q.counts.map((c) => c.count));
      return (
        <>
          <div className="flex flex-wrap items-baseline gap-2.5">
            {q.nps ? (
              <>
                <span className="font-heading text-[40px] leading-none font-bold">
                  {q.nps.score > 0 ? `+${q.nps.score}` : q.nps.score}
                </span>
                <span className="text-muted-foreground text-[13px]">
                  NPS · {q.nps.promoters}% promoters, {q.nps.passives}% passives,{" "}
                  {q.nps.detractors}% detractors
                </span>
                {q.nps.trend && q.nps.trend.length > 1 && (
                  <table className="basis-full text-[12px]" aria-label="NPS by week">
                    <tbody>
                      <tr className="text-muted-foreground">
                        <th scope="row" className="pr-2 text-left font-semibold">
                          Week of
                        </th>
                        {q.nps.trend.map((w) => (
                          <td key={w.week} className="px-1.5 text-center">
                            {w.week.slice(5)}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <th scope="row" className="pr-2 text-left font-semibold">
                          NPS
                        </th>
                        {q.nps.trend.map((w) => (
                          <td
                            key={w.week}
                            className="px-1.5 text-center font-semibold"
                            title={countOf(w.responses, "response")}
                          >
                            {w.score > 0 ? `+${w.score}` : w.score}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                )}
              </>
            ) : (
              <>
                <span className="font-heading text-[40px] leading-none font-bold">
                  {fmt(q.average)}
                </span>
                <span className="text-muted-foreground text-[13px]">
                  average, from {q.min} to {q.max}
                </span>
              </>
            )}
          </div>
          <div className="flex h-[120px] items-end gap-[5px]" aria-hidden>
            {q.counts.map((c) => (
              <div
                key={c.value}
                className="flex h-full flex-1 flex-col items-center justify-end gap-1"
              >
                <div
                  className={cn(
                    "border-ink w-full rounded-t-[4px] border",
                    !q.nps
                      ? "bg-accent"
                      : c.value <= 6
                        ? "bg-[var(--qt-scale-bg)]"
                        : c.value <= 8
                          ? "bg-muted"
                          : "bg-primary",
                  )}
                  style={{ height: `${Math.max(2, (c.count / peak) * 100)}%` }}
                  title={`${c.value}: ${c.count}`}
                />
                <span className="text-muted-foreground text-[11px]">{c.value}</span>
              </div>
            ))}
          </div>
          <ul className="sr-only">
            {q.counts.map((c) => (
              <li key={c.value}>
                {c.value}: {c.count}
              </li>
            ))}
          </ul>
        </>
      );
    }

    case "slider": {
      const top = Math.max(1, ...q.buckets.map((b) => b.count));
      return (
        <>
          <div className="flex flex-wrap items-baseline gap-2.5">
            <span className="font-heading text-[32px] leading-none font-bold">
              {q.average ?? "–"}
            </span>
            <span className="text-muted-foreground text-[13px]">
              average · median {q.median ?? "–"} · lowest {q.min ?? "–"}, highest{" "}
              {q.max ?? "–"}
            </span>
          </div>
          <div className="flex h-[120px] items-end gap-[5px]" aria-hidden>
            {q.buckets.map((b) => (
              <div
                key={b.label}
                className="border-ink bg-accent w-full flex-1 rounded-t-[4px] border"
                style={{ height: `${Math.max(2, (b.count / top) * 100)}%` }}
                title={`${b.label}: ${b.count}`}
              />
            ))}
          </div>
          <ul className="sr-only">
            {q.buckets.map((b) => (
              <li key={b.label}>
                {b.label}: {b.count}
              </li>
            ))}
          </ul>
        </>
      );
    }

    case "number":
      return (
        <div className="flex flex-wrap items-baseline gap-2.5">
          <span className="font-heading text-[40px] leading-none font-bold">
            {fmt(q.average)}
          </span>
          <span className="text-muted-foreground text-[13px]">
            average · lowest {fmt(q.min)}, highest {fmt(q.max)}
          </span>
        </div>
      );

    case "text":
      return (
        <>
          <ul className="flex flex-col gap-1.5" aria-label="Latest answers">
            {q.latest.map((a, i) => (
              <li
                key={i}
                className="border-border bg-background flex gap-2.5 rounded-lg border px-3 py-2 text-[13.5px]"
              >
                <span className="line-clamp-3 min-w-0 flex-1 break-words">{a.text}</span>
                {a.at && (
                  <small className="text-subtle-foreground shrink-0 text-xs whitespace-nowrap">
                    <LocalTime variant="day" iso={a.at} />
                  </small>
                )}
              </li>
            ))}
          </ul>
          {q.answered > q.latest.length && (
            <Link
              href={tableHref}
              className="decoration-primary self-start text-sm font-semibold underline decoration-2 underline-offset-2"
            >
              See all {q.answered.toLocaleString()} answers in the table
            </Link>
          )}
        </>
      );

    case "matrix":
      return (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr>
                <th scope="col" className="sr-only">
                  Row
                </th>
                {q.columns.map((c) => (
                  <th
                    key={c}
                    scope="col"
                    className="text-muted-foreground px-1.5 pb-1.5 text-center font-semibold"
                  >
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.rows.map((row) => (
                <tr key={row.label} className="border-border border-t">
                  <th scope="row" className="py-1.5 pr-2 text-left font-medium">
                    {row.label}
                  </th>
                  {row.counts.map((count, i) => {
                    const share = row.answered
                      ? Math.round((count / row.answered) * 100)
                      : 0;
                    return (
                      <td key={i} className="px-1.5 py-1.5 text-center tabular-nums">
                        <span
                          className="inline-block min-w-9 rounded-[4px] px-1 py-0.5"
                          style={{
                            background: `color-mix(in oklab, var(--primary) ${Math.round(share * 0.6)}%, transparent)`,
                          }}
                          title={`${count} of ${row.answered}`}
                        >
                          {share}%
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );

    case "ranking":
      return (
        <ol className="flex flex-col gap-1.5">
          {q.items.map((item, i) => (
            <li key={item.label} className="flex items-baseline gap-2.5 text-[13.5px]">
              <b className="w-5 shrink-0 text-right tabular-nums">{i + 1}.</b>
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              <span className="text-muted-foreground shrink-0 tabular-nums">
                average place {fmt(item.averageRank)} · first {item.first}×
              </span>
            </li>
          ))}
        </ol>
      );

    case "count":
      return (
        <Link
          href={tableHref}
          className="decoration-primary self-start text-sm font-semibold underline decoration-2 underline-offset-2"
        >
          See them in the table
        </Link>
      );
  }
}

/**
 * One bar per answer (other screens §2): the most chosen in ink, the
 * rest marigold; any answer someone gave keeps a sliver of bar however
 * small its share. Each bar reads out as "Sales: 92 of 191, 48%".
 */
function Bars({
  bars,
  total,
}: {
  bars: { label: string; count: number; percent: number }[];
  total: number;
}) {
  const top = Math.max(0, ...bars.map((b) => b.count));
  return (
    <ul className="flex flex-col gap-2">
      {bars.map((bar) => (
        <li
          key={bar.label}
          className="grid grid-cols-[minmax(0,150px)_1fr_auto] items-center gap-2.5 text-[13.5px]"
        >
          <span className="min-w-0 truncate" title={bar.label}>
            {bar.label}
          </span>
          <div
            role="img"
            aria-label={`${bar.label}: ${bar.count.toLocaleString()} of ${total.toLocaleString()}, ${bar.percent}%`}
            className="bg-accent border-border h-[22px] overflow-hidden rounded-[5px] border"
          >
            {bar.count > 0 && (
              <div
                className={cn(
                  "h-full min-w-[3px]",
                  bar.count === top ? "bg-primary" : "bg-indigo",
                )}
                style={{ width: `${bar.percent}%` }}
              />
            )}
          </div>
          <span className="text-right whitespace-nowrap tabular-nums" aria-hidden>
            <b className={CNT}>{bar.count.toLocaleString()}</b>
            <span className={cn("text-muted-foreground ml-1.5", PCT)}>
              {bar.percent}%
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Logic results (Phase 37): which endings people reached and what the
 * form worked out for them — only when the form has more than one place
 * to end or keeps variables. */
function Outcomes({ outcomes }: { outcomes: OutcomeSummary }) {
  const showEndings = outcomes.endings.length > 1;
  if (!showEndings && outcomes.variables.length === 0) return null;
  const card =
    "border-ink bg-card flex min-w-0 flex-col gap-3 rounded-lg border p-[18px]";
  return (
    <section aria-labelledby="outcomes-heading" className="flex flex-col gap-3">
      <h2
        id="outcomes-heading"
        className="text-muted-foreground text-[11px] font-bold tracking-[0.1em] uppercase"
      >
        Results
      </h2>
      <div className="grid gap-[18px] md:grid-cols-2">
        {showEndings && (
          <section className={card}>
            <h3 className="font-heading text-base font-bold">Endings reached</h3>
            <Bars
              bars={outcomes.endings.map((e) => ({
                label: e.title,
                count: e.count,
                percent: e.percent,
              }))}
              total={outcomes.endings.reduce((n, e) => n + e.count, 0)}
            />
          </section>
        )}
        {outcomes.variables.map((v) => (
          <section key={v.variableId} className={card}>
            <div className="flex flex-col gap-1">
              <h3 className="font-heading min-w-0 text-[15px] font-bold">
                {readableName(v.name)}
              </h3>
              <span className="text-muted-foreground text-[12.5px]">
                Worked out by your logic · {v.count.toLocaleString()}{" "}
                {v.kind === "number" ? "scored" : "set"}
              </span>
            </div>
            {v.count === 0 ? (
              <p className="text-muted-foreground text-sm">Not set for anyone yet.</p>
            ) : v.kind === "number" ? (
              <div className="flex flex-wrap items-baseline gap-2.5">
                <span className="font-heading text-[40px] leading-none font-bold">
                  {fmt(v.average)}
                </span>
                <span className="text-muted-foreground text-[13px]">
                  average · lowest {fmt(v.min)}, highest {fmt(v.max)}
                </span>
              </div>
            ) : (
              <Bars bars={v.bars} total={v.count} />
            )}
          </section>
        ))}
      </div>
    </section>
  );
}

/** Quiz timer (P3 spec 49): time per question, and how often it ran out. */
function QuizTimes({ times }: { times: QuizTimesSummary }) {
  if (times.questions.length === 0) return null;
  return (
    <section
      aria-labelledby="quiz-times-heading"
      className="border-ink bg-card flex min-w-0 flex-col gap-3 rounded-lg border p-[18px]"
    >
      <div className="flex flex-col gap-1">
        <h2 id="quiz-times-heading" className="font-heading text-base font-bold">
          Time per question
        </h2>
        <span className="text-muted-foreground text-[12.5px]">
          From {times.attempts.toLocaleString()} timed{" "}
          {times.attempts === 1 ? "attempt" : "attempts"}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-muted-foreground border-border border-b text-left text-[12px]">
              <th scope="col" className="py-1.5 pr-3 font-semibold">
                Question
              </th>
              <th scope="col" className="py-1.5 pr-3 text-right font-semibold">
                Average time
              </th>
              <th scope="col" className="py-1.5 text-right font-semibold">
                Time ran out
              </th>
            </tr>
          </thead>
          <tbody>
            {times.questions.map((q) => (
              <tr key={q.questionId} className="border-border border-b last:border-0">
                <td className="max-w-[360px] truncate py-1.5 pr-3">{q.label}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">
                  {q.averageMs === null ? "—" : secondsLabel(q.averageMs)}
                </td>
                <td className="py-1.5 text-right tabular-nums">
                  {q.ranOut === 0
                    ? "Never"
                    : `${q.ranOut.toLocaleString()} (${Math.round((q.ranOut / Math.max(q.count, 1)) * 100)}%)`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** "42 s", "3 min 05 s". */
function secondsLabel(ms: number): string {
  const total = Math.round(ms / 1000);
  if (total < 60) return `${total} s`;
  return `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, "0")} s`;
}

/** "lead_score" → "Lead score": a variable's name, as a title. */
function readableName(name: string): string {
  const words = name.replace(/[_-]+/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : name;
}
