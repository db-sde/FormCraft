import { readableTitle } from "@/domains/logic/recall-pattern";
import { endingTitleFor } from "@/domains/quiz/outcomes";
import { nanoid } from "nanoid";
import type { ActionV1, Condition, RuleV1 } from "./schema/logic-model";
import type { FormSchemaV1, QuestionV1 } from "./schema/v1";
import { allRules, conditionUsesQuestion, rulesBrokenByOptionChange } from "./references";

/**
 * Jumps set on an answer (builder fixes §1–2, §7–8): "if 3 is “Sales”,
 * go to 4". They are ordinary rules, read and written here so the
 * canvas, the right panel and the Logic panel show the same thing. A
 * rule counts as an answer's jump when it runs after that question,
 * checks only that one option, and does only one navigation.
 */

export type JumpTarget =
  | { kind: "question"; questionId: string }
  | { kind: "ending"; endingId: string }
  /** The question it went to was deleted, or none was picked yet. */
  | { kind: "unset"; was?: string };

export type AnswerJump = { ruleId: string; optionId: string; target: JumpTarget };

/** Question types whose options are edited on the canvas and can jump. */
export const ANSWER_JUMP_TYPES = new Set(["single_select", "multi_select", "dropdown"]);

function questionOf(schema: FormSchemaV1, id: string): QuestionV1 | undefined {
  return schema.questions.find((q) => q.id === id);
}

function isMulti(q: QuestionV1 | undefined): boolean {
  return q?.type === "multi_select";
}

/** The one option this rule's condition checks on `questionId`, if that
 * is all it checks. */
function checkedOption(rule: RuleV1, questionId: string): string | null {
  if (rule.on.event !== "question_answered" || rule.on.questionId !== questionId) {
    return null;
  }
  const when = rule.when;
  if (!when || when.type !== "compare") return null;
  if (when.left.type !== "answer" || when.left.questionId !== questionId) return null;
  if (when.left.field) return null;
  if (!["eq", "contains", "any_of"].includes(when.op)) return null;
  if (when.right?.type !== "literal") return null;
  const value = when.right.value;
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.length === 1 && typeof value[0] === "string") {
    return value[0];
  }
  return null;
}

function targetOf(action: ActionV1): JumpTarget | null {
  if (action.type === "jump_to_question") {
    return { kind: "question", questionId: action.questionId };
  }
  if (action.type === "jump_to_ending")
    return { kind: "ending", endingId: action.endingId };
  if (action.type === "jump_unset") return { kind: "unset", was: action.was };
  return null;
}

export function actionFor(target: JumpTarget): ActionV1 {
  if (target.kind === "question") {
    return { type: "jump_to_question", questionId: target.questionId };
  }
  if (target.kind === "ending")
    return { type: "jump_to_ending", endingId: target.endingId };
  return target.was ? { type: "jump_unset", was: target.was } : { type: "jump_unset" };
}

/** Every answer jump after this question, in rule order. */
export function answerJumps(schema: FormSchemaV1, questionId: string): AnswerJump[] {
  const out: AnswerJump[] = [];
  for (const rule of allRules(schema)) {
    if (rule.disabled || rule.then.length !== 1) continue;
    const optionId = checkedOption(rule, questionId);
    const target = optionId ? targetOf(rule.then[0]!) : null;
    if (optionId && target) out.push({ ruleId: rule.id, optionId, target });
  }
  return out;
}

/** The jump an answer has: the first one, as the engine runs the first
 * navigation that matches. */
export function jumpForOption(
  schema: FormSchemaV1,
  questionId: string,
  optionId: string,
): AnswerJump | undefined {
  return answerJumps(schema, questionId).find((j) => j.optionId === optionId);
}

/** Rules as one list (legacy ones move into `rules`, keeping their ids),
 * the same way the Logic panel saves. */
function withRules(schema: FormSchemaV1, rules: RuleV1[]): FormSchemaV1 {
  return { ...schema, logic: [], rules };
}

function answerCondition(schema: FormSchemaV1, questionId: string, optionId: string) {
  const condition: Condition = {
    type: "compare",
    left: { type: "answer", questionId },
    op: isMulti(questionOf(schema, questionId)) ? "contains" : "eq",
    right: { type: "literal", value: optionId },
  };
  return condition;
}

