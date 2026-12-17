import type { CalculationV1, Expr, Value } from "@/domains/forms/schema/logic-model";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { asNumber, evaluateExpr, type ExprContext } from "./expressions";

/**
 * Calculations (Formflow features, stage 2): named numbers worked out
 * from answers — a quote, an order total, a score. One evaluator, used by
 * the builder's test answers, the public form (as answers change), recall
 * and the server at submission, whose values are the ones stored and
 * charged. Formulas are the engine's expression AST, never code.
 *
 * Rules of the numbers:
 * - A question gives a number by its type (see `answerNumber`); one that
 *   isn't answered, or can't give a number, counts as 0.
 * - Dividing by 0 gives 0. Nothing ever becomes NaN or Infinity.
 * - Each step is tidied to 15 significant digits, so 0.1 + 0.2 is 0.3.
 * - A calculation can use earlier ones; a loop counts as 0.
 */

export type CalcValues = Record<string, number>;

/** Questions whose answer is a number as given. */
export const CALC_NUMBER_TYPES = new Set(["number", "rating", "opinion_scale", "slider"]);
/** Choice questions: the picked options' values. Yes/no: yes is 1. */
export const CALC_CHOICE_TYPES = new Set([
  "single_select",
  "multi_select",
  "dropdown",
  "yes_no",
]);

/** Whether a formula can read this question's answer. */
export function usableInFormula(question: Pick<QuestionV1, "type">): boolean {
  return CALC_NUMBER_TYPES.has(question.type) || CALC_CHOICE_TYPES.has(question.type);
}

/** 15 significant digits, finite, never -0. */
export function tidy(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const t = Number(n.toPrecision(15));
  return t === 0 ? 0 : t;
}

/** Half away from zero, after tidying (1.005 → 1.01 at 2 places). */
export function roundTo(n: number, places: number): number {
  const p = Math.max(0, Math.min(10, Math.trunc(places)));
  const f = 10 ** p;
  const scaled = tidy(Math.abs(tidy(n)) * f);
  return tidy((Math.sign(n) * Math.round(scaled)) / f);
}

type OptionWithValue = { id: string; value?: number };

/** What a question's answer is worth in a formula. */
export function answerNumber(question: QuestionV1 | undefined, raw: unknown): number {
  if (!question || raw === undefined || raw === null || raw === "") return 0;
  if (CALC_NUMBER_TYPES.has(question.type)) return tidy(asNumber(raw as Value) ?? 0);
  if (question.type === "yes_no") return raw === true ? 1 : 0;
  if (!CALC_CHOICE_TYPES.has(question.type)) return 0;
  const settings = question.settings as {
    options?: OptionWithValue[];
    optionValues?: boolean;
    multiValue?: "sum" | "max" | "avg";
  };
  if (!settings.optionValues) return 0;
  const byId = new Map((settings.options ?? []).map((o) => [o.id, o.value ?? 0]));
  const picked = (Array.isArray(raw) ? raw : [raw])
    .filter((v): v is string => typeof v === "string" && byId.has(v))
    .map((id) => byId.get(id)!);
  if (picked.length === 0) return 0;
  if (question.type !== "multi_select") return tidy(picked[0]!);
  switch (settings.multiValue ?? "sum") {
    case "max":
      return tidy(Math.max(...picked));
    case "avg":
      return tidy(picked.reduce((s, v) => s + v, 0) / picked.length);
    default:
      return tidy(picked.reduce((s, v) => s + v, 0));
  }
}

/** How many options were picked, or 1 / 0 for answered / not. */
function answerCount(raw: unknown): number {
  if (Array.isArray(raw)) return raw.length;
  return raw === undefined || raw === null || raw === "" ? 0 : 1;
}

// --- references ---------------------------------------------------------------

export type ExprRefs = { questions: string[]; calcs: string[]; variables: string[] };

/** Everything a formula reads, each once, in order of appearance. */
export function exprRefs(expr: Expr | undefined): ExprRefs {
  const out = {
    questions: new Set<string>(),
    calcs: new Set<string>(),
    variables: new Set<string>(),
  };
  const walk = (e: Expr) => {
    switch (e.type) {
      case "answer":
        out.questions.add(e.questionId);
        break;
      case "calc":
        out.calcs.add(e.calcId);
        break;
      case "variable":
        out.variables.add(e.variableId);
        break;
      case "binary":
        walk(e.left);
        walk(e.right);
        break;
      case "call":
        e.args.forEach(walk);
        break;
      default:
        break;
    }
  };
  if (expr) walk(expr);
  return {
    questions: [...out.questions],
    calcs: [...out.calcs],
    variables: [...out.variables],
  };
}

