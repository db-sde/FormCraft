import type { CalculationV1, Expr } from "@/domains/forms/schema/logic-model";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { calculationOrder, CALC_CHOICE_TYPES, usableInFormula } from "./calculations";

/**
 * What's wrong with a form's calculations, for the builder (Formflow
 * features, stage 2). None of it blocks publishing: until fixed, a
 * missing answer counts as 0 and a division by 0 gives 0.
 */
export type CalculationIssue = {
  calcId: string;
  code:
    | "no_formula"
    | "missing_question"
    | "wrong_type"
    | "no_values"
    | "divide_by_zero"
    | "missing_calculation"
    | "loop"
    | "too_deep";
  severity: "error" | "warning";
  /** Short tag: "Missing question". */
  title: string;
  message: string;
  questionId?: string;
  /** A formula that fixes it, when there's an obvious one. */
  fix?: Expr;
};

export const MAX_FORMULA_LENGTH = 1000;
const MAX_DEPTH = 20;

function depthOf(e: Expr): number {
  switch (e.type) {
    case "binary":
      return 1 + Math.max(depthOf(e.left), depthOf(e.right));
    case "call":
      return 1 + Math.max(0, ...e.args.map(depthOf));
    default:
      return 1;
  }
}

type Ctx = {
  questions: Map<string, QuestionV1>;
  number: Map<string, number>;
  calcs: Set<string>;
};

/** Whether an answer can make this divisor 0 or leave it empty. */
function canBeZero(e: Expr, ctx: Ctx): QuestionV1 | "zero" | null {
  switch (e.type) {
    case "literal":
      return Number(e.value) === 0 ? "zero" : null;
    case "answer": {
      const q = ctx.questions.get(e.questionId);
      if (!q) return null;
      if (!q.required || q.visibleIf) return q;
      if (CALC_CHOICE_TYPES.has(q.type) && q.type !== "yes_no") {
        const options = (q.settings as { options?: { value?: number }[] }).options ?? [];
        if (options.some((o) => !o.value)) return q;
      }
      if (q.type === "yes_no") return q;
      return null;
    }
    case "binary":
      if (e.op === "*") return canBeZero(e.left, ctx) ?? canBeZero(e.right, ctx);
      return null;
    default:
      return null;
  }
}

/** The formula with every divisor that can be 0 wrapped in MAX(x, 1). */
export function safeDivisors(schema: FormSchemaV1, expr: Expr): Expr {
  return withSafeDivisors(expr, ctxOf(schema));
}

function withSafeDivisors(expr: Expr, c: Ctx): Expr {
  const walk = (e: Expr): Expr => {
    switch (e.type) {
      case "binary": {
        const left = walk(e.left);
        const right = walk(e.right);
        if ((e.op === "/" || e.op === "%") && canBeZero(e.right, c)) {
          return {
            ...e,
            left,
            right: {
              type: "call",
              fn: "MAX",
              args: [right, { type: "literal", value: 1 }],
            },
          };
        }
        return { ...e, left, right };
      }
      case "call":
        return { ...e, args: e.args.map(walk) };
      default:
        return e;
    }
  };
  return walk(expr);
}

function ctxOf(schema: FormSchemaV1): Ctx {
  const ordered = [...schema.questions]
    .sort((a, b) => a.order - b.order)
    .filter((q) => q.type !== "welcome_screen" && q.type !== "page_break");
  return {
    questions: new Map(schema.questions.map((q) => [q.id, q])),
    number: new Map(ordered.map((q, i) => [q.id, i + 1])),
    calcs: new Set((schema.calculations ?? []).map((c) => c.id)),
  };
}

/** Every issue, a calculation's in the order they're worth fixing. */
export function calculationIssues(schema: FormSchemaV1): CalculationIssue[] {
  const calcs = schema.calculations ?? [];
  if (calcs.length === 0) return [];
  const ctx = ctxOf(schema);
  const { cyclic } = calculationOrder(calcs);
  const issues: CalculationIssue[] = [];
  for (const calc of calcs) issues.push(...issuesOf(calc, ctx, cyclic));
  return issues;
}

function issuesOf(
  calc: CalculationV1,
  ctx: Ctx,
  cyclic: Set<string>,
): CalculationIssue[] {
  const out: CalculationIssue[] = [];
  const push = (issue: Omit<CalculationIssue, "calcId">) => {
    if (!out.some((i) => i.code === issue.code && i.questionId === issue.questionId)) {
      out.push({ calcId: calc.id, ...issue });
    }
  };
  if (!calc.expr) {
    push({
      code: "no_formula",
      severity: "warning",
      title: "No formula",
      message: "It has no formula yet, so it's 0.",
    });
    return out;
  }
  if (cyclic.has(calc.id)) {
    push({
      code: "loop",
      severity: "error",
      title: "Loop",
      message:
        "It uses itself through other calculations, so it can't be worked out and counts as 0. Open the calculations it uses and remove the loop.",
    });
  }
  let divides = false;
  const walk = (e: Expr) => {
    switch (e.type) {
      case "answer": {
        const q = ctx.questions.get(e.questionId);
        if (!q) {
          push({
            code: "missing_question",
            severity: "error",
            title: "Missing question",
            message:
              "A question it uses was deleted, so it counts as 0. Pick another question, or remove it from the formula.",
          });
        } else if (!usableInFormula(q) || e.field) {
          push({
            code: "wrong_type",
            severity: "error",
            title: "Wrong type",
            questionId: q.id,
            message: `Question ${ctx.number.get(q.id)} (“${q.label || "Untitled"}”) doesn't give a number, so it counts as 0. Change it back to a number or choice question, or remove it from the formula.`,
          });
        } else if (
          CALC_CHOICE_TYPES.has(q.type) &&
          q.type !== "yes_no" &&
          !(q.settings as { optionValues?: boolean }).optionValues
        ) {
          push({
            code: "no_values",
            severity: "warning",
            title: "No option values",
            questionId: q.id,
            message: `Question ${ctx.number.get(q.id)}'s options have no values yet, so it counts as 0. Turn on “Give options a value” in its settings.`,
          });
        }
        break;
      }
      case "calc":
        if (!ctx.calcs.has(e.calcId)) {
          push({
            code: "missing_calculation",
            severity: "error",
            title: "Missing calculation",
            message:
              "A calculation it uses was deleted, so it counts as 0. Remove it from the formula.",
          });
        }
        break;
      case "binary":
        walk(e.left);
        walk(e.right);
        if ((e.op === "/" || e.op === "%") && !divides) {
          const risk = canBeZero(e.right, ctx);
          if (risk) {
            divides = true;
            push({
              code: "divide_by_zero",
              severity: "warning",
              title: "Can divide by 0",
              questionId: risk === "zero" ? undefined : risk.id,
              message:
                risk === "zero"
                  ? "It divides by 0, which gives 0."
                  : `“${risk.label || "Untitled"}” can be empty or 0, so the division can give 0. Make it required, or wrap it: MAX(…, 1).`,
            });
          }
        }
        break;
      case "call":
        e.args.forEach(walk);
        break;
      default:
        break;
    }
  };
  walk(calc.expr);
  const divide = out.find((i) => i.code === "divide_by_zero");
  if (divide) divide.fix = withSafeDivisors(calc.expr, ctx);
  if (depthOf(calc.expr) > MAX_DEPTH) {
    push({
      code: "too_deep",
      severity: "error",
      title: "Too long",
      message: "The formula is nested too deeply. Split it into smaller calculations.",
    });
  }
  return out;
}
