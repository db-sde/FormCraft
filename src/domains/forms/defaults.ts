import type { FormSchemaV1, QuestionV1 } from "./schema/v1";
import { todayIso } from "./date-question";
import { hasAnswer, validateAnswer } from "@/domains/logic/validate-answer";
import { hasRecall } from "@/domains/logic/recall-pattern";
import { isSwitch } from "./toggles";

/**
 * Default answers (P1 spec 15): a question can start with an answer in
 * it. "save" keeps it as the answer when left as it is: it's in the
 * answers from the start, so logic and calculations see it, and the
 * server stores it when nothing is sent. "suggest" only shows it: the
 * question counts as unanswered until touched.
 *
 * Precedence, strongest first: what they typed or picked, a value from
 * the link, a saved partial answer, the default.
 */

export type DefaultValue = NonNullable<QuestionV1["default"]>;

/** Types that can have a default. Not file upload, signature, payment,
 * address or calculations (and nothing that isn't a single answer). */
export const DEFAULT_QUESTION_TYPES = [
  "short_text",
  "long_text",
  "number",
  "email",
  "phone",
  "url",
  "date",
  "single_select",
  "multi_select",
  "dropdown",
  "yes_no",
  "rating",
  "opinion_scale",
  "slider",
] as const satisfies readonly QuestionV1["type"][];

const SUPPORTED = new Set<string>(DEFAULT_QUESTION_TYPES);

export function supportsDefault(question: Pick<QuestionV1, "type">): boolean {
  // Dependent dropdowns (P3 spec 57) take a prefilled value instead.
  const settings = (question as { settings?: { dependent?: unknown } }).settings;
  if (question.type === "dropdown" && settings?.dependent) return false;
  return SUPPORTED.has(question.type);
}

function isToday(value: DefaultValue["value"]): value is { kind: "today" } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A question's default, including the one a switch has without being
 * given one: off, kept as the answer (P1 spec 16). */
export function effectiveDefault(question: QuestionV1): DefaultValue | undefined {
  if (question.default) return question.default;
  return isSwitch(question) ? { value: false, mode: "save" } : undefined;
}

/** The default as an answer: "today" becomes the date `today` (the
 * respondent's, in the browser). Undefined when there's none. */
export function defaultAnswer(question: QuestionV1, today: string = todayIso()): unknown {
  const d = effectiveDefault(question);
  if (!d || !supportsDefault(question)) return undefined;
  if (isToday(d.value)) return today;
  // An empty default (being typed in the builder) is no default.
  return hasAnswer({ ...question, required: false } as QuestionV1, d.value)
    ? d.value
    : undefined;
}

/** What's wrong with a question's default, for the builder and the draft
 * check; null when it's fine (or there's none). */
export function defaultProblem(question: QuestionV1): string | null {
  const d = question.default;
  if (!d) return null;
  if (!supportsDefault(question)) return "This type of question can't have a default.";
  if (isToday(d.value)) {
    return question.type === "date" ? null : "Only a date can default to today.";
  }
  if (typeof d.value === "string" && hasRecall(d.value)) {
    return "A default can't use answers from other questions.";
  }
  const asOptional = { ...question, required: false } as QuestionV1;
  // Empty: not used (see defaultAnswer), so nothing to refuse.
  if (!hasAnswer(asOptional, d.value)) return null;
  const result = validateAnswer(asOptional, d.value);
  return result.ok ? null : `The default isn't a valid answer: ${result.message}`;
}

/** Answers with every "save" default filled in where nothing else is.
 * Used for where the form opens and, on the server, for what's stored. */
export function withSavedDefaults(
  questions: readonly QuestionV1[],
  answers: Record<string, unknown>,
  today: string = todayIso(),
): Record<string, unknown> {
  let next: Record<string, unknown> | null = null;
  for (const q of questions) {
    if (effectiveDefault(q)?.mode !== "save" || answers[q.id] !== undefined) continue;
    const value = defaultAnswer(q, today);
    if (value === undefined) continue;
    next ??= { ...answers };
    next[q.id] = value;
  }
  return next ?? answers;
}

/** The value a "suggest" default shows before it's touched, if any. */
export function suggestedAnswer(
  question: QuestionV1,
  today: string = todayIso(),
): unknown {
  return effectiveDefault(question)?.mode === "suggest"
    ? defaultAnswer(question, today)
    : undefined;
}

function same(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return (
      a.length === b.length &&
      [...a].sort().join("\u0000") === [...b].sort().join("\u0000")
    );
  }
  if (typeof a === "string" && typeof b === "string") return a.trim() === b.trim();
  return a === b;
}

/** Whether a stored answer is the question's default, for "Kept the
 * default" in exports and analytics; null when the question has none.
 * A "today" default compares with the day the response was started
 * (`startedOn`, YYYY-MM-DD); without it, null. */
export function keptDefault(
  question: QuestionV1,
  value: unknown,
  startedOn?: string,
): boolean | null {
  const d = question.default;
  if (!d || !supportsDefault(question)) return null;
  if (isToday(d.value)) return startedOn ? same(value, startedOn) : null;
  return same(value, d.value);
}

/** Sliders' "starting position" (P1 spec 4) is a "suggest" default now:
 * forms saved before keep working, read the new way. */
export function migrateSliderStarts(schema: FormSchemaV1): FormSchemaV1 {
  let changed = false;
  const questions = schema.questions.map((q) => {
    if (q.type !== "slider") return q;
    const start = q.settings.start;
    if (start === null || start === undefined) return q;
    changed = true;
    const settings = { ...q.settings };
    delete settings.start;
    return {
      ...q,
      settings,
      default: q.default ?? { value: start, mode: "suggest" as const },
    };
  });
  return changed ? { ...schema, questions } : schema;
}

/** Where a slider's handle rests untouched: its suggested default. */
export function sliderRestingValue(
  question: Extract<QuestionV1, { type: "slider" }>,
): number | null {
  const d = question.default;
  if (d && typeof d.value === "number") return d.value;
  const legacy = question.settings.start;
  return legacy === null || legacy === undefined ? null : legacy;
}

/** The builder list's tag for a question's default, e.g. "default 2". */
export function defaultTagText(question: QuestionV1): string | null {
  const d = question.default;
  if (!d || !supportsDefault(question)) return null;
  const v = d.value;
  if (isSwitch(question)) return v === true ? "starts on" : null;
  if (typeof v === "object" && !Array.isArray(v)) return "default today";
  const options =
    "options" in question.settings
      ? ((question.settings as { options?: { id: string; label: string }[] }).options ??
        [])
      : [];
  const label = (id: string) => options.find((o) => o.id === id)?.label ?? id;
  let text: string;
  if (Array.isArray(v)) text = v.map(label).join(", ");
  else if (typeof v === "boolean")
    text =
      question.type === "yes_no"
        ? v
          ? question.settings.yesLabel || "Yes"
          : question.settings.noLabel || "No"
        : String(v);
  else if (typeof v === "string") text = options.length ? label(v) : v;
  else text = String(v);
  if (!text.trim()) return null;
  return `default ${text.length > 24 ? `${text.slice(0, 23)}…` : text}`;
}