/** Sets (or replaces) the jump for one answer. */
export function setAnswerJump(
  schema: FormSchemaV1,
  questionId: string,
  optionId: string,
  target: JumpTarget,
): FormSchemaV1 {
  const rules = allRules(schema);
  const existing = jumpForOption(schema, questionId, optionId);
  if (existing) {
    return withRules(
      schema,
      rules.map((r) =>
        r.id === existing.ruleId ? { ...r, then: [actionFor(target)] } : r,
      ),
    );
  }
  return withRules(schema, [
    ...rules,
    {
      id: `rule_${nanoid(8)}`,
      on: { event: "question_answered", questionId },
      when: answerCondition(schema, questionId, optionId),
      then: [actionFor(target)],
    },
  ]);
}

export function removeRule(schema: FormSchemaV1, ruleId: string): FormSchemaV1 {
  return withRules(
    schema,
    allRules(schema).filter((r) => r.id !== ruleId),
  );
}

function optionIds(schema: FormSchemaV1, questionId: string): string[] {
  const options = (
    questionOf(schema, questionId)?.settings as { options?: { id: string }[] }
  )?.options;
  return options?.map((o) => o.id) ?? [];
}

/** Rules that check this answer: they go with it if it's deleted. */
export function rulesCheckingOption(
  schema: FormSchemaV1,
  questionId: string,
  optionId: string,
): string[] {
  const remaining = new Set(
    optionIds(schema, questionId).filter((id) => id !== optionId),
  );
  return rulesBrokenByOptionChange(schema, questionId, remaining);
}

/** Deletes an answer and the rules that check it (its jump among them). */
export function removeOptionAndJumps(
  schema: FormSchemaV1,
  questionId: string,
  optionId: string,
): FormSchemaV1 {
  const ruleIds = new Set(rulesCheckingOption(schema, questionId, optionId));
  const questions = schema.questions.map((q) => {
    if (q.id !== questionId) return q;
    const settings = q.settings as { options?: { id: string }[] };
    if (!settings.options) return q;
    return {
      ...q,
      settings: {
        ...settings,
        options: settings.options.filter((o) => o.id !== optionId),
      },
    } as QuestionV1;
  });
  const next = { ...schema, questions };
  return ruleIds.size === 0
    ? next
    : withRules(
        next,
        allRules(next).filter((r) => !ruleIds.has(r.id)),
      );
}

/** Questions a jump after `questionId` may go to: later ones only, so
 * nobody is sent round in a loop. Page breaks aren't steps. */
export function laterQuestions(schema: FormSchemaV1, questionId: string) {
  const ordered = numbered(schema);
  const at = ordered.findIndex((e) => e.question.id === questionId);
  return ordered
    .slice(at + 1)
    .filter(
      (e) => e.question.type !== "page_break" && e.question.type !== "welcome_screen",
    );
}

/** Questions in order with their numbers (the welcome screen and page
 * breaks have none), as the builder shows them. */
export function numbered(schema: FormSchemaV1) {
  let n = 0;
  return [...schema.questions]
    .sort((a, b) => a.order - b.order)
    .map((question) => ({
      question,
      number:
        question.type === "welcome_screen" || question.type === "page_break" ? 0 : ++n,
    }));
}

export function questionTitle(schema: FormSchemaV1, id: string, max = 40): string {
  const entry = numbered(schema).find((e) => e.question.id === id);
  if (!entry) return "a deleted question";
  const label = readableTitle(
    entry.question.label,
    schema.questions,
    "Untitled question",
  );
  const short = label.length > max ? `${label.slice(0, max - 1)}…` : label;
  return entry.number ? `${entry.number} · ${short}` : short;
}

export function numberOf(schema: FormSchemaV1, id: string): number {
  return numbered(schema).find((e) => e.question.id === id)?.number ?? 0;
}

export function optionLabel(schema: FormSchemaV1, questionId: string, optionId: string) {
  const options = (
    questionOf(schema, questionId)?.settings as {
      options?: { id: string; label: string }[];
    }
  )?.options;
  return options?.find((o) => o.id === optionId)?.label.trim() || "this answer";
}

export function endingTitle(schema: FormSchemaV1, endingId: string): string {
  const ending = schema.endings.find((e) => e.id === endingId);
  return readableTitle(
    ending ? endingTitleFor(schema, ending) : "",
    schema.questions,
    "an ending",
  );
}

/** What the jump does, in a few words: "go to 5 · Rate us", "end with
 * “Let's talk”". */
export function describeTarget(schema: FormSchemaV1, target: JumpTarget): string {
  if (target.kind === "question")
    return `go to ${questionTitle(schema, target.questionId)}`;
  if (target.kind === "ending")
    return `end with “${endingTitle(schema, target.endingId)}”`;
  return target.was
    ? `go to “${readableTitle(target.was, schema.questions)}”, which was deleted`
    : "go nowhere yet";
}

