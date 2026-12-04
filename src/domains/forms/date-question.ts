/**
 * The date question (question types §6): the creator picks the order of
 * the day, month and year boxes, the separator, the earliest and latest
 * date (fixed, or relative to the day someone answers) and the weekdays
 * people can pick. Answers are always ISO `YYYY-MM-DD`, whatever is
 * shown. Pure functions, shared by the runtime, the builder and the
 * server-side answer check.
 */

export type DateFormat = "DMY" | "MDY" | "YMD";
export type DateSeparator = "/" | "." | "-";
export type DatePart = "d" | "m" | "y";

export type DateRules = {
  minDate?: string;
  maxDate?: string;
  minRelative?: "today" | "next_week";
  maxInDays?: number;
  allowedDays?: number[];
  weekStart?: "mon" | "sun";
  format?: DateFormat;
};

export const DATE_FORMATS: { value: DateFormat; label: string }[] = [
  { value: "DMY", label: "DD MM YYYY" },
  { value: "MDY", label: "MM DD YYYY" },
  { value: "YMD", label: "YYYY MM DD" },
];

export const PART_ORDER: Record<DateFormat, DatePart[]> = {
  DMY: ["d", "m", "y"],
  MDY: ["m", "d", "y"],
  YMD: ["y", "m", "d"],
};

/** Sunday first, as `Date#getUTCDay` counts. */
export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

// Regions that write the month first, or the year first. Everywhere else
// writes the day first.
const MONTH_FIRST = new Set(["US", "PH", "FM", "MH", "PW", "AS", "GU", "MP", "PR", "VI"]);
const YEAR_FIRST = new Set(["CN", "JP", "KR", "KP", "TW", "HU", "MN", "LT", "IR"]);

/** The order people in a locale's region write dates in. */
export function formatForLocale(locale: string | undefined): DateFormat {
  let region: string | undefined;
  try {
    region = locale ? new Intl.Locale(locale).maximize().region : undefined;
  } catch {
    region = undefined;
  }
  if (region && MONTH_FIRST.has(region)) return "MDY";
  if (region && YEAR_FIRST.has(region)) return "YMD";
  return "DMY";
}

export function isRealDate(iso: string): boolean {
  const m = ISO.exec(iso);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return (
    d.getUTCFullYear() === +m[1] &&
    d.getUTCMonth() === +m[2] - 1 &&
    d.getUTCDate() === +m[3]
  );
}

export function toIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function utc(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

export function addDays(iso: string, days: number): string {
  const d = utc(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toIso(d);
}

export function addMonths(iso: string, months: number): string {
  const d = utc(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  ).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return toIso(d);
}

/** 0 = Sunday. */
export function weekdayOf(iso: string): number {
  return utc(iso).getUTCDay();
}

/** Today on this device's calendar. */
export function todayIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function firstWeekday(weekStart: DateRules["weekStart"]): number {
  return weekStart === "sun" ? 0 : 1;
}

/** The first day of the week after the one `today` is in. */
export function startOfNextWeek(
  today: string,
  weekStart: DateRules["weekStart"],
): string {
  const back = (weekdayOf(today) - firstWeekday(weekStart) + 7) % 7;
  return addDays(today, 7 - back);
}

/**
 * The earliest and latest date someone can pick, on `today`. The server
 * passes `leewayDays: 1`: its "today" (UTC) can be a day either side of
 * the respondent's.
 */
export function dateBounds(
  rules: DateRules,
  today: string,
  leewayDays = 0,
): { min?: string; max?: string } {
  // Only limits counted from today move with the leeway; a set date is
  // the same day everywhere.
  let min = rules.minDate || undefined;
  if (rules.minRelative === "today") min = addDays(today, -leewayDays);
  if (rules.minRelative === "next_week")
    min = addDays(startOfNextWeek(today, rules.weekStart), -leewayDays);
  let max = rules.maxDate || undefined;
  if (rules.maxInDays) max = addDays(today, rules.maxInDays + leewayDays);
  return { min, max };
}

export function dayAllowed(iso: string, rules: DateRules): boolean {
  const days = rules.allowedDays;
  return !days || days.length === 0 || days.includes(weekdayOf(iso));
}

/** Whether a day can be picked at all, on `today`. */
export function isPickable(iso: string, rules: DateRules, today: string): boolean {
  const { min, max } = dateBounds(rules, today);
  if (min && iso < min) return false;
  if (max && iso > max) return false;
  return dayAllowed(iso, rules);
}

function intlLocale(format: DateFormat | undefined): string {
  return format === "MDY" ? "en-US" : "en-GB";
}

/** "Monday, 14 December 2026" (or "Monday, December 14, 2026"). */
export function readBack(iso: string, format?: DateFormat): string {
  return new Intl.DateTimeFormat(intlLocale(format), {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(utc(iso));
}

/** "8 Dec 2026" (or "Dec 8, 2026"). */
export function shortDate(iso: string, format?: DateFormat): string {
  return new Intl.DateTimeFormat(intlLocale(format), {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(utc(iso));
}

/** "December 2026". */
export function monthTitle(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(utc(iso));
}

/** "Weekends aren't available", "Sundays aren't available". */
export function dayRefusal(iso: string, rules: DateRules): string {
  const blocked = [0, 1, 2, 3, 4, 5, 6].filter((d) => !rules.allowedDays?.includes(d));
  const day = weekdayOf(iso);
  if ((day === 0 || day === 6) && blocked.includes(0) && blocked.includes(6))
    return "Weekends aren't available.";
  return `${WEEKDAYS[day]}s aren't available.`;
}

/** The answer's problem, or null. `value` is what the boxes hold. */
export function dateProblem(
  value: string,
  rules: DateRules,
  today: string,
  leewayDays = 0,
): string | null {
  if (!ISO.test(value)) return "Enter the day, month and year.";
  if (!isRealDate(value)) return "That date doesn't exist.";
  const { min, max } = dateBounds(rules, today, leewayDays);
  const shown = dateBounds(rules, today);
  if (min && value < min)
    return `Pick a date on or after ${shortDate(shown.min ?? min, rules.format)}.`;
  if (max && value > max)
    return `Pick a date on or before ${shortDate(shown.max ?? max, rules.format)}.`;
  if (!dayAllowed(value, rules)) return dayRefusal(value, rules);
  return null;
}

/**
 * A whole date pasted into one box, read in the form's order:
 * "14/03/2027", "2027-03-14", "03.14.2027".
 */
export function parsePastedDate(
  text: string,
  format: DateFormat,
): { d: string; m: string; y: string } | null {
  const t = text.trim();
  const ymd = /^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})$/.exec(t);
  if (ymd) return { y: ymd[1], m: ymd[2].padStart(2, "0"), d: ymd[3].padStart(2, "0") };
  const other = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})$/.exec(t);
  if (!other) return null;
  const [a, b] = [other[1].padStart(2, "0"), other[2].padStart(2, "0")];
  return format === "MDY" ? { m: a, d: b, y: other[3] } : { d: a, m: b, y: other[3] };
}

/** The weeks shown for a month, each day ISO; `null` pads the edges. */
export function monthGrid(
  monthIso: string,
  weekStart: DateRules["weekStart"],
): (string | null)[][] {
  const first = `${monthIso.slice(0, 7)}-01`;
  const lead = (weekdayOf(first) - firstWeekday(weekStart) + 7) % 7;
  const days = new Date(Date.UTC(+first.slice(0, 4), +first.slice(5, 7), 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let i = 0; i < days; i++) cells.push(addDays(first, i));
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}
