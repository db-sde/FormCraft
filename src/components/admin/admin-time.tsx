"use client";

import { useEffect, useState } from "react";
import { useViewerZone } from "@/components/local-time";
import { expiresIn, relative, zoneLabel, zoneShort } from "@/lib/admin/format";

function stamp(iso: string, timeZone: string, locale: string): string {
  const date = new Date(iso);
  const zone =
    new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: "short" })
      .formatToParts(date)
      .find((p) => p.type === "timeZoneName")?.value ?? "";
  return `${date.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short", timeZone })} ${zone}`.trim();
}

/** A minute-by-minute clock, so "12 min ago" and countdowns stay true. */
function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  return now;
}

/**
 * A time in the staff member's zone (handoff §3): relative when recent
 * ("12 min ago"), with the full timestamp in the tooltip.
 */
export function AdminTime({
  iso,
  mode = "relative",
  className,
}: {
  iso: string;
  mode?: "relative" | "time" | "day" | "date";
  className?: string;
}) {
  const { timeZone, locale } = useViewerZone();
  const now = useNow();
  const date = new Date(iso);
  let text: string;
  // A clock time says its zone ("11:07 AM IST"), not only the sidebar
  // (QA RT2-02).
  const zone = zoneShort(timeZone, locale, date);
  if (mode === "time") {
    text = `${date.toLocaleTimeString(locale, {
      hour: "numeric",
      minute: "2-digit",
      timeZone,
    })} ${zone}`;
  } else if (mode === "date") {
    text = date.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone,
    });
  } else if (mode === "day") {
    const time = `${date.toLocaleTimeString(locale, {
      hour: "numeric",
      minute: "2-digit",
      timeZone,
    })} ${zone}`;
    const key = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone });
    const ref = now ?? date.getTime();
    const day = key(date.getTime());
    text =
      now && day === key(ref)
        ? `Today, ${time}`
        : now && day === key(ref - 86_400_000)
          ? `Yesterday, ${time}`
          : `${date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone })}, ${time}`;
  } else {
    // Until the clock starts, a stable date (same on server and client).
    text =
      now === null
        ? date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone })
        : relative(iso, now, timeZone);
  }
  return (
    <time dateTime={iso} title={stamp(iso, timeZone, locale)} className={className}>
      {text}
    </time>
  );
}

export function ExpiresIn({ iso }: { iso: string }) {
  const now = useNow();
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {now === null ? "Expires soon" : expiresIn(iso, now)}
    </time>
  );
}

/** "Times shown in IST (UTC+5:30)". */
export function ZoneNote({ className }: { className?: string }) {
  const { timeZone, locale } = useViewerZone();
  return <span className={className}>Times shown in {zoneLabel(timeZone, locale)}</span>;
}
