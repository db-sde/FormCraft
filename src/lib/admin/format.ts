/**
 * Plain formatting for the staff portal (admin handoff §2, §3): numbers
 * with separators, money, plan and status pills, and times in the staff
 * member's own zone. Pure, so pages and tests share it.
 */

export type Tone = "good" | "bad" | "warn" | "info" | "neutral" | "strong" | "brand";

export function count(n: number | null | undefined): string {
  return (Number(n) || 0).toLocaleString("en-US");
}

export function usd(n: number | null | undefined, digits?: number): string {
  const value = Number(n) || 0;
  const places = digits ?? (Number.isInteger(value) ? 0 : 2);
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  })}`;
}

/**
 * AI cost in dollars as people read it (bug list AI-2): "$1.24",
 * "$0.0005", never "$0.00052". At most 4 decimals; anything smaller
 * than that reads "< $0.0001".
 */
export function aiCost(dollars: number | null | undefined): string {
  const n = Number(dollars) || 0;
  if (n < 0) return `-${aiCost(-n)}`;
  if (n === 0) return "$0.00";
  if (n >= 0.01) return usd(n, 2);
  if (n < 0.0001) return "< $0.0001";
  return `$${n.toFixed(4).replace(/0+$/, "")}`;
}

/** A dollar axis tick with as many decimals as its step needs (at most
 * 4): "$0.0002", "$0.012", "$1.5", "$3". */
export function moneyTick(n: number, step: number): string {
  const places = Math.min(4, Math.max(0, Math.ceil(-Math.log10(step) - 1e-9)));
  return `$${n.toFixed(places)}`;
}

/** "Pro", "Business": plan ids become names, capitalised. */
export function planName(id: string | null | undefined, name?: string | null): string {
  if (name) return name;
  if (!id) return "No plan";
  return id.charAt(0).toUpperCase() + id.slice(1).replace(/_/g, " ");
}

export function planTone(id: string | null | undefined): Tone {
  if (id === "business" || id === "enterprise") return "strong";
  if (id === "free" || !id) return "neutral";
  return "brand";
}

/** Calendar days left on a trial in a zone: 0 when it ends later today
 * ("Trial ends today", not "1 day left", round-two retest), never below
 * zero. */
export function trialDaysLeft(endsAt: string, now: number, timeZone = "UTC"): number {
  const end = new Date(endsAt);
  if (!Number.isFinite(end.getTime())) return 0;
  const day = (d: Date) =>
    Date.parse(`${d.toLocaleDateString("en-CA", { timeZone })}T00:00:00Z`);
  return Math.max(0, Math.round((day(end) - day(new Date(now))) / 86_400_000));
}

/** "Trial, 12 days left" (admin handoff §5.3). */
export function trialLeft(days: number): string {
  if (days <= 0) return "Trial ends today";
  return `Trial, ${days} ${days === 1 ? "day" : "days"} left`;
}

const STATUS: Record<string, { label: string; tone: Tone }> = {
  active: { label: "Active", tone: "good" },
  restricted: { label: "Restricted", tone: "warn" },
  suspended: { label: "Suspended", tone: "bad" },
};

export function workspaceStatus(status: string, billing?: string | null) {
  if (status === "active" && billing === "past_due")
    return { label: "Payment failed", tone: "bad" as Tone };
  // Paid for by its agency (bug list HF-92).
  if (status === "active" && billing === "client")
    return { label: "Agency client", tone: "neutral" as Tone };
  return STATUS[status] ?? { label: humanize(status), tone: "neutral" as Tone };
}

const FORM_STATE: Record<string, { label: string; tone: Tone }> = {
  live: { label: "Live", tone: "good" },
  draft: { label: "Draft", tone: "neutral" },
  closed: { label: "Closed", tone: "warn" },
  paused: { label: "Paused by staff", tone: "bad" },
};

export function formState(state: string) {
  return FORM_STATE[state] ?? { label: humanize(state), tone: "neutral" as Tone };
}

/** "form.deleted" → "Form deleted"; "staff_new_ip" → "Staff new ip". */
export function humanize(code: string): string {
  const words = code.replace(/[._:]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${count(n)} ${n === 1 ? one : many}`;
}

/** "12 min ago", "3 h ago", "Yesterday", then a date. */
export function relative(iso: string, now = Date.now(), timeZone?: string): string {
  const then = new Date(iso).getTime();
  const minutes = Math.round((now - then) / 60_000);
  if (minutes < 0) return "just now";
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const day = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone });
  if (day(then) === day(now - 86_400_000)) return "Yesterday";
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} days ago`;
  return new Date(then).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone,
    ...(day(then).slice(0, 4) === day(now).slice(0, 4) ? {} : { year: "numeric" }),
  });
}

/** "Expires in 8 min", "Expires in 3 h", or "Expired". */
export function expiresIn(iso: string, now = Date.now()): string {
  const minutes = Math.round((new Date(iso).getTime() - now) / 60_000);
  if (minutes <= 0) return "Expired";
  if (minutes < 60) return `Expires in ${minutes} min`;
  return `Expires in ${Math.round(minutes / 60)} h`;
}

/** "IST", or "UTC+5:30" when the zone has no short name: for beside a
 * clock time (QA RT2-02). */
export function zoneShort(timeZone: string, locale = "en-US", at = new Date()): string {
  return zoneLabel(timeZone, locale, at).replace(/ \(.*\)$/, "");
}

/** "IST (UTC+5:30)" or "UTC+5:30" when the zone has no short name. */
export function zoneLabel(timeZone: string, locale = "en-US", at = new Date()): string {
  const part = (style: "short" | "shortOffset", loc: string) =>
    new Intl.DateTimeFormat(loc, { timeZone, timeZoneName: style })
      .formatToParts(at)
      .find((p) => p.type === "timeZoneName")?.value ?? "";
  const offset = part("shortOffset", "en-US").replace(/^GMT/, "UTC") || "UTC";
  const shown = offset === "UTC" ? "UTC" : offset;
  // Try the viewer's locale, then English for India and the like.
  const names = [part("short", locale), part("short", "en-IN"), part("short", "en-US")];
  const name = names.find((n) => n && !/^(GMT|UTC)/.test(n));
  return name ? `${name} (${shown})` : shown;
}

/** "2 live, 1 closed, 1 draft": the Forms list's states, so the tile and
 * the list agree (retest N-12). Paused or closed ones are left out of
 * "live", and a part with none isn't said. */
export function formsBreakdown(c: {
  forms: number;
  live_forms: number;
  paused_forms?: number;
  closed_forms?: number;
}): string {
  const paused = c.paused_forms ?? 0;
  const closed = c.closed_forms ?? 0;
  const live = Math.max(0, c.live_forms - paused - closed);
  const drafts = Math.max(0, c.forms - c.live_forms);
  const parts = [
    `${count(live)} live`,
    closed ? `${count(closed)} closed` : null,
    paused ? `${count(paused)} paused` : null,
    drafts ? `${count(drafts)} ${drafts === 1 ? "draft" : "drafts"}` : null,
  ].filter(Boolean);
  return parts.join(", ");
}
