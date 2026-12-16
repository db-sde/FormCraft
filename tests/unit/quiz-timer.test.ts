import { describe, expect, it } from "vitest";
import { parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  beforeStartText,
  countdownVisible,
  extraTimeText,
  formatClock,
  isQuizForm,
  questionSeconds,
  remaining,
  timeLeftText,
  timerLimits,
  timerOf,
  timerSummary,
  warningText,
  welcomePreviewText,
} from "@/domains/quiz/timer";
import { quizFields, quizOutput, takenText } from "@/domains/quiz/outputs";
import { summarizeQuizTimes } from "@/domains/quiz/analytics";
import { planIssues } from "@/domains/billing/schema-features";
import { PLAN_ENTITLEMENTS } from "@/domains/billing/catalog";

/** Quiz timer (P3 spec 49): the parts the browser and server share. */
function quiz(timer: unknown, extra: Partial<FormSchemaV1["meta"]> = {}): FormSchemaV1 {
  const choice = (id: string, order: number, own?: number) => ({
    id,
    type: "single_select",
    order,
    label: `Question ${id}`,
    ...(own ? { timeLimitSeconds: own } : {}),
    settings: {
      options: [
        { id: `${id}a`, label: "A", correct: true },
        { id: `${id}b`, label: "B" },
      ],
    },
  });
  return parseFormSchema({
    schemaVersion: 1,
    meta: { title: "Cell biology", quizTimer: timer, ...extra },
    theme: {},
    endings: [{ id: "end", title: "Done", isDefault: true }],
    questions: [
      { id: "w", type: "welcome_screen", order: 0, label: "Quiz", settings: {} },
      choice("q1", 1),
      choice("q2", 2, 45),
      { id: "s", type: "statement", order: 3, label: "Halfway", settings: {} },
      choice("q3", 4),
    ],
    logic: [],
  });
}

describe("settings", () => {
  it("fills in the defaults and keeps to the ranges", () => {
    const timer = timerOf(quiz({ mode: "quiz" }))!;
    expect(timer).toMatchObject({
      quizMinutes: 20,
      questionSeconds: 30,
      onQuestionEnd: "next",
      countdown: "always",
      graceSeconds: 10,
      extra: { ask: false, links: false, factor: 1.5 },
    });
    expect(() => quiz({ mode: "quiz", quizMinutes: 181 })).toThrow();
    expect(() => quiz({ mode: "question", questionSeconds: 4 })).toThrow();
    expect(() => quiz({ mode: "both", graceSeconds: 31 })).toThrow();
    expect(() => quiz({ mode: "both", extra: { factor: 3 } })).toThrow();
  });

  it("only runs on a scored form", () => {
    const plain = parseFormSchema({
      schemaVersion: 1,
      meta: { title: "Survey", quizTimer: { mode: "quiz" } },
      theme: {},
      endings: [{ id: "end", title: "Done", isDefault: true }],
      questions: [{ id: "q", type: "short_text", order: 0, label: "Name", settings: {} }],
      logic: [],
    });
    expect(isQuizForm(plain)).toBe(false);
    expect(timerOf(plain)).toBeNull();
    expect(timerOf(quiz(undefined))).toBeNull();
  });

  it("copies the limits an attempt keeps, with each question's own time", () => {
    const schema = quiz({ mode: "both", quizMinutes: 15, questionSeconds: 30 });
    expect(timerLimits(schema, timerOf(schema)!)).toEqual({
      quiz_ms: 15 * 60_000,
      // The welcome screen and the statement aren't timed.
      questions: { q1: 30_000, q2: 45_000, q3: 30_000 },
      grace_ms: 10_000,
      on_question_end: "next",
    });
    const quizOnly = quiz({ mode: "quiz" });
    expect(timerLimits(quizOnly, timerOf(quizOnly)!).questions).toEqual({});
    expect(questionSeconds(timerOf(quizOnly)!, quizOnly.questions[1])).toBeNull();
  });

  it("describes itself under the settings and on the welcome screen", () => {
    const schema = quiz({ mode: "both" });
    const timer = timerOf(schema)!;
    expect(timerSummary(schema, timer)).toBe(
      "3 questions · 20 min for the quiz · 30 s per question (1 has its own time)",
    );
    expect(welcomePreviewText(timer)).toBe(
      "You have 20 minutes. Each question has 30 seconds. The timer starts when you press Start quiz.",
    );
    expect(beforeStartText(timer, 1.5)).toBe(
      "You have 30 minutes. Each question has 45 seconds.",
    );
  });

  it("needs Starter for the timer and Pro for extra-time links to publish", () => {
    const schema = quiz({ mode: "quiz", extra: { links: true } });
    expect(planIssues(schema, PLAN_ENTITLEMENTS.free).map((i) => i.feature)).toEqual([
      "quiz_timer",
      "quiz_extra_time_links",
    ]);
    expect(planIssues(schema, PLAN_ENTITLEMENTS.starter).map((i) => i.feature)).toEqual([
      "quiz_extra_time_links",
    ]);
    expect(planIssues(schema, PLAN_ENTITLEMENTS.pro)).toEqual([]);
  });
});

