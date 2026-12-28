import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import {
  hasRecall,
  RECALL_PATTERN,
  readableRecall,
  withFallback,
} from "./recall-pattern";
import { renderRecall, type RecallSource } from "./recall";

/**
 * Answer piping in more places (P1 spec 14): earlier answers, scores and
 * URL values inside choice labels, the "Other" choice and its box, input
 * placeholders and the OK / Submit button — not only titles and endings.
 *
 * One function fills a question for a respondent, used by both form
 * layouts as they move and by the server for the creator's views (from
 * the response's own, immutable form version and its answers, so the
 * label shown is re-derived exactly rather than stored).
 */

/** A piped value in a choice or a button is cut to this length. */
export const PIPE_LABEL_MAX = 60;

const CHOICE_TYPES = new Set(["single_select", "multi_select", "dropdown"]);

/** Settings text a respondent sees in a box or on a choice. */
const SETTING_TEXT_KEYS = ["placeholder", "otherLabel", "otherPlaceholder"] as const;

function settingsOf(question: QuestionV1): Record<string, unknown> {
  return question.settings as Record<string, unknown>;
}

/** Whether anything piped-into (beyond the title) has a pipe. */
export function hasPipes(question: QuestionV1): boolean {
  const settings = settingsOf(question);
  if (hasRecall(question.buttonLabel)) return true;
  if (SETTING_TEXT_KEYS.some((k) => hasRecall(settings[k] as string | undefined)))
    return true;
  return (
    CHOICE_TYPES.has(question.type) &&
    ((settings.options as { label: string }[] | undefined) ?? []).some((o) =>
      hasRecall(o.label),
    )
  );
}

/** The question as this respondent sees it: its choices, "Other",
 * placeholders and button label filled in. Ids never change. */
export function pipeQuestion(question: QuestionV1, source: RecallSource): QuestionV1 {
  return withPipesAs(question, (text) =>
    renderRecall(text, source, { maxPipe: PIPE_LABEL_MAX }),
  );
}

/** The question with each of those texts that has a pipe put through
 * `fill`: the answers for a respondent, their names for the builder. */
export function withPipesAs(
  question: QuestionV1,
  fill: (text: string) => string,
): QuestionV1 {
  if (!hasPipes(question)) return question;
  const settings = { ...settingsOf(question) };
  for (const key of SETTING_TEXT_KEYS) {
    const text = settings[key];
    if (typeof text === "string" && hasRecall(text)) settings[key] = fill(text);
  }
  if (CHOICE_TYPES.has(question.type) && Array.isArray(settings.options)) {
    settings.options = (settings.options as { id: string; label: string }[]).map((o) =>
      hasRecall(o.label) ? { ...o, label: fill(o.label) } : o,
    );
  }
  return {
    ...question,
    ...(question.buttonLabel && hasRecall(question.buttonLabel)
      ? { buttonLabel: fill(question.buttonLabel) }
      : {}),
    settings,
  } as QuestionV1;
}

/** Every question's choices as this respondent saw them, for the
 * response views, exports, emails and the API. */
export function pipeSchema(schema: FormSchemaV1, source: RecallSource): FormSchemaV1 {
  if (!schema.questions.some(hasPipes)) return schema;
  return { ...schema, questions: schema.questions.map((q) => pipeQuestion(q, source)) };
}

/**
 * The labels a picked choice answer was shown with, in answer order
 * ("New listings in Baner"); "Other" answers read as typed. Empty for
 * anything that isn't a choice answer.
 */
export function shownLabels(question: QuestionV1, value: unknown): string[] {
  if (!CHOICE_TYPES.has(question.type)) return [];
  const options = (settingsOf(question).options as { id: string; label: string }[]) ?? [];
  const ids = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  return ids
    .filter((v): v is string => typeof v === "string")
    .map((v) =>
      v.startsWith("other:") ? v.slice(6) : (options.find((o) => o.id === v)?.label ?? v),
    );
}

/** A choice label as a template for the creator's charts:
 * "New listings in [Which area?]". */
export function labelTemplate(label: string, schema: Pick<FormSchemaV1, "questions">) {
  return readableRecall(label, schema.questions);
}

export type PipeWarning = { message: string };

/**
 * What the builder warns about in a question's choices and button (P1
 * spec 14): a pipe with no fallback that would leave the label reading
 * oddly when there's no answer, and two choices that may read the same.
 */
export function pipeWarnings(question: QuestionV1): PipeWarning[] {
  const warnings: PipeWarning[] = [];
  const labels: string[] = [];
  if (CHOICE_TYPES.has(question.type))
    labels.push(
      ...((settingsOf(question).options as { label: string }[] | undefined) ?? []).map(
        (o) => o.label,
      ),
    );
  const all = [...labels, question.buttonLabel ?? ""];
  const bare = all.some((text) =>
    [...text.matchAll(RECALL_PATTERN)].some((m) => !(m[2] ?? "").trim()),
  );
  if (bare)
    warnings.push({
      message:
        "A piped answer with no fallback disappears when there's no answer, which may leave a choice or the button reading oddly. Click it to add a fallback.",
    });
  const without = labels
    .filter(hasRecall)
    .map((l) => l.replace(RECALL_PATTERN, "").replace(/\s+/g, " ").trim().toLowerCase());
  if (new Set(without).size < without.length)
    warnings.push({
      message:
        "Two choices may read the same once answers are filled in. Both stay, each with its own id.",
    });
  return warnings;
}

