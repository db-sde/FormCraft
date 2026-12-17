"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Columns2, Download, Pause, Pencil, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import { confirmDialog } from "@/components/ui/confirm";
import { toast } from "@/lib/toast";
import { CSV_BOM } from "@/domains/exports/csv";
import { clockLabel, responseRate } from "@/domains/surveys/model";
import {
  dayLabel,
  FEW_ANSWERS,
  shortDate,
  wavesCsv,
  type TrendKind,
  type WaveItem,
} from "@/domains/surveys/schedule-rules";
import {
  scheduleAction,
  startScheduleAction,
} from "@/app/(form)/forms/[id]/(sections)/share/recurring/actions";
import { selectClass } from "./email-step";

export const SCHEDULE_STATUS: Record<string, { label: string; tone: ChipTone }> = {
  draft: { label: "Draft", tone: "draft" },
  active: { label: "Active", tone: "live" },
  paused: { label: "Paused", tone: "changes" },
  ended: { label: "Ended", tone: "default" },
};

export type ScheduleSummary = {
  id: string;
  name: string;
  status: string;
  pausedReason: string | null;
  missedNote: string | null;
  timeZone: string;
  time: number;
  /** When the next waves go, if on. */
  upcoming: number[];
  /** "Resuming picks …": the next date if resumed now. */
  resumeAt: number | null;
  settings: [label: string, value: string][];
};

export type Trend = {
  kind: TrendKind | null;
  label: string | null;
  /** A single choice's options, for its lines. */
  options: { id: string; label: string }[];
  /** The trend question was deleted from the form. */
  missing: boolean;
};

/**
 * A recurring survey (P3 spec 42, screens recur-01 and recur-m1): its
 * settings, the next wave with Pause and End now, the trend by wave, the
 * waves table, Compare waves and the CSV.
 */
