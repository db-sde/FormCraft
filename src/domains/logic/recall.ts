import { UPLOAD_ANSWER_TYPES } from "@/domains/forms/schema/question-types";
import type { Value } from "@/domains/forms/schema/logic-model";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { formatAnswerValue } from "@/domains/responses/format";
import { evaluateCalculations, formatCalculation, type CalcValues } from "./calculations";
import { hasRecall, readableRecall, RECALL_PATTERN } from "./recall-pattern";
import { isTicked } from "@/domains/forms/toggles";
import { isHiddenQuestion } from "@/domains/forms/hidden-ids";
import { activeOutcomes, outcomesOf, type SavedOutcome } from "@/domains/quiz/outcomes";

export {
  hasRecall,
  readableRecall,
  RECALL_PATTERN,
  PIPE_FALLBACK_MAX,
  withFallback,
} from "./recall-pattern";

/**
 * Recall / dynamic text: `{{score}}` (a variable, calculation or URL
 * field by name; `{{calc:total}}` also names a calculation) and
 * `{{answer:QUESTION_ID}}` (a respondent's answer, formatted as in
 * the dashboard). Output is plain text — callers render it as text (React
 * escapes it), never as HTML. Unknown names render as nothing rather
 * than showing braces to a respondent.
 */

export type RecallSource = {
  schema: FormSchemaV1;
  answers: Record<string, unknown>;
  /** By variable id. */
  variables: Record<string, Value>;
  hidden: Record<string, string>;
  /** Calculation values by id; worked out from the answers when absent. */
  calcs?: CalcValues;
  /** Outcome quizzes (P3 spec 56): the response's outcome, once known
   * (endings and emails). */
  outcome?: SavedOutcome | null;
  /** Reward games (P3 spec 58): the prize won and its code, and the
   * points earned, once known (endings and emails). */
  reward?: { prize: string; code: string | null } | null;
  gamePoints?: number | null;
};

/** {{reward.prize}}, {{reward.code}} and {{game.points}} (P3 spec 58). */
export const REWARD_TOKENS = [
  { token: "{{reward.prize}}", label: "Prize won" },
  { token: "{{reward.code}}", label: "Coupon code won" },
  { token: "{{game.points}}", label: "Game points" },
] as const;

const calcCache = new WeakMap<RecallSource, CalcValues>();

function calcsOf(source: RecallSource): CalcValues {
  if (source.calcs) return source.calcs;
  let values = calcCache.get(source);
  if (!values) {
    values = evaluateCalculations(source.schema, {
      answers: source.answers,
      variables: source.variables,
      hidden: source.hidden,
    });
    calcCache.set(source, values);
  }
  return values;
}

export function formatValue(value: Value | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isInteger(value)
      ? String(value)
      : value.toLocaleString("en-US", { maximumFractionDigits: 2, useGrouping: false });
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ");
  return value;
}

