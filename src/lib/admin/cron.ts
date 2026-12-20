import { formatDateTime } from "@/lib/time/format";
/**
 * Schedules in words (admin handoff §5.6): "Every day at 9:00 AM" in the
 * staff member's zone instead of "30 3 * * *". The database scheduler
 * runs in UTC. Anything it can't put in words comes back as the raw
 * schedule, which the page also shows in a tooltip.
 */

const DAYS = [
  "Sundays",
  "Mondays",
  "Tuesdays",
  "Wednesdays",
  "Thursdays",
  "Fridays",
  "Saturdays",
];

function num(field: string): number | null {
  return /^\d+$/.test(field) ? Number(field) : null;
}

function step(field: string): number | null {
  const m = /^\*\/(\d+)$/.exec(field);
  return m ? Number(m[1]) : null;
}

/** A UTC hour and minute as local clock time, and how many days it shifts. */
function localClock(hour: number, minute: number, timeZone: string, locale: string) {
  const now = new Date();
  const at = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour, minute),
  );
  // The same clock as every other staff time (retest HF-38).
  const time = formatDateTime(at, { timeZone, locale, style: "time" });
  const utcDay = at.toLocaleDateString("en-CA", { timeZone: "UTC" });
  const localDay = at.toLocaleDateString("en-CA", { timeZone });
  const shift = localDay > utcDay ? 1 : localDay < utcDay ? -1 : 0;
  return { time, shift };
}

export function cronInWords(
  schedule: string,
  timeZone = "UTC",
  locale = "en-US",
): string {
  const parts = schedule.trim().split(/\s+/);
  if (parts.length !== 5) return schedule;
  const [min, hour, dom, mon, dow] = parts as [string, string, string, string, string];
  if (dom !== "*" || mon !== "*") return schedule;
  const anyDay = dow === "*";

  if (anyDay && hour === "*") {
    if (min === "*") return "Every minute";
    const every = step(min);
    if (every) return `Every ${every} minutes`;
    const at = num(min);
    if (at !== null)
      return at === 0 ? "Every hour" : `Every hour at :${String(at).padStart(2, "0")}`;
  }
  const everyHours = step(hour);
  if (anyDay && everyHours && num(min) !== null) return `Every ${everyHours} hours`;

  const h = num(hour);
  const m = num(min);
  if (h === null || m === null) return schedule;
  const { time, shift } = localClock(h, m, timeZone, locale);
  if (anyDay) return `Every day at ${time}`;
  const d = num(dow);
  if (d === null || d > 7) return schedule;
  return `${DAYS[((((d % 7) + shift) % 7) + 7) % 7]} at ${time}`;
}

/** Job names without the scheduler's prefix: "formcraft-ops-checks" → "Ops checks". */
const JOB_NAMES: Record<string, string> = {
  connectors: "Send to connected apps",
  digests: "Send email summaries",
  domains: "Check custom domains",
  emails: "Send new-response emails",
  "ops-alerts": "Send alerts to staff",
  "ops-checks": "Run health checks",
  payments: "Check payments",
  retention: "Delete expired data",
  sheets: "Sync to Google Sheets",
  webhooks: "Deliver webhooks",
};

export function jobName(name: string): string {
  const key = name.replace(/^(formcraft|haikuform)-/, "");
  if (JOB_NAMES[key]) return JOB_NAMES[key];
  const words = key.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
