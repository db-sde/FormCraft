import { prefillValue, supportsPrefill } from "./prefill";
import { allRules, conditionUsesQuestion, exprUsesQuestion } from "./references";
import type { FormSchemaV1 } from "./schema/v1";
import { RECALL_PATTERN } from "@/domains/logic/recall-pattern";

/**
 * Hiding a question or page on the live form (P1 spec 10). Hiding isn't
 * deleting: the question keeps its id, settings and answers, and the
 * flag is part of the published version like any other edit. A hidden
 * question is treated like one logic hides: never shown or required,
 * its answer read as empty by rules, calculations and pipes. A link
 * value for it is still saved, since owners pass data through that way.
 */

export {
  hiddenQuestionIds,
  isHiddenQuestion,
  shownQuestionCount,
  LAST_SHOWN_MESSAGE,
  hidingLeavesNothing,
  withoutHiddenAnswers,
} from "./hidden-ids";
import { hiddenQuestionIds, withoutHiddenAnswers } from "./hidden-ids";

/** Answers sent for hidden questions that a form link could have given:
 * the question takes link values and the value is a valid one. Anything
 * else sent for a hidden question is dropped. */
export function keptHiddenAnswers(
  schema: FormSchemaV1,
  answers: Record<string, unknown>,
): Record<string, unknown> {
  const hidden = hiddenQuestionIds(schema);
  const out: Record<string, unknown> = {};
  for (const q of schema.questions) {
    if (!hidden.has(q.id) || !q.prefillKey || !supportsPrefill(q)) continue;
    const value = answers[q.id];
    if (value === undefined || value === null) continue;
    const text = Array.isArray(value) ? value.join(",") : String(value);
    if (prefillValue(q, text) !== undefined) out[q.id] = value;
  }
  return out;
}

export type HiddenUse =
  | { kind: "rule"; ruleId: string; name: string; jumps: boolean }
  | { kind: "condition"; questionId: string; number: string }
  | { kind: "calculation"; name: string }
  | { kind: "pipe"; where: string; fallback: string | null }
  | { kind: "prefill"; key: string }
  | { kind: "required" };

function pipesOf(text: string | undefined, questionId: string): (string | null)[] {
  if (!text?.includes("{{")) return [];
  return [...text.matchAll(RECALL_PATTERN)]
    .filter((m) => m[1] === `answer:${questionId}`)
    .map((m) => m[2]?.trim() || null);
}

/** Everything a hidden question affects, for the builder's "Used
 * elsewhere" list. Warnings, never blocks. */
export function hiddenQuestionUses(
  schema: FormSchemaV1,
  questionId: string,
  numberOf: (id: string) => string = (id) => id,
): HiddenUse[] {
  const question = schema.questions.find((q) => q.id === questionId);
  if (!question) return [];
  const out: HiddenUse[] = [];
  allRules(schema).forEach((rule, i) => {
    const reads = rule.when ? conditionUsesQuestion(rule.when, questionId) : false;
    const jumps = rule.then.some(
      (a) => a.type === "jump_to_question" && a.questionId === questionId,
    );
    const after =
      rule.on.event === "question_answered" && rule.on.questionId === questionId;
    const sets = rule.then.some(
      (a) => a.type === "set_variable" && exprUsesQuestion(a.value, questionId),
    );
    if (reads || jumps || after || sets)
      out.push({
        kind: "rule",
        ruleId: rule.id,
        name: rule.name?.trim() || `Rule ${i + 1}`,
        jumps: jumps && !reads,
      });
  });
  for (const q of schema.questions) {
    if (q.id === questionId) continue;
    const shownIf = q.visibleIf && conditionUsesQuestion(q.visibleIf, questionId);
    const checks = (q.validations ?? []).some(
      (v) =>
        conditionUsesQuestion(v.check, questionId) ||
        (v.when !== undefined && conditionUsesQuestion(v.when, questionId)),
    );
    if (shownIf || checks)
      out.push({ kind: "condition", questionId: q.id, number: numberOf(q.id) });
  }
  for (const calc of schema.calculations ?? [])
    if (calc.expr && exprUsesQuestion(calc.expr, questionId))
      out.push({ kind: "calculation", name: calc.name });
  const texts: [string, string | undefined][] = [];
  for (const q of schema.questions) {
    if (q.id === questionId) continue;
    const settings = q.settings as Record<string, unknown>;
    const where = `question ${numberOf(q.id)}`;
    texts.push([where, q.label], [where, q.description], [where, q.buttonLabel]);
    for (const key of ["placeholder", "otherLabel", "otherPlaceholder", "buttonLabel"])
      if (typeof settings[key] === "string") texts.push([where, settings[key] as string]);
    for (const o of (settings.options as { label: string }[] | undefined) ?? [])
      texts.push([where, o.label]);
  }
  for (const e of schema.endings)
    texts.push(["an ending", e.title], ["an ending", e.description]);
  const seen = new Set<string>();
  for (const [where, text] of texts)
    for (const fallback of pipesOf(text, questionId)) {
      const key = `${where}|${fallback}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ kind: "pipe", where, fallback });
    }
  if (question.prefillKey && supportsPrefill(question))
    out.push({ kind: "prefill", key: question.prefillKey });
  if (question.required) out.push({ kind: "required" });
  return out;
}

/** Hiding and showing between two versions, for version history and
 * the publish chip. */
export function hiddenChanges(
  before: { questions: VersionQuestions["questions"] } | null,
  after: { questions: VersionQuestions["questions"] },
): { questionId: string; label: string; hidden: boolean }[] {
  const was = new Set(
    (before?.questions ?? []).filter((q) => q.hiddenFromRespondents).map((q) => q.id),
  );
  const out: { questionId: string; label: string; hidden: boolean }[] = [];
  for (const q of after.questions) {
    const now = q.hiddenFromRespondents === true;
    const existed = before?.questions.some((b) => b.id === q.id) ?? false;
    if (now !== was.has(q.id) && (existed || now))
      out.push({
        questionId: q.id,
        label:
          q.label.trim() ||
          (q.type === "page_break" ? "Page break" : "Untitled question"),
        hidden: now,
      });
  }
  return out;
}

/** What the server keeps of what was sent: nothing for a hidden
 * question, unless a link could have given it. */
export function storableAnswers<T extends Record<string, unknown>>(
  schema: FormSchemaV1,
  answers: T,
): T {
  const hidden = hiddenQuestionIds(schema);
  if (hidden.size === 0) return answers;
  return {
    ...withoutHiddenAnswers(schema, answers),
    ...keptHiddenAnswers(schema, answers),
  };
}

type VersionQuestions = {
  publishedAt: string | null;
  questions: Pick<
    FormSchemaV1["questions"][number],
    "id" | "order" | "type" | "hiddenFromRespondents" | "label"
  >[];
};

/** When each question hidden on the live form was hidden: the publish
 * time of the first version of the latest unbroken run hiding it.
 * Versions newest first; the first is the live one. */
export function hiddenSince(versions: VersionQuestions[]): Map<string, string> {
  const out = new Map<string, string>();
  const live = versions[0];
  if (!live) return out;
  for (const id of hiddenQuestionIds(live)) {
    let since = live.publishedAt;
    for (const v of versions.slice(1)) {
      if (!hiddenQuestionIds(v).has(id)) break;
      since = v.publishedAt;
    }
    if (since) out.set(id, since);
  }
  return out;
}
