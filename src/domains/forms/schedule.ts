/**
 * Open on a set date (P1 pack, spec 5): the opening time is stored in
 * UTC, picked by wall clock in a time zone the owner chooses
 * (`schedule_tz`, used for display only). Pure helpers, shared by the
 * builder, the "not open yet" screen and the server.
 */

export const DEFAULT_NOT_OPEN_TITLE = "This form opens soon";
export const OPENS_AT_TOKEN = "{opens_at}";
export const DEFAULT_NOT_OPEN_MESSAGE = `It opens on ${OPENS_AT_TOKEN}. Come back then.`;
export const MAX_TIME_ZONE = 64;

/** An IANA zone the runtime knows, such as "Asia/Kolkata". */
export function isTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz || tz.length > MAX_TIME_ZONE) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The wall-clock parts of an instant in a zone. */
function partsIn(date: Date, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour") % 24,
    minute: get("minute"),
    second: get("second"),
  };
}

/** The zone's offset from UTC at an instant, in minutes. */
export function zoneOffsetMinutes(date: Date, tz: string): number {
  const p = partsIn(date, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60_000);
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{2}):(\d{2})$/;

/**
 * A wall-clock date and time in a zone, as a UTC instant, using the
 * zone's own rules (daylight saving included). A time skipped by a
 * clock change moves forward, as clocks do. Null when unreadable.
 */
export function zonedToUtc(date: string, time: string, tz: string): Date | null {
  const d = DATE_RE.exec(date);
  const t = TIME_RE.exec(time);
  if (!d || !t || !isTimeZone(tz)) return null;
  const [year, month, day] = [Number(d[1]), Number(d[2]), Number(d[3])];
  const [hour, minute] = [Number(t[1]), Number(t[2])];
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
    return null;
  }
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  // Guess with the offset at that wall time, then correct once: two
  // passes settle every zone, daylight-saving changes included.
  let guess = wall - zoneOffsetMinutes(new Date(wall), tz) * 60_000;
  guess = wall - zoneOffsetMinutes(new Date(guess), tz) * 60_000;
  const result = new Date(guess);
  return Number.isNaN(result.getTime()) ? null : result;
}

/** An instant as the date and time inputs show it in a zone. */
export function utcToZoned(iso: string, tz: string): { date: string; time: string } {
  const p = partsIn(new Date(iso), tz);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${p.year}-${pad(p.month)}-${pad(p.day)}`,
    time: `${pad(p.hour)}:${pad(p.minute)}`,
  };
}

/** "IST", "GMT+5:30" or "EST": the zone's short name at an instant. */
export function zoneShortName(date: Date, tz: string, locale = "en-IN"): string {
  try {
    const name = new Intl.DateTimeFormat(locale, { timeZone: tz, timeZoneName: "short" })
      .formatToParts(date)
      .find((p) => p.type === "timeZoneName")?.value;
    return name ?? tz;
  } catch {
    return tz;
  }
}

/** "UTC+5:30": for the picker, beside the zone's name. */
export function zoneOffsetLabel(date: Date, tz: string): string {
  const minutes = zoneOffsetMinutes(date, tz);
  const sign = minutes < 0 ? "−" : "+";
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${sign}${h}${m ? `:${String(m).padStart(2, "0")}` : ""}`;
}

/** "Monday 12 January 2027, 10:00 AM IST": the builder's sentence. */
export function describeInZone(
  iso: string,
  tz: string,
  { locale = "en-IN", weekday = "long" as "long" | "short", year = true } = {},
): string {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat(locale, {
    timeZone: tz,
    weekday,
    day: "numeric",
    month: weekday === "long" ? "long" : "short",
    ...(year ? { year: "numeric" as const } : {}),
  })
    .format(date)
    .replace(/,/g, "");
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
  return `${day}, ${time} ${zoneShortName(date, tz, locale)}`;
}

/**
 * The opening time for a visitor: in their own zone, with the owner's
 * in brackets when the two differ ("Sun 11 Jan, 11:30 PM your time
 * (Mon 12 Jan, 10:00 AM IST)"). INR workspaces use Indian English.
 */
