import { describe, expect, it } from "vitest";
import { compileFormSchema, parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { walkForm } from "@/domains/logic/engine";
import {
  calculationOrder,
  calculationsOnPath,
  evaluateCalculations,
  formatCalculation,
  roundTo,
  storedCalculations,
  tidy,
} from "@/domains/logic/calculations";
import {
  calculationIssues,
  formulaLengthProblem,
  safeDivisors,
} from "@/domains/logic/calculation-issues";
import {
  parseFormula,
  printFormula,
  printFormulaForEditor,
} from "@/domains/logic/formula";
import { renderRecall } from "@/domains/logic/recall";
import { analyzeLogic } from "@/domains/forms/schema/analyze";
import {
  calculationNameProblem,
  calculationUses,
  describeTestAnswer,
  testAnswers,
  withoutCalculation,
} from "@/domains/logic/calculation-builder";
import { summaryQuestion } from "@/domains/forms/builder";
import { computeResponseResults } from "@/domains/responses/results";
import { respondentSchema, scoresDecideMidForm } from "@/domains/forms/respondent-schema";

const INR = { kind: "currency", currency: "INR", decimals: 0 } as const;

/** The pack's workshop quote (screens calc-01 to calc-03). */
function workshop(extra: Partial<FormSchemaV1> = {}): FormSchemaV1 {
  const raw = {
    schemaVersion: 1,
    meta: { title: "Workshop quote" },
    theme: {},
    endings: [{ id: "end", title: "Thanks", isDefault: true }],
    logic: [],
    questions: [
      { id: "q_name", type: "short_text", order: 0, label: "Your name", settings: {} },
      {
        id: "q_ws",
        type: "single_select",
        order: 1,
        label: "Which workshop?",
        required: true,
        settings: {
          optionValues: true,
          options: [
            { id: "basic", label: "Basics", value: 4000 },
            { id: "adv", label: "Advanced", value: 6500 },
            { id: "master", label: "Masterclass", value: 9000 },
          ],
        },
      },
      {
        id: "q_seats",
        type: "number",
        order: 2,
        label: "How many seats?",
        required: true,
        settings: {},
      },
      {
        id: "q_book",
        type: "single_select",
        order: 3,
        label: "Printed workbook?",
        required: true,
        settings: {
          optionValues: true,
          options: [
            { id: "yes", label: "Yes", value: 500 },
            { id: "no", label: "No", value: 0 },
          ],
        },
      },
      {
        id: "q_quote",
        type: "statement",
        order: 4,
        label: "Here's your quote, {{answer:q_name}}",
        settings: {
          summary: {
            lines: [{ id: "l1", label: "Subtotal", calcId: "c_sub" }],
            total: { id: "l2", label: "Total", calcId: "c_total" },
          },
        },
      },
    ],
    calculations: [
      {
        id: "c_total",
        name: "total",
        expr: {
          type: "binary",
          op: "+",
          left: { type: "calc", calcId: "c_sub" },
          right: { type: "calc", calcId: "c_gst" },
        },
        format: INR,
        store: true,
      },
      {
        id: "c_sub",
        name: "subtotal",
        format: INR,
        store: true,
      },
      { id: "c_gst", name: "gst", format: INR, store: false },
    ],
    ...extra,
  };
  const schema = parseFormSchema(raw);
  // Formulas as a creator types them.
  for (const [id, text] of [
    ["c_sub", "q2 * q3 + q4 * q3"],
    ["c_gst", "subtotal × 0.18"],
  ]) {
    const calc = schema.calculations!.find((c) => c.id === id);
    if (!calc) continue;
    const parsed = parseFormula(text, schema);
    if (!parsed.ok) throw new Error(parsed.message);
    calc.expr = parsed.expr;
  }
  return schema;
}

const exprOf = (parsed: ReturnType<typeof parseFormula>) => {
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.expr;
};

const answers = { q_name: "Priya", q_ws: "adv", q_seats: 3, q_book: "yes" };
const byName = (schema: FormSchemaV1, values: Record<string, number>) =>
  Object.fromEntries(schema.calculations!.map((c) => [c.name, values[c.id]]));

describe("calculations: the workshop quote", () => {
  it("works out subtotal ₹21,000, GST ₹3,780 and total ₹24,780", () => {
    const schema = workshop();
    const values = evaluateCalculations(schema, { answers });
    expect(byName(schema, values)).toEqual({ total: 24780, subtotal: 21000, gst: 3780 });
    const total = schema.calculations!.find((c) => c.name === "total")!;
    expect(formatCalculation(values.c_total!, total.format)).toBe("₹24,780");
  });

  it("updates to ₹33,040 with four seats", () => {
    const schema = workshop();
    const values = evaluateCalculations(schema, { answers: { ...answers, q_seats: 4 } });
    expect(values.c_total).toBe(33040);
  });

  it("is what the server walks, stores (only kept ones) and recalls", () => {
    const schema = workshop();
    const walk = walkForm(compileFormSchema(schema), answers);
    expect(walk.calculations.c_total).toBe(24780);
    expect(storedCalculations(schema, walk.calculations)).toEqual({
      total: 24780,
      subtotal: 21000,
    });
    const text = renderRecall("Pay {{total}} ({{calc:gst}} GST), {{answer:q_name}}", {
      schema,
      answers,
      variables: {},
      hidden: {},
    });
    expect(text).toBe("Pay ₹24,780 (₹3,780 GST), Priya");
  });

  it("survives renaming and reordering: formulas hold ids", () => {
    const schema = workshop();
    schema.questions.find((q) => q.id === "q_seats")!.label = "Seats, please";
    schema.questions.find((q) => q.id === "q_seats")!.order = 0;
    schema.questions.find((q) => q.id === "q_name")!.order = 2;
    expect(evaluateCalculations(schema, { answers }).c_total).toBe(24780);
    // And reads back with the new numbers.
    const sub = schema.calculations!.find((c) => c.id === "c_sub")!;
    expect(printFormula(sub.expr!, schema)).toBe("q2 * q1 + q4 * q1");
  });
});

describe("calculations: the number rules", () => {
  it("tidies decimals: 0.1 + 0.2 is 0.3", () => {
    expect(tidy(0.1 + 0.2)).toBe(0.3);
    const schema = workshop({
      calculations: [
        {
          id: "c_x",
          name: "x",
          expr: {
            type: "binary",
            op: "+",
            left: { type: "literal", value: 0.1 },
            right: { type: "literal", value: 0.2 },
          },
          format: { kind: "number", decimals: 2 },
          store: true,
        },
      ],
    });
    expect(evaluateCalculations(schema, { answers: {} }).c_x).toBe(0.3);
    expect(roundTo(1.005, 2)).toBe(1.01);
    expect(roundTo(-2.5, 0)).toBe(-3);
  });

  it("counts unanswered and hidden answers as 0, and dividing by 0 gives 0", () => {
    const schema = workshop();
    expect(evaluateCalculations(schema, { answers: {} }).c_total).toBe(0);
    const parsed = parseFormula("100 / q3", schema);
    expect(parsed.ok).toBe(true);
    schema.calculations!.push({
      id: "c_per",
      name: "per_seat",
      expr: exprOf(parsed),
      format: INR,
      store: true,
    });
    expect(evaluateCalculations(schema, { answers: {} }).c_per).toBe(0);
  });

  it("adds, takes the highest or the average of several picked values", () => {
    const schema = workshop();
    const ws = schema.questions.find((q) => q.id === "q_ws")!;
    (ws as { type: string }).type = "multi_select";
    const one = (multiValue?: "sum" | "max" | "avg") => {
      (ws.settings as { multiValue?: string }).multiValue = multiValue;
      return evaluateCalculations(schema, {
        answers: { q_ws: ["basic", "master"], q_seats: 1, q_book: "no" },
      }).c_sub;
    };
    expect(one()).toBe(13000);
    expect(one("max")).toBe(9000);
    expect(one("avg")).toBe(6500);
  });

  it("reads option values only when they're turned on", () => {
    const schema = workshop();
    (
      schema.questions.find((q) => q.id === "q_ws")!.settings as {
        optionValues?: boolean;
      }
    ).optionValues = false;
    expect(evaluateCalculations(schema, { answers }).c_sub).toBe(1500);
    expect(calculationIssues(schema).map((i) => i.code)).toContain("no_values");
  });

  it("parses IF with comparisons, functions and the builder's symbols", () => {
    const schema = workshop();
    const parsed = parseFormula("IF(q3 >= 10, 0.9, 1) * ROUND(q3 ÷ 4, 1)", schema);
    expect(parsed.ok).toBe(true);
    schema.calculations!.push({
      id: "c_disc",
      name: "discount",
      expr: exprOf(parsed),
      format: { kind: "number", decimals: 2 },
      store: false,
    });
    const value = (seats: number) =>
      evaluateCalculations(schema, { answers: { q_seats: seats } }).c_disc;
    expect(value(3)).toBe(0.8);
    expect(value(12)).toBe(2.7);
    expect(printFormula(schema.calculations!.at(-1)!.expr!, schema)).toBe(
      "IF(q3 >= 10, 0.9, 1) * ROUND(q3 / 4, 1)",
    );
  });

  it("orders calculations by what they use, and a loop counts as 0", () => {
    const schema = workshop();
    expect(calculationOrder(schema.calculations!).order.map((c) => c.name)).toEqual([
      "subtotal",
      "gst",
      "total",
    ]);
    schema.calculations!.find((c) => c.id === "c_sub")!.expr = {
      type: "calc",
      calcId: "c_total",
    };
    const { cyclic } = calculationOrder(schema.calculations!);
    expect([...cyclic].sort()).toEqual(["c_gst", "c_sub", "c_total"]);
    expect(evaluateCalculations(schema, { answers }).c_total).toBe(0);
    expect(calculationIssues(schema).some((i) => i.code === "loop")).toBe(true);
  });
});

describe("calculations: issues and names", () => {
  it("flags a deleted question, and still evaluates the rest", () => {
    const schema = workshop();
    schema.questions = schema.questions.filter((q) => q.id !== "q_book");
    const issues = calculationIssues(schema);
    expect(issues).toEqual([
      expect.objectContaining({ calcId: "c_sub", code: "missing_question" }),
    ]);
    expect(evaluateCalculations(schema, { answers }).c_sub).toBe(19500);
    // Saving and publishing aren't blocked.
    expect(analyzeLogic(schema).filter((i) => i.severity === "error")).toEqual([]);
  });

  it("offers MAX(x, 1) for a divisor that can be empty", () => {
    const schema = workshop();
    schema.questions.find((q) => q.id === "q_seats")!.required = false;
    const parsed = parseFormula("total / q3", schema);
    schema.calculations!.push({
      id: "c_per",
      name: "per_seat",
      expr: exprOf(parsed),
      format: INR,
      store: true,
    });
    const issue = calculationIssues(schema).find((i) => i.code === "divide_by_zero")!;
    expect(issue.calcId).toBe("c_per");
    expect(printFormula(issue.fix!, schema)).toBe("total / MAX(q3, 1)");
    expect(printFormula(safeDivisors(schema, issue.fix!), schema)).toBe(
      "total / MAX(q3, 1)",
    );
  });

  it("warns about a required divisor that can be 0, but not one with a minimum (NF26-08)", () => {
    const schema = workshop();
    const parsed = parseFormula("total / q3", schema);
    schema.calculations!.push({
      id: "c_per",
      name: "per_seat",
      expr: exprOf(parsed),
      format: INR,
      store: true,
    });
    const seats = schema.questions.find((q) => q.id === "q_seats")!;
    expect(seats.required).toBe(true);
    const issue = calculationIssues(schema).find((i) => i.code === "divide_by_zero");
    expect(issue?.message).toMatch(/can be 0/);
    expect(printFormula(issue!.fix!, schema)).toBe("total / MAX(q3, 1)");
    (seats.settings as { min?: number }).min = 1;
    expect(calculationIssues(schema).some((i) => i.code === "divide_by_zero")).toBe(
      false,
    );
    // Dividing by a written 0: said, with no MAX(0, 1) to apply.
    const zero = parseFormula("q3 / 0", schema);
    schema.calculations!.at(-1)!.expr = exprOf(zero);
    const literal = calculationIssues(schema).find((i) => i.code === "divide_by_zero")!;
    expect(literal.message).toMatch(/always 0/);
    expect(literal.fix).toBeUndefined();
  });

  it("works out a long flat sum, and only refuses deep nesting (NF26-10)", () => {
    const schema = workshop();
    const flat = parseFormula(Array(250).fill("1").join(" + "), schema);
    schema.calculations!.push({
      id: "c_flat",
      name: "flat",
      expr: exprOf(flat),
      format: INR,
      store: true,
    });
    expect(evaluateCalculations(schema, { answers: {} }).c_flat).toBe(250);
    expect(calculationIssues(schema).some((i) => i.calcId === "c_flat")).toBe(false);
    const deep = parseFormula(`${"(".repeat(25)}1${")".repeat(25)}`, schema);
    const deeper = parseFormula(`${"ABS(".repeat(25)}1${")".repeat(25)}`, schema);
    expect(deep.ok && deeper.ok).toBe(true);
    schema.calculations!.at(-1)!.expr = exprOf(deeper);
    expect(calculationIssues(schema).find((i) => i.calcId === "c_flat")?.code).toBe(
      "too_deep",
    );
    expect(formulaLengthProblem("1".repeat(1000))).toBeNull();
    expect(formulaLengthProblem("1+".repeat(500) + "1")).toMatch(
      /up to 1,000 characters, and this one has 1,001/,
    );
    expect(parseFormula("9".repeat(1000), schema)).toEqual({
      ok: false,
      message: "That number is too long. Use up to 15 digits.",
      at: { start: 0, end: 1000 },
    });
  });

  it("keeps a deleted question in the editor's text as a reference by id", () => {
    const schema = workshop();
    schema.questions = schema.questions.filter((q) => q.id !== "q_book");
    const sub = schema.calculations!.find((c) => c.id === "c_sub")!;
    const text = printFormulaForEditor(sub.expr!, schema);
    expect(text).toBe("q2 * q3 + {q:q_book} * q3");
    const again = parseFormula(text, schema);
    expect(again.ok && again.expr).toEqual(sub.expr);
    expect(printFormula(sub.expr!, schema)).toBe("q2 * q3 + q? * q3");
  });

  it("refuses a calculation named like a variable", () => {
    const schema = workshop({
      variables: [{ id: "v_total", name: "total", type: "number" }],
    });
    expect(analyzeLogic(schema).map((i) => i.code)).toContain("duplicate_name");
  });
});

describe("calculations: on screen, in the builder and in results", () => {
  it("counts only the answers on the way to a summary screen", () => {
    const schema = workshop();
    const onPath = calculationsOnPath(schema, {
      answers,
      path: ["q_name", "q_ws", "q_seats"],
    });
    // The workbook question wasn't reached: 6500 × 3 only.
    expect(onPath.c_sub).toBe(19500);
  });

  it("tries a formula with each first option and 1, and edited answers (NF26-07)", () => {
    const schema = workshop();
    const tests = testAnswers(schema);
    expect(tests).toMatchObject({ q_ws: "basic", q_seats: 1, q_book: "yes" });
    // 4,000 × 1 + 500 × 1 = 4,500; GST 810.
    expect(evaluateCalculations(schema, { answers: tests }).c_total).toBe(5310);
    const ws = schema.questions.find((q) => q.id === "q_ws")!;
    expect(describeTestAnswer(ws, tests.q_ws)).toBe("Basics");
    // "Edit test answers": the workshop example from the screens.
    const edited = testAnswers(schema, { q_ws: "adv", q_seats: 3 });
    expect(evaluateCalculations(schema, { answers: edited }).c_total).toBe(24780);
    // A number kept within its minimum.
    (schema.questions.find((q) => q.id === "q_seats")!.settings as { min?: number }).min =
      2;
    expect(testAnswers(schema).q_seats).toBe(2);
  });

  it("says where a calculation is used, and deleting it clears its summary lines", () => {
    const schema = workshop();
    expect(
      calculationUses(schema, "c_sub").map((u) =>
        u.kind === "calculation" ? u.name : u.kind,
      ),
    ).toEqual(["total", "gst", "summary"]);
    const without = withoutCalculation(schema, "c_total");
    const quote = without.questions.find((q) => q.id === "q_quote")!;
    expect((quote.settings as { summary?: unknown }).summary).toEqual({
      lines: [{ id: "l1", label: "Subtotal", calcId: "c_sub" }],
    });
    expect(calculationNameProblem(schema, "c_sub", "gst")).toMatch(/Another/);
    expect(calculationNameProblem(schema, "c_sub", "q3")).toMatch(/question/);
    expect(calculationNameProblem(schema, "c_sub", "sub_total")).toBeNull();
  });

  it("adds a Summary screen with the last calculation as the total", () => {
    const schema = workshop();
    const q = summaryQuestion(9, schema.calculations!);
    expect(q.type).toBe("statement");
    const summary = (q.settings as { summary: { lines: unknown[]; total: unknown } })
      .summary;
    expect(summary.lines).toHaveLength(2);
    expect(summary.total).toMatchObject({ label: "Total", calcId: "c_gst" });
  });

  it("gives webhooks and the response page the kept values", () => {
    const schema = workshop();
    const results = computeResponseResults({
      schema,
      answers,
      hidden: {},
      completedAt: "2026-12-08T10:00:00Z",
    });
    expect(results.calculations).toEqual({ total: 24780, subtotal: 21000 });
    expect(results.calculationText).toEqual({ total: "₹24,780", subtotal: "₹21,000" });
  });

  it("keeps option values for the browser, and points when a calculation uses a score", () => {
    const schema = workshop({
      variables: [{ id: "v_score", name: "score", type: "number", initial: 0 }],
    });
    const ws = respondentSchema(schema).questions.find((q) => q.id === "q_ws")!;
    expect((ws.settings as { options: { value?: number }[] }).options[1]!.value).toBe(
      6500,
    );
    expect(scoresDecideMidForm(schema)).toBe(false);
    schema.calculations!.push({
      id: "c_s",
      name: "doubled",
      expr: {
        type: "binary",
        op: "*",
        left: { type: "variable", variableId: "v_score" },
        right: { type: "literal", value: 2 },
      },
      format: { kind: "number", decimals: 0 },
      store: false,
    });
    expect(scoresDecideMidForm(schema)).toBe(true);
  });
});