/** Every text of a question a respondent sees with answers piped in:
 * title, description, choices, "Other", placeholder and button. */
export function pipeTexts(question: QuestionV1): string[] {
  const settings = settingsOf(question);
  const texts = [question.label, question.description ?? "", question.buttonLabel ?? ""];
  for (const key of [...SETTING_TEXT_KEYS, "buttonLabel"] as const) {
    const text = settings[key];
    if (typeof text === "string") texts.push(text);
  }
  if (CHOICE_TYPES.has(question.type))
    texts.push(
      ...((settings.options as { label: string }[] | undefined) ?? []).map(
        (o) => o.label,
      ),
    );
  return texts.filter(Boolean);
}

/** One pipe in one of a question's texts, for the builder's chips. */
export type PipeSlot = {
  /** Which text: "label", "description", "buttonLabel", "settings.<key>"
   * or "option:<id>". */
  field: string;
  /** Where it reads, for people: "Title", "Choice B", "Button"… */
  where: string;
  /** Its place among that text's pipes. */
  index: number;
  /** The pipe's name: "answer:q5", "score", "calc:total". */
  name: string;
  fallback: string;
  /** The whole text it sits in. */
  text: string;
};

const OPTION_KEYS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function fieldTexts(
  question: QuestionV1,
): { field: string; where: string; text: string }[] {
  const settings = settingsOf(question);
  const out = [
    { field: "label", where: "Title", text: question.label },
    { field: "description", where: "Description", text: question.description ?? "" },
  ];
  if (CHOICE_TYPES.has(question.type))
    ((settings.options as { id: string; label: string }[] | undefined) ?? []).forEach(
      (o, i) =>
        out.push({
          field: `option:${o.id}`,
          where: `Choice ${OPTION_KEYS[i] ?? i + 1}`,
          text: o.label,
        }),
    );
  const named: [string, string][] = [
    ["placeholder", "Placeholder"],
    ["otherLabel", "“Other”"],
    ["otherPlaceholder", "“Other” box"],
    ["buttonLabel", "Button"],
  ];
  for (const [key, where] of named) {
    const text = settings[key];
    if (typeof text === "string") out.push({ field: `settings.${key}`, where, text });
  }
  out.push({ field: "buttonLabel", where: "Button", text: question.buttonLabel ?? "" });
  return out.filter((f) => hasRecall(f.text));
}

/** Every pipe in a question, in reading order. */
export function pipeSlots(question: QuestionV1): PipeSlot[] {
  return fieldTexts(question).flatMap(({ field, where, text }) =>
    [...text.matchAll(RECALL_PATTERN)].map((m, index) => ({
      field,
      where,
      index,
      name: m[1],
      fallback: (m[2] ?? "").trim(),
      text,
    })),
  );
}

function setFallback(text: string, index: number, fallback: string): string {
  let i = 0;
  return text.replace(RECALL_PATTERN, (whole, name: string) =>
    i++ === index ? withFallback(`{{${name}}}`, fallback) : whole,
  );
}

/** The question with one pipe's fallback changed (empty removes it). */
export function withPipeFallback(
  question: QuestionV1,
  slot: Pick<PipeSlot, "field" | "index">,
  fallback: string,
): QuestionV1 {
  const { field, index } = slot;
  if (field === "label" || field === "description" || field === "buttonLabel") {
    const text = question[field];
    return typeof text === "string"
      ? { ...question, [field]: setFallback(text, index, fallback) }
      : question;
  }
  const settings = { ...settingsOf(question) };
  if (field.startsWith("option:")) {
    const id = field.slice("option:".length);
    settings.options = ((settings.options as { id: string; label: string }[]) ?? []).map(
      (o) => (o.id === id ? { ...o, label: setFallback(o.label, index, fallback) } : o),
    );
  } else if (field.startsWith("settings.")) {
    const key = field.slice("settings.".length);
    if (typeof settings[key] === "string")
      settings[key] = setFallback(settings[key] as string, index, fallback);
  }
  return { ...question, settings } as QuestionV1;
}

/**
 * The question as the runtime hands it to its input: piped as above,
 * and its own label and description filled in too, so every label built
 * from them (aria-label, the group's name, "Your answer to …") reads
 * "Asha", never "{{answer:q_name}}" (bug list HF-56). The one resolver
 * both form layouts use; the visible title renders the same text.
 */
export function askedQuestion(question: QuestionV1, source: RecallSource): QuestionV1 {
  const piped = pipeQuestion(question, source);
  const label = hasRecall(question.label) ? renderRecall(question.label, source) : null;
  const description = hasRecall(question.description)
    ? renderRecall(question.description, source)
    : null;
  if (label === null && description === null) return piped;
  return {
    ...piped,
    ...(label !== null ? { label } : {}),
    ...(description !== null ? { description } : {}),
  } as QuestionV1;
}