export function ScheduleView({
  formId,
  formTitle,
  schedule,
  waves,
  trend,
  capWarning,
  skipDays,
  linksCloseOnNext,
  canEdit,
}: {
  formId: string;
  formTitle: string;
  schedule: ScheduleSummary;
  waves: WaveItem[];
  trend: Trend;
  capWarning: string | null;
  skipDays: number | null;
  linksCloseOnNext: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [comparing, setComparing] = useState(false);
  const status = SCHEDULE_STATUS[schedule.status] ?? SCHEDULE_STATUS.ended!;
  const nextNo = waves.length + 1;
  const latest = waves.at(-1) ?? null;
  const tz = schedule.timeZone;
  const withValue = waves.filter((w) => w.trendValue !== null);
  const delta =
    withValue.length >= 2
      ? Math.round(withValue.at(-1)!.trendValue! - withValue.at(-2)!.trendValue!)
      : null;

  const act = (what: "pause" | "end", done: string) =>
    start(async () => {
      const r = await scheduleAction(formId, schedule.id, what);
      if (!r.ok) return void toast.error(r.message);
      toast.success(done);
      router.refresh();
    });

  const download = () => {
    const csv = wavesCsv(waves, tz, { kind: trend.kind, options: trend.options });
    const blob = new Blob([CSV_BOM + csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${schedule.name.replace(/[^\w -]+/g, "").trim() || "waves"} waves.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const trendTitle =
    trend.kind === "nps"
      ? "NPS by wave"
      : trend.kind === "average"
        ? "Average by wave"
        : trend.kind === "choice"
          ? "Answers by wave"
          : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold">{schedule.name}</h1>
          <StatusChip tone={status.tone} data-testid="schedule-status">
            {status.label}
          </StatusChip>
        </div>
        <p className="text-muted-foreground text-sm">{formTitle}</p>
      </div>

      {schedule.status === "paused" && schedule.pausedReason && (
        <p
          role="alert"
          className="rounded-sm border border-[var(--alert-warning-border)] bg-[var(--alert-warning-bg)] px-4 py-3 text-sm text-[var(--alert-warning-fg)]"
          data-testid="schedule-paused-reason"
        >
          {schedule.pausedReason}
        </p>
      )}
      {schedule.missedNote && (
        <p className="text-muted-foreground text-sm" data-testid="schedule-missed">
          {schedule.missedNote}
        </p>
      )}

      {/* On a phone the trend and the latest wave come first (recur-m1). */}
      <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
        <section className="border-border flex flex-col gap-3 rounded-md border p-4 max-lg:order-3">
          <dl className="flex flex-col gap-2.5 text-sm" data-testid="schedule-settings">
            {schedule.settings.map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted-foreground text-xs">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {canEdit && schedule.status !== "ended" && (
            <Button asChild variant="outline" size="sm" className="w-fit">
              <Link href={`/forms/${formId}/share/recurring/${schedule.id}?edit=1`}>
                <Pencil /> Edit schedule
              </Link>
            </Button>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-5">
          <section
            className="border-border flex flex-col gap-3 rounded-md border p-4"
            data-testid="schedule-next"
          >
            {schedule.status === "active" && schedule.upcoming.length > 0 ? (
              <p className="text-sm">
                <span className="font-semibold">
                  Next wave: {nextNo}, {dayLabel(schedule.upcoming[0]!, tz)},{" "}
                  {clockLabel(schedule.time)}.
                </span>
                {schedule.upcoming.length > 1 && (
                  <>
                    {" "}
                    Then{" "}
                    {schedule.upcoming
                      .slice(1)
                      .map((at) => dayLabel(at, tz, false))
                      .join(" and ")}
                    .
                  </>
                )}
              </p>
            ) : schedule.status === "paused" ? (
              <p className="text-sm">
                <span className="font-semibold">Paused.</span> No waves go out.
                {schedule.resumeAt
                  ? ` Resuming picks the next date: ${dayLabel(schedule.resumeAt, tz)}. A missed wave never goes late.`
                  : ""}
              </p>
            ) : (
              <p className="text-sm">
                <span className="font-semibold">This schedule has ended.</span> Past waves
                and their responses stay.
              </p>
            )}
            {capWarning && schedule.status === "active" && (
              <p
                className="rounded-sm border border-[var(--alert-warning-border)] bg-[var(--alert-warning-bg)] px-3 py-2 text-sm text-[var(--alert-warning-fg)]"
                data-testid="schedule-cap-warning"
              >
                {capWarning}
              </p>
            )}
            {canEdit && schedule.status !== "ended" && (
              <div className="flex flex-wrap items-center gap-2">
                {schedule.status === "active" ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      act("pause", "Paused. No more waves until you resume.")
                    }
                  >
                    <Pause /> Pause
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      start(async () => {
                        const r = await startScheduleAction(formId, schedule.id);
                        if (!r.ok) return void toast.error(r.message);
                        toast.success(
                          `Resumed. The next wave goes ${dayLabel(r.nextRunAt, tz)}.`,
                        );
                        router.refresh();
                      })
                    }
                  >
                    <Play /> Resume
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={async () => {
                    const ok = await confirmDialog({
                      title: "End this schedule?",
                      description:
                        "No more waves go out. Past waves and their responses stay.",
                      confirmLabel: "End now",
                      destructive: true,
                    });
                    if (ok) act("end", "Ended.");
                  }}
                >
                  <Square /> End now
                </Button>
                {schedule.status === "active" && latest?.open && (
                  <span className="text-muted-foreground text-xs">
                    Pausing stops future waves. Wave {latest.waveNo} carries on, reminders
                    too.
                  </span>
                )}
              </div>
            )}
          </section>

          {latest && (
            <section
              className="border-border flex flex-col gap-2 rounded-md border p-4 lg:hidden"
              data-testid="schedule-latest"
            >
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold">
                  Wave {latest.waveNo} · {shortDate(Date.parse(latest.at), tz)}
                </h2>
                <WaveChip open={latest.open} />
              </div>
              <dl className="grid grid-cols-3 gap-2 text-sm">
                {(
                  [
                    ["sent", latest.sent],
                    ["responses", latest.responses],
                    ["rate", `${responseRate(latest.responses, latest.sent)}%`],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label}>
                    <dd className="text-lg font-semibold">{value}</dd>
                    <dt className="text-muted-foreground text-xs">{label}</dt>
                  </div>
                ))}
              </dl>
              {latest.skipped > 0 && (
                <p className="text-muted-foreground text-xs">
                  {latest.skipped} skipped
                  {skipDays
                    ? `: answered in the last ${skipDays} days, unsubscribed or bounced`
                    : ""}
                  .
                  {latest.open &&
                    linksCloseOnNext &&
                    ` Links close when wave ${nextNo} starts.`}
                </p>
              )}
            </section>
          )}

          {trendTitle && (
            <section
              className="border-border flex flex-col gap-3 rounded-md border p-4 max-lg:-order-1"
              data-testid="schedule-trend"
            >
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold">{trendTitle}</h2>
                {trend.kind !== "choice" && withValue.length > 0 && (
                  <span className="text-2xl font-bold" data-testid="trend-latest">
                    {formatValue(withValue.at(-1)!.trendValue!, trend.kind)}
                  </span>
                )}
                {delta !== null && trend.kind !== "choice" && (
                  <span
                    className={
                      delta >= 0 ? "text-success text-sm" : "text-destructive text-sm"
                    }
                  >
                    {delta >= 0 ? "+" : ""}
                    {formatValue(delta, trend.kind)} since wave {withValue.at(-2)!.waveNo}
                  </span>
                )}
                <div className="ml-auto flex gap-2">
                  {waves.length >= 2 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setComparing((c) => !c)}
                      aria-pressed={comparing}
                    >
                      <Columns2 /> Compare waves
                    </Button>
                  )}
                  {waves.length > 0 && (
                    <Button variant="outline" size="sm" onClick={download}>
                      <Download /> Export CSV
                    </Button>
                  )}
                </div>
              </div>
              {trend.missing && (
                <p className="text-muted-foreground text-sm">
                  The trend question was deleted from the form, so the trend stopped. Edit
                  the schedule to pick another.
                </p>
              )}
              {trend.label && (
                <p className="text-muted-foreground text-xs">{trend.label}</p>
              )}
              {waves.length ? (
                <TrendChart waves={waves} trend={trend} timeZone={tz} />
              ) : (
                <p className="text-muted-foreground text-sm">
                  The trend shows here after the first wave.
                </p>
              )}
              <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
                <span className="flex items-center gap-1.5">
                  <svg width="10" height="10" aria-hidden>
                    <circle cx="5" cy="5" r="4" fill="currentColor" />
                  </svg>
                  Closed wave
                </span>
                <span className="flex items-center gap-1.5">
                  <svg width="10" height="10" aria-hidden>
                    <circle
                      cx="5"
                      cy="5"
                      r="3.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                    />
                  </svg>
                  In progress, still changing, or fewer than {FEW_ANSWERS} answers
                </span>
                {trend.kind === "nps" && (
                  <span>NPS = % promoters (9 to 10) minus % detractors (0 to 6)</span>
                )}
              </div>
            </section>
          )}

          {comparing && waves.length >= 2 && (
            <CompareWaves formId={formId} waves={waves} trend={trend} timeZone={tz} />
          )}

          <section className="border-border overflow-x-auto rounded-md border">
            <table className="w-full text-sm" data-testid="waves-table">
              <thead className="text-muted-foreground text-left text-xs">
                <tr className="border-border border-b">
                  <th className="px-3 py-2 font-medium">Wave</th>
                  <th className="px-3 py-2 text-right font-medium">Sent</th>
                  <th className="px-3 py-2 text-right font-medium max-sm:hidden">
                    Skipped
                  </th>
                  <th className="px-3 py-2 text-right font-medium">Responses</th>
                  <th className="px-3 py-2 text-right font-medium">Rate</th>
                  {trend.kind && trend.kind !== "choice" && (
                    <th className="px-3 py-2 text-right font-medium">
                      {trend.kind === "nps" ? "NPS" : "Average"}
                    </th>
                  )}
                  <th className="px-3 py-2 font-medium max-sm:hidden">
                    <span className="sr-only">Status</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...waves].reverse().map((w) => (
                  <tr key={w.id} className="border-border border-b last:border-0">
                    <td className="px-3 py-2 whitespace-nowrap">
                      <Link
                        href={`/forms/${formId}/share/email/${w.id}`}
                        className="font-medium hover:underline"
                      >
                        {w.waveNo} · {shortDate(Date.parse(w.at), tz)}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{w.sent}</td>
                    <td className="px-3 py-2 text-right tabular-nums max-sm:hidden">
                      {w.skipped}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      <Link
                        href={`/forms/${formId}/responses?wave=${w.id}`}
                        className="hover:underline"
                      >
                        {w.responses}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {responseRate(w.responses, w.sent)}%
                    </td>
                    {trend.kind && trend.kind !== "choice" && (
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">
                        {w.trendValue === null
                          ? "No data"
                          : formatValue(w.trendValue, trend.kind)}
                      </td>
                    )}
                    <td className="px-3 py-2 max-sm:hidden">
                      <WaveChip open={w.open} />
                    </td>
                  </tr>
                ))}
                {!waves.length && (
                  <tr>
                    <td
                      colSpan={7}
                      className="text-muted-foreground px-3 py-6 text-center"
                    >
                      No waves yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        </div>
      </div>
    </div>
  );
}

