import type { FormSchemaV1, QuestionV1, QuizTimerV1 } from "@/domains/forms/schema/v1";

/**
 * Quiz timer (P3 spec 49): the parts the browser and the server share.
 * The server keeps the real time (src/domains/quiz/attempts.ts); the
 * browser only counts down to the deadlines it was given.
 */

export type QuizTimer = QuizTimerV1;
export type TimerMode = QuizTimer["mode"];
export type ExtraFactor = QuizTimer["extra"]["factor"];

export const EXTRA_FACTORS: readonly ExtraFactor[] = [1.25, 1.5, 2];

export const DEFAULT_QUIZ_TIMER: QuizTimer = {
  mode: "quiz",
  quizMinutes: 20,
  questionSeconds: 30,
  onQuestionEnd: "next",
  countdown: "always",
  graceSeconds: 10,
  extra: { ask: false, links: false, factor: 1.5 },
};

export const MODE_LABEL: Record<TimerMode | "off", string> = {
  off: "Off",
  quiz: "Whole quiz",
  question: "Each question",
  both: "Both",
};

export const QUIZ_TIMER_LOCKED = "The quiz timer needs Starter or above.";
export const EXTRA_LINKS_LOCKED = "Extra-time links need Pro or above.";
export const QUIZ_OVER = "The time for this quiz is over";
export const QUESTION_OVER = "This question's time is over";
export const OTHER_WINDOW = "This quiz is already in progress in another window.";
export const MOVED_WINDOW = "This quiz moved to another window.";
export const TIME_UP_SUBMITTED = "Time's up. Your answers were submitted.";
export const NO_ANSWER_TIMED_OUT = "No answer (time ran out)";
export const NO_PAUSE =
  "The clock keeps running if you leave this page or lock your phone.";
export const START_QUIZ = "Start quiz";
export const LINK_INVALID =
  "This extra-time link isn't valid. Ask the quiz's owner for a new one.";
export const LINK_USED =
  "This extra-time link was already used or turned off. Ask the quiz's owner for a new one.";

/** Warnings for the whole quiz: 5 minutes and 1 minute left. */
export const WARNINGS_MS = [5 * 60_000, 60_000] as const;
/** The countdown turns to the warning colour in the last minute (quiz)
 * or the last 10 seconds (question). */
export const QUIZ_WARN_MS = 60_000;
export const QUESTION_WARN_MS = 10_000;
/** "Only in the last 2 minutes". */
export const LAST_MINUTES_MS = 2 * 60_000;
/** A browser counting with a slightly different clock may act a moment
 * early: time is treated as up this close to zero. */
export const EARLY_MS = 2_000;

/** Scored forms: quiz answers marked right, or score variables. The
 * timer is only offered (and only runs) on these. */
export function isQuizForm(
  schema: Pick<FormSchemaV1, "questions" | "variables" | "outcomes">,
): boolean {
  return (
    // Outcome quizzes (P3 spec 56).
    !!schema.outcomes?.on ||
    (schema.variables?.length ?? 0) > 0 ||
    schema.questions.some(
      (q) =>
        "options" in q.settings &&
        Array.isArray(q.settings.options) &&
        q.settings.options.some((o: { correct?: boolean }) => o.correct === true),
    )
  );
}

/** The timer a form runs with, or null (off, or not a quiz). */
export function timerOf(schema: FormSchemaV1): QuizTimer | null {
  const timer = schema.meta.quizTimer;
  return timer && isQuizForm(schema) ? timer : null;
}

const UNTIMED = new Set(["welcome_screen", "statement", "page_break"]);

/** Questions that take an answer, and so can have their own time. */
export function canBeTimed(question: Pick<QuestionV1, "type">): boolean {
  return !UNTIMED.has(question.type);
}

export function timesQuiz(timer: QuizTimer): boolean {
  return timer.mode === "quiz" || timer.mode === "both";
}

export function timesQuestions(timer: QuizTimer): boolean {
  return timer.mode === "question" || timer.mode === "both";
}

/** A question's own time in seconds, or null when it isn't timed. */
export function questionSeconds(timer: QuizTimer, question: QuestionV1): number | null {
  if (!timesQuestions(timer) || !canBeTimed(question) || question.hiddenFromRespondents)
    return null;
  return question.timeLimitSeconds ?? timer.questionSeconds;
}

/**
 * What an attempt keeps when it starts, so a later change to the form
 * never moves a running attempt's deadlines. Milliseconds, before the
 * extra-time factor.
 */
export type TimerLimits = {
  quiz_ms: number | null;
  questions: Record<string, number>;
  grace_ms: number;
  on_question_end: QuizTimer["onQuestionEnd"];
};

export function timerLimits(schema: FormSchemaV1, timer: QuizTimer): TimerLimits {
  const questions: Record<string, number> = {};
  for (const q of schema.questions) {
    const seconds = questionSeconds(timer, q);
    if (seconds !== null) questions[q.id] = seconds * 1000;
  }
  return {
    quiz_ms: timesQuiz(timer) ? timer.quizMinutes * 60_000 : null,
    questions,
    grace_ms: timer.graceSeconds * 1000,
    on_question_end: timer.onQuestionEnd,
  };
}

