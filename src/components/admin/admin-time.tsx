"use client";

import { useEffect, useState } from "react";
import { useViewerZone } from "@/components/local-time";
import { expiresIn, relative } from "@/lib/admin/format";
import { formatDateTime, zonedStamp } from "@/lib/time/format";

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
  // The zone is in the hover text, not beside every clock (retest HF-38).
  if (mode === "time") {
    text = formatDateTime(date, { timeZone, locale, style: "time" });
  } else if (mode === "date") {
    text = formatDateTime(date, { timeZone, style: "date" });
  } else if (mode === "day") {
    const time = formatDateTime(date, { timeZone, locale, style: "time" });
    const key = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone });
    const ref = now ?? date.getTime();
    const day = key(date.getTime());
    text =
      now && day === key(ref)
        ? `Today, ${time}`
        : now && day === key(ref - 86_400_000)
          ? `Yesterday, ${time}`
          : `${formatDateTime(date, { timeZone, style: "dayMonth" })}, ${time}`;
  } else {
    // Until the clock starts, a stable date (same on server and client).
    text =
      now === null
        ? formatDateTime(date, { timeZone, style: "dayMonth" })
        : relative(iso, now, timeZone);
  }
  return (
    <time
      dateTime={iso}
      title={zonedStamp(iso, { timeZone, locale })}
      className={className}
    >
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
