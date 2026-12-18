import type { Entitlements } from "@/domains/billing/entitlements";
import { TOOLS, type ImportTool } from "./tools";

/**
 * The importer's rules (P3 spec 60), pure so they can be tested without
 * a network or a database.
 */

/** Forms listed after "Check and list my forms". */
export const MAX_LISTED_FORMS = 200;
/** Forms ticked for one import. */
export const MAX_FORMS_PER_IMPORT = 20;
/** Imports a workspace may start an hour, and run at once. */
export const IMPORTS_PER_HOUR = 10;
export const RUNNING_AT_ONCE = 2;
/** How long a token may be kept for one import. */
export const TOKEN_TTL_MS = 6 * 60 * 60_000;
/** "Keep bringing in new responses": every 15 minutes for 30 days. */
export const SYNC_EVERY_MS = 15 * 60_000;
export const SYNC_DAYS = 30;
/** Undo is allowed for 7 days. */
export const UNDO_DAYS = 7;
/** A step runs at most this long, then saves where it stopped. */
export const STEP_BUDGET_MS = 250_000;
/** Responses written per batch. */
export const RESPONSE_BATCH = 500;
/** 429s: retried up to 5 times, waiting as Retry-After says or 30 s. */
export const MAX_RETRIES = 5;
export const DEFAULT_RETRY_MS = 30_000;
/** A wait longer than this means a daily cap, not a burst limit. */
export const DAILY_CAP_WAIT_MS = 10 * 60_000;

/** The entitlement keys the importer reads. */
export type ImportEntitlements = Pick<
  Entitlements,
  "import_responses" | "import_sync" | "import_responses_per_import"
>;

/** Past responses on Starter and up; sync on Pro and up; both API tools only. */
export function importAllowance(
  entitlements: ImportEntitlements,
  tool: ImportTool,
): { responses: boolean; sync: boolean; cap: number | null } {
  const api = TOOLS[tool].responses;
  return {
    responses: api && entitlements.import_responses,
    sync: api && entitlements.import_sync,
    cap: entitlements.import_responses_per_import,
  };
}

/** Milliseconds to wait before retrying a 429, from its Retry-After
 * header (seconds or an HTTP date), or the default. */
export function retryAfterMs(header: string | null, now = Date.now()): number {
  if (!header) return DEFAULT_RETRY_MS;
  const seconds = Number(header.trim());
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
  const at = Date.parse(header);
  if (Number.isFinite(at)) return Math.max(0, at - now);
  return DEFAULT_RETRY_MS;
}

/** What the owner sees when a tool's daily API cap stops an import. */
export function dailyLimitMessage(tool: ImportTool): string {
  const name = TOOLS[tool].name;
  const what = TOOLS[tool].credentialLabel.toLowerCase().includes("token")
    ? "token"
    : "key";
  return `${name}'s daily API limit was reached. Paste your ${what} again tomorrow to continue.`;
}

// ---------------------------------------------------------------------
// Public links (Google Forms, Microsoft Forms)
// ---------------------------------------------------------------------

/** The only hosts a public link may be fetched from, by tool. */
export const PUBLIC_HOSTS: Record<"google_forms" | "microsoft_forms", string[]> = {
  google_forms: ["docs.google.com", "forms.gle"],
  microsoft_forms: ["forms.office.com", "forms.microsoft.com", "forms.cloud.microsoft"],
};
/** Where forms.gle may send us. */
export const SHORT_LINK_TARGETS: Record<string, string[]> = {
  "forms.gle": ["docs.google.com"],
};
/** Hosts that mean "this form asks people to sign in". */
export const SIGN_IN_HOSTS = [
  "accounts.google.com",
  "login.microsoftonline.com",
  "login.live.com",
];
export const MAX_REDIRECTS = 3;
export const MAX_PAGE_BYTES = 5 * 1024 * 1024;
export const PAGE_TIMEOUT_MS = 10_000;

export const SIGN_IN_MESSAGE =
  "This form asks people to sign in, so we can't read it. Let anyone with the link respond, then try again.";

export function unreadableMessage(tool: "google_forms" | "microsoft_forms"): string {
  return tool === "google_forms"
    ? "We couldn't read this Google Form. Google may have changed its page. Tell us and we'll fix it."
    : "We couldn't read this Microsoft Form. Microsoft may have changed its page. Tell us and we'll fix it.";
}

/** Whether a URL may be fetched for this tool: HTTPS and an allowed
 * host. `from` is the host that redirected here, if any. */
export function publicUrlAllowed(
  tool: "google_forms" | "microsoft_forms",
  url: URL,
  from?: string,
): boolean {
  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  if (url.port && url.port !== "443") return false;
  const host = url.hostname.toLowerCase();
  if (from && SHORT_LINK_TARGETS[from]) return SHORT_LINK_TARGETS[from].includes(host);
  return PUBLIC_HOSTS[tool].includes(host);
}

