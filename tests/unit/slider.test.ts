import { describe, expect, it } from "vitest";
import {
  formatSliderAverage,
  formatSliderValue,
  histogram,
  isOnStep,
  pageStep,
  positions,
  sliderProblem,
  sliderStats,
  snap,
  valueAt,
} from "@/domains/forms/slider";
import { createQuestion } from "@/domains/forms/builder";
import { QuestionV1, type FormSchemaV1 } from "@/domains/forms/schema/v1";
import { parseFormula } from "@/domains/logic/formula";
import { validateAnswer } from "@/domains/logic/validate-answer";
import { answerCells, formatAnswerValue } from "@/domains/responses/format";
import { prefillFromParams, sliderStartsFromParams } from "@/domains/forms/prefill";
import { evaluateCalculations } from "@/domains/logic/calculations";

const budget = {
  min: 0,
  max: 5_000_000,
  step: 50_000,
  format: { kind: "currency" as const, currency: "INR" as const, decimals: 0 as const },
};

function sliderQuestion(
  settings: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) {
  const base = createQuestion("slider", 0);
  return QuestionV1.parse({
    ...base,
    label: "Budget",
    ...extra,
    settings: { ...base.settings, ...settings },
  }) as Extract<QuestionV1, { type: "slider" }>;
}

describe("slider (P1 spec 4)", () => {
  it("counts positions and formats INR with Indian grouping", () => {
    expect(positions(budget)).toBe(101);
    expect(formatSliderValue(budget, 2_500_000)).toBe("₹25,00,000");
    expect(
      formatSliderValue(
        { ...budget, format: { ...budget.format, currency: "USD" } },
        2_500_000,
      ),
    ).toBe("$2,500,000");
    expect(formatSliderValue({ ...budget, topIsOrMore: true }, 5_000_000)).toBe(
      "₹50,00,000+",
    );
    expect(formatSliderValue({ min: 0, max: 40, step: 1, suffix: "years" }, 12)).toBe(
      "12 years",
    );
    expect(formatSliderValue({ min: 0, max: 100, step: 5, suffix: "%" }, 35)).toBe("35%");
  });

  it("never shows floating-point noise", () => {
    const tenths = { min: 0, max: 1, step: 0.1 };
    expect(positions(tenths)).toBe(11);
    expect(valueAt(tenths, 3)).toBe(0.3);
    expect(snap(tenths, 0.30000000000000004)).toBe(0.3);
    expect(formatSliderValue(tenths, valueAt(tenths, 3))).toBe("0.3");
    expect(isOnStep(tenths, 0.3)).toBe(true);
    expect(isOnStep(tenths, 0.35)).toBe(false);
  });

  it("refuses ranges that make no slider", () => {
    expect(sliderProblem({ min: 10, max: 5, step: 1 })).toMatch(/more than the minimum/);
    expect(sliderProblem({ min: 0, max: 10, step: 3 })).toMatch(/whole steps/);
    expect(sliderProblem({ min: 0, max: 10_000, step: 1 })).toMatch(/more than 1,000/);
    expect(sliderProblem({ min: 0, max: 1000, step: 1 })).toBeNull();
    expect(() => sliderQuestion({ min: 0, max: 10, step: 3 })).toThrow();
    expect(() => sliderQuestion({ min: 0, max: 10, step: 5, start: 3 })).toThrow();
  });

  it("checks answers: on a step, in range, and untouched is no answer", () => {
    const q = sliderQuestion({ min: 0, max: 100, step: 5 }, { required: true });
    expect(validateAnswer(q, 35).ok).toBe(true);
    expect(validateAnswer(q, 33)).toEqual({
      ok: false,
      message: "Choose a value on the slider.",
    });
    expect(validateAnswer(q, 105).ok).toBe(false);
    expect(validateAnswer(q, undefined)).toEqual({
      ok: false,
      message: "Move the slider to choose a value.",
    });
    const optional = sliderQuestion({ min: 0, max: 100, step: 5, start: 50 });
    expect(validateAnswer(optional, undefined).ok).toBe(true);
  });

  it("shows the formatted value but exports the raw number", () => {
    const q = sliderQuestion(budget);
    expect(formatAnswerValue(q, 2_500_000)).toBe("₹25,00,000");
    expect(answerCells(q, q, 2_500_000)).toEqual(["2500000"]);
    expect(answerCells(q, q, undefined)).toEqual([""]);
  });

  it("places the handle from the link without answering, unless told to", () => {
    const q = sliderQuestion(budget, { prefillKey: "budget" });
    const params = new URLSearchParams("budget=2510000");
    expect(prefillFromParams([q], params)).toEqual({});
    expect(sliderStartsFromParams([q], params)).toEqual({ [q.id]: 2_500_000 });
    const counts = sliderQuestion(
      { ...budget, prefillCounts: true },
      { prefillKey: "budget" },
    );
    expect(prefillFromParams([counts], params)).toEqual({ [counts.id]: 2_500_000 });
  });

  it("moves 10% on Page Up and Down", () => {
    expect(pageStep({ min: 0, max: 100, step: 1 })).toBe(10);
    expect(pageStep({ min: 0, max: 10, step: 5 })).toBe(5);
  });

  it("summarises with average, median, ends and ten buckets", () => {
    expect(sliderStats([10, 20, 30, 100])).toEqual({
      count: 4,
      average: 40,
      median: 25,
      min: 10,
      max: 100,
    });
    const buckets = histogram({ min: 0, max: 100 }, [0, 5, 10, 99, 100]);
    expect(buckets).toHaveLength(10);
    expect(buckets[0]!.count).toBe(2);
    expect(buckets[1]!.count).toBe(1);
    expect(buckets[9]!.count).toBe(2);
  });

  it("shows an average rounded the usual way, not snapped to the step (HF-46)", () => {
    const dollars = sliderQuestion({
      min: 0,
      max: 10_000,
      step: 500,
      format: { kind: "currency", currency: "USD", decimals: 0 },
    }).settings;
    expect(formatSliderAverage(dollars, 2750)).toBe("$2,750");
    const years = sliderQuestion({ min: 0, max: 40, step: 5, suffix: "years" }).settings;
    expect(formatSliderAverage(years, 7.5)).toBe("7.5 years");
    expect(formatSliderAverage(years, 20 / 3)).toBe("6.67 years");
    expect(formatSliderAverage(years, 10)).toBe("10 years");
    // Never "or more", even at the top.
    expect(formatSliderAverage({ ...years, topIsOrMore: true }, 40)).toBe("40 years");
  });

  it("works in calculations as a number, untouched counting as 0", () => {
    const q = sliderQuestion({ min: 0, max: 100, step: 1 });
    const schema = { questions: [q], calculations: [] } as unknown as FormSchemaV1;
    const parsed = parseFormula(`{q:${q.id}} * 2`, schema);
    if (!parsed.ok) throw new Error(parsed.message);
    const withCalc = {
      ...schema,
      calculations: [{ id: "c1", name: "double", expr: parsed.expr }],
    } as unknown as FormSchemaV1;
    expect(evaluateCalculations(withCalc, { answers: { [q.id]: 21 } }).c1).toBe(42);
    expect(evaluateCalculations(withCalc, { answers: {} }).c1).toBe(0);
  });
});
