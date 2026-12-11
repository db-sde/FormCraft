import { describe, expect, it } from "vitest";
import {
  defaultAnswer,
  defaultTagText,
  defaultProblem,
  keptDefault,
  sliderRestingValue,
  suggestedAnswer,
  supportsDefault,
  withSavedDefaults,
} from "@/domains/forms/defaults";
import { FormSchemaError, parseFormSchema } from "@/domains/forms/schema";
import { validateSemantics } from "@/domains/forms/schema/validate";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { compileFormSchema } from "@/domains/forms/schema";
import { firstQuestionId, walkForm } from "@/domains/logic";
import { withSliderStarts } from "@/domains/forms/prefill";

/** Default values (P1 spec 15). */

const people = {
  id: "people",
  type: "number",
  order: 0,
  label: "How many people?",
  required: true,
  settings: { min: 1, max: 12 },
  default: { value: 2, mode: "save" },
};

function form(questions: Record<string, unknown>[], logic: unknown[] = []) {
  return parseFormSchema({
    schemaVersion: 1,
    meta: { title: "Defaults" },
    theme: {},
    endings: [{ id: "end", title: "Done", isDefault: true }],
    questions,
    logic,
  });
}

const q = (raw: Record<string, unknown>) => form([raw]).questions[0] as QuestionV1;

