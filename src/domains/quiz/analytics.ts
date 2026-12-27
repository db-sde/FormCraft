import { readableTitle } from "@/domains/logic/recall-pattern";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { canBeTimed } from "./timer";

/**
 * Quiz analytics (P3 spec 49): for each question, the average time
 * people spent on it and how often its own time ran out. Read from the
 * attempts: a question's time runs from when it was first shown to when
 * the next one was (or the quiz was submitted).
 */
export type QuizQuestionTimes = {
  questionId: string;
  label: string;
  /** People who were shown it. */
  count: number;
  averageMs: number | null;
  ranOut: number;
};

export type QuizTimesSummary = {
  attempts: number;
  questions: QuizQuestionTimes[];
};

export type AttemptTimesRow = {
  question_started: unknown;
  timed_out_questions: string[] | null;
  finished_at: string | null;
};

export function summarizeQuizTimes(
  schema: FormSchemaV1,
  attempts: AttemptTimesRow[],
): QuizTimesSummary {
  const totals = new Map<string, { sum: number; count: number; ranOut: number }>();
  const entry = (id: string) => {
    let t = totals.get(id);
    if (!t) totals.set(id, (t = { sum: 0, count: 0, ranOut: 0 }));
    return t;
  };
  for (const attempt of attempts) {
    const started = Object.entries(
      (attempt.question_started ?? {}) as Record<string, string>,
    )
      .map(([id, at]) => ({ id, at: Date.parse(at) }))
      .filter((s) => Number.isFinite(s.at))
      .sort((a, b) => a.at - b.at);
    const end = attempt.finished_at ? Date.parse(attempt.finished_at) : NaN;
    started.forEach((s, i) => {
      const until = i + 1 < started.length ? started[i + 1].at : end;
      if (!Number.isFinite(until) || until < s.at) return;
      const t = entry(s.id);
      t.sum += until - s.at;
      t.count += 1;
    });
    for (const id of new Set(attempt.timed_out_questions ?? [])) entry(id).ranOut += 1;
  }
  const questions: QuizQuestionTimes[] = [];
  for (const q of schema.questions) {
    if (!canBeTimed(q) || q.hiddenFromRespondents) continue;
    const t = totals.get(q.id);
    if (!t) continue;
    questions.push({
      questionId: q.id,
      label: readableTitle(q.label, schema.questions),
      count: t.count,
      averageMs: t.count > 0 ? Math.round(t.sum / t.count) : null,
      ranOut: t.ranOut,
    });
  }
  return { attempts: attempts.length, questions };
}
