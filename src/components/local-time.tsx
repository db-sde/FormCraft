"use client";

import { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import { VIEWER_COOKIE, viewerCookieValue, type Viewer } from "@/lib/time/viewer";
import { formatDateTime, zonedStamp } from "@/lib/time/format";

const subscribe = () => () => {};

type Variant = "datetime" | "date" | "time" | "dayMonth" | "relative" | "day" | "inbox";

/**
 * The time zone and locale the viewer's browser last reported (a cookie
 * the server reads, lib/time/viewer.ts). With it, the server renders times
 * the way the browser will, so nothing jumps from UTC to local time after
 * the page loads (QA RT2-02). Without it, the old labelled-UTC fallback.
 * With `labelZone`, every time of day carries its zone's short name
 * ("10:17 PM GMT+5:30", or "IST" in an Indian-English browser; QA RT2-02).
 */
const ViewerContext = createContext<{ viewer: Viewer | null; labelZone: boolean }>({
  viewer: null,
  labelZone: false,
});

export function ViewerProvider({
  value,
  labelZone = false,
  children,
}: {
  value: Viewer | null;
  labelZone?: boolean;
  children: React.ReactNode;
}) {
  return (
    <ViewerContext.Provider value={{ viewer: value, labelZone }}>
      <RememberViewer known={value} />
      {children}
    </ViewerContext.Provider>
  );
}

/** Keeps the cookie in step with the browser's own zone and locale. */
function RememberViewer({ known }: { known: Viewer | null }) {
  useEffect(() => {
    const mine = browserViewer();
    if (known && known.timeZone === mine.timeZone && known.locale === mine.locale) return;
    const secure = window.location.protocol === "https:" ? "; secure" : "";
    document.cookie = `${VIEWER_COOKIE}=${viewerCookieValue(mine)}; path=/; max-age=31536000; samesite=lax${secure}`;
  }, [known]);
  return null;
}

function browserViewer(): Viewer {
  const resolved = Intl.DateTimeFormat().resolvedOptions();
  return { timeZone: resolved.timeZone, locale: resolved.locale };
}

/** True once the browser has taken over from the server's rendering. */
function useIsClient() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

/**
 * Renders a timestamp in the *viewer's* locale and timezone. The server
 * pass uses the zone the browser reported (ViewerProvider); with none, a
 * stable, labelled UTC rendering. The browser then uses its own settings,
 * which normally gives the same text.
 */
export function LocalTime({
  iso,
  variant = "datetime",
  className,
}: {
  iso: string;
  variant?: Variant;
  className?: string;
}) {
  const { viewer, labelZone } = useContext(ViewerContext);
  const isClient = useIsClient();
  const date = new Date(iso);
  const where = isClient ? undefined : (viewer ?? undefined);
  let text = isClient || viewer ? format(date, variant, where) : formatUtc(date, variant);
  // The UTC fallback is labelled already; "date" and "relative" have no time of day.
  if (
    labelZone &&
    (isClient || viewer) &&
    (variant === "datetime" || variant === "day" || variant === "time")
  ) {
    const zone = zoneName(date, where?.locale, where?.timeZone);
    if (zone) text = `${text} ${zone}`;
  }

  return (
    <time
      dateTime={iso}
      // The full moment with its zone on hover (bug list HF-38).
      title={
        isClient || viewer
          ? zonedStamp(date, where ?? browserViewer())
          : zonedStamp(date, { timeZone: "UTC" })
      }
      className={className}
    >
      {text}
    </time>
  );
}

/**
 * The zone and locale to format in: the browser's own once on the client,
 * the reported one (or UTC) on the server, so both passes agree.
 */
export function useViewerZone(): Viewer {
  const { viewer } = useContext(ViewerContext);
  const isClient = useIsClient();
  if (isClient) {
    const options = Intl.DateTimeFormat().resolvedOptions();
    return { timeZone: options.timeZone, locale: navigator.language || options.locale };
  }
  return viewer ?? { timeZone: "UTC", locale: "en-US" };
}

/**
 * "Dec 4, 2026, 12:56 PM GMT+5:30": a moment with its zone named, for text
 * that leaves the page (a note to copy). Same rules as LocalTime.
 */
export function useZonedStamp(iso: string | null | undefined): string {
  const { viewer } = useContext(ViewerContext);
  const isClient = useIsClient();
  if (!iso) return "";
  const date = new Date(iso);
  const where = isClient
    ? browserViewer()
    : (viewer ?? { locale: "en-GB", timeZone: "UTC" });
  return zonedStamp(date, where);
}

function zoneName(date: Date, locale?: string, timeZone?: string): string | null {
  return (
    new Intl.DateTimeFormat(locale, { timeZoneName: "short", timeZone })
      .formatToParts(date)
      .find((p) => p.type === "timeZoneName")?.value ?? null
  );
}

function format(date: Date, variant: Variant, viewer?: Viewer): string {
  const locale = viewer?.locale;
  const timeZone = viewer?.timeZone;
  if (variant === "relative") return formatRelative(date, locale, timeZone);
  if (variant === "day") return formatDay(date, locale, timeZone);
  if (variant === "inbox") return formatInbox(date, locale, timeZone);
  // One style app-wide (bug list HF-38): "17 Dec 2026, 14:30".
  const zone = {
    locale: locale ?? browserViewer().locale,
    timeZone: timeZone ?? browserViewer().timeZone,
  };
  return formatDateTime(date, { ...zone, style: variant });
}

function formatUtc(date: Date, variant: Variant): string {
  const style =
    variant === "time" || variant === "dayMonth" || variant === "date"
      ? variant
      : "datetime";
  // Labelled, so the moment before the local time appears never passes
  // for local time (QA AR1-22).
  const text = formatDateTime(date, { timeZone: "UTC", locale: "en-GB", style });
  return style === "datetime" || style === "time" ? `${text} UTC` : text;
}

/** The viewer's time zone, for a "times are in …" note. */
export function TimeZoneNote({ className }: { className?: string }) {
  const { viewer } = useContext(ViewerContext);
  const zone = useSyncExternalStore(
    subscribe,
    () => zoneName(new Date()) ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => (viewer ? zoneName(new Date(), viewer.locale, viewer.timeZone) : null),
  );
  if (!zone) return null;
  return <span className={className}>{`Times in ${zone} (your time zone)`}</span>;
}

/** The calendar day a moment falls on in a zone, as YYYY-MM-DD. */
function dayKey(date: Date, timeZone?: string): string {
  return date.toLocaleDateString("en-CA", { timeZone });
}

const clock = (date: Date, locale?: string, timeZone?: string) =>
  formatDateTime(date, { locale, timeZone, style: "time" });

/** "17 Dec" this year, "17 Dec 2025" before. */
function shortDay(date: Date, locale?: string, timeZone?: string): string {
  const sameYear =
    dayKey(date, timeZone).slice(0, 4) === dayKey(new Date(), timeZone).slice(0, 4);
  return formatDateTime(date, {
    locale,
    timeZone,
    style: sameYear ? "dayMonth" : "date",
  });
}

/** "Today, 14:32" · "Yesterday, 18:48" · "28 Sep, 09:31" (the year only
 * when it isn't this one). */
function formatDay(date: Date, locale?: string, timeZone?: string): string {
  const time = clock(date, locale, timeZone);
  const now = new Date();
  const day = dayKey(date, timeZone);
  if (day === dayKey(now, timeZone)) return `Today, ${time}`;
  if (day === dayKey(new Date(now.getTime() - 86_400_000), timeZone))
    return `Yesterday, ${time}`;
  return `${shortDay(date, locale, timeZone)}, ${time}`;
}

/** The responses inbox (phone fixes P1-7): "12 min ago" · "3 hr ago" ·
 * "Today, 09:40" · "Yesterday" · "3 Dec" (the year only when it isn't
 * this one). */
function formatInbox(date: Date, locale?: string, timeZone?: string): string {
  const minutes = Math.floor((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 6 * 60) return `${Math.floor(minutes / 60)} hr ago`;
  const now = new Date();
  const day = dayKey(date, timeZone);
  if (day === dayKey(now, timeZone)) return `Today, ${clock(date, locale, timeZone)}`;
  if (day === dayKey(new Date(now.getTime() - 86_400_000), timeZone)) return "Yesterday";
  return shortDay(date, locale, timeZone);
}

function formatRelative(date: Date, locale?: string, timeZone?: string): string {
  const minutes = Math.round((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  // Short enough not to be cut off on a phone card (phone fixes P2-16):
  // "18 Nov" this year, "Nov 2025" before.
  const year = (d: Date) =>
    new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone }).format(d);
  return year(date) === year(new Date())
    ? formatDateTime(date, { locale, timeZone, style: "dayMonth" })
    : new Intl.DateTimeFormat("en-GB", {
        month: "short",
        year: "numeric",
        timeZone,
      }).format(date);
}
