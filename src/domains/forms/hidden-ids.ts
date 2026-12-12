import type { FormSchemaV1, QuestionV1 } from "./schema/v1";

/** Which questions are hidden on the live form (P1 spec 10). No imports
 * beyond types: the logic engine reads it. See hidden.ts. */

const SCREENS = new Set<QuestionV1["type"]>(["welcome_screen", "page_break"]);
const cache = new WeakMap<object, ReadonlySet<string>>();

/** Every question respondents don't see: hidden ones, and all of a
 * hidden page (from its page break to the next). */
export function hiddenQuestionIds(schema: {
  questions: Pick<QuestionV1, "id" | "order" | "type" | "hiddenFromRespondents">[];
}) {
  const cached = cache.get(schema.questions);
  if (cached) return cached;
  const out = new Set<string>();
  let pageHidden = false;
  for (const q of [...schema.questions].sort((a, b) => a.order - b.order)) {
    if (q.type === "page_break") pageHidden = q.hiddenFromRespondents === true;
    if (pageHidden || q.hiddenFromRespondents) out.add(q.id);
  }
  cache.set(schema.questions, out);
  return out;
}

export function isHiddenQuestion(
  schema: Pick<FormSchemaV1, "questions">,
  questionId: string,
): boolean {
  return hiddenQuestionIds(schema).has(questionId);
}

/** The questions respondents can still see (screens aside). */
export function shownQuestionCount(schema: Pick<FormSchemaV1, "questions">): number {
  const hidden = hiddenQuestionIds(schema);
  return schema.questions.filter((q) => !SCREENS.has(q.type) && !hidden.has(q.id)).length;
}

export const LAST_SHOWN_MESSAGE =
  "A form needs at least one question that respondents can see.";

/** Whether hiding these would leave nothing to answer. */
export function hidingLeavesNothing(schema: FormSchemaV1, ids: string[]): boolean {
  const next = {
    questions: schema.questions.map((q) =>
      ids.includes(q.id) ? { ...q, hiddenFromRespondents: true } : q,
    ),
  };
  return shownQuestionCount(next) === 0;
}

/** Answers with hidden questions' left out: what logic, calculations
 * and pipes read. The same object when nothing is hidden. */
export function withoutHiddenAnswers<T extends Record<string, unknown>>(
  schema: Pick<FormSchemaV1, "questions">,
  answers: T,
): T {
  const hidden = hiddenQuestionIds(schema);
  if (hidden.size === 0) return answers;
  if (!Object.keys(answers).some((id) => hidden.has(id))) return answers;
  return Object.fromEntries(
    Object.entries(answers).filter(([id]) => !hidden.has(id)),
  ) as T;
}

/** Whether a condition or expression reads one of these questions'
 * answers: logic that does is skipped while the question is hidden. */
export function readsAnswerOf(node: unknown, ids: ReadonlySet<string>): boolean {
  if (ids.size === 0 || node === null || typeof node !== "object") return false;
  if (Array.isArray(node)) return node.some((n) => readsAnswerOf(n, ids));
  const record = node as Record<string, unknown>;
  if (record.type === "answer" && typeof record.questionId === "string")
    return ids.has(record.questionId);
  return Object.values(record).some((v) => readsAnswerOf(v, ids));
}
