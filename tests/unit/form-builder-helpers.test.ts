import { describe, expect, it } from "vitest";
import {
  createQuestion,
  createOption,
  insertQuestion,
  removeQuestion,
  duplicateQuestion,
  moveQuestion,
  reorderQuestions,
  canDeleteQuestion,
  insertLeadCapture,
  convertQuestion,
  rulesBrokenByTypeChange,
  createLogicRule,
  welcomeTakesNewName,
} from "@/domains/forms/builder";
import { parseFormSchema } from "@/domains/forms/schema";
import type { QuestionV1 } from "@/domains/forms/schema/v1";

function threeQuestions(): QuestionV1[] {
  return [
    createQuestion("short_text", 0),
    createQuestion("email", 1),
    createQuestion("number", 2),
  ];
}

describe("createQuestion", () => {
  it("generates a unique, schema-valid id for each call", () => {
    const a = createQuestion("short_text", 0);
    const b = createQuestion("short_text", 0);
    expect(a.id).not.toBe(b.id);
    expect(a.id).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("starts every new question optional (QA FC17-08)", () => {
    expect(createQuestion("short_text", 0).required).toBe(false);
    expect(createQuestion("welcome_screen", 0).required).toBe(false);
    expect(createQuestion("statement", 0).required).toBe(false);
  });

  it("seeds option-bearing types with starter options", () => {
    const q = createQuestion("single_select", 0);
    expect(q.type).toBe("single_select");
    if (q.type === "single_select") {
      expect(q.settings.options).toHaveLength(2);
    }
  });
});

describe("createOption", () => {
  it("generates unique ids", () => {
    expect(createOption("A").id).not.toBe(createOption("A").id);
  });
});

describe("insertQuestion / removeQuestion", () => {
  it("inserts at the given index and reindexes order to match position", () => {
    const questions = threeQuestions();
    const inserted = insertQuestion(questions, createQuestion("date", 0), 1);
    expect(inserted.map((q) => q.type)).toEqual([
      "short_text",
      "date",
      "email",
      "number",
    ]);
    expect(inserted.map((q) => q.order)).toEqual([0, 1, 2, 3]);
  });

  it("removes by id and reindexes remaining order", () => {
    const questions = threeQuestions();
    const targetId = questions[1].id;
    const result = removeQuestion(questions, targetId);
    expect(result).toHaveLength(2);
    expect(result.find((q) => q.id === targetId)).toBeUndefined();
    expect(result.map((q) => q.order)).toEqual([0, 1]);
  });
});

describe("duplicateQuestion", () => {
  it("inserts a copy immediately after the original with a new id", () => {
    const questions = threeQuestions();
    const originalId = questions[0].id;
    const result = duplicateQuestion(questions, originalId);
    expect(result).toHaveLength(4);
    expect(result[0].id).toBe(originalId);
    expect(result[1].id).not.toBe(originalId);
    expect(result[1].label).toContain("(copy)");
    expect(result.map((q) => q.order)).toEqual([0, 1, 2, 3]);
  });

  it("is a no-op for an unknown id", () => {
    const questions = threeQuestions();
    expect(duplicateQuestion(questions, "does_not_exist")).toBe(questions);
  });
});

describe("moveQuestion", () => {
  it("swaps with the previous question on 'up'", () => {
    const questions = threeQuestions();
    const secondId = questions[1].id;
    const result = moveQuestion(questions, secondId, "up");
    expect(result.map((q) => q.id)).toEqual([secondId, questions[0].id, questions[2].id]);
  });

  it("swaps with the next question on 'down'", () => {
    const questions = threeQuestions();
    const firstId = questions[0].id;
    const result = moveQuestion(questions, firstId, "down");
    expect(result.map((q) => q.id)).toEqual([questions[1].id, firstId, questions[2].id]);
  });

  it("is a no-op at the boundaries", () => {
    const questions = threeQuestions();
    expect(moveQuestion(questions, questions[0].id, "up")).toEqual(questions);
    expect(moveQuestion(questions, questions[2].id, "down")).toEqual(questions);
  });
});

describe("reorderQuestions", () => {
  it("moves a question from one index to another and reindexes", () => {
    const questions = threeQuestions();
    const result = reorderQuestions(questions, 0, 2);
    expect(result.map((q) => q.id)).toEqual([
      questions[1].id,
      questions[2].id,
      questions[0].id,
    ]);
    expect(result.map((q) => q.order)).toEqual([0, 1, 2]);
  });

  it("is a no-op for out-of-range indices", () => {
    const questions = threeQuestions();
    expect(reorderQuestions(questions, 0, 99)).toBe(questions);
  });
});

describe("welcome screen pinning", () => {
  function withWelcome(): QuestionV1[] {
    return insertQuestion(threeQuestions(), createQuestion("welcome_screen", 0), 0);
  }

  it("always inserts a welcome screen first, and at most once", () => {
    const questions = insertQuestion(
      threeQuestions(),
      createQuestion("welcome_screen", 0),
      2,
    );
    expect(questions[0].type).toBe("welcome_screen");
    expect(questions.map((q) => q.order)).toEqual([0, 1, 2, 3]);
    expect(insertQuestion(questions, createQuestion("welcome_screen", 0), 0)).toBe(
      questions,
    );
  });

  it("never places a regular question above the welcome screen", () => {
    const result = insertQuestion(withWelcome(), createQuestion("date", 0), 0);
    expect(result[0].type).toBe("welcome_screen");
    expect(result[1].type).toBe("date");
  });

  it("can't move the welcome screen, or move anything above it", () => {
    const questions = withWelcome();
    expect(moveQuestion(questions, questions[0].id, "down")).toBe(questions);
    expect(moveQuestion(questions, questions[1].id, "up")).toBe(questions);
    expect(reorderQuestions(questions, 2, 0)).toBe(questions);
    expect(reorderQuestions(questions, 0, 2)).toBe(questions);
  });

  it("doesn't duplicate the welcome screen", () => {
    const questions = withWelcome();
    expect(duplicateQuestion(questions, questions[0].id)).toBe(questions);
  });

  it("allows deleting anything except the last remaining question", () => {
    const questions = withWelcome();
    expect(canDeleteQuestion(questions, questions[0].id)).toBe(true);
    expect(canDeleteQuestion([questions[1]], questions[1].id)).toBe(false);
  });
});

describe("insertLeadCapture", () => {
  it("goes right before the last question", () => {
    const questions = insertQuestion(
      threeQuestions(),
      createQuestion("welcome_screen", 0),
      0,
    );
    const { questions: result, id } = insertLeadCapture(questions);
    expect(result.map((q) => q.type)).toEqual([
      "welcome_screen",
      "short_text",
      "email",
      "contact_info",
      "number",
    ]);
    expect(result[3].id).toBe(id);
  });

  it("goes after a lone welcome screen, never above it", () => {
    const { questions } = insertLeadCapture([createQuestion("welcome_screen", 0)]);
    expect(questions.map((q) => q.type)).toEqual(["welcome_screen", "contact_info"]);
  });
});

describe("convertQuestion", () => {
  it("keeps id, text and placeholder between text types", () => {
    const q = {
      ...createQuestion("short_text", 0),
      label: "Name",
      settings: { placeholder: "Ada" },
    };
    const { question, lossy } = convertQuestion(q as QuestionV1, "long_text");
    expect(question).toMatchObject({ id: q.id, type: "long_text", label: "Name" });
    expect(question.settings).toMatchObject({ placeholder: "Ada" });
    expect(lossy).toBe(false);
  });

  it("keeps options between choice types, flagging a dropped Other", () => {
    const q = createQuestion("single_select", 0);
    if (q.type !== "single_select") throw new Error();
    q.settings.allowOther = true;
    const { question, lossy } = convertQuestion(q, "dropdown");
    expect(question.type).toBe("dropdown");
    if (question.type === "dropdown")
      expect(question.settings.options).toEqual(q.settings.options);
    expect(lossy).toBe(true);
  });

  it("resets settings across families, and the result is schema-valid", () => {
    const q = createQuestion("rating", 0);
    const { question, lossy } = convertQuestion(q, "multi_select");
    expect(lossy).toBe(true);
    expect(() =>
      parseFormSchema({
        schemaVersion: 1,
        meta: { title: "t" },
        theme: {},
        endings: [{ id: "e", title: "Thanks", isDefault: true }],
        questions: [question],
        logic: [],
      }),
    ).not.toThrow();
  });

  it("drops logic that no longer fits the new type", () => {
    const q = createQuestion("number", 0);
    const gt = createLogicRule(q.id, { type: "jump_to_ending", endingId: "e" });
    const rules = [{ ...gt, operator: "gt" as const, value: 5 }];
    expect(rulesBrokenByTypeChange(rules, q.id, "number", "short_text")).toHaveLength(1);
    expect(rulesBrokenByTypeChange(rules, q.id, "number", "number")).toHaveLength(0);
  });
});

describe("the welcome title follows a rename until it's edited (QA FC19-02)", () => {
  it("takes the new name while it still says the old one, or a placeholder", () => {
    expect(welcomeTakesNewName("Customer survey", "Customer survey")).toBe(true);
    expect(welcomeTakesNewName("Untitled form", "Anything")).toBe(true);
    expect(welcomeTakesNewName("Survey", "Survey (copy)")).toBe(true);
  });

  it("keeps text someone wrote", () => {
    expect(welcomeTakesNewName("Tell us how we did", "Customer survey")).toBe(false);
    expect(welcomeTakesNewName("", "")).toBe(false);
  });
});
