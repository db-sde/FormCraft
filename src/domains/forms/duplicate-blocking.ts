import { z } from "zod";
import { safeText } from "./schema/primitives";
import type { FormSchemaV1, QuestionV1 as Question } from "./schema";

/**
 * Duplicate response blocking (P1 spec 8): one method per form, kept on
 * the form row (not in its schema), so a change applies at once.
 */
export const REPEAT_METHODS = ["answer", "browser", "ip"] as const;
export type RepeatMethod = (typeof REPEAT_METHODS)[number];

export const REPEAT_WINDOWS = ["all", "24h", "7d", "30d"] as const;
export type RepeatWindow = (typeof REPEAT_WINDOWS)[number];

export const REPEAT_MESSAGE_MAX = 300;
export const DEFAULT_REPEAT_MESSAGE = "We already have your response. Thank you!";

export const DuplicateBlockingSettings = z.object({
  method: z.enum(REPEAT_METHODS),
  /** For "answer": the question whose answer is matched. */
  questionId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,64}$/)
    .optional(),
  window: z.enum(REPEAT_WINDOWS).default("all"),
  /** Pipes allowed; empty means the default message. */
  message: safeText(REPEAT_MESSAGE_MAX).optional(),
  /** A saved partial answer counts as sent. */
  countPartial: z.boolean().optional(),
});
export type DuplicateBlocking = z.infer<typeof DuplicateBlockingSettings>;

/** The stored setting, or null when it's off or unreadable. */
export function readDuplicateBlocking(raw: unknown): DuplicateBlocking | null {
  if (!raw) return null;
  const parsed = DuplicateBlockingSettings.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function repeatMessage(settings: Pick<DuplicateBlocking, "message">): string {
  return settings.message?.trim() || DEFAULT_REPEAT_MESSAGE;
}

const WINDOW_MS: Record<RepeatWindow, number | null> = {
  all: null,
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

/** The earliest time an earlier response still counts, or null for all. */
export function repeatSince(window: RepeatWindow, now = new Date()): string | null {
  const ms = WINDOW_MS[window];
  return ms === null ? null : new Date(now.getTime() - ms).toISOString();
}

export const REPEAT_WINDOW_LABEL: Record<RepeatWindow, string> = {
  all: "All responses to this form",
  "24h": "The last 24 hours",
  "7d": "The last 7 days",
  "30d": "The last 30 days",
};

/** Question types an answer can be matched on. */
export const MATCHABLE_TYPES = new Set<Question["type"]>([
  "email",
  "phone",
  "short_text",
  "url",
  "number",
]);

/** Why a question can't be the one matched, or null when it can. */
export function matchProblem(question: Question): string | null {
  if (!MATCHABLE_TYPES.has(question.type))
    return "Not an Email, Phone, Short answer, Link or Number question";
  if (!question.required) return "Not required, so some people could leave it empty";
  if (question.hiddenFromRespondents) return "Hidden from respondents";
  return null;
}

export function matchableQuestions(schema: FormSchemaV1): Question[] {
  return schema.questions.filter((q) => matchProblem(q) === null);
}

/** The question an "answer" setting matches on, when the form still has
 * it and it can be matched. */
export function matchQuestion(
  schema: FormSchemaV1,
  settings: DuplicateBlocking | null,
): Question | null {
  if (settings?.method !== "answer" || !settings.questionId) return null;
  const question = schema.questions.find((q) => q.id === settings.questionId);
  return question && matchProblem(question) === null ? question : null;
}