describe("the countdown", () => {
  it("counts on the server's clock, never below zero", () => {
    const state = { deadline: 1_000_000, question: { id: "q1", deadline: 400_000 } };
    expect(remaining(state, 250_000)).toEqual({ quiz: 750_000, question: 150_000 });
    expect(remaining(state, 2_000_000)).toEqual({ quiz: 0, question: 0 });
    expect(remaining({ deadline: null, question: null }, 0)).toEqual({
      quiz: null,
      question: null,
    });
  });

  it("reads as mm:ss and in words", () => {
    expect(formatClock(12 * 60_000 + 41_000)).toBe("12:41");
    expect(formatClock(8_000)).toBe("0:08");
    expect(formatClock(7_200_000 + 65_000)).toBe("2:01:05");
    expect(formatClock(-5)).toBe("0:00");
    expect(timeLeftText(12 * 60_000 + 30_000)).toBe("12 minutes 30 seconds left");
    expect(timeLeftText(60_000)).toBe("1 minute left");
    expect(timeLeftText(8_000)).toBe("8 seconds left");
    expect(warningText(300_000)).toBe("5 minutes left");
    expect(warningText(60_000)).toBe("1 minute left");
  });

  it("shows only in the last 2 minutes when set so", () => {
    expect(countdownVisible({ countdown: "always" }, 600_000)).toBe(true);
    expect(countdownVisible({ countdown: "last2" }, 600_000)).toBe(false);
    expect(countdownVisible({ countdown: "last2" }, 120_000)).toBe(true);
  });
});

describe("everywhere answers go", () => {
  it("marks extra time with where it came from", () => {
    expect(extraTimeText(2, "link", "Farah Qureshi")).toBe(
      "Extra time: 2x (link for Farah Qureshi)",
    );
    expect(extraTimeText(1.5, "checkbox")).toBe("Extra time: 1.5x (asked by respondent)");
    expect(extraTimeText(1, null)).toBeNull();
  });

  it("gives the same fields to exports and payloads", () => {
    const output = quizOutput({
      time_taken_ms: 1_122_400,
      timed_out: true,
      quiz_attempts: {
        extra_factor: 2,
        extra_source: "link",
        timed_out_questions: ["q2"],
        quiz_extra_time_links: { label: "Farah Qureshi" },
      },
    })!;
    expect(quizFields(output)).toEqual({
      time_taken_seconds: 1122,
      timed_out: true,
      timed_out_questions: ["q2"],
      extra_time: "2x (link for Farah Qureshi)",
    });
    expect(takenText(1_122_400)).toBe("18:42");
    expect(
      quizOutput({ time_taken_ms: null, timed_out: false, quiz_attempts: null }),
    ).toBeNull();
  });

  it("averages the time on each question and counts when it ran out", () => {
    const schema = quiz({ mode: "both" });
    const at = (s: number) => new Date(Date.UTC(2026, 11, 17, 9, 0, s)).toISOString();
    const summary = summarizeQuizTimes(schema, [
      {
        question_started: { q1: at(0), q2: at(20), s: at(65), q3: at(70) },
        timed_out_questions: ["q2"],
        finished_at: at(80),
      },
      {
        question_started: { q1: at(0), q2: at(30), s: at(50), q3: at(55) },
        timed_out_questions: [],
        finished_at: at(75),
      },
    ]);
    expect(summary.attempts).toBe(2);
    expect(summary.questions).toEqual([
      { questionId: "q1", label: "Question q1", count: 2, averageMs: 25_000, ranOut: 0 },
      { questionId: "q2", label: "Question q2", count: 2, averageMs: 32_500, ranOut: 1 },
      { questionId: "q3", label: "Question q3", count: 2, averageMs: 15_000, ranOut: 0 },
    ]);
  });
});
