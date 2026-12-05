import { describe, expect, it } from "vitest";
import { parseFormSchema, validateSemantics } from "@/domains/forms/schema";
import { analyzeLogic } from "@/domains/forms/schema/analyze";
import { removeQuestionReferences } from "@/domains/forms/references";
import { removeQuestion } from "@/domains/forms/builder";
import {
  answerJumps,
  describeAnswerJump,
  jumpForOption,
  jumpsLeftUnset,
  laterQuestions,
  removeOptionAndJumps,
  removeRule,
  setAnswerJump,
  showOnlyForAnswer,
  unsetJumps,
  unsetJumpsTo,
} from "@/domains/forms/answer-jumps";
import { compileFormSchema } from "@/domains/forms/schema";
import { nextStepFor } from "@/domains/logic/engine";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";

/** Where the form goes after "What brings you here?" with this answer. */
function evaluateNavigation(schema: FormSchemaV1, questionId: string, answer: string) {
  const compiled = compileFormSchema(schema);
  return nextStepFor(compiled, { name: "Ada", [questionId]: answer }, [
    "name",
    questionId,
  ]).next;
}

const base = parseFormSchema({
  schemaVersion: 1,
  meta: { title: "Customer feedback" },
  theme: {},
  endings: [
    { id: "thanks", title: "Thank you!", isDefault: true },
    { id: "talk", title: "Let's talk" },
  ],
  questions: [
    {
      id: "name",
      type: "short_text",
      order: 0,
      label: "What's your name?",
      settings: {},
    },
    {
      id: "why",
      type: "single_select",
      order: 1,
      label: "What brings you here?",
      settings: {
        options: [
          { id: "sales", label: "Sales" },
          { id: "support", label: "Support" },
          { id: "partners", label: "Partnerships" },
        ],
      },
    },
    {
      id: "size",
      type: "single_select",
      order: 2,
      label: "How big is your team?",
      settings: {
        options: [
          { id: "s", label: "1 to 10" },
          { id: "m", label: "11 to 50" },
        ],
      },
    },
    {
      id: "rate",
      type: "rating",
      order: 3,
      label: "How would you rate us so far?",
      settings: {},
    },
    { id: "else", type: "long_text", order: 4, label: "Anything else?", settings: {} },
  ],
  // A legacy jump on "Support", the way old forms stored it.
  logic: [
    {
      id: "legacy",
      questionId: "why",
      operator: "equals",
      value: "support",
      action: { type: "jump_to_question", questionId: "rate" },
    },
  ],
});

