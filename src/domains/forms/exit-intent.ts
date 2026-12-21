import { z } from "zod";

/**
 * Exit-intent popups (P3 spec 52): when a popup, slide-in or full-screen
 * embed opens as the visitor is about to leave. The settings are saved
 * on the form (`forms.embed_config.exit`) and read by the embed script
 * from `/api/embed/config/<slug>`; attributes on the embed override them.
 *
 * Page rules are paths with `*` as the only wildcard: "URL path is",
 * "starts with", "contains" and "matches" are all stored as one pattern
 * (`/plans`, `/pricing*`, `*blog*`, `/blog/* /2026`). The embed script
 * carries the same matcher (EXIT_MATCH_JS); a unit test keeps the two
 * equal.
 */

export const EXIT_MOBILE = ["scroll-up", "time", "both", "off"] as const;
export type ExitMobile = (typeof EXIT_MOBILE)[number];

export const EXIT_CAPS = ["visit", "1d", "7d", "30d", "once", "always"] as const;
export type ExitCap = (typeof EXIT_CAPS)[number];

export const EXIT_MOBILE_LABEL: Record<ExitMobile, string> = {
  "scroll-up": "Fast scroll up",
  time: "After a time on the page",
  both: "Both",
  off: "Don't show on phones",
};

export const EXIT_CAP_LABEL: Record<ExitCap, string> = {
  visit: "Once a visit",
  "1d": "Once a day",
  "7d": "Once every 7 days",
  "30d": "Once every 30 days",
  once: "Only once",
  always: "Every time (for testing)",
};

export const MAX_PAGE_RULES = 20;
export const MAX_RULE_LENGTH = 200;
export const EXIT_INTENT_LOCKED = "Exit intent needs Starter or above.";

/** A path pattern: starts with / or *, no host, query, fragment, comma
 * (attributes list rules with commas) or spaces. */
