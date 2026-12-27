import { z } from "zod";
import { readableTitle } from "@/domains/logic/recall-pattern";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { toCsv } from "@/domains/exports/csv";
import { addDays, clockLabel, localParts, SendEmail, zonedInstant } from "./model";

/**
 * Recurring surveys (P3 spec 42): when waves go, in the schedule's time
 * zone, and how waves and the trend read. Pure, so the setup screen's
 * "Waves go out on …" and the scheduler always agree.
 */

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;
const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;
export const NTH_LABELS: Record<string, string> = {
  "1": "first",
  "2": "second",
  "3": "third",
  "4": "fourth",
  "-1": "last",
};

export const ScheduleRule = z
  .object({
    every: z.enum(["week", "month", "quarter"]),
    /** 0 Sunday … 6 Saturday. */
    weekday: z.number().int().min(0).max(6).optional(),
    /** A day of the month, 1 to 28 (no 29th to 31st). */
    day: z.number().int().min(1).max(28).optional(),
    /** The nth weekday of the month; -1 is the last. */
    nth: z
      .number()
      .int()
      .refine((n) => [1, 2, 3, 4, -1].includes(n))
      .optional(),
    /** Minutes after local midnight, in 15-minute steps. */
    time: z
      .number()
      .int()
      .min(0)
      .max(1425)
      .refine((t) => t % 15 === 0),
  })
  .refine(
    (r) =>
      r.every === "week"
        ? r.weekday !== undefined
        : r.day !== undefined || (r.nth !== undefined && r.weekday !== undefined),
    "Pick which day.",
  );
export type ScheduleRule = z.infer<typeof ScheduleRule>;

export const DEFAULT_RULE: ScheduleRule = {
  every: "month",
  nth: 1,
  weekday: 2,
  time: 600,
};

export const MIN_START_AHEAD_MS = 10 * 60_000;

const ymd = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
}

