import { describe, expect, it } from "vitest";
import { categoryFits, classifyForm } from "@/domains/flywheel/classify";

/** Bug list group 9 (HF-81): a quiz card only for a quiz. */

const form = (title: string, labels: string[], extra: Record<string, unknown> = {}) => ({
  meta: { title },
  questions: labels.map((label) => ({ label, type: "short_text", settings: {} })),
  ...extra,
});

describe("a form's kind (HF-81)", () => {
  it("never calls a form that isn't a quiz a quiz", () => {
    expect(
      classifyForm(form("Onboarding", ["Which plan are you on?", "Find your account"])),
    ).not.toMatch(/quizzes/);
    expect(classifyForm(form("Do you run a business?", []))).not.toBe("events");
  });

  it("still knows a real quiz", () => {
    const quiz = {
      meta: { title: "Which coffee are you?" },
      questions: [
        {
          label: "Pick a morning",
          type: "single_select",
          settings: { options: [{ id: "a", label: "Slow" }] },
        },
      ],
      outcomes: { on: true },
    };
    expect(classifyForm(quiz)).toBe("personality-quizzes");
    const trivia = {
      meta: { title: "Capital cities quiz" },
      questions: [
        {
          label: "Capital of France?",
          type: "single_select",
          settings: { options: [{ id: "a", label: "Paris", correct: true }] },
        },
      ],
    };
    expect(classifyForm(trivia)).toBe("trivia-quizzes");
  });

  it("a stored quiz kind is dropped for a form that isn't one", () => {
    const plain = form("Sign up", ["Your name"]);
    expect(categoryFits("personality-quizzes", plain)).toBe(false);
    expect(categoryFits("events", plain)).toBe(true);
    expect(categoryFits(null, plain)).toBe(false);
  });
});
