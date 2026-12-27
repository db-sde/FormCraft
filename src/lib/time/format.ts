/**
 * One way to show a moment, everywhere in the app and the staff portal
 * (bug list HF-38, decision D-7): in the viewer's own time zone, the date
 * always "17 Dec 2026", the time "14:30" or "2:30 PM" as the viewer's
 * locale counts hours. The zone's name goes in the hover text
 * (`zonedStamp`). Exports don't use this: they keep ISO 8601 in UTC.
 */
export type DateStyle =
  /** "17 Dec 2026, 14:30" */
  | "datetime"
  /** "17 Dec 2026" */
  | "date"
  /** "14:30" */
  | "time"
  /** "17 Dec" */
  | "dayMonth"
  /** "December 2026" */
  | "month";

export type ZoneOptions = {
  timeZone?: string;
  /** Only decides 12- or 24-hour time. */
  locale?: string;
};

const DEFAULT_ZONE = "UTC";

function toDate(value: string | number | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

/** Whether the locale writes "2:30 PM" (true) or "14:30". */
export function usesTwelveHours(locale?: string): boolean {
  try {
    const cycle = new Intl.DateTimeFormat(locale || "en-GB", {
      hour: "numeric",
    }).resolvedOptions().hourCycle;
    return cycle === "h11" || cycle === "h12";
  } catch {
    return false;
  }
}

function timeOfDay(date: Date, timeZone: string, locale?: string): string {
  const twelve = usesTwelveHours(locale);
  return new Intl.DateTimeFormat(twelve ? "en-US" : "en-GB", {
    hour: twelve ? "numeric" : "2-digit",
    minute: "2-digit",
    hourCycle: twelve ? "h12" : "h23",
    timeZone,
  }).format(date);
}

export function formatDateTime(
  value: string | number | Date,
  options: ZoneOptions & { style?: DateStyle } = {},
): string {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return "";
  const timeZone = options.timeZone || DEFAULT_ZONE;
  const style = options.style ?? "datetime";
  const day = (extra: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", { ...extra, timeZone }).format(date);
  switch (style) {
    case "date":
      return day({ day: "numeric", month: "short", year: "numeric" });
    case "dayMonth":
      return day({ day: "numeric", month: "short" });
    case "month":
      return day({ month: "long", year: "numeric" });
    case "time":
      return timeOfDay(date, timeZone, options.locale);
    default:
      return `${day({ day: "numeric", month: "short", year: "numeric" })}, ${timeOfDay(date, timeZone, options.locale)}`;
  }
}

/** The zone's short name at that moment: "GMT+5:30", "IST", "UTC". */
export function zoneName(
  value: string | number | Date,
  options: ZoneOptions = {},
): string {
  try {
    return (
      new Intl.DateTimeFormat(options.locale || "en-GB", {
        timeZoneName: "short",
        timeZone: options.timeZone || DEFAULT_ZONE,
      })
        .formatToParts(toDate(value))
        .find((p) => p.type === "timeZoneName")?.value ?? ""
    );
  } catch {
    return "";
  }
}

/** "17 Dec 2026, 14:30 GMT+5:30": the hover text, and text that leaves
 * the page (a note to copy). */
export function zonedStamp(
  value: string | number | Date,
  options: ZoneOptions = {},
): string {
  const text = formatDateTime(value, { ...options, style: "datetime" });
  const zone = zoneName(value, options);
  return zone ? `${text} ${zone}` : text;
}

/** The browser's own zone and locale. Only for code that runs in the
 * browser after the page has loaded (a toast, a click); a render uses
 * the viewer's zone from LocalTime / useViewerZone, which the server
 * knows too. All of them read it here: `navigator.language` is another
 * setting, and in one browser it can count 24 hours where this counts
 * 12 (round-four list HF-38). */
export function browserZone(): Required<ZoneOptions> {
  const options = Intl.DateTimeFormat().resolvedOptions();
  return { timeZone: options.timeZone || DEFAULT_ZONE, locale: options.locale };
}