function daysIn(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** The month's matching date, by day or nth weekday. */
function dateInMonth(rule: ScheduleRule, y: number, m: number): string {
  if (rule.day !== undefined) return ymd(y, m, rule.day);
  const weekday = rule.weekday ?? 1;
  if (rule.nth === -1) {
    const last = daysIn(y, m);
    const back = (weekdayOf(ymd(y, m, last)) - weekday + 7) % 7;
    return ymd(y, m, last - back);
  }
  const first = (weekday - weekdayOf(ymd(y, m, 1)) + 7) % 7;
  return ymd(y, m, 1 + first + ((rule.nth ?? 1) - 1) * 7);
}

/** The first wave strictly after `after`, on or after `startsOn` (a
 * local date). Daylight saving keeps 10:00 AM at 10:00 AM. */
export function nextRun(
  rule: ScheduleRule,
  timeZone: string,
  after: number,
  startsOn?: string | null,
): number {
  let from = localParts(after, timeZone).date;
  if (startsOn && startsOn > from) from = startsOn;
  if (rule.every === "week") {
    for (let i = 0; i < 15; i++) {
      const date = addDays(from, i);
      if (weekdayOf(date) !== rule.weekday) continue;
      const at = zonedInstant(date, rule.time, timeZone);
      if (at > after) return at;
    }
  } else {
    const [y0, m0] = from.split("-").map(Number);
    for (let i = 0; i < 28; i++) {
      const total = y0! * 12 + (m0! - 1) + i;
      const y = Math.floor(total / 12);
      const m = (total % 12) + 1;
      // Quarterly: the first month of each quarter.
      if (rule.every === "quarter" && (m - 1) % 3 !== 0) continue;
      const date = dateInMonth(rule, y, m);
      if (date < from) continue;
      const at = zonedInstant(date, rule.time, timeZone);
      if (at > after) return at;
    }
  }
  throw new Error("No next run for this rule.");
}

export type Ends =
  { kind: "never" } | { kind: "on"; date: string } | { kind: "after"; waves: number };

/** Whether a wave due at `at` (the `waveNo`th) still goes. */
export function withinEnd(
  at: number,
  waveNo: number,
  ends: { endsOn: string | null; maxWaves: number | null },
  timeZone: string,
): boolean {
  if (ends.maxWaves !== null && waveNo > ends.maxWaves) return false;
  if (ends.endsOn && localParts(at, timeZone).date > ends.endsOn) return false;
  return true;
}

/** The next `count` waves after `after`, within the end. */
export function upcomingRuns(
  rule: ScheduleRule,
  timeZone: string,
  after: number,
  count: number,
  options: {
    startsOn?: string | null;
    endsOn?: string | null;
    maxWaves?: number | null;
    wavesSent?: number;
  } = {},
): number[] {
  const out: number[] = [];
  let at = after;
  for (let i = 0; i < count; i++) {
    at = nextRun(rule, timeZone, at, options.startsOn);
    const waveNo = (options.wavesSent ?? 0) + i + 1;
    if (
      !withinEnd(
        at,
        waveNo,
        { endsOn: options.endsOn ?? null, maxWaves: options.maxWaves ?? null },
        timeZone,
      )
    )
      break;
    out.push(at);
  }
  return out;
}

function parts(at: number, timeZone: string) {
  const { date } = localParts(at, timeZone);
  const [y, m, d] = date.split("-").map(Number);
  return { y: y!, m: m!, d: d!, weekday: weekdayOf(date) };
}

/** "Tue 5 Jan 2027". */
export function dayLabel(at: number, timeZone: string, withYear = true): string {
  const p = parts(at, timeZone);
  return `${SHORT_DAYS[p.weekday]} ${p.d} ${MONTHS[p.m - 1]}${withYear ? ` ${p.y}` : ""}`;
}

/** "1 Dec": a wave's date in the table. */
export function shortDate(at: number, timeZone: string): string {
  const p = parts(at, timeZone);
  return `${p.d} ${MONTHS[p.m - 1]}`;
}

/** "Waves go out on Tue 5 Jan, Tue 2 Feb and Tue 2 Mar 2027 at 10:00 AM." */
export function describeRuns(runs: number[], timeZone: string, time: number): string {
  if (!runs.length) return "No more waves: the schedule has ended.";
  const lastYear = parts(runs.at(-1)!, timeZone).y;
  const labels = runs.map((at, i) =>
    dayLabel(at, timeZone, i === runs.length - 1 || parts(at, timeZone).y !== lastYear),
  );
  const list =
    labels.length === 1
      ? labels[0]
      : `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
  return `${runs.length === 1 ? "The wave goes" : "Waves go"} out on ${list} at ${clockLabel(time)}.`;
}

/** "Monthly, first Tuesday" / "Weekly on Tuesday" / "Quarterly, day 15". */
export function describeRule(rule: ScheduleRule): string {
  if (rule.every === "week") return `Weekly on ${WEEKDAYS[rule.weekday ?? 1]}`;
  const which =
    rule.day !== undefined
      ? `day ${rule.day}`
      : `${NTH_LABELS[String(rule.nth ?? 1)]} ${WEEKDAYS[rule.weekday ?? 1]}`;
  return `${rule.every === "month" ? "Monthly" : "Quarterly"}, ${which}`;
}

// ---- Settings ---------------------------------------------------------------

export const ScheduleSettings = z.object({
  name: z.string().trim().min(1, "Give it a name.").max(80),
  listId: z.string().uuid().nullable(),
  rule: ScheduleRule,
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a start date."),
  ends: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("never") }),
    z.object({ kind: z.literal("on"), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
    z.object({ kind: z.literal("after"), waves: z.number().int().min(2).max(52) }),
  ]),
  /** Null: nobody is skipped for answering recently. */
  skipRecentDays: z.number().int().min(7).max(365).nullable(),
  /** Null: links close when the next wave starts. */
  linkDays: z.union([z.literal(7), z.literal(14), z.literal(30)]).nullable(),
  trendQuestionId: z.string().max(100).nullable(),
  email: SendEmail,
});
export type ScheduleSettings = z.infer<typeof ScheduleSettings>;

// ---- Trend -----------------------------------------------------------------

export type TrendKind = "nps" | "average" | "choice";

export function trendKindOf(q: QuestionV1): TrendKind | null {
  if (q.type === "opinion_scale")
    return q.settings.min === 0 && q.settings.max === 10 ? "nps" : "average";
  if (q.type === "rating") return "average";
  if (q.type === "single_select") return "choice";
  return null;
}

/** Questions a trend can follow: any opinion scale, rating or single
 * choice, in form order. */
export function trendQuestions(schema: FormSchemaV1) {
  return [...schema.questions]
    .sort((a, b) => a.order - b.order)
    .filter((q) => trendKindOf(q) !== null)
    .map((q) => ({
      id: q.id,
      label: readableTitle(q.label, schema.questions, "Untitled question"),
      kind: trendKindOf(q)!,
    }));
}

/** The default: the first 0 to 10 scale. */
export function defaultTrendQuestion(schema: FormSchemaV1): string | null {
  return trendQuestions(schema).find((q) => q.kind === "nps")?.id ?? null;
}

export const FEW_ANSWERS = 30;

/** When a wave can't go out before the next is due at the daily cap. */
export function capWarning(input: {
  waveNo: number;
  reach: number;
  cap: number | null;
  daysApart: number;
}): string | null {
  if (!input.cap || input.reach <= input.cap) return null;
  const days = Math.ceil(input.reach / input.cap);
  if (days <= input.daysApart) return null;
  return `Wave ${input.waveNo} needs ${days} days to send at your daily limit, but waves are ${input.daysApart} days apart. Some people may get two in a row.`;
}

// ---- Waves -------------------------------------------------------------------

export type WaveItem = {
  id: string;
  waveNo: number;
  /** When it was due. */
  at: string;
  status: string;
  /** Links still live: its numbers are still changing. */
  open: boolean;
  sent: number;
  skipped: number;
  responses: number;
  promoters: number;
  passives: number;
  detractors: number;
  trendValue: number | null;
  trendN: number;
  breakdown: Record<string, number> | null;
};

/** The schedule's waves as a CSV: one row per wave. */
export function wavesCsv(
  waves: WaveItem[],
  timeZone: string,
  trend: { kind: TrendKind | null; options?: { id: string; label: string }[] },
): string {
  const optionCols = trend.kind === "choice" ? (trend.options ?? []) : [];
  const head = [
    "Wave",
    "Date",
    "Sent",
    "Skipped",
    "Responses",
    "Rate (%)",
    ...(trend.kind === "nps" ? ["Promoters", "Passives", "Detractors", "NPS"] : []),
    ...(trend.kind === "average" ? ["Average"] : []),
    ...optionCols.map((o) => `${o.label} (%)`),
    "Status",
  ];
  const rows = waves.map((w) => {
    const total = Object.values(w.breakdown ?? {}).reduce((a, b) => a + b, 0);
    return [
      w.waveNo,
      localParts(Date.parse(w.at), timeZone).date,
      w.sent,
      w.skipped,
      w.responses,
      w.sent ? Math.round((100 * w.responses) / w.sent) : 0,
      ...(trend.kind === "nps"
        ? [w.promoters, w.passives, w.detractors, w.trendValue ?? ""]
        : []),
      ...(trend.kind === "average" ? [w.trendValue ?? ""] : []),
      ...optionCols.map((o) =>
        total ? Math.round((100 * (w.breakdown?.[o.id] ?? 0)) / total) : "",
      ),
      w.open ? "In progress" : "Closed",
    ];
  });
  return toCsv(
    head,
    rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]]))),
  );
}