/** A pasted link, checked: the URL to fetch, or what to tell the owner. */
export function checkPublicLink(
  tool: "google_forms" | "microsoft_forms",
  raw: string,
): { url: URL } | { error: string } {
  const text = raw.trim();
  const expected =
    tool === "google_forms"
      ? "Paste the Google Form's public link (docs.google.com/forms/… or forms.gle/…)."
      : "Paste the Microsoft Form's public link (forms.office.com/r/…).";
  if (!text || text.length > 2000) return { error: expected };
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return { error: expected };
  }
  // A link pasted with http:// is read over HTTPS.
  if (url.protocol === "http:") url.protocol = "https:";
  if (!publicUrlAllowed(tool, url)) {
    return {
      error: `That link isn't on ${tool === "google_forms" ? "Google Forms" : "Microsoft Forms"}, so we can't import it. ${expected}`,
    };
  }
  if (tool === "google_forms" && url.hostname === "docs.google.com") {
    if (!/^\/forms\/(d\/e\/|d\/)[A-Za-z0-9_-]+/.test(url.pathname))
      return { error: expected };
  }
  if (tool === "google_forms" && url.hostname === "forms.gle") {
    if (!/^\/[A-Za-z0-9]+$/.test(url.pathname)) return { error: expected };
  }
  return { url };
}

// ---------------------------------------------------------------------
// The review (screen imp-02)
// ---------------------------------------------------------------------

export type ReviewItem = {
  kind: "question" | "logic" | "setting" | "response";
  source_ref: string;
  result: "imported" | "changed" | "skipped";
  label: string;
  note: string | null;
  question_id: string | null;
};

export type ImportCounts = {
  questions?: { imported: number; changed: number; skipped: number };
  logic?: { imported: number; skipped: number };
  responses?: number;
  files?: number;
  extras?: number;
  /** Responses the source said it had, when it said. */
  sourceResponses?: number | null;
  /** Responses past the plan's cap, left in the other tool. */
  overCap?: number;
};

/** "10 of 12" and the line under it, for the three totals. */
export function reviewTotals(counts: ImportCounts) {
  const q = counts.questions ?? { imported: 0, changed: 0, skipped: 0 };
  const l = counts.logic ?? { imported: 0, skipped: 0 };
  const plural = (n: number, one: string, many = `${one}s`) =>
    `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
  return {
    questions: {
      big: `${(q.imported + q.changed).toLocaleString("en")} of ${(q.imported + q.changed + q.skipped).toLocaleString("en")}`,
      line: `${plural(q.changed, "imported with changes", "imported with changes")} · ${q.skipped.toLocaleString("en")} not imported`,
    },
    logic: {
      big: `${l.imported.toLocaleString("en")} of ${(l.imported + l.skipped).toLocaleString("en")}`,
      line: `${plural(l.imported, "rule")} rebuilt · ${l.skipped.toLocaleString("en")} not imported`,
    },
    responses: (counts.responses ?? 0).toLocaleString("en"),
  };
}

/** Items that need a look: everything changed or not imported. */
export function needsALook(items: ReviewItem[]): ReviewItem[] {
  return items.filter((i) => i.result !== "imported");
}

const KIND_LABEL: Record<ReviewItem["kind"], string> = {
  question: "Question",
  logic: "Logic",
  setting: "Setting",
  response: "Responses",
};
const RESULT_LABEL: Record<ReviewItem["result"], string> = {
  imported: "Imported",
  changed: "Changed",
  skipped: "Not imported",
};

export function kindLabel(item: Pick<ReviewItem, "kind" | "source_ref">): string {
  if (item.kind === "setting" && item.source_ref.startsWith("hidden"))
    return "Hidden field";
  return KIND_LABEL[item.kind];
}
export function resultLabel(result: ReviewItem["result"]): string {
  return RESULT_LABEL[result];
}

function csvCell(value: string): string {
  // A leading =, +, - or @ would run as a formula in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** "Download this list (CSV)". */
export function reviewCsv(items: ReviewItem[]): string {
  const rows = [["Result", "Kind", "Item", "Reason"]];
  for (const item of items) {
    rows.push([resultLabel(item.result), kindLabel(item), item.label, item.note ?? ""]);
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** Whether undo is still allowed (7 days from the import). */
export function canUndo(createdAt: string, status: string, now = Date.now()): boolean {
  if (status === "undone" || status === "running" || status === "queued") return false;
  return now - Date.parse(createdAt) <= UNDO_DAYS * 86_400_000;
}

export function undoUntil(createdAt: string): Date {
  return new Date(Date.parse(createdAt) + UNDO_DAYS * 86_400_000);
}