/** "Baner", "Baner and Wakad", "Baner, Wakad and Aundh" (P1 spec 14). */
export function listText(parts: string[]): string {
  const items = parts.map((p) => p.trim()).filter(Boolean);
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** An option's label as text inside another one: its own pipes dropped. */
const plainLabel = (label: string) =>
  label
    .replace(RECALL_PATTERN, (_m, _t: string, fallback?: string) => fallback ?? "")
    .trim();

function lookup(token: string, source: RecallSource): string {
  if (token.startsWith("answer:")) {
    const questionId = token.slice("answer:".length);
    const question = source.schema.questions.find((q) => q.id === questionId);
    // Hidden on the live form (P1 spec 10): its fallback shows.
    if (!question || isHiddenQuestion(source.schema, questionId)) return "";
    const value = source.answers[questionId];
    // A ticked checkbox reads as "Yes" in text (P1 spec 16).
    if (question.type === "checkbox") return isTicked(value) ? "Yes" : "";
    // Several picks read as a list (P1 spec 14).
    if (question.type === "multi_select" && Array.isArray(value)) {
      return listText(
        value.map((v) =>
          typeof v === "string" && v.startsWith("other:")
            ? v.slice(6)
            : plainLabel(question.settings.options.find((o) => o.id === v)?.label ?? ""),
        ),
      );
    }
    if (
      (question.type === "single_select" || question.type === "dropdown") &&
      typeof value === "string" &&
      !value.startsWith("other:")
    ) {
      const option = question.settings.options.find((o) => o.id === value);
      if (option) return plainLabel(option.label);
    }
    return formatAnswerValue(question, value);
  }
  if (token === "reward.prize") return source.reward?.prize ?? "";
  if (token === "reward.code") return source.reward?.code ?? "";
  if (token === "game.points") {
    return source.gamePoints === null || source.gamePoints === undefined
      ? ""
      : String(source.gamePoints);
  }
  if (
    outcomesOf(source.schema) &&
    (token === "outcome" || token.startsWith("outcome."))
  ) {
    return outcomeText(token, source);
  }
  const name = token.startsWith("calc:") ? token.slice("calc:".length) : token;
  const calc = (source.schema.calculations ?? []).find((c) => c.name === name);
  if (calc) return formatCalculation(calcsOf(source)[calc.id] ?? 0, calc.format);
  if (token.startsWith("calc:")) return "";
  const variable = (source.schema.variables ?? []).find((v) => v.name === token);
  if (variable) return formatValue(source.variables[variable.id]);
  return source.hidden[token] ?? "";
}

/** {{outcome}}, {{outcome.description}} and {{outcome.points.KEY}}, in
 * the source's language (its schema is the translated one). */
function outcomeText(token: string, source: RecallSource): string {
  const outcome = source.outcome;
  if (!outcome) return "";
  if (token.startsWith("outcome.points.")) {
    const points = outcome.points[token.slice("outcome.points.".length)];
    return points === undefined ? "" : String(points);
  }
  const own = outcome.key
    ? source.schema.outcomes?.list.find((o) => o.key === outcome.key)
    : undefined;
  if (token === "outcome.description") return own?.description ?? "";
  return own?.label ?? outcome.label;
}

/** The outcome tokens a form offers (only at endings and in emails). */
function outcomeTokens(schema: FormSchemaV1): { token: string; label: string }[] {
  const outcomes = outcomesOf(schema);
  if (!outcomes) return [];
  return [
    { token: "{{outcome}}", label: "Outcome" },
    { token: "{{outcome.description}}", label: "Outcome description" },
    ...activeOutcomes(outcomes).map((o) => ({
      token: `{{outcome.points.${o.key}}}`,
      label: `Points: ${o.label}`,
    })),
  ];
}

export type RecallOptions = {
  /** Cut each filled-in value to this many characters, with "…": choice
   * and button labels use 60 (P1 spec 14). Titles keep the whole value. */
  maxPipe?: number;
};

function clip(value: string, max: number | undefined): string {
  if (!max || value.length <= max) return value;
  return `${value.slice(0, max - 1).trimEnd()}…`;
}

/**
 * Fills each pipe with the answer, or the pipe's fallback when there's
 * none (P1 spec 14). A pipe with neither disappears and takes the space
 * before it along: "New listings in {{answer:q5}}" reads "New listings
 * in", and "Thanks, {{answer:q1}}." reads "Thanks.". Always plain text:
 * callers render it as text, never as HTML.
 */
export function renderRecall(
  text: string,
  source: RecallSource,
  options?: RecallOptions,
): string;
export function renderRecall(
  text: string | undefined,
  source: RecallSource,
  options?: RecallOptions,
): string | undefined;
export function renderRecall(
  text: string | undefined,
  source: RecallSource,
  options: RecallOptions = {},
) {
  if (!text || !hasRecall(text)) return text;
  let out = "";
  let last = 0;
  for (const match of text.matchAll(RECALL_PATTERN)) {
    const start = match.index ?? 0;
    out += text.slice(last, start);
    last = start + match[0].length;
    const filled = lookup(match[1], source).trim() || (match[2] ?? "").trim();
    if (filled) {
      out += clip(filled, options.maxPipe);
      continue;
    }
    // Empty: drop one space on the left when the right is a space, a
    // punctuation mark or the end, so no gap or dangling space is left.
    const next = text[last];
    if (/, $/.test(out) && (next === undefined || /[.!?]/.test(next))) {
      // "Thanks, {{name}}." with no name reads "Thanks."
      out = out.slice(0, -2);
    } else if (/ $/.test(out) && (next === undefined || /[\s.,!?;:)]/.test(next))) {
      out = out.slice(0, -1);
    } else if (out === "" && next === " ") {
      last += 1;
    }
  }
  out += text.slice(last);
  return out;
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

/** For links (an ending's redirect): each value is URL-encoded, and the
 * result must keep the creator's own host — otherwise a crafted link
 * (`?site=evil.example`) could send respondents anywhere — so a value
 * that would change the host is dropped. */
export function renderRecallUrl(url: string, source: RecallSource): string {
  if (!hasRecall(url)) return url;
  const bare = url.replace(RECALL_PATTERN, "");
  const rendered = url.replace(RECALL_PATTERN, (_m, token: string, fallback?: string) =>
    encodeURIComponent(lookup(token, source).trim() || (fallback ?? "").trim()),
  );
  const expected = hostOf(bare);
  return expected !== null && hostOf(rendered) === expected ? rendered : bare;
}

/** Tokens a creator can insert, for the builder's picker. */
export function recallTokens(
  schema: FormSchemaV1,
): { token: string; label: string; sample?: string }[] {
  return [
    ...outcomeTokens(schema),
    ...(schema.calculations ?? []).map((c) => ({
      token: `{{calc:${c.name}}}`,
      label: `${c.name} (calculation)`,
    })),
    ...(schema.variables ?? []).map((v) => ({ token: `{{${v.name}}}`, label: v.name })),
    ...(schema.hiddenFields ?? []).map((h) => ({
      token: `{{${h.name}}}`,
      label: `${h.name} (URL)`,
    })),
    ...[...schema.questions]
      .sort((a, b) => a.order - b.order)
      .filter(
        (q) =>
          q.type !== "welcome_screen" &&
          q.type !== "statement" &&
          q.type !== "page_break" &&
          !UPLOAD_ANSWER_TYPES.has(q.type),
      )
      .map((q) => {
        // A likely answer, for the builder's "Shows as …" (P1 spec 14).
        const first = (q.settings as { options?: { label: string }[] }).options?.[0];
        return {
          token: `{{answer:${q.id}}}`,
          // A label with its own pipe reads as the question it recalls
          // (retest N-1: the picker showed "{{answer:q_…}}").
          label: readableRecall(q.label, schema.questions) || "Untitled question",
          ...(first?.label ? { sample: plainLabel(first.label) } : {}),
        };
      }),
  ];
}

/**
 * Placeholders in `text` that would show as blank (QA FC15-41): a name
 * that's no score or URL field, an answer id that's no question, or an
 * answer to a question that comes later (or is this one). Each is
 * returned as written, braces included.
 */
export function unknownRecallTokens(
  text: string | undefined,
  schema: FormSchemaV1,
  /** Where the text is: answers from here on aren't given yet. */
  atQuestionId?: string,
): string[] {
  if (!text || !hasRecall(text)) return [];
  const ordered = [...schema.questions].sort((a, b) => a.order - b.order);
  const at = atQuestionId ? ordered.findIndex((q) => q.id === atQuestionId) : -1;
  const names = new Set([
    ...(schema.variables ?? []).map((v) => v.name),
    ...(schema.hiddenFields ?? []).map((h) => h.name),
    ...(schema.calculations ?? []).flatMap((c) => [c.name, `calc:${c.name}`]),
    // The outcome is known at endings and in emails only.
    ...(at === -1 ? outcomeTokens(schema).map((t) => t.token.slice(2, -2)) : []),
    // So are a reward game's prize and code and the points (P3 spec 58).
    ...(at === -1 ? REWARD_TOKENS.map((t) => t.token.slice(2, -2)) : []),
  ]);
  const unknown: string[] = [];
  for (const match of text.matchAll(RECALL_PATTERN)) {
    const token = match[1];
    if (token.startsWith("answer:")) {
      const index = ordered.findIndex((q) => q.id === token.slice("answer:".length));
      if (index === -1 || (at !== -1 && index >= at)) unknown.push(match[0]);
    } else if (!names.has(token)) unknown.push(match[0]);
  }
  // Something that looks meant as recall but isn't the pattern ({{ Your name }}).
  for (const loose of text.match(/\{\{[^}]*\}\}/g) ?? []) {
    if (!new RegExp(RECALL_PATTERN.source).test(loose)) unknown.push(loose);
  }
  return [...new Set(unknown)];
}

/** What the builder's recall menu offers at a question: answers to the
 * questions before it, scores and URL fields. */
export function recallChoices(
  schema: FormSchemaV1,
  atQuestionId?: string,
): { token: string; label: string; sample?: string }[] {
  const ordered = [...schema.questions].sort((a, b) => a.order - b.order);
  const at = atQuestionId ? ordered.findIndex((q) => q.id === atQuestionId) : -1;
  const earlier = new Set(
    (at === -1 ? ordered : ordered.slice(0, at)).map((q) => `{{answer:${q.id}}}`),
  );
  const offered = recallTokens(schema).filter(
    (t) =>
      (!t.token.startsWith("{{answer:") || earlier.has(t.token)) &&
      (at === -1 || !t.token.startsWith("{{outcome")),
  );
  // Earlier answers first, in form order: what "@" is mostly for.
  // Scores, URL fields and calculations follow (bug list HF-72: a
  // calculation was highlighted when the menu opened).
  const answers = offered.filter((t) => t.token.startsWith("{{answer:"));
  return [...answers, ...offered.filter((t) => !t.token.startsWith("{{answer:"))];
}