/**
 * The calculations in an order where each comes after the ones it uses,
 * and the ids caught in a loop (left out of the order; they count as 0).
 */
export function calculationOrder(calcs: readonly CalculationV1[]): {
  order: CalculationV1[];
  cyclic: Set<string>;
} {
  const byId = new Map(calcs.map((c) => [c.id, c]));
  const order: CalculationV1[] = [];
  const state = new Map<string, "visiting" | "done">();
  const cyclic = new Set<string>();
  const visit = (calc: CalculationV1, stack: string[]): boolean => {
    const s = state.get(calc.id);
    if (s === "done") return !cyclic.has(calc.id);
    if (s === "visiting") {
      for (const id of stack.slice(stack.indexOf(calc.id))) cyclic.add(id);
      return false;
    }
    state.set(calc.id, "visiting");
    let ok = true;
    for (const dep of exprRefs(calc.expr).calcs) {
      const next = byId.get(dep);
      if (next && !visit(next, [...stack, calc.id])) ok = false;
    }
    state.set(calc.id, "done");
    if (!ok) cyclic.add(calc.id);
    else order.push(calc);
    return ok;
  };
  for (const calc of calcs) visit(calc, []);
  return { order, cyclic };
}

/** Whether giving `calcId` this formula would make a loop. */
export function wouldLoop(
  calcs: readonly CalculationV1[],
  calcId: string,
  expr: Expr | undefined,
): boolean {
  const next = calcs.map((c) => (c.id === calcId ? { ...c, expr } : c));
  if (!next.some((c) => c.id === calcId)) return false;
  return calculationOrder(next).cyclic.has(calcId);
}

// --- evaluation -------------------------------------------------------------------

export type CalcInput = {
  answers: Record<string, unknown>;
  variables?: Record<string, Value>;
  hidden?: Record<string, string>;
  today?: string;
};

type Env = {
  questions: Map<string, QuestionV1>;
  input: CalcInput;
  calcs: CalcValues;
};

function ctxOf(env: Env): ExprContext {
  return {
    answers: env.input.answers,
    variables: env.input.variables ?? {},
    hidden: env.input.hidden ?? {},
    today: env.input.today ?? new Date().toISOString().slice(0, 10),
    calcs: env.calcs,
  };
}

function bool(n: boolean): number {
  return n ? 1 : 0;
}

/**
 * How deeply a formula nests: brackets and function calls count, a long
 * flat chain (1 + 1 + 1 …, 250 terms) doesn't (NF26-10). The parser
 * builds `a + b + c` as ((a + b) + c), so the left side of a step stays
 * at its parent's depth.
 */
export function nestingDepth(e: Expr): number {
  let depth = 1;
  let node: Expr = e;
  // Walk down the left chain without recursing, so a long chain can't
  // overflow the stack.
  while (node.type === "binary") {
    depth = Math.max(depth, 1 + nestingDepth(node.right));
    node = node.left;
  }
  if (node.type === "call") {
    depth = Math.max(depth, 1 + Math.max(0, ...node.args.map(nestingDepth)));
  }
  return depth;
}

