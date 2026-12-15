import { z } from "zod";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";

/**
 * Shareable results reports (P2 spec 9), the settings. A report is a
 * saved view of one form's results; this file says which questions may
 * be in one, what the settings look like and how they're checked. Pure:
 * no database, so the builder, the server actions and the tests share it.
 */

export const MAX_REPORTS_PER_FORM = 10;
export const MAX_TITLE_LENGTH = 80;
export const MAX_VIEWER_FILTERS = 3;
export const MAX_ALLOWED_EMAILS = 200;
export const PASSWORD_MIN = 4;
export const PASSWORD_MAX = 64;
/** Counts under this show as "Fewer than 3" when small groups are hidden. */
export const SMALL_GROUP = 3;
/** Open-text answers: the newest this many, less the ones the owner hid. */
export const TEXT_ANSWERS = 20;
/** Aggregates are kept this long per report and filter set. */
export const CACHE_SECONDS = 5 * 60;
/** The public read pages through at most this many of the newest
 * responses; the report says so when there are more. */
export const MAX_REPORT_RESPONSES = 20_000;

/** Never in a report, whatever the owner picks: they identify a person. */
export const PERSONAL_TYPES = new Set<string>([
  "email",
  "phone",
  "contact_info",
  "address",
  "file_upload",
  "signature",
  "url",
]);

/** Charted. */
export const CHART_TYPES = new Set<string>([
  "single_select",
  "dropdown",
  "yes_no",
  "multi_select",
  "rating",
  "opinion_scale",
  "slider",
  "number",
  "date",
  "ranking",
  "matrix",
]);

/** Hidden until the owner turns them on, one by one. */
export const TEXT_TYPES = new Set<string>(["short_text", "long_text"]);

/** Viewers can filter by these (one value at a time). */
export const FILTER_TYPES = new Set<string>(["single_select", "dropdown", "yes_no"]);

export type ReportQuestionKind = "chart" | "text" | "never" | "none";

/** Whether a question can be in a report, and how. */
export function reportKind(question: Pick<QuestionV1, "type">): ReportQuestionKind {
  if (PERSONAL_TYPES.has(question.type)) return "never";
  if (CHART_TYPES.has(question.type)) return "chart";
  if (TEXT_TYPES.has(question.type)) return "text";
  return "none";
}

const questionId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const ReportQuestion = z.object({
  questionId,
  /** Open-text questions only: show the latest answers. */
  showText: z.boolean().optional(),
  /** Open-text answers the owner hid (response ids). */
  hiddenAnswerIds: z.array(z.string().uuid()).max(500).optional(),
});
export type ReportQuestion = z.infer<typeof ReportQuestion>;

export const DateRange = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("all") }),
  z.object({ kind: z.literal("last"), days: z.number().int().min(1).max(3650) }),
  z
    .object({ kind: z.literal("fixed"), from: isoDate, to: isoDate })
    .refine((r) => r.from <= r.to, "The range must end after it starts."),
]);
export type DateRange = z.infer<typeof DateRange>;

export const ReportConfig = z.object({
  questions: z.array(ReportQuestion).max(200),
  dateRange: DateRange,
  viewerFilters: z.array(questionId).max(MAX_VIEWER_FILTERS),
  hideSmallGroups: z.boolean(),
  showPaymentTotal: z.boolean(),
  allowPdf: z.boolean(),
});
export type ReportConfig = z.infer<typeof ReportConfig>;

export type ReportAccess = "link" | "password" | "emails";

/** "Results: {form name}", cut to fit. */
export function defaultTitle(formTitle: string): string {
  const title = `Results: ${formTitle.trim() || "Untitled form"}`;
  return title.length > MAX_TITLE_LENGTH
    ? `${title.slice(0, MAX_TITLE_LENGTH - 1).trimEnd()}…`
    : title;
}

/** A new report: every chart-friendly question, text off. */
export function defaultConfig(schema: FormSchemaV1): ReportConfig {
  return {
    questions: schema.questions
      .filter((q) => reportKind(q) === "chart")
      .map((q) => ({ questionId: q.id })),
    dateRange: { kind: "all" },
    viewerFilters: [],
    hideSmallGroups: true,
    showPaymentTotal: false,
    allowPdf: true,
  };
}

/**
 * The config as saved, checked against the form: personal questions and
 * questions that aren't chartable or text are dropped, duplicates too,
 * text settings only stay on text questions, and viewer filters must be
 * single-choice questions in the report. Unknown question ids are kept
 * (a question deleted later simply has no card), but at most once.
 */
export function cleanConfig(config: ReportConfig, schema: FormSchemaV1): ReportConfig {
  const byId = new Map(schema.questions.map((q) => [q.id, q]));
  const seen = new Set<string>();
  const questions: ReportQuestion[] = [];
  for (const entry of config.questions) {
    if (seen.has(entry.questionId)) continue;
    const question = byId.get(entry.questionId);
    const kind = question ? reportKind(question) : "none";
    if (kind !== "chart" && kind !== "text") continue;
    seen.add(entry.questionId);
    questions.push(
      kind === "text"
        ? {
            questionId: entry.questionId,
            showText: entry.showText === true,
            ...(entry.hiddenAnswerIds?.length
              ? { hiddenAnswerIds: [...new Set(entry.hiddenAnswerIds)] }
              : {}),
          }
        : { questionId: entry.questionId },
    );
  }
  const viewerFilters = [...new Set(config.viewerFilters)]
    .filter((id) => {
      const question = byId.get(id);
      return question && FILTER_TYPES.has(question.type);
    })
    .slice(0, MAX_VIEWER_FILTERS);
  return { ...config, questions, viewerFilters };
}

/** Text questions whose answers the report shows. */
export function textShown(config: ReportConfig): string[] {
  return config.questions.filter((q) => q.showText).map((q) => q.questionId);
}

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** 22 random base62 characters (about 131 bits). */
export function newReportSlug(): string {
  let slug = "";
  while (slug.length < 22) {
    for (const byte of crypto.getRandomValues(new Uint8Array(32))) {
      // 248 = 4 × 62: reject the top bytes so every character is equally likely.
      if (byte < 248 && slug.length < 22) slug += BASE62[byte % 62];
    }
  }
  return slug;
}

export const SLUG_PATTERN = /^[A-Za-z0-9]{22}$/;

/** Lower-cased, trimmed addresses, one per line or comma; bad ones are
 * returned separately so the owner sees which. */
export function parseEmailList(text: string): { emails: string[]; invalid: string[] } {
  const emails = new Set<string>();
  const invalid: string[] = [];
  for (const raw of text.split(/[\s,;]+/)) {
    const email = raw.trim().toLowerCase();
    if (!email) continue;
    if (z.string().email().max(320).safeParse(email).success) emails.add(email);
    else invalid.push(raw.trim());
  }
  return { emails: [...emails], invalid };
}

/** The day range a date range covers, for the header ("1 Oct to 14 Dec 2026"). */
export function rangeBounds(
  range: DateRange,
  now: Date,
): { from: Date | null; to: Date | null } {
  if (range.kind === "last")
    return { from: new Date(now.getTime() - range.days * 86_400_000), to: now };
  if (range.kind === "fixed")
    return {
      from: new Date(`${range.from}T00:00:00Z`),
      to: new Date(`${range.to}T23:59:59Z`),
    };
  return { from: null, to: null };
}
