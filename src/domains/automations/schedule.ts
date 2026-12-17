import type { Schedule } from "./definition";

/**
 * When a scheduled automation runs next (P3 spec 27): daily, weekly or
 * monthly at a time in the workspace's time zone. Pure.
 */

/** The wall-clock parts of an instant in a time zone. */
function partsIn(at: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(fmt.formatToParts(at).map((x) => [x.type, x.value]));
  const weekday =
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(p.weekday) + 1;
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour),
    minute: Number(p.minute),
    weekday,
  };
}

/** The instant a wall-clock time in a zone falls on (DST: the first match). */
export function zonedTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  // Two corrections settle every offset, including a DST change between.
  let t = guess;
  for (let i = 0; i < 2; i++) {
    const p = partsIn(new Date(t), timeZone);
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    t += guess - shown;
  }
  return new Date(t);
}

export function safeZone(timeZone: string | null | undefined): string {
  try {
    if (timeZone) {
      new Intl.DateTimeFormat("en-GB", { timeZone }).format(0);
      return timeZone;
    }
  } catch {
    // An unknown zone falls back.
  }
  return "Asia/Kolkata";
}

/** The first run strictly after `after`. */
export function nextScheduleTime(
  schedule: Schedule,
  timeZone: string,
  after: Date,
): Date {
  const zone = safeZone(timeZone);
  const [hour, minute] = schedule.time.split(":").map(Number);
  const now = partsIn(after, zone);
  // Walk day by day from today (in the zone) to the first matching day
  // whose time is still ahead: at most 62 days for monthly.
  const start = Date.UTC(now.year, now.month - 1, now.day);
  for (let i = 0; i < 62; i++) {
    const d = new Date(start + i * 86_400_000);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    const weekday = ((d.getUTCDay() + 6) % 7) + 1;
    const matches =
      schedule.every === "day" ||
      (schedule.every === "week" && weekday === schedule.weekday) ||
      (schedule.every === "month" && day === schedule.monthday);
    if (!matches) continue;
    const at = zonedTime(y, m, day, hour, minute, zone);
    if (at.getTime() > after.getTime()) return at;
  }
  // Unreachable for valid schedules; a day later is a safe fallback.
  return new Date(after.getTime() + 86_400_000);
}

/**
 * When a "Wait until a date answer" step ends: the answer's day at `at`
 * (in the zone), moved by the offset. Null when the answer isn't a date.
 */
export function dateWaitUntil(
  answer: unknown,
  offsetMinutes: number,
  at: string,
  timeZone: string,
): Date | null {
  if (typeof answer !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(answer);
  if (!m) return null;
  const [hour, minute] = m[4] ? [Number(m[4]), Number(m[5])] : at.split(":").map(Number);
  const base = zonedTime(
    Number(m[1]),
    Number(m[2]),
    Number(m[3]),
    hour,
    minute,
    safeZone(timeZone),
  );
  if (Number.isNaN(base.getTime())) return null;
  return new Date(base.getTime() + offsetMinutes * 60_000);
}

/** "5 minutes", "2 hours", "3 days": a wait's length in words. */
export function minutesLabel(minutes: number): string {
  const abs = Math.abs(minutes);
  if (abs % 1440 === 0) return plural(abs / 1440, "day");
  if (abs % 60 === 0) return plural(abs / 60, "hour");
  return plural(abs, "minute");
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}