/** A formula's value, by the calculation rules above. */
export function calcNumber(expr: Expr, env: Env, depth = 0): number {
  if (depth > 40) return 0;
  const next = (e: Expr) => calcNumber(e, env, depth + 1);
  switch (expr.type) {
    case "literal": {
      const v = expr.value;
      if (typeof v === "boolean") return bool(v);
      return tidy(asNumber(v) ?? 0);
    }
    case "answer":
      return expr.field
        ? 0
        : answerNumber(
            env.questions.get(expr.questionId),
            env.input.answers[expr.questionId],
          );
    case "variable": {
      const v = env.input.variables?.[expr.variableId] ?? null;
      return typeof v === "boolean" ? bool(v) : tidy(asNumber(v) ?? 0);
    }
    case "hidden":
      return tidy(asNumber(env.input.hidden?.[expr.name] ?? null) ?? 0);
    case "calc":
      return env.calcs[expr.calcId] ?? 0;
    // Not known while answering (P3 spec 56): calculations never read it.
    case "outcome":
      return 0;
    case "binary": {
      // The left side of a chain stays at this depth (see nestingDepth).
      const a = calcNumber(expr.left, env, depth);
      const b = next(expr.right);
      switch (expr.op) {
        case "+":
          return tidy(a + b);
        case "-":
          return tidy(a - b);
        case "*":
          return tidy(a * b);
        case "/":
          return b === 0 ? 0 : tidy(a / b);
        case "%":
          return b === 0 ? 0 : tidy(a % b);
        case "=":
          return bool(a === b);
        case "!=":
          return bool(a !== b);
        case "<":
          return bool(a < b);
        case "<=":
          return bool(a <= b);
        case ">":
          return bool(a > b);
        case ">=":
          return bool(a >= b);
      }
      return 0;
    }
    case "call": {
      const args = () => expr.args.map(next);
      switch (expr.fn) {
        case "SUM":
          return tidy(args().reduce((s, n) => s + n, 0));
        case "AVG": {
          const ns = args();
          return ns.length ? tidy(ns.reduce((s, n) => s + n, 0) / ns.length) : 0;
        }
        case "MIN": {
          const ns = args();
          return ns.length ? Math.min(...ns) : 0;
        }
        case "MAX": {
          const ns = args();
          return ns.length ? Math.max(...ns) : 0;
        }
        case "ROUND":
          return roundTo(next(expr.args[0] ?? zero), next(expr.args[1] ?? zero));
        case "FLOOR":
          return tidy(Math.floor(tidy(next(expr.args[0] ?? zero))));
        case "CEIL":
          return tidy(Math.ceil(tidy(next(expr.args[0] ?? zero))));
        case "ABS":
          return Math.abs(next(expr.args[0] ?? zero));
        case "IF":
          return next(expr.args[0] ?? zero) !== 0
            ? next(expr.args[1] ?? zero)
            : next(expr.args[2] ?? zero);
        case "COUNT":
          return expr.args.reduce(
            (n, a) =>
              n +
              (a.type === "answer" && !a.field
                ? answerCount(env.input.answers[a.questionId])
                : bool(next(a) !== 0)),
            0,
          );
        case "PERCENTAGE": {
          const [part, whole] = args();
          return !whole ? 0 : tidy(((part ?? 0) / whole) * 100);
        }
        default: {
          // Dates and text lengths: the engine's own reading.
          const v = evaluateExpr(expr, ctxOf(env));
          return tidy(asNumber(v) ?? 0);
        }
      }
    }
  }
}

const zero: Expr = { type: "literal", value: 0 };

/**
 * Every calculation's value, by id. `answers` should hold only the
 * questions on the respondent's path: an answer to a question logic hid
 * counts as 0 (the server passes the path it walked).
 */
export function evaluateCalculations(schema: FormSchemaV1, input: CalcInput): CalcValues {
  const calcs = schema.calculations ?? [];
  if (calcs.length === 0) return {};
  const env: Env = {
    questions: new Map(schema.questions.map((q) => [q.id, q])),
    input,
    calcs: {},
  };
  const { order, cyclic } = calculationOrder(calcs);
  for (const id of cyclic) env.calcs[id] = 0;
  for (const calc of order) {
    env.calcs[calc.id] = calc.expr ? calcNumber(calc.expr, env) : 0;
  }
  return env.calcs;
}

/** Stored with a response: the calculations marked to keep, by name. */
export function storedCalculations(
  schema: FormSchemaV1,
  values: CalcValues,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const calc of schema.calculations ?? []) {
    if (calc.store) out[calc.name] = values[calc.id] ?? 0;
  }
  return out;
}

// --- display ----------------------------------------------------------------------

/** A value as the calculation's format shows it: ₹24,780, 18%, 3.5. */
export function formatCalculation(
  value: number,
  format: CalculationV1["format"],
): string {
  const decimals = format.decimals;
  const rounded = roundTo(value, decimals);
  const options: Intl.NumberFormatOptions = {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  };
  if (format.kind === "currency" && format.currency) {
    const locale = format.currency === "INR" ? "en-IN" : "en-US";
    try {
      return new Intl.NumberFormat(locale, {
        ...options,
        style: "currency",
        currency: format.currency,
        currencyDisplay: "narrowSymbol",
      }).format(rounded);
    } catch {
      return `${rounded.toFixed(decimals)} ${format.currency}`;
    }
  }
  const text = new Intl.NumberFormat("en-US", options).format(rounded);
  return format.kind === "percent" ? `${text}%` : text;
}

export function calculationByName(
  schema: FormSchemaV1,
  name: string,
): CalculationV1 | undefined {
  return (schema.calculations ?? []).find((c) => c.name === name);
}

/**
 * What a summary screen shows: the calculations from the answers on the
 * respondent's way to it only (`path`), as the server works them out at
 * submission, so an answer on a branch they left doesn't count.
 */
export function calculationsOnPath(
  schema: FormSchemaV1,
  input: CalcInput & { path: readonly string[] },
): CalcValues {
  if (!schema.calculations?.length) return {};
  const { path, ...rest } = input;
  return evaluateCalculations(schema, {
    ...rest,
    answers: Object.fromEntries(path.map((id) => [id, input.answers[id]])),
  });
}
