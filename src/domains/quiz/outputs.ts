import { extraTimeText, type ExtraSource } from "./timer";

/**
 * Quiz timer (P3 spec 49): what a timed response carries everywhere its
 * answers go (the responses table, CSV, webhooks and apps).
 */

/** The columns to read with a response (PostgREST embed). */
export const QUIZ_RESPONSE_COLUMNS =
  "time_taken_ms, timed_out, quiz_attempts(extra_factor, extra_source, timed_out_questions, quiz_extra_time_links(label))";

export type QuizResponseRow = {
  time_taken_ms?: number | null;
  timed_out?: boolean | null;
  quiz_attempts?: {
    extra_factor: number;
    extra_source: string | null;
    timed_out_questions: string[] | null;
    quiz_extra_time_links: { label: string } | null;
  } | null;
};

export type QuizOutput = {
  /** Capped at the time allowed. */
  timeTakenMs: number | null;
  /** Submitted because time ran out (by the browser or the server). */
  timedOut: boolean;
  /** Questions whose own time ran out, by id. */
  timedOutQuestions: string[];
  /** "Extra time: 2x (link for Farah Qureshi)". */
  extraTime: string | null;
  /** "2x (link for Farah Qureshi)", for a cell. */
  extraShort: string | null;
};

/** Null for a response that wasn't timed. */
export function quizOutput(row: QuizResponseRow): QuizOutput | null {
  const attempt = row.quiz_attempts;
  if (!attempt) return null;
  const extraTime = extraTimeText(
    Number(attempt.extra_factor),
    (attempt.extra_source as ExtraSource | null) ?? null,
    attempt.quiz_extra_time_links?.label ?? null,
  );
  return {
    timeTakenMs: row.time_taken_ms ?? null,
    timedOut: !!row.timed_out,
    timedOutQuestions: attempt.timed_out_questions ?? [],
    extraTime,
    extraShort: extraTime ? extraTime.replace(/^Extra time: /, "") : null,
  };
}

/** The same fields, by name, for exports and payloads. */
export function quizFields(output: QuizOutput) {
  return {
    time_taken_seconds:
      output.timeTakenMs === null ? null : Math.round(output.timeTakenMs / 1000),
    timed_out: output.timedOut,
    timed_out_questions: output.timedOutQuestions,
    extra_time: output.extraShort,
  };
}

/** "18:42", for a table cell. */
export function takenText(ms: number): string {
  const total = Math.round(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
    : `${minutes}:${seconds}`;
}