function WaveChip({ open }: { open: boolean }) {
  return (
    <StatusChip tone={open ? "progress" : "default"} size="sm">
      {open ? "In progress" : "Closed"}
    </StatusChip>
  );
}

function formatValue(v: number, kind: TrendKind | null): string {
  return kind === "average"
    ? (Math.round(v * 100) / 100).toFixed(1)
    : String(Math.round(v));
}

/** Each option's share of a wave's answers, in percent. */
function shares(w: WaveItem, options: { id: string }[]): (number | null)[] {
  const total = Object.values(w.breakdown ?? {}).reduce((a, b) => a + b, 0);
  return options.map((o) =>
    total ? Math.round((100 * (w.breakdown?.[o.id] ?? 0)) / total) : null,
  );
}

const SERIES = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

/** The trend as a line: hollow points for an open wave or few answers. */
function TrendChart({
  waves,
  trend,
  timeZone,
}: {
  waves: WaveItem[];
  trend: Trend;
  timeZone: string;
}) {
  const W = 520;
  const H = 230;
  const pad = { l: 40, r: 16, t: 14, b: 30 };
  const series: { label: string; color: string; values: (number | null)[] }[] =
    trend.kind === "choice"
      ? trend.options.slice(0, SERIES.length).map((o, i) => ({
          label: o.label,
          color: SERIES[i]!,
          values: waves.map((w) => shares(w, trend.options)[i] ?? null),
        }))
      : [
          {
            label: trend.kind === "nps" ? "NPS" : "Average",
            color: SERIES[0]!,
            values: waves.map((w) => w.trendValue),
          },
        ];
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  const [lo, hi] =
    trend.kind === "nps"
      ? [Math.floor(Math.min(0, ...all) / 25) * 25, 100]
      : trend.kind === "choice"
        ? [0, 100]
        : [0, Math.max(5, Math.ceil(Math.max(0, ...all)))];
  const x = (i: number) =>
    pad.l +
    (waves.length === 1
      ? (W - pad.l - pad.r) / 2
      : (i * (W - pad.l - pad.r)) / (waves.length - 1));
  const y = (v: number) => pad.t + ((hi - v) / (hi - lo || 1)) * (H - pad.t - pad.b);
  // Round steps: 25 for NPS and shares, whole numbers for an average.
  const step = trend.kind === "average" ? Math.max(1, Math.ceil(hi / 5)) : 25;
  const ticks = Array.from(
    { length: Math.floor((hi - lo) / step) + 1 },
    (_, i) => lo + i * step,
  );
  return (
    <div className="flex flex-col gap-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label={`${series.map((s) => s.label).join(", ")} by wave`}
        data-testid="trend-chart"
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={pad.l}
              x2={W - pad.r}
              y1={y(t)}
              y2={y(t)}
              stroke="var(--border)"
              strokeWidth="1"
            />
            <text
              x={pad.l - 6}
              y={y(t) + 4}
              textAnchor="end"
              fontSize="13"
              fill="var(--muted-foreground)"
            >
              {Math.round(t * 10) / 10}
            </text>
          </g>
        ))}
        {waves.map((w, i) => (
          <text
            key={w.id}
            x={x(i)}
            y={H - 10}
            textAnchor="middle"
            fontSize="13"
            fill="var(--muted-foreground)"
          >
            {w.waveNo}
          </text>
        ))}
        {series.map((s) => {
          const pts = s.values
            .map((v, i) => (v === null ? null : ([x(i), y(v)] as const)))
            .filter((p): p is readonly [number, number] => p !== null);
          return (
            <g key={s.label}>
              <polyline
                points={pts.map((p) => p.join(",")).join(" ")}
                fill="none"
                stroke={s.color}
                strokeWidth="2"
                strokeLinejoin="round"
              />
              {s.values.map((v, i) => {
                if (v === null) return null;
                const w = waves[i]!;
                const few = w.trendN < FEW_ANSWERS;
                const hollow = few || w.open;
                return (
                  <circle
                    key={w.id}
                    cx={x(i)}
                    cy={y(v)}
                    r={hollow ? 4 : 4.5}
                    fill={hollow ? "var(--background)" : s.color}
                    stroke={s.color}
                    strokeWidth="2"
                    data-hollow={hollow ? "true" : "false"}
                  >
                    <title>
                      {`Wave ${w.waveNo} (${shortDate(Date.parse(w.at), timeZone)}): ${s.label} ${formatValue(v, trend.kind)}${few ? ". Few answers" : ""}${w.open ? ". In progress" : ""}`}
                    </title>
                  </circle>
                );
              })}
            </g>
          );
        })}
      </svg>
      {series.length > 1 && (
        <div className="flex flex-wrap gap-3 text-xs">
          {series.map((s) => (
            <span key={s.label} className="flex items-center gap-1.5">
              <span
                className="inline-block size-2.5 rounded-full"
                style={{ background: s.color }}
              />
              {s.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Two waves side by side. */
function CompareWaves({
  formId,
  waves,
  trend,
  timeZone,
}: {
  formId: string;
  waves: WaveItem[];
  trend: Trend;
  timeZone: string;
}) {
  const [a, setA] = useState(waves.at(-2)!.id);
  const [b, setB] = useState(waves.at(-1)!.id);
  const pick = (id: string) => waves.find((w) => w.id === id)!;
  const rows = (w: WaveItem): [string, string][] => [
    ["Sent", String(w.sent)],
    ["Skipped", String(w.skipped)],
    ["Responses", String(w.responses)],
    ["Rate", `${responseRate(w.responses, w.sent)}%`],
    ...(trend.kind === "nps"
      ? ([
          ["Promoters", String(w.promoters)],
          ["Passives", String(w.passives)],
          ["Detractors", String(w.detractors)],
          ["NPS", w.trendValue === null ? "No data" : formatValue(w.trendValue, "nps")],
        ] as [string, string][])
      : trend.kind === "average"
        ? ([
            [
              "Average",
              w.trendValue === null ? "No data" : formatValue(w.trendValue, "average"),
            ],
          ] as [string, string][])
        : trend.kind === "choice"
          ? trend.options.map((o, i): [string, string] => {
              const v = shares(w, trend.options)[i];
              return [o.label, v === null ? "No data" : `${v}%`];
            })
          : []),
  ];
  return (
    <section
      className="border-border grid gap-4 rounded-md border p-4 sm:grid-cols-2"
      data-testid="compare-waves"
    >
      {[
        [a, setA],
        [b, setB],
      ].map(([id, set], col) => {
        const w = pick(id as string);
        return (
          <div key={col} className="flex flex-col gap-2">
            <select
              className={selectClass}
              value={id as string}
              aria-label={col === 0 ? "First wave" : "Second wave"}
              onChange={(e) => (set as (v: string) => void)(e.target.value)}
            >
              {waves.map((x) => (
                <option key={x.id} value={x.id}>
                  Wave {x.waveNo} · {shortDate(Date.parse(x.at), timeZone)}
                </option>
              ))}
            </select>
            <dl className="flex flex-col gap-1 text-sm">
              {rows(w).map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-medium tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <Link
              href={`/forms/${formId}/responses?tab=summary&wave=${w.id}`}
              className="text-sm underline"
            >
              Wave {w.waveNo} in Responses
            </Link>
          </div>
        );
      })}
    </section>
  );
}
