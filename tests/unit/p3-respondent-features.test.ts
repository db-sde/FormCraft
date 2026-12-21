import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { greetingText } from "@/domains/chat-forms/engine";
import { phoneCountryAllowed } from "@/components/runtime/lead-inputs";
import { quizTimerWhere } from "@/components/builder/outcomes-editor";
import { DEFAULT_QUIZ_TIMER } from "@/domains/quiz/timer";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";

/** Bug list group 6 (HF-115 to HF-122): the pieces with no test of
 * their own elsewhere. */

describe("HF-119: the chat's first message", () => {
  it("asks the first question as a question", () => {
    const text = greetingText("Ava", "Full name", true);
    expect(text).toMatch(/^Hi, I'm Ava\. /);
    // Round two: a short title becomes a question, not "Country?".
    expect(text).toMatch(/First, what's your full name\?$/);
    expect(greetingText("Ava", "Country", true)).toMatch(/First, what's your country\?$/);
    expect(greetingText("Ava", "Your PAN number", true)).toMatch(
      /First, what's your PAN number\?$/,
    );
    expect(
      greetingText("Ava", "Tell us a little about the course you want", true),
    ).toMatch(/Let's start: Tell us a little about the course you want\.$/);
    expect(greetingText("Ava", "What's your name?", true)).toMatch(
      /Let's start\. What's your name\?$/,
    );
  });
});

describe("HF-115: the phone question's countries follow the country rule", () => {
  it("offers only allowed countries, or all but blocked ones", () => {
    expect(phoneCountryAllowed({ mode: "allow", countries: ["IN"] }, "IN")).toBe(true);
    expect(phoneCountryAllowed({ mode: "allow", countries: ["IN"] }, "US")).toBe(false);
    expect(phoneCountryAllowed({ mode: "block", countries: ["IN"] }, "IN")).toBe(false);
    expect(phoneCountryAllowed({ mode: "block", countries: ["IN"] }, "US")).toBe(true);
  });
});

describe("HF-116: where the quiz timer is set", () => {
  const schema = (over: Partial<FormSchemaV1> = {}) =>
    ({
      questions: [],
      endings: [],
      meta: { title: "Quiz" },
      ...over,
    }) as unknown as FormSchemaV1;

  it("says so in Quiz scoring, locked or not", () => {
    expect(quizTimerWhere(schema(), false)).toMatch(/needs Starter or above/);
    expect(quizTimerWhere(schema(), true)).toMatch(/mark a right answer/);
    expect(
      quizTimerWhere(
        schema({ meta: { title: "Quiz", quizTimer: DEFAULT_QUIZ_TIMER } } as never),
        true,
      ),
    ).toMatch(/^Quiz timer: /);
  });
});