describe("default answers", () => {
  it("are offered on single-answer types only", () => {
    expect(supportsDefault({ type: "number" })).toBe(true);
    expect(supportsDefault({ type: "slider" })).toBe(true);
    for (const type of ["file_upload", "signature", "address", "contact_info"] as const) {
      expect(supportsDefault({ type })).toBe(false);
    }
  });

  it("must be a valid answer: 15 with a max of 12 can't be saved", () => {
    const bad = form([{ ...people, default: { value: 15, mode: "save" } }]);
    expect(defaultProblem(bad.questions[0])).toMatch(/isn't a valid answer/);
    expect(() => validateSemantics(bad)).toThrow(FormSchemaError);
    try {
      validateSemantics(bad);
    } catch (e) {
      expect((e as FormSchemaError).code).toBe("invalid_default");
      expect((e as FormSchemaError).problem).toMatchObject({ questionId: "people" });
    }
    expect(() => validateSemantics(form([people]))).not.toThrow();
  });

  it("refuses an option that isn't listed, a bad email, pipes and 'today' off a date", () => {
    const choice = {
      id: "c",
      type: "single_select",
      order: 0,
      label: "Pick",
      settings: { options: [{ id: "a", label: "A" }] },
    };
    expect(
      defaultProblem(q({ ...choice, default: { value: "zz", mode: "save" } })),
    ).not.toBeNull();
    expect(
      defaultProblem(q({ ...choice, default: { value: "a", mode: "save" } })),
    ).toBeNull();
    const email = { id: "e", type: "email", order: 0, label: "Email", settings: {} };
    expect(
      defaultProblem(q({ ...email, default: { value: "nope", mode: "save" } })),
    ).not.toBeNull();
    const text = { id: "t", type: "short_text", order: 0, label: "Name", settings: {} };
    expect(
      defaultProblem(q({ ...text, default: { value: "Hi {{q:other}}", mode: "save" } })),
    ).toMatch(/other questions/);
    expect(
      defaultProblem(q({ ...text, default: { value: { kind: "today" }, mode: "save" } })),
    ).toMatch(/Only a date/);
  });

  it("'today' is the date it's given (the respondent's, in the browser)", () => {
    const date = q({
      id: "d",
      type: "date",
      order: 0,
      label: "When?",
      settings: {},
      default: { value: { kind: "today" }, mode: "save" },
    });
    expect(defaultProblem(date)).toBeNull();
    expect(defaultAnswer(date, "2026-12-12")).toBe("2026-12-12");
    expect(keptDefault(date, "2026-12-12", "2026-12-12")).toBe(true);
    expect(keptDefault(date, "2026-12-01", "2026-12-12")).toBe(false);
  });

  it("save defaults are answers from the start; precedence keeps what's there", () => {
    const schema = form([
      people,
      {
        id: "note",
        type: "short_text",
        order: 1,
        label: "Note",
        settings: {},
        default: { value: "hi", mode: "suggest" },
      },
    ]);
    expect(withSavedDefaults(schema.questions, {})).toEqual({ people: 2 });
    // A link value (or saved answer) is already there: it wins.
    expect(withSavedDefaults(schema.questions, { people: 4 })).toEqual({ people: 4 });
    // A suggestion is never an answer by itself.
    expect(suggestedAnswer(schema.questions[1])).toBe("hi");
    expect(suggestedAnswer(schema.questions[0])).toBeUndefined();
  });

  it("a rule on people > 1 fires straight away with a saved default", () => {
    const schema = form(
      [
        people,
        { id: "one", type: "short_text", order: 1, label: "Just you?", settings: {} },
        { id: "group", type: "short_text", order: 2, label: "Group name", settings: {} },
      ],
      [
        {
          id: "r",
          questionId: "people",
          operator: "gt",
          value: 1,
          action: { type: "jump_to_question", questionId: "group" },
        },
      ],
    );
    const compiled = compileFormSchema(schema);
    const answers = withSavedDefaults(schema.questions, {});
    expect(firstQuestionId(compiled, answers)).toBe("people");
    expect(walkForm(compiled, answers).visitedQuestionIds).toEqual(["people", "group"]);
  });

  it("counts kept defaults for exports and analytics", () => {
    const question = form([people]).questions[0];
    expect(keptDefault(question, 2)).toBe(true);
    expect(keptDefault(question, 3)).toBe(false);
    const multi = q({
      id: "m",
      type: "multi_select",
      order: 0,
      label: "Pick",
      settings: {
        options: [
          { id: "a", label: "A" },
          { id: "b", label: "B" },
        ],
      },
      default: { value: ["a", "b"], mode: "save" },
    });
    expect(keptDefault(multi, ["b", "a"])).toBe(true);
    expect(keptDefault(multi, ["a"])).toBe(false);
    expect(defaultTagText(question)).toBe("default 2");
    expect(defaultTagText(multi)).toBe("default A, B");
  });

  it("an empty default is no default", () => {
    const text = q({
      id: "t",
      type: "short_text",
      order: 0,
      label: "Name",
      settings: {},
      default: { value: "", mode: "save" },
    });
    expect(defaultProblem(text)).toBeNull();
    expect(defaultAnswer(text)).toBeUndefined();
    expect(withSavedDefaults([text], {})).toEqual({});
  });
});

describe("slider starting positions", () => {
  const slider = {
    id: "s",
    type: "slider",
    order: 0,
    label: "Budget",
    required: true,
    settings: { min: 0, max: 100, step: 10, start: 40 },
  };

  it("read as a suggested default, so existing sliders behave as before", () => {
    const question = q(slider);
    expect(question.default).toEqual({ value: 40, mode: "suggest" });
    expect(question.type === "slider" && question.settings.start).toBeFalsy();
    if (question.type !== "slider") throw new Error("slider");
    expect(sliderRestingValue(question)).toBe(40);
    // Still an untouched slider: nothing saved, required means moved.
    expect(withSavedDefaults([question], {})).toEqual({});
  });

  it("a link that only places the handle beats the default", () => {
    const schema = withSliderStarts(form([slider]), { s: 70 });
    const question = schema.questions[0];
    if (question.type !== "slider") throw new Error("slider");
    expect(sliderRestingValue(question)).toBe(70);
  });

  it("a starting position off a step is still refused", () => {
    expect(() =>
      form([{ ...slider, settings: { ...slider.settings, start: 45 } }]),
    ).toThrow();
  });
});