const RULE = /^[/*][A-Za-z0-9\-._~%!$&'()*+;=:@/]*$/;

export function ruleError(rule: string): string | null {
  if (!rule) return "Enter a path, such as /pricing*.";
  if (rule.length > MAX_RULE_LENGTH)
    return `Keep it under ${MAX_RULE_LENGTH} characters.`;
  if (/^https?:|^\/\//i.test(rule)) return "Paths only, without the site's address.";
  if (/[?#]/.test(rule)) return "Paths only, without ? or #.";
  if (!RULE.test(rule)) return "Start with / and use only a path, with * as a wildcard.";
  return null;
}

/** A rule written like a regular expression: only * is a wildcard here,
 * so ".*", "+" or "(…)" would quietly match nothing (round-two retest).
 * Checked when saving, not when reading, so a rule saved before this
 * keeps working. */
export function newRuleError(rule: string): string | null {
  const problem = ruleError(rule);
  if (problem) return problem;
  if (/\.\*|\*\*|[+()]/.test(rule))
    return "Use * as the only wildcard, such as /blog/*. Dots, + and brackets match themselves.";
  return null;
}

/** Why the panel's settings can't be saved yet, as Save says it, or
 * null. "Test a URL" shows the same, so it never passes what Save
 * refuses (round-two retest). */
export function pageRulesError(input: {
  onlySome: boolean;
  include: string[];
  exclude: string[];
}): string | null {
  for (const rule of [...input.include, ...input.exclude]) {
    const problem = newRuleError(rule);
    if (problem) return `${rule}: ${problem}`;
  }
  if (input.onlySome && input.include.length === 0)
    return "Add a page to show it on, or choose All pages.";
  return null;
}

const Rule = z
  .string()
  .trim()
  .refine((r) => ruleError(r) === null, { message: "Not a path." });

export const ExitConfig = z.object({
  mobile: z.enum(EXIT_MOBILE),
  mobile_time_s: z.number().int().min(10).max(300),
  min_time_s: z.number().int().min(0).max(60),
  min_scroll_pct: z.number().int().min(0).max(90),
  cap: z.enum(EXIT_CAPS),
  stop_after_submit: z.boolean(),
  consent_required: z.boolean(),
  include: z.array(Rule).max(MAX_PAGE_RULES),
  exclude: z.array(Rule).max(MAX_PAGE_RULES),
});
export type ExitConfig = z.infer<typeof ExitConfig>;

export const DEFAULT_EXIT_CONFIG: ExitConfig = {
  mobile: "scroll-up",
  mobile_time_s: 30,
  min_time_s: 5,
  min_scroll_pct: 0,
  cap: "7d",
  stop_after_submit: true,
  consent_required: false,
  include: [],
  exclude: [],
};

/** The saved settings, or the defaults where anything is missing or
 * malformed (a form saved before a setting existed). */
export function readExitConfig(embedConfig: unknown): ExitConfig {
  const saved =
    embedConfig && typeof embedConfig === "object"
      ? (embedConfig as { exit?: unknown }).exit
      : undefined;
  if (!saved || typeof saved !== "object") return { ...DEFAULT_EXIT_CONFIG };
  const merged = { ...DEFAULT_EXIT_CONFIG, ...(saved as object) };
  const parsed = ExitConfig.safeParse(merged);
  return parsed.success ? parsed.data : { ...DEFAULT_EXIT_CONFIG };
}

/** A page's path for matching: no host, query or fragment, no trailing
 * slash (except the home page), lower case. Accepts a full link. */
export function normalizePath(input: string): string {
  let path = input.trim();
  const full = /^https?:\/\/[^/]+(\/[^?#]*)?/i.exec(path);
  if (full) path = full[1] ?? "/";
  path = path.split(/[?#]/)[0] ?? "";
  if (!path.startsWith("/")) path = `/${path}`;
  if (path.length > 1) path = path.replace(/\/+$/, "") || "/";
  return path.toLowerCase();
}

/** Whether a path matches a rule: `*` matches anything (slashes too),
 * the rest literally; case and a trailing slash don't matter. */
export function pathMatches(rule: string, path: string): boolean {
  let pattern = rule.trim().toLowerCase();
  if (pattern.length > 1 && !pattern.endsWith("*")) pattern = pattern.replace(/\/+$/, "");
  const source = pattern
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${source}$`).test(normalizePath(path));
}

export type PageVerdict =
  | { show: true; rule?: string }
  | { show: false; reason: "excluded"; rule: string }
  | { show: false; reason: "not_included" };

/** "Test a URL": a "Don't show" rule always wins; with "Only these
 * pages", one of them must match. */
export function pageVerdict(
  config: Pick<ExitConfig, "include" | "exclude">,
  path: string,
): PageVerdict {
  const excluded = config.exclude.find((r) => pathMatches(r, path));
  if (excluded) return { show: false, reason: "excluded", rule: excluded };
  if (config.include.length === 0) return { show: true };
  const included = config.include.find((r) => pathMatches(r, path));
  if (!included) return { show: false, reason: "not_included" };
  return { show: true, rule: included };
}

/** A rule as the panel says it: "starts with /pricing". */
function ruleWords(rule: string): string {
  const { kind, value } = ruleKind(rule);
  return kind === "is" ? `is ${value}` : `${RULE_KIND_LABEL[kind]} ${value}`;
}

/** Says why (HF-122): "Would show: matches starts with /pricing". */
export function verdictText(verdict: PageVerdict): string {
  if (verdict.show)
    return verdict.rule
      ? `Would show: matches ${ruleWords(verdict.rule)}`
      : "Would show: it shows on all pages";
  return verdict.reason === "excluded"
    ? `Wouldn't show: matches ${ruleWords(verdict.rule)}`
    : "Wouldn't show: not one of the pages it shows on";
}

/** How the panel names a rule: one pattern, four ways to say it. */
export type RuleKind = "is" | "starts" | "contains" | "matches";
export const RULE_KIND_LABEL: Record<RuleKind, string> = {
  is: "URL path is",
  starts: "starts with",
  contains: "contains",
  matches: "matches",
};

export function ruleKind(rule: string): { kind: RuleKind; value: string } {
  const stars = (rule.match(/\*/g) ?? []).length;
  if (stars === 0) return { kind: "is", value: rule };
  if (stars === 1 && rule.endsWith("*") && rule.length > 1)
    return { kind: "starts", value: rule.slice(0, -1) };
  if (stars === 2 && rule.startsWith("*") && rule.endsWith("*") && rule.length > 2)
    return { kind: "contains", value: rule.slice(1, -1) };
  return { kind: "matches", value: rule };
}

export function ruleFrom(kind: RuleKind, value: string): string {
  const v = value.trim();
  if (kind === "starts") return `${v.startsWith("/") ? v : `/${v}`}*`;
  if (kind === "contains") return `*${v.replace(/^\*+|\*+$/g, "")}*`;
  if (kind === "is") return v.startsWith("/") ? v : `/${v}`;
  return v;
}

/** One line on when it shows, under the settings. */
export function exitSummary(config: ExitConfig): string {
  const wait =
    config.min_time_s > 0
      ? `after ${config.min_time_s} second${config.min_time_s === 1 ? "" : "s"} on the page`
      : "at any time";
  const scroll =
    config.min_scroll_pct > 0 ? ` and ${config.min_scroll_pct}% down it` : "";
  const phones =
    config.mobile === "off"
      ? "Not on phones."
      : config.mobile === "scroll-up"
        ? "On phones, after a quick scroll back up."
        : config.mobile === "time"
          ? `On phones, after ${config.mobile_time_s} seconds on the page.`
          : `On phones, after a quick scroll back up or ${config.mobile_time_s} seconds on the page.`;
  return `Shown when the pointer leaves through the top, ${wait}${scroll}. ${phones}`;
}

/** The embed script's copy of pathMatches and pageVerdict, in ES5. */
export const EXIT_MATCH_JS = String.raw`
  function exitPath(input) {
    var p = String(input || "").split(/[?#]/)[0] || "";
    if (p.charAt(0) !== "/") p = "/" + p;
    if (p.length > 1) p = p.replace(/\/+$/, "") || "/";
    return p.toLowerCase();
  }
  function exitMatches(rule, path) {
    var pattern = String(rule).replace(/^\s+|\s+$/g, "").toLowerCase();
    if (pattern.length > 1 && pattern.charAt(pattern.length - 1) !== "*") pattern = pattern.replace(/\/+$/, "");
    var parts = pattern.split("*");
    for (var i = 0; i < parts.length; i++) parts[i] = parts[i].replace(/[.+?^$\{\}()|[\]\\]/g, "\\$&");
    return new RegExp("^" + parts.join(".*") + "$").test(exitPath(path));
  }
  function exitPageAllowed(c, path) {
    var i;
    for (i = 0; i < c.exclude.length; i++) if (exitMatches(c.exclude[i], path)) return false;
    if (!c.include.length) return true;
    for (i = 0; i < c.include.length; i++) if (exitMatches(c.include[i], path)) return true;
    return false;
  }
`;