export function opensAtForVisitor(
  iso: string,
  ownerTz: string,
  visitorTz: string | null,
  locale = "en-IN",
): string {
  const owner = describeInZone(iso, ownerTz, { locale, weekday: "short", year: false });
  if (!visitorTz || !isTimeZone(visitorTz)) return owner;
  const date = new Date(iso);
  if (zoneOffsetMinutes(date, visitorTz) === zoneOffsetMinutes(date, ownerTz)) {
    return owner;
  }
  const mine = describeInZone(iso, visitorTz, {
    locale,
    weekday: "short",
    year: false,
  }).replace(/ [^ ]+$/, " your time");
  return `${mine} (${owner})`;
}

/** The message with {opens_at} filled in. */
export function fillOpensAt(message: string, opensAt: string): string {
  return message.split(OPENS_AT_TOKEN).join(opensAt);
}

/** "5 days, 8 hours": how long a form with both times is open. */
export function openFor(opensAt: string, closesAt: string): string {
  const minutes = Math.round((Date.parse(closesAt) - Date.parse(opensAt)) / 60_000);
  if (!(minutes > 0)) return "";
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  const part = (n: number, one: string) => (n ? `${n} ${one}${n === 1 ? "" : "s"}` : "");
  return (
    [part(days, "day"), part(hours, "hour"), days ? "" : part(mins, "minute")]
      .filter(Boolean)
      .join(", ") || "less than a minute"
  );
}

/** "Opens in 3 days", for the pill bar and the forms list. */
export function opensIn(opensAt: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.ceil((Date.parse(opensAt) - now) / 60_000));
  if (minutes < 60) return `Opens in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `Opens in ${hours} hour${hours === 1 ? "" : "s"}`;
  return `Opens in ${Math.round(hours / 24)} days`;
}

export type Countdown =
  | { unit: "long"; days: number; hours: number; minutes: number }
  | { unit: "short"; minutes: number; seconds: number };

/** Days, hours and minutes while more than an hour is left, then
 * minutes and seconds. */
export function countdown(msLeft: number): Countdown {
  const s = Math.max(0, Math.ceil(msLeft / 1000));
  if (s > 3600) {
    const minutes = Math.floor(s / 60);
    return {
      unit: "long",
      days: Math.floor(minutes / 1440),
      hours: Math.floor((minutes % 1440) / 60),
      minutes: minutes % 60,
    };
  }
  return { unit: "short", minutes: Math.floor(s / 60), seconds: s % 60 };
}

/** Why an opening time can't be saved, or null. A new or moved opening
 * must be ahead; one already saved may stay as it is. Used by the
 * builder's action and the public API alike. */
export function scheduleProblem(
  opensAt: string | null,
  closesAt: string | null,
  storedOpensAt: string | null,
  now = Date.now(),
): string | null {
  if (!opensAt) return null;
  const opens = Date.parse(opensAt);
  if (Number.isNaN(opens)) return "Pick the date and time it opens.";
  const unchanged = storedOpensAt !== null && Date.parse(storedOpensAt) === opens;
  if (!unchanged && opens <= now) return "Pick an opening time in the future.";
  if (closesAt && opens >= Date.parse(closesAt))
    return "It has to open before it closes.";
  return null;
}

/** Whether a set opening time is still ahead. */
export function opensLater(
  opensAt: string | null | undefined,
  now = Date.now(),
): boolean {
  return Boolean(opensAt) && Date.parse(opensAt as string) > now;
}

/** The server's clock, sent with the not-open page so the countdown
 * can correct a device's wrong clock. */
export function serverClock(): number {
  return Date.now();
}

/** Old IANA names some browsers still report, and today's names. */
const RENAMED_ZONES: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Asia/Rangoon": "Asia/Yangon",
  "Europe/Kiev": "Europe/Kyiv",
  "America/Godthab": "America/Nuuk",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Pacific/Truk": "Pacific/Chuuk",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Enderbury": "Pacific/Kanton",
};

/** Today's name for a zone ("Asia/Calcutta" → "Asia/Kolkata"). */
export function canonicalZone(tz: string): string {
  return RENAMED_ZONES[tz] ?? tz;
}

/** Every zone the runtime knows, under today's names, for a picker. */
export function zoneList(current: string): string[] {
  let all: string[] = [];
  try {
    all = Intl.supportedValuesOf("timeZone").map(canonicalZone);
  } catch {
    all = [];
  }
  const unique = [...new Set(all)].sort();
  return unique.includes(current) ? unique : [current, ...unique];
}