describe("answer jumps", () => {
  it("reads legacy jumps as answer jumps", () => {
    expect(answerJumps(base, "why")).toEqual([
      {
        ruleId: "legacy",
        optionId: "support",
        target: { kind: "question", questionId: "rate" },
      },
    ]);
  });

  it("adds a jump as an ordinary rule, keeping legacy ones", () => {
    const next = setAnswerJump(base, "why", "partners", {
      kind: "ending",
      endingId: "talk",
    });
    expect(next.logic).toEqual([]);
    expect(next.rules?.map((r) => r.id)[0]).toBe("legacy");
    const jump = jumpForOption(next, "why", "partners");
    expect(jump?.target).toEqual({ kind: "ending", endingId: "talk" });
    const rule = next.rules!.find((r) => r.id === jump!.ruleId)!;
    expect(rule.on).toEqual({ event: "question_answered", questionId: "why" });
    expect(rule.when).toMatchObject({ op: "eq", right: { value: "partners" } });
    expect(() => validateSemantics(next)).not.toThrow();
    expect(evaluateNavigation(next, "why", "partners")).toEqual({
      type: "ending",
      endingId: "talk",
    });
  });

  it("replaces the jump an answer already has instead of adding another", () => {
    const next = setAnswerJump(base, "why", "support", {
      kind: "question",
      questionId: "else",
    });
    expect(answerJumps(next, "why")).toHaveLength(1);
    expect(jumpForOption(next, "why", "support")?.target).toEqual({
      kind: "question",
      questionId: "else",
    });
  });

  it("uses contains for multiple-answer questions", () => {
    const multi = parseFormSchema({
      ...base,
      questions: base.questions.map((q) =>
        q.id === "why" ? { ...q, type: "multi_select" } : q,
      ),
      logic: [],
    });
    const next = setAnswerJump(multi, "why", "sales", {
      kind: "question",
      questionId: "rate",
    });
    expect(next.rules![0]!.when).toMatchObject({ op: "contains" });
    expect(
      describeAnswerJump(next, "why", "sales", { kind: "question", questionId: "rate" }),
    ).toBe("After 2, if 2 includes “Sales”, go to 4 · How would you rate us so far?");
  });

  it("reads the rule back as a sentence", () => {
    expect(
      describeAnswerJump(base, "why", "sales", { kind: "question", questionId: "size" }),
    ).toBe("After 2, if 2 is “Sales”, go to 3 · How big is your team?");
  });

  it("lists only later questions as places to go", () => {
    expect(laterQuestions(base, "why").map((e) => e.question.id)).toEqual([
      "size",
      "rate",
      "else",
    ]);
  });

  it("removes a jump", () => {
    expect(answerJumps(removeRule(base, "legacy"), "why")).toEqual([]);
  });

  it("deletes an answer together with its jump", () => {
    const next = removeOptionAndJumps(base, "why", "support");
    expect(answerJumps(next, "why")).toEqual([]);
    const options = (
      next.questions.find((q) => q.id === "why")!.settings as {
        options: { id: string }[];
      }
    ).options;
    expect(options.map((o) => o.id)).toEqual(["sales", "partners"]);
  });

  it("shows a later question only for one answer", () => {
    const next = showOnlyForAnswer(base, "why", "sales", "size");
    expect(next.questions.find((q) => q.id === "size")!.visibleIf).toMatchObject({
      left: { questionId: "why" },
      op: "eq",
      right: { value: "sales" },
    });
  });
});

describe("deleting a question a jump goes to (builder fixes §8)", () => {
  function deleteQuestion(schema: typeof base, id: string) {
    const kept = unsetJumpsTo(schema, id);
    return removeQuestionReferences(
      { ...kept, questions: removeQuestion(kept.questions, id) },
      id,
    );
  }

  it("keeps the rule, with a jump that needs a new place", () => {
    expect(jumpsLeftUnset(base, "rate")).toEqual(["legacy"]);
    const next = deleteQuestion(base, "rate");
    expect(jumpForOption(next, "why", "support")?.target).toEqual({
      kind: "unset",
      was: "How would you rate us so far?",
    });
    expect(unsetJumps(next)).toEqual([
      {
        ruleId: "legacy",
        questionId: "why",
        optionId: "support",
        was: "How would you rate us so far?",
      },
    ]);
  });

  it("still saves and publishes, warning about it", () => {
    const next = deleteQuestion(base, "rate");
    expect(() => validateSemantics(next)).not.toThrow();
    expect(() => parseFormSchema(next)).not.toThrow();
    const issue = analyzeLogic(next).find((i) => i.code === "jump_unset");
    expect(issue?.severity).toBe("warning");
  });

  it("sends people on to the next question until it's fixed", () => {
    const next = deleteQuestion(base, "rate");
    expect(evaluateNavigation(next, "why", "support")).toEqual({
      type: "question",
      questionId: "size",
    });
  });

  it("is fixed by picking a new place", () => {
    const broken = deleteQuestion(base, "rate");
    const fixed = setAnswerJump(broken, "why", "support", {
      kind: "question",
      questionId: "else",
    });
    expect(unsetJumps(fixed)).toEqual([]);
    expect(answerJumps(fixed, "why")).toHaveLength(1);
  });

  it("still removes rules that check or run after the deleted question", () => {
    const next = deleteQuestion(base, "why");
    expect(next.rules ?? []).toEqual([]);
  });
});