/** "1.5x". */
export function factorText(factor: number): string {
  return `${Number(factor.toFixed(2))}x`;
}

/** "20 minutes", "1 minute", "1 hour 30 minutes". */
export function minutesText(minutes: number): string {
  const whole = Math.round(minutes);
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (hours === 0) return part(rest, "minute");
  return rest === 0
    ? part(hours, "hour")
    : `${part(hours, "hour")} ${part(rest, "minute")}`;
}

/** "30 seconds", "2 minutes", "1 minute 30 seconds". */
export function secondsText(seconds: number): string {
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (minutes === 0) return part(rest, "second");
  return rest === 0
    ? part(minutes, "minute")
    : `${part(minutes, "minute")} ${part(rest, "second")}`;
}

/** "30 s", "2 min", "1 min 30 s": the builder's short form. */
export function shortSeconds(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `${rest} s`;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

/** What the welcome screen says before the quiz starts. */
export function beforeStartText(timer: QuizTimer, factor = 1): string {
  const parts: string[] = [];
  if (timesQuiz(timer))
    parts.push(`You have ${minutesText(timer.quizMinutes * factor)}.`);
  if (timesQuestions(timer))
    parts.push(`Each question has ${secondsText(timer.questionSeconds * factor)}.`);
  return parts.join(" ");
}

/** The builder's line on the welcome screen. */
export function welcomePreviewText(timer: QuizTimer): string {
  return `${beforeStartText(timer)} The timer starts when you press ${START_QUIZ}.`;
}

/** "15 questions · 20 min for the quiz · 30 s per question (3 have their own time)". */
export function timerSummary(schema: FormSchemaV1, timer: QuizTimer): string {
  const answerable = schema.questions.filter(
    (q) => canBeTimed(q) && !q.hiddenFromRespondents,
  );
  const parts = [`${answerable.length} question${answerable.length === 1 ? "" : "s"}`];
  if (timesQuiz(timer)) parts.push(`${timer.quizMinutes} min for the quiz`);
  if (timesQuestions(timer)) {
    const own = answerable.filter((q) => q.timeLimitSeconds !== undefined).length;
    parts.push(
      `${shortSeconds(timer.questionSeconds)} per question${
        own > 0 ? ` (${own} ${own === 1 ? "has its" : "have their"} own time)` : ""
      }`,
    );
  }
  return parts.join(" · ");
}

/** "18:42", "0:08", or "1:05:09" past an hour. Never negative. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return hours > 0
    ? `${hours}:${two(minutes)}:${two(seconds)}`
    : `${minutes}:${two(seconds)}`;
}

/** "12 minutes 30 seconds left", for "Read time left". */
export function timeLeftText(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (minutes === 0) return `${part(seconds, "second")} left`;
  if (seconds === 0) return `${part(minutes, "minute")} left`;
  return `${part(minutes, "minute")} ${part(seconds, "second")} left`;
}

/** "5 minutes left" banners. */
export function warningText(ms: number): string {
  return ms >= 120_000 ? `${Math.round(ms / 60_000)} minutes left` : "1 minute left";
}

export function questionTimeUpText(number: number | null): string {
  return number === null
    ? "Time's up on that question. Your answer was saved."
    : `Time's up on question ${number}. Your answer was saved.`;
}

export type ExtraSource = "checkbox" | "link";

/** "Extra time: 2x (link for Farah Qureshi)". */
export function extraTimeText(
  factor: number,
  source: ExtraSource | null,
  linkLabel?: string | null,
): string | null {
  if (!source || factor <= 1) return null;
  return source === "link"
    ? `Extra time: ${factorText(factor)} (link for ${linkLabel ?? "a named person"})`
    : `Extra time: ${factorText(factor)} (asked by respondent)`;
}

/**
 * The time the browser counts with: the server's clock, via the offset
 * between the server's "now" and the browser's when it last heard.
 */
export function serverNow(offsetMs: number, browserNow = Date.now()): number {
  return browserNow + offsetMs;
}

/** What the server says about a running attempt. Times are epoch ms. */
export type AttemptState = {
  status: "running" | "submitted";
  /** server_now - browser now, worked out by the browser on receipt. */
  serverNow: number;
  startedAt: number;
  deadline: number | null;
  factor: number;
  extra: ExtraSource | null;
  /** The question on screen and when its own time ends, if timed. */
  question: { id: string; deadline: number } | null;
  timedOut: string[];
  /** Another window holds the attempt. */
  elsewhere: boolean;
  onQuestionEnd: QuizTimer["onQuestionEnd"];
  graceMs: number;
};

/** What to show: the quiz's time left, the question's, or both. */
export function remaining(
  state: Pick<AttemptState, "deadline" | "question">,
  now: number,
): { quiz: number | null; question: number | null } {
  return {
    quiz: state.deadline === null ? null : Math.max(0, state.deadline - now),
    question: state.question ? Math.max(0, state.question.deadline - now) : null,
  };
}

/** Whether the countdown shows ("Only in the last 2 minutes" hides it
 * until then; a question's own clock always shows). */
export function countdownVisible(
  timer: Pick<QuizTimer, "countdown">,
  quizLeft: number | null,
) {
  return (
    timer.countdown === "always" || (quizLeft !== null && quizLeft <= LAST_MINUTES_MS)
  );
}
