import { snap } from "./slider";
import type { QuestionV1 } from "./schema/v1";
import { validateAnswer } from "@/domains/logic/validate-answer";

/**
 * Visible-answer prefill (master spec F-28): `?<key>=value` on a form's
 * link fills in the question with that key. The respondent still sees the
 * question, can change the answer, and it's validated like a typed one —
 * here before it's used, and on the server when it's saved. A value that
 * doesn't fit the question is ignored, not half-applied.
 *
 * Only visible questions are filled. Hidden URL fields are their own
 * thing (and lookups' fields are never taken from a link), so a link
 * can't set anything the respondent doesn't see.
 */

/** Types a link can fill: single values that read naturally as text. */
export const PREFILL_QUESTION_TYPES = [
  "short_text",
  "long_text",
  "email",
  "phone",
  "url",
  "number",
  "single_select",
  "multi_select",
  "dropdown",
  "yes_no",
  "date",
  "time",
  "rating",
  "opinion_scale",
  "slider",
] as const satisfies readonly QuestionV1["type"][];

/** Types holding personal details: the builder warns before letting a
 * link carry them (links end up in browser history and server logs). */
export const PERSONAL_PREFILL_TYPES = new Set<string>(["email", "phone"]);

/** Names Haikuform itself reads from a form's link. */
export const RESERVED_URL_PARAMS = new Set([
  "embed",
  "lang",
  "resume",
  "kiosk",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
]);

export const PREFILL_KEY_PATTERN = /^[a-z][a-z0-9_]{0,39}$/;

const MAX_PREFILL_LENGTH = 1000;

export function supportsPrefill(question: QuestionV1): boolean {
  return (PREFILL_QUESTION_TYPES as readonly string[]).includes(question.type);
}

function optionFor(
  options: { id: string; label: string }[],
  raw: string,
): string | undefined {
  const wanted = raw.trim().toLowerCase();
  return (
    options.find((o) => o.id === raw.trim())?.id ??
    options.find((o) => o.label.trim().toLowerCase() === wanted)?.id
  );
}

/** A link value as this question's answer, or undefined if it doesn't fit. */
export function prefillValue(question: QuestionV1, raw: string): unknown {
  const text = raw.slice(0, MAX_PREFILL_LENGTH);
  let value: unknown;
  switch (question.type) {
    case "short_text":
    case "long_text":
    case "email":
    case "phone":
    case "url":
    case "date":
    case "time":
      value = text.trim();
      break;
    case "number":
    case "rating":
    case "opinion_scale":
      value = /^-?\d+(\.\d+)?$/.test(text.trim()) ? Number(text.trim()) : undefined;
      break;
    case "slider":
      // Snapped to the nearest step within the range.
      value = /^-?\d+(\.\d+)?$/.test(text.trim())
        ? snap(question.settings, Number(text.trim()))
        : undefined;
      break;
    case "yes_no": {
      const t = text.trim().toLowerCase();
      value = ["yes", "true", "1", "y"].includes(t)
        ? true
        : ["no", "false", "0", "n"].includes(t)
          ? false
          : undefined;
      break;
    }
    case "single_select":
      value = optionFor(question.settings.options, text);
      break;
    case "dropdown":
      // Dependent dropdowns (P3 spec 57): by value. The label is filled in
      // (or a value that doesn't fit its parent dropped) once the level's
      // choices load.
      value = question.settings.dependent
        ? text.trim()
          ? { value: text.trim().slice(0, 200), label: text.trim().slice(0, 200) }
          : undefined
        : optionFor(question.settings.options, text);
      break;
    case "multi_select": {
      const ids = text
        .split(",")
        .map((part) => optionFor(question.settings.options, part));
      value = ids.every(Boolean) ? [...new Set(ids)] : undefined;
      break;
    }
    default:
      return undefined;
  }
  if (value === undefined || value === "") return undefined;
  return validateAnswer(question, value).ok ? value : undefined;
}

/** Answers a link fills in, by question id. */
export function prefillFromParams(
  questions: QuestionV1[],
  params: URLSearchParams,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const question of questions) {
    if (!question.prefillKey || !supportsPrefill(question)) continue;
    const raw = params.get(question.prefillKey);
    if (raw === null) continue;
    // A slider's link value is where the handle starts, still untouched,
    // unless the owner says prefilled values count (P1 spec 4).
    if (question.type === "slider" && !question.settings.prefillCounts) continue;
    const value = prefillValue(question, raw);
    if (value !== undefined) out[question.id] = value;
  }
  return out;
}

/** Sliders' starting positions from the form's link, by question id. */
export function sliderStartsFromParams(
  questions: QuestionV1[],
  params: URLSearchParams,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const question of questions) {
    if (question.type !== "slider" || !question.prefillKey) continue;
    if (question.settings.prefillCounts) continue;
    const raw = params.get(question.prefillKey);
    if (raw === null) continue;
    const value = prefillValue(question, raw);
    if (typeof value === "number") out[question.id] = value;
  }
  return out;
}

/** The form with those starting positions put on its sliders. */
export function withSliderStarts<T extends { questions: QuestionV1[] }>(
  schema: T,
  starts: Record<string, number>,
): T {
  if (Object.keys(starts).length === 0) return schema;
  return {
    ...schema,
    questions: schema.questions.map((q) =>
      q.type === "slider" && starts[q.id] !== undefined
        ? // A link value beats the default (P1 spec 15); here it only
          // places the handle, so it's a suggestion.
          { ...q, default: { value: starts[q.id], mode: "suggest" as const } }
        : q,
    ),
  };
}