/** The rule read back as a sentence: "After 3, if 3 is “Sales”, go to
 * 4 · How big is your team?" */
export function describeAnswerJump(
  schema: FormSchemaV1,
  questionId: string,
  optionId: string,
  target: JumpTarget,
): string {
  const n = numberOf(schema, questionId);
  const verb = isMulti(questionOf(schema, questionId)) ? "includes" : "is";
  return `After ${n}, if ${n} ${verb} “${optionLabel(schema, questionId, optionId)}”, ${describeTarget(schema, target)}`;
}

/** Rules with a jump that has nowhere to go: the form's logic issues. */
export function unsetJumps(schema: FormSchemaV1): {
  ruleId: string;
  questionId: string | null;
  optionId: string | null;
  was?: string;
}[] {
  const out = [];
  for (const rule of allRules(schema)) {
    if (rule.disabled) continue;
    const action = rule.then.find((a) => a.type === "jump_unset");
    if (!action || action.type !== "jump_unset") continue;
    const questionId = rule.on.event === "question_answered" ? rule.on.questionId : null;
    out.push({
      ruleId: rule.id,
      questionId,
      optionId: questionId ? checkedOption(rule, questionId) : null,
      was: action.was,
    });
  }
  return out;
}

/** Does this rule only *go to* `questionId` (and not check it or run
 * after it)? Then deleting the question keeps the rule. */
function onlyJumpsTo(rule: RuleV1, questionId: string): boolean {
  const jumps = rule.then.some(
    (a) => a.type === "jump_to_question" && a.questionId === questionId,
  );
  if (!jumps) return false;
  const reads =
    (rule.on.event === "question_answered" && rule.on.questionId === questionId) ||
    (rule.when !== undefined && conditionUsesQuestion(rule.when, questionId)) ||
    rule.then.some(
      (a) =>
        a.type === "set_variable" && JSON.stringify(a.value).includes(`"${questionId}"`),
    );
  return !reads;
}

/** Rules that would keep a jump with nowhere to go if `questionId` were
 * deleted. */
export function jumpsLeftUnset(schema: FormSchemaV1, questionId: string): string[] {
  return allRules(schema)
    .filter((r) => onlyJumpsTo(r, questionId))
    .map((r) => r.id);
}

/**
 * Before a question is deleted: rules that only *jump to* it keep their
 * condition, and the jump becomes one with nowhere to go (builder fixes
 * §8), rather than vanishing with the question. Rules that check it or
 * run after it still go, as before.
 */
export function unsetJumpsTo(schema: FormSchemaV1, questionId: string): FormSchemaV1 {
  const question = questionOf(schema, questionId);
  if (!question) return schema;
  const ids = new Set(jumpsLeftUnset(schema, questionId));
  if (ids.size === 0) return schema;
  const was = (question.label.trim() || "Untitled question").slice(0, 200);
  return withRules(
    schema,
    allRules(schema).map((rule) =>
      ids.has(rule.id)
        ? {
            ...rule,
            then: rule.then.map((a) =>
              a.type === "jump_to_question" && a.questionId === questionId
                ? ({ type: "jump_unset", was } as const)
                : a,
            ),
          }
        : rule,
    ),
  );
}

/** "Show a later question only for this answer": that question's show
 * condition becomes this answer. */
export function showOnlyForAnswer(
  schema: FormSchemaV1,
  questionId: string,
  optionId: string,
  targetId: string,
): FormSchemaV1 {
  const visibleIf = answerCondition(schema, questionId, optionId);
  return {
    ...schema,
    questions: schema.questions.map((q) =>
      q.id === targetId ? ({ ...q, visibleIf } as QuestionV1) : q,
    ),
  };
}

/** Later questions shown only for one of this question's answers. */
export function dependentQuestions(
  schema: FormSchemaV1,
  questionId: string,
): { questionId: string; optionId: string | null }[] {
  return schema.questions
    .filter((q) => q.visibleIf && conditionUsesQuestion(q.visibleIf, questionId))
    .map((q) => {
      const c = q.visibleIf!;
      let optionId: string | null = null;
      if (c.type === "compare" && c.right?.type === "literal") {
        const v = c.right.value;
        optionId =
          typeof v === "string"
            ? v
            : Array.isArray(v) && typeof v[0] === "string"
              ? v[0]
              : null;
      }
      return { questionId: q.id, optionId };
    });
}
