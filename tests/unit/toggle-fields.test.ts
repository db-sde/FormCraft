import { describe, expect, it } from "vitest";
import { parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { validateAnswer } from "@/domains/logic/validate-answer";
import { withSavedDefaults } from "@/domains/forms/defaults";
import { normalizeCheckbox, isTicked } from "@/domains/forms/toggles";
import { parseFormula } from "@/domains/logic/formula";
import { evaluateCalculations } from "@/domains/logic/calculations";
import { evaluateCondition } from "@/domains/logic/conditions";
import { answerCells, formatAnswerValue } from "@/domains/responses/format";
import { prefillFromParams } from "@/domains/forms/prefill";
import { autoAdvances } from "@/domains/forms/auto-advance";
import { renderRecall } from "@/domains/logic/recall";
import { isNewKind, addKindOf } from "@/components/builder/question-meta";

/** Switch, checkbox and multi-select dropdown (P1 spec 16). */

const insurance = {
  id: "insurance",
  type: "yes_no",
  order: 0,
  label: "Add travel insurance?",
  prefillKey: "insurance",
  settings: { display: "switch", switchLabel: "Yes, ₹149 per person" },
};
const people = {
  id: "people",
  type: "number",
  order: 1,
  label: "How many people?",
  required: true,
  settings: { min: 1, max: 12 },
};
const agree = {
  id: "agree",
  type: "checkbox",
  order: 2,
  label: "Safety rules",
  required: true,
  prefillKey: "agree",
  settings: {
    text: "I've read the [trek safety rules](https://example.com/rules) and I'm fit for a 12 km hike.",
  },
};
const options = ["Vegetarian", "Jain", "Vegan", "No onion or garlic", "Gluten-free"].map(
  (label, i) => ({ id: ["veg", "jain", "vegan", "nog", "gf"][i], label }),
);
const diet = {
  id: "diet",
  type: "multi_select",
  order: 3,
  label: "Dietary needs",
  prefillKey: "diet",
  settings: { options, layout: "dropdown", maxSelections: 3 },
};

function form(questions: Record<string, unknown>[]): FormSchemaV1 {
  return parseFormSchema({
    schemaVersion: 1,
    meta: { title: "Rajmachi trek booking" },
    theme: {},
    endings: [{ id: "end", title: "Booked!", isDefault: true }],
    questions,
    logic: [],
  });
}

const schema = form([insurance, people, agree, diet]);
const q = (id: string) => schema.questions.find((x) => x.id === id) as QuestionV1;

describe("switch", () => {
  it("saves false untouched, and a required one has to be on", () => {
    expect(withSavedDefaults(schema.questions, {})).toEqual({ insurance: false });
    expect(validateAnswer(q("insurance"), false)).toEqual({ ok: true });
    const required = { ...q("insurance"), required: true } as QuestionV1;
    expect(validateAnswer(required, false)).toEqual({
      ok: false,
      message: "Turn this on to go on.",
    });
    expect(validateAnswer(required, true)).toEqual({ ok: true });
    // Flipped, maybe twice: it never moves on by itself.
    expect(autoAdvances(q("insurance"), {})).toBe(false);
  });

  it("insurance × 149 × people gives 298 for 2 people with it on", () => {
    const parsed = parseFormula("{q:insurance} * 149 * {q:people}", schema);
    if (!parsed.ok) throw new Error(parsed.message);
    const withCalc = {
      ...schema,
      calculations: [{ id: "c1", name: "insurance", expr: parsed.expr }],
    } as unknown as FormSchemaV1;
    const on = withSavedDefaults(schema.questions, { insurance: true, people: 2 });
    expect(evaluateCalculations(withCalc, { answers: on }).c1).toBe(298);
    const off = withSavedDefaults(schema.questions, { people: 2 });
    expect(evaluateCalculations(withCalc, { answers: off }).c1).toBe(0);
  });

  it("reads On / Off, exports TRUE / FALSE and fills from ?insurance=true", () => {
    expect(formatAnswerValue(q("insurance"), true)).toBe("Yes");
    expect(answerCells(q("insurance"), q("insurance"), true)).toEqual(["TRUE"]);
    expect(answerCells(q("insurance"), q("insurance"), false)).toEqual(["FALSE"]);
    expect(
      prefillFromParams(schema.questions, new URLSearchParams("insurance=true")),
    ).toEqual({ insurance: true });
    expect(addKindOf(q("insurance"))).toBe("switch");
  });
});

describe("checkbox", () => {
  it("a required one blocks with its message; ticked passes", () => {
    expect(validateAnswer(q("agree"), undefined)).toEqual({
      ok: false,
      message: "Please tick this box to go on",
    });
    expect(validateAnswer(q("agree"), false)).toMatchObject({ ok: false });
    const custom = {
      ...q("agree"),
      settings: { ...q("agree").settings, requiredMessage: "Tick it to book" },
    } as QuestionV1;
    expect(validateAnswer(custom, undefined)).toEqual({
      ok: false,
      message: "Tick it to book",
    });
    expect(validateAnswer(q("agree"), true)).toEqual({ ok: true });
    const optional = { ...q("agree"), required: false } as QuestionV1;
    expect(validateAnswer(optional, undefined)).toEqual({ ok: true });
  });

  it("the server keeps the text as shown and when; unticking clears it", () => {
    const question = q("agree") as Extract<QuestionV1, { type: "checkbox" }>;
    const now = new Date("2026-12-12T10:00:00.000Z");
    const record = normalizeCheckbox(question, true, now);
    expect(record).toEqual({
      value: true,
      agreed_text: question.settings.text,
      agreed_at: "2026-12-12T10:00:00.000Z",
    });
    expect(isTicked(record)).toBe(true);
    // A tick saved earlier keeps its time; one in the future doesn't.
    const later = new Date("2026-12-12T11:00:00.000Z");
    expect(normalizeCheckbox(question, record, later)?.agreed_at).toBe(
      "2026-12-12T10:00:00.000Z",
    );
    expect(
      normalizeCheckbox(question, { ...record, agreed_at: "2030-01-01T00:00:00Z" }, later)
        ?.agreed_at,
    ).toBe("2026-12-12T11:00:00.000Z");
    // The browser's text is never trusted.
    expect(
      normalizeCheckbox(question, { ...record, agreed_text: "something else" }, later)
        ?.agreed_text,
    ).toBe(question.settings.text);
    expect(normalizeCheckbox(question, false, now)).toBeNull();
    expect(normalizeCheckbox(question, undefined, now)).toBeUndefined();
  });

  it("can't be filled from a link: ?agree=true is ignored", () => {
    expect(
      prefillFromParams(schema.questions, new URLSearchParams("agree=true")),
    ).toEqual({});
  });

  it("reads as ticked in logic, text, exports and piping", () => {
    const record = {
      value: true,
      agreed_text: "I agree",
      agreed_at: "2026-12-12T10:00:00Z",
    };
    const ctx = {
      answers: { agree: record },
      variables: {},
      hidden: {},
      today: "2026-12-12",
    };
    const ticked = {
      type: "compare" as const,
      op: "is_true" as const,
      left: { type: "answer" as const, questionId: "agree" },
    };
    expect(evaluateCondition(ticked, ctx as never)).toBe(true);
    expect(evaluateCondition(ticked, { ...ctx, answers: {} } as never)).toBe(false);
    expect(formatAnswerValue(q("agree"), record)).toBe("Ticked: I agree");
    expect(answerCells(q("agree"), q("agree"), record)).toEqual(["TRUE"]);
    expect(answerCells(q("agree"), q("agree"), undefined)).toEqual([""]);
    expect(
      renderRecall("Agreed: {{answer:agree}}", {
        schema,
        answers: { agree: record },
      } as never),
    ).toBe("Agreed: Yes");
  });
});

describe("multi-select dropdown", () => {
  it("is multiple choice shown as a dropdown, with up to 1,000 choices", () => {
    expect(addKindOf(q("diet"))).toBe("multi_dropdown");
    const many = Array.from({ length: 1000 }, (_, i) => ({
      id: `o${i}`,
      label: `Area ${i}`,
    }));
    expect(() =>
      form([{ ...diet, settings: { options: many, layout: "dropdown" } }]),
    ).not.toThrow();
    // As a list, 100 at most.
    expect(() => form([{ ...diet, settings: { options: many } }])).toThrow();
  });

  it("a maximum of 3 refuses a fourth pick", () => {
    expect(validateAnswer(q("diet"), ["veg", "jain", "vegan"])).toEqual({ ok: true });
    expect(validateAnswer(q("diet"), ["veg", "jain", "vegan", "gf"])).toMatchObject({
      ok: false,
    });
  });

  it("fills from ?diet=veg,jain and reads as labels", () => {
    expect(
      prefillFromParams(schema.questions, new URLSearchParams("diet=veg,jain")),
    ).toEqual({
      diet: ["veg", "jain"],
    });
    expect(formatAnswerValue(q("diet"), ["veg", "jain"])).toBe("Vegetarian; Jain");
  });
});

describe("the Add question menu", () => {
  it('tags the three new types "New" for 30 days', () => {
    expect(isNewKind("switch", new Date("2026-12-20T00:00:00Z"))).toBe(true);
    expect(isNewKind("checkbox", new Date("2027-01-10T00:00:00Z"))).toBe(true);
    expect(isNewKind("multi_dropdown", new Date("2027-01-12T00:00:00Z"))).toBe(false);
    expect(isNewKind("short_text", new Date("2026-12-20T00:00:00Z"))).toBe(false);
  });
});
