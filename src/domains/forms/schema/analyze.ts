import { readableTitle } from "@/domains/logic/recall-pattern";
import { unknownRecallTokens } from "@/domains/logic/recall";
import { isKnownCurrency } from "@/domains/forms/products";
import { variantProblems } from "@/domains/forms/variants";
import {
  activeOutcomes,
  givesPoints,
  MAX_OUTCOMES,
  MAX_POINTS_QUESTIONS,
  MIN_OUTCOMES,
  outcomesOf,
} from "@/domains/quiz/outcomes";
import { optionsFromOf } from "../options";
import type { FormSchemaV1, QuestionV1 } from "./v1";
import {
  MAX_RULE_ACTIONS,
  MAX_RULE_CONDITIONS,
  MAX_RULES,
  NAVIGATION_ACTIONS,
  RANGE_COMPARE_OPERATORS,
  UNARY_COMPARE_OPERATORS,
  type ActionV1,
  type Condition,
  type Expr,
  type RuleV1,
} from "./logic-model";
import { CONTACT_FIELDS, NON_ANSWERABLE_TYPES } from "./question-types";
import { PREFILL_KEY_PATTERN, RESERVED_URL_PARAMS, supportsPrefill } from "../prefill";

/** The parts of an answer logic can read with `answer:<id>.<field>`:
 * contact and address parts, matrix rows, ranked options (their place in
 * the ranking) and product items (how many were ordered). */
export function answerFields(q: QuestionV1): readonly string[] {
  switch (q.type) {
    case "contact_info":
      return CONTACT_FIELDS;
    case "address":
      return q.settings.fields;
    case "matrix":
      return q.settings.rows.map((r) => r.id);
    case "ranking":
      return q.settings.options.map((o) => o.id);
    // Products (F-04): how many of an item were ordered.
    case "products":
      return q.settings.items.map((i) => i.id);
    default:
      return [];
  }
}

/**
 * Static analysis of a form's logic (docs/logic-engine.md): broken
 * references, backward jumps, type mistakes and conditions that can
 * never be true. Errors block saving (validateSemantics throws the first
 * one); warnings are shown in the builder and at publish.
 */
export type LogicIssue = {
  severity: "error" | "warning";
  code: string;
  message: string;
  questionId?: string;
  ruleId?: string;
};

const MAX_DEPTH = 12;
const CHOICE_TYPES = new Set(["single_select", "multi_select", "dropdown"]);
const OPTION_COMPARE_OPS = new Set([
  "eq",
  "neq",
  "contains",
  "not_contains",
  "any_of",
  "all_of",
  "none_of",
]);

type Ctx = {
  schema: FormSchemaV1;
  ordered: QuestionV1[];
  position: Map<string, number>;
  questions: Map<string, QuestionV1>;
  variables: Map<string, NonNullable<FormSchemaV1["variables"]>[number]>;
  hidden: Set<string>;
  endings: Set<string>;
  calcs: Set<string>;
  issues: LogicIssue[];
};

function number(ctx: Ctx, questionId: string) {
  return (ctx.position.get(questionId) ?? 0) + 1;
}

function ruleLabel(ctx: Ctx, rule: RuleV1) {
  const index = (ctx.schema.rules ?? []).indexOf(rule);
  return rule.name?.trim() ? `Rule “${rule.name.trim()}”` : `Rule ${index + 1}`;
}

/** Visits every expression inside a condition. */
function conditionExprs(condition: Condition, out: Expr[] = []): Expr[] {
  switch (condition.type) {
    case "all":
    case "any":
      condition.conditions.forEach((c) => conditionExprs(c, out));
      break;
    case "not":
      conditionExprs(condition.condition, out);
      break;
    case "compare":
      out.push(condition.left);
      if (condition.right) out.push(condition.right);
      if (condition.right2) out.push(condition.right2);
      break;
  }
  return out;
}

/** The comparisons in a condition, however they're grouped. */
export function conditionCount(condition: Condition): number {
  switch (condition.type) {
    case "all":
    case "any":
      return condition.conditions.reduce((n, c) => n + conditionCount(c), 0);
    case "not":
      return conditionCount(condition.condition);
    case "compare":
      return 1;
  }
}

function depthOf(node: Expr | Condition): number {
  switch (node.type) {
    case "binary":
      return 1 + Math.max(depthOf(node.left), depthOf(node.right));
    case "call":
      return 1 + Math.max(0, ...node.args.map(depthOf));
    case "all":
    case "any":
      return 1 + Math.max(0, ...node.conditions.map(depthOf));
    case "not":
      return 1 + depthOf(node.condition);
    case "compare":
      return (
        1 +
        Math.max(
          depthOf(node.left),
          node.right ? depthOf(node.right) : 0,
          node.right2 ? depthOf(node.right2) : 0,
        )
      );
    default:
      return 1;
  }
}

/** Checks the references an expression makes. `where` names the owner. */
function checkExpr(
  ctx: Ctx,
  expr: Expr,
  where: { label: string; questionId?: string; ruleId?: string; endingRule?: boolean },
) {
  const error = (code: string, message: string) =>
    ctx.issues.push({
      severity: "error",
      code,
      message: `${where.label}: ${message}`,
      questionId: where.questionId,
      ruleId: where.ruleId,
    });

  switch (expr.type) {
    case "answer": {
      const q = ctx.questions.get(expr.questionId);
      if (!q) {
        error("missing_question", "it uses a question that was deleted.");
      } else if (NON_ANSWERABLE_TYPES.has(q.type)) {
        error("not_answerable", `question ${number(ctx, q.id)} doesn't take an answer.`);
      } else if (expr.field) {
        if (!answerFields(q).includes(expr.field)) {
          error(
            "missing_field",
            `question ${number(ctx, q.id)} has no “${expr.field}” field.`,
          );
        }
      }
      break;
    }
    case "variable":
      if (!ctx.variables.has(expr.variableId)) {
        error("missing_variable", "it uses a variable that doesn't exist.");
      }
      break;
    case "calc":
      if (!ctx.calcs.has(expr.calcId)) {
        error("missing_calculation", "it uses a calculation that was deleted.");
      }
      break;
    case "outcome":
      if (!outcomesOf(ctx.schema)) {
        error(
          "no_outcomes",
          "it uses the outcome, but this form doesn't score outcomes.",
        );
      } else if (!where.endingRule) {
        error(
          "outcome_too_early",
          "the outcome is only known when the form ends. Use it in an ending rule.",
        );
      }
      break;
    case "hidden":
      if (!ctx.hidden.has(expr.name)) {
        error(
          "missing_hidden_field",
          `“${expr.name}” isn't one of the form's URL fields.`,
        );
      }
      break;
    case "binary":
      checkExpr(ctx, expr.left, where);
      checkExpr(ctx, expr.right, where);
      if (
        (expr.op === "/" || expr.op === "%") &&
        expr.right.type === "literal" &&
        expr.right.value === 0
      ) {
        error("division_by_zero", "it divides by zero.");
      }
      break;
    case "call":
      expr.args.forEach((a) => checkExpr(ctx, a, where));
      break;
    case "literal":
      break;
  }
}

function checkCondition(
  ctx: Ctx,
  condition: Condition,
  where: { label: string; questionId?: string; ruleId?: string; endingRule?: boolean },
) {
  if (depthOf(condition) > MAX_DEPTH) {
    ctx.issues.push({
      severity: "error",
      code: "too_deep",
      message: `${where.label}: the condition is nested too deeply. Simplify it.`,
      questionId: where.questionId,
      ruleId: where.ruleId,
    });
    return;
  }
  conditionExprs(condition).forEach((e) => checkExpr(ctx, e, where));
  checkComparisons(ctx, condition, where);
  const impossible = findImpossible(condition);
  if (impossible) {
    ctx.issues.push({
      severity: "warning",
      code: "impossible_condition",
      message: `${where.label}: ${impossible}`,
      questionId: where.questionId,
      ruleId: where.ruleId,
    });
  }
}

/** Option ids compared against a choice answer must exist; operators
 * that need a value must have one. */
function checkComparisons(
  ctx: Ctx,
  condition: Condition,
  where: { label: string; questionId?: string; ruleId?: string },
) {
  if (condition.type === "all" || condition.type === "any") {
    condition.conditions.forEach((c) => checkComparisons(ctx, c, where));
    return;
  }
  if (condition.type === "not") {
    checkComparisons(ctx, condition.condition, where);
    return;
  }
  const { left, op, right, right2 } = condition;
  if (!UNARY_COMPARE_OPERATORS.has(op) && !right) {
    ctx.issues.push({
      severity: "error",
      code: "missing_value",
      message: `${where.label}: choose a value to compare against.`,
      questionId: where.questionId,
      ruleId: where.ruleId,
    });
  }
  if (RANGE_COMPARE_OPERATORS.has(op) && !right2) {
    ctx.issues.push({
      severity: "error",
      code: "missing_value",
      message: `${where.label}: “between” needs a lowest and a highest value.`,
      questionId: where.questionId,
      ruleId: where.ruleId,
    });
  }
  if (
    left.type !== "answer" ||
    !right ||
    right.type !== "literal" ||
    !OPTION_COMPARE_OPS.has(op)
  ) {
    return;
  }
  const q = ctx.questions.get(left.questionId);
  if (!q || !CHOICE_TYPES.has(q.type)) return;
  const options = new Set(
    ((q.settings as { options?: { id: string }[] }).options ?? []).map((o) => o.id),
  );
  const values = Array.isArray(right.value) ? right.value : [right.value];
  if (values.some((v) => v !== null && !options.has(String(v)))) {
    ctx.issues.push({
      severity: "error",
      code: "missing_option",
      message: `${where.label}: it checks an option question ${number(ctx, q.id)} no longer has. Choose it again.`,
      questionId: where.questionId,
      ruleId: where.ruleId,
    });
  }
}

/** Contradictory numeric bounds on the same answer/variable inside an
 * `all` (e.g. age > 50 and age < 20). Returns a message, or null. */
function findImpossible(condition: Condition): string | null {
  if (condition.type === "any" || condition.type === "not") {
    return condition.type === "any"
      ? (condition.conditions.map(findImpossible).find(Boolean) ?? null)
      : null;
  }
  const compares =
    condition.type === "compare"
      ? [condition]
      : condition.conditions.flatMap((c) => (c.type === "compare" ? [c] : []));
  const bounds = new Map<
    string,
    { lo: number; loIn: boolean; hi: number; hiIn: boolean; eq?: string }
  >();
  for (const c of compares) {
    const key =
      c.left.type === "answer"
        ? `a:${c.left.questionId}:${c.left.field ?? ""}`
        : c.left.type === "variable"
          ? `v:${c.left.variableId}`
          : null;
    if (!key || !c.right || c.right.type !== "literal") continue;
    const b = bounds.get(key) ?? { lo: -Infinity, loIn: true, hi: Infinity, hiIn: true };
    const value = c.right.value;
    if (c.op === "eq" && (typeof value === "string" || typeof value === "number")) {
      if (b.eq !== undefined && b.eq !== String(value)) {
        return "it can never be true: the same value can't equal two different things.";
      }
      b.eq = String(value);
    }
    if (typeof value === "number") {
      if (c.op === "gt" && value >= b.lo) Object.assign(b, { lo: value, loIn: false });
      if (c.op === "gte" && value > b.lo) Object.assign(b, { lo: value, loIn: true });
      if (c.op === "lt" && value <= b.hi) Object.assign(b, { hi: value, hiIn: false });
      if (c.op === "lte" && value < b.hi) Object.assign(b, { hi: value, hiIn: true });
      if (c.op === "eq")
        Object.assign(b, { lo: value, loIn: true, hi: value, hiIn: true });
      if (
        c.op === "between" &&
        c.right2?.type === "literal" &&
        typeof c.right2.value === "number"
      ) {
        if (value > b.lo) Object.assign(b, { lo: value, loIn: true });
        if (c.right2.value < b.hi) Object.assign(b, { hi: c.right2.value, hiIn: true });
      }
    }
    if (b.lo > b.hi || (b.lo === b.hi && !(b.loIn && b.hiIn))) {
      return "it can never be true: the limits contradict each other.";
    }
    bounds.set(key, b);
  }
  if (condition.type === "all") {
    return (
      condition.conditions
        .filter((c) => c.type !== "compare")
        .map(findImpossible)
        .find(Boolean) ?? null
    );
  }
  return null;
}

function checkAction(ctx: Ctx, rule: RuleV1, action: ActionV1, label: string) {
  const error = (code: string, message: string) =>
    ctx.issues.push({
      severity: "error",
      code,
      message: `${label}: ${message}`,
      ruleId: rule.id,
      questionId: rule.on.event === "question_answered" ? rule.on.questionId : undefined,
    });

  switch (action.type) {
    case "jump_to_question": {
      if (!ctx.questions.has(action.questionId)) {
        error("missing_target", "the question it jumps to was deleted. Pick another.");
      } else if (rule.on.event !== "question_answered") {
        error(
          "jump_not_allowed",
          "only a rule on a question can jump to another question.",
        );
      } else if (
        (ctx.position.get(action.questionId) ?? 0) <=
        (ctx.position.get(rule.on.questionId) ?? 0)
      ) {
        error(
          "backward_jump",
          "it jumps back to an earlier question, which could trap respondents in a loop. Jump to a later question or an ending.",
        );
      }
      break;
    }
    case "jump_unset":
      // Saves and publishes (the builder asks first): it does nothing,
      // so people carry on to the next question until it's fixed.
      ctx.issues.push({
        severity: "warning",
        code: "jump_unset",
        message: `${label}: ${
          action.was
            ? `it went to “${action.was}”, which was deleted. Pick a new place.`
            : "it has no place to go yet. Pick one."
        }`,
        ruleId: rule.id,
        questionId:
          rule.on.event === "question_answered" ? rule.on.questionId : undefined,
      });
      break;
    case "jump_to_ending":
      if (!ctx.endings.has(action.endingId)) {
        error("missing_target", "the ending it goes to was deleted. Pick another.");
      }
      break;
    case "go_to_highest":
      for (const c of action.candidates) {
        const variable = ctx.variables.get(c.variableId);
        if (!variable) error("missing_variable", "one of its scores doesn't exist.");
        else if (variable.type !== "number") {
          error(
            "wrong_type",
            `“${variable.name}” isn't a number, so it can't be compared.`,
          );
        }
        if (!ctx.endings.has(c.endingId)) {
          error("missing_target", "one of its endings was deleted.");
        }
      }
      break;
    case "require_question":
    case "optional_question": {
      const target = ctx.questions.get(action.questionId);
      if (!target) {
        error("missing_target", "the question it changes was deleted. Pick another.");
      } else if (NON_ANSWERABLE_TYPES.has(target.type)) {
        error(
          "not_answerable",
          `question ${number(ctx, target.id)} isn't answered, so it can't be required or optional.`,
        );
      }
      break;
    }
    case "show_page":
    case "hide_page": {
      if (ctx.questions.get(action.pageId)?.type !== "page_break") {
        error("missing_target", "the page it shows or hides was deleted. Pick another.");
      }
      break;
    }
    case "set_variable": {
      const variable = ctx.variables.get(action.variableId);
      if (!variable) {
        error("missing_variable", "it changes a variable that doesn't exist.");
        break;
      }
      const numeric = ["subtract", "multiply", "divide"].includes(action.op);
      if (numeric && variable.type !== "number") {
        error(
          "wrong_type",
          `“${variable.name}” isn't a number, so it can't be ${action.op === "subtract" ? "subtracted from" : action.op === "multiply" ? "multiplied" : "divided"}.`,
        );
      }
      if (
        action.op === "add" &&
        variable.type !== "number" &&
        variable.type !== "string"
      ) {
        error("wrong_type", `can't add to “${variable.name}”.`);
      }
      if (
        (action.op === "append" || action.op === "remove") &&
        variable.type !== "list"
      ) {
        error("wrong_type", `“${variable.name}” isn't a list.`);
      }
      if (
        action.op === "divide" &&
        action.value.type === "literal" &&
        action.value.value === 0
      ) {
        error("division_by_zero", "it divides by zero.");
      }
      checkExpr(ctx, action.value, {
        label,
        ruleId: rule.id,
        endingRule: rule.on.event === "form_completed",
      });
      break;
    }
  }
}

export function analyzeLogic(schema: FormSchemaV1): LogicIssue[] {
  const ordered = [...schema.questions].sort((a, b) => a.order - b.order);
  // Titles in messages: pipes as the questions they recall (retest N-1).
  const titleOf = (title: string, empty = "A question") =>
    readableTitle(title, schema.questions, empty);
  const ctx: Ctx = {
    schema,
    ordered,
    position: new Map(ordered.map((q, i) => [q.id, i])),
    questions: new Map(schema.questions.map((q) => [q.id, q])),
    variables: new Map((schema.variables ?? []).map((v) => [v.id, v])),
    hidden: new Set((schema.hiddenFields ?? []).map((h) => h.name)),
    endings: new Set(schema.endings.map((e) => e.id)),
    calcs: new Set((schema.calculations ?? []).map((c) => c.id)),
    issues: [],
  };
  const push = (issue: LogicIssue) => ctx.issues.push(issue);

  // Names and ids.
  const names = new Set<string>();
  const variableIds = new Set<string>();
  for (const v of schema.variables ?? []) {
    if (variableIds.has(v.id)) {
      push({
        severity: "error",
        code: "duplicate_variable",
        message: "Two variables share the same id.",
      });
    }
    variableIds.add(v.id);
    if (names.has(v.name)) {
      push({
        severity: "error",
        code: "duplicate_name",
        message: `Two variables are called “${v.name}”.`,
      });
    }
    names.add(v.name);
  }
  for (const h of schema.hiddenFields ?? []) {
    if (names.has(h.name)) {
      push({
        severity: "error",
        code: "duplicate_name",
        message: `“${h.name}” is used for more than one variable or URL field.`,
      });
    }
    names.add(h.name);
  }
  // Calculations share the names recall reads ({{total}}).
  for (const c of schema.calculations ?? []) {
    if (names.has(c.name)) {
      push({
        severity: "error",
        code: "duplicate_name",
        message: `“${c.name}” is used for more than one calculation, variable or URL field.`,
      });
    }
    names.add(c.name);
  }
  const ruleIds = new Set(schema.logic.map((r) => r.id));
  for (const rule of schema.rules ?? []) {
    if (ruleIds.has(rule.id)) {
      push({
        severity: "error",
        code: "duplicate_rule",
        message: "Two logic rules share the same id.",
        ruleId: rule.id,
      });
    }
    ruleIds.add(rule.id);
  }

  // Carried-forward options.
  for (const question of ordered) {
    const from = optionsFromOf(question);
    if (!from) continue;
    const label = titleOf(question.label);
    const source = ctx.questions.get(from.questionId);
    if (!source || !CHOICE_TYPES.has(source.type)) {
      push({
        severity: "error",
        code: "options_from_missing",
        message: `${label} takes its options from a question that isn't a choice question any more.`,
        questionId: question.id,
      });
      continue;
    }
    if ((ctx.position.get(source.id) ?? 0) >= (ctx.position.get(question.id) ?? 0)) {
      push({
        severity: "error",
        code: "options_from_later",
        message: `${label} takes its options from a question that comes after it.`,
        questionId: question.id,
      });
    }
    const mine = (question.settings as { options?: { id: string }[] }).options ?? [];
    const theirs = (source.settings as { options?: { id: string }[] }).options ?? [];
    if (mine.length !== theirs.length || mine.some((o, i) => o.id !== theirs[i].id)) {
      push({
        severity: "error",
        code: "options_from_out_of_sync",
        message: `${label}'s options no longer match the question they come from.`,
        questionId: question.id,
      });
    }
  }

  // Link prefill (F-28): one question per name, never a name Haikuform or
  // a URL field already uses.
  const prefillKeys = new Map<string, string>();
  for (const question of ordered) {
    const key = question.prefillKey;
    if (!key) continue;
    const label = titleOf(question.label);
    if (!supportsPrefill(question)) {
      push({
        severity: "error",
        code: "prefill_unsupported",
        message: `${label} can't be filled in from a link.`,
        questionId: question.id,
      });
    } else if (!PREFILL_KEY_PATTERN.test(key) || RESERVED_URL_PARAMS.has(key)) {
      push({
        severity: "error",
        code: "prefill_reserved",
        message: `“${key}” is a name Haikuform already uses in links. Pick another for ${label}.`,
        questionId: question.id,
      });
    } else if (ctx.hidden.has(key)) {
      push({
        severity: "error",
        code: "prefill_hidden_clash",
        message: `“${key}” is already one of the form's URL fields. Pick another name for ${label}.`,
        questionId: question.id,
      });
    } else if (prefillKeys.has(key)) {
      push({
        severity: "error",
        code: "prefill_duplicate",
        message: `${label} and ${prefillKeys.get(key)} both fill from “${key}”.`,
        questionId: question.id,
      });
    }
    prefillKeys.set(key, label);
  }

  // Bookings (F-27): one per form, and it needs a booking type.
  const bookings = ordered.filter((q) => q.type === "booking");
  for (const question of bookings) {
    if (question.type === "booking" && !question.settings.bookingTypeId) {
      push({
        severity: "error",
        code: "booking_without_type",
        message: `${titleOf(question.label, "A booking question")} needs a booking type. Choose one in its settings.`,
        questionId: question.id,
      });
    }
  }
  if (bookings.length > 1) {
    push({
      severity: "error",
      code: "booking_twice",
      message: "A form can have one booking question.",
      questionId: bookings[1].id,
    });
  }

  // In-form A/B variants (F-29): wording, order and layout only.
  for (const message of variantProblems(schema)) {
    push({ severity: "error", code: "variant_invalid", message });
  }

  // Product blocks (F-04): one currency per form (product owner,
  // 2026-10-30), so an order has one total.
  const products = ordered.filter(
    (q): q is Extract<QuestionV1, { type: "products" }> => q.type === "products",
  );
  for (const question of products) {
    const currency = question.settings.currency;
    if (!isKnownCurrency(currency)) {
      push({
        severity: "error",
        code: "unknown_currency",
        message: `${titleOf(question.label, "A product block")} uses “${currency}”, which isn't a currency code.`,
        questionId: question.id,
      });
    } else if (currency !== products[0].settings.currency) {
      push({
        severity: "error",
        code: "mixed_currency",
        message: `Every product block in a form uses one currency. ${titleOf(question.label, "A product block")} uses ${currency}; the first uses ${products[0].settings.currency}.`,
        questionId: question.id,
      });
    }
  }

  // One currency across the form (bug list HF-69): products, sliders
  // shown as money and calculations shown as money. A form mixing $ and ₹
  // reads as a mistake; the first one found is the form's.
  const moneyUses: { currency: string; label: string; questionId?: string }[] = [];
  for (const q of ordered) {
    if (q.type === "products" && isKnownCurrency(q.settings.currency))
      moneyUses.push({ currency: q.settings.currency, label: q.label, questionId: q.id });
    if (
      q.type === "slider" &&
      q.settings.format?.kind === "currency" &&
      q.settings.format.currency
    )
      moneyUses.push({
        currency: q.settings.format.currency,
        label: q.label,
        questionId: q.id,
      });
  }
  for (const c of schema.calculations ?? []) {
    if (c.format.kind === "currency" && c.format.currency)
      moneyUses.push({ currency: c.format.currency, label: `The calculation ${c.name}` });
  }
  const formCurrency = moneyUses[0]?.currency;
  for (const use of moneyUses) {
    if (use.currency === formCurrency) continue;
    push({
      severity: "warning",
      code: "mixed_form_currency",
      message: `${titleOf(use.label)} is in ${use.currency}, but this form's money is in ${formCurrency}. Use one currency throughout.`,
      ...(use.questionId ? { questionId: use.questionId } : {}),
    });
  }

  // The classic layout shows several questions at once: features that
  // talk to the respondent one question at a time don't run there.
  if (schema.meta.layout === "classic") {
    for (const question of ordered) {
      if (question.type === "long_text" && question.settings.aiFollowUp) {
        push({
          severity: "warning",
          code: "classic_no_follow_up",
          message: `${titleOf(question.label)} has an AI follow-up, which only runs in the one-question-at-a-time layout.`,
          questionId: question.id,
        });
      }
    }
  }

  // Question pools.
  const inPool = new Map<string, string>();
  for (const pool of schema.pools ?? []) {
    const name = pool.name?.trim() || "A random group";
    const members = pool.questionIds.filter((id) => ctx.questions.has(id));
    if (members.length < pool.questionIds.length) {
      push({
        severity: "error",
        code: "pool_missing_question",
        message: `${name} lists a question that no longer exists.`,
      });
    }
    if (pool.pick >= members.length) {
      push({
        severity: "error",
        code: "pool_pick_too_many",
        message: `${name} asks ${pool.pick} of ${members.length} questions; pick fewer than it has.`,
      });
    }
    for (const id of members) {
      const question = ctx.questions.get(id)!;
      if (question.type === "welcome_screen" || question.type === "page_break") {
        push({
          severity: "error",
          code: "pool_welcome",
          message: `${name} can't include the welcome screen or a page break.`,
          questionId: id,
        });
      }
      if (inPool.has(id)) {
        push({
          severity: "error",
          code: "pool_overlap",
          message: `${titleOf(question.label)} is in two random groups.`,
          questionId: id,
        });
      }
      inPool.set(id, name);
      if (pool.adaptive) {
        const options =
          question.type === "single_select" ||
          question.type === "multi_select" ||
          question.type === "dropdown"
            ? question.settings.options
            : null;
        if (!options?.some((o) => o.correct)) {
          push({
            severity: "warning",
            code: "adaptive_ungraded",
            message: `${titleOf(question.label)} is in the adaptive group ${name} but has no answer marked correct, so it can't make the next question harder or easier.`,
            questionId: id,
          });
        }
        if (!question.required) {
          push({
            severity: "warning",
            code: "adaptive_optional",
            message: `${titleOf(question.label)} is in the adaptive group ${name} but isn't required; skipping it ends the group early.`,
            questionId: id,
          });
        }
        if (question.visibleIf) {
          push({
            severity: "warning",
            code: "adaptive_conditional",
            message: `${titleOf(question.label)} is in the adaptive group ${name} and also has a show condition; if it's hidden when its turn comes, the rest of the group is skipped.`,
            questionId: id,
          });
        }
      }
    }
    if (
      pool.adaptive &&
      new Set(members.map((id) => pool.adaptive!.levels[id] ?? 3)).size < 2
    ) {
      push({
        severity: "warning",
        code: "adaptive_one_level",
        message: `${name} is adaptive but all its questions have the same difficulty, so it can't adapt. Give them different levels.`,
      });
    }
  }

  // Limits (P1 spec 9), checked whenever the form is saved.
  const ruleCount = schema.logic.length + (schema.rules ?? []).length;
  if (ruleCount > MAX_RULES) {
    push({
      severity: "error",
      code: "too_many_rules",
      message: `A form can have up to ${MAX_RULES} logic rules. This one has ${ruleCount}: remove ${ruleCount - MAX_RULES}.`,
    });
  }
  for (const rule of schema.rules ?? []) {
    const label = ruleLabel(ctx, rule);
    const conditions = rule.when ? conditionCount(rule.when) : 0;
    if (conditions > MAX_RULE_CONDITIONS) {
      push({
        severity: "error",
        code: "too_many_conditions",
        message: `${label}: a rule can check up to ${MAX_RULE_CONDITIONS} conditions. It has ${conditions}.`,
        ruleId: rule.id,
      });
    }
    if (rule.then.length > MAX_RULE_ACTIONS) {
      push({
        severity: "error",
        code: "too_many_actions",
        message: `${label}: a rule can do up to ${MAX_RULE_ACTIONS} things. It has ${rule.then.length}.`,
        ruleId: rule.id,
      });
    }
  }

  // Pages a rule can hide (P1 spec 9): a jump into one goes on to the
  // next page that's shown, which may not be what was meant.
  const hidable = new Set<string>();
  for (const rule of schema.rules ?? []) {
    if (rule.disabled) continue;
    for (const a of rule.then) {
      if (a.type === "show_page" || a.type === "hide_page") hidable.add(a.pageId);
    }
  }
  const pageOf = new Map<string, string>();
  {
    let page: string | null = null;
    for (const q of ordered) {
      if (q.type === "page_break") page = q.id;
      else if (page) pageOf.set(q.id, page);
    }
  }

  // Rules.
  const unconditionalNav = new Map<string, string>();
  for (const rule of schema.rules ?? []) {
    if (rule.disabled) continue;
    const label = ruleLabel(ctx, rule);
    for (const a of rule.then) {
      if (a.type !== "jump_to_question") continue;
      const page = pageOf.get(a.questionId);
      if (page && hidable.has(page)) {
        push({
          severity: "warning",
          code: "jump_to_hidable_page",
          message: `${label}: it goes to question ${number(ctx, a.questionId)}, on a page a rule can hide. When that page is hidden, people go on to the next page that's shown.`,
          ruleId: rule.id,
          questionId:
            rule.on.event === "question_answered" ? rule.on.questionId : undefined,
        });
      }
    }
    const triggerKey =
      rule.on.event === "question_answered" ? `q:${rule.on.questionId}` : rule.on.event;
    if (rule.on.event === "question_answered" && !ctx.questions.has(rule.on.questionId)) {
      push({
        severity: "error",
        code: "missing_question",
        message: `${label}: the question it runs on was deleted.`,
        ruleId: rule.id,
      });
    } else if (
      rule.on.event === "question_answered" &&
      ctx.questions.get(rule.on.questionId)?.type === "page_break"
    ) {
      push({
        severity: "error",
        code: "rule_on_page_break",
        message: `${label}: it runs on a page break, which is never answered. Put it on a question.`,
        ruleId: rule.id,
      });
    }
    if (rule.when)
      checkCondition(ctx, rule.when, {
        label,
        ruleId: rule.id,
        endingRule: rule.on.event === "form_completed",
      });
    rule.then.forEach((a) => checkAction(ctx, rule, a, label));

    const navigates = rule.then.some((a) => NAVIGATION_ACTIONS.has(a.type));
    if (navigates) {
      const earlier = unconditionalNav.get(triggerKey);
      if (earlier) {
        push({
          severity: "warning",
          code: "shadowed_rule",
          message: `${label}: an earlier rule always decides where people go here, so this one's jump never runs.`,
          ruleId: rule.id,
        });
      } else if (!rule.when) {
        unconditionalNav.set(triggerKey, rule.id);
      }
    }
  }

  // Questions: visibility, checks, option scores.
  for (const q of ordered) {
    const label = `Question ${number(ctx, q.id)}`;
    if (q.visibleIf) {
      checkCondition(ctx, q.visibleIf, {
        label: `${label}'s show condition`,
        questionId: q.id,
      });
      for (const e of conditionExprs(q.visibleIf)) {
        if (e.type !== "answer") continue;
        if (e.questionId === q.id) {
          push({
            severity: "error",
            code: "self_reference",
            message: `${label}: it can't be shown based on its own answer.`,
            questionId: q.id,
          });
        } else if (
          (ctx.position.get(e.questionId) ?? -1) > (ctx.position.get(q.id) ?? 0)
        ) {
          push({
            severity: "warning",
            code: "later_answer",
            message: `${label}: it's shown based on question ${number(ctx, e.questionId)}, which comes later, so that answer is always empty here.`,
            questionId: q.id,
          });
        }
      }
      // A required question that's only shown sometimes is fine: when
      // hidden it's skipped, never required (engine.ts), so no warning.
    }
    for (const check of q.validations ?? []) {
      const where = { label: `${label}'s check “${check.message}”`, questionId: q.id };
      if (check.when) checkCondition(ctx, check.when, where);
      checkCondition(ctx, check.check, where);
    }
    for (const option of (
      q.settings as { options?: { scores?: { variableId: string }[] }[] }
    ).options ?? []) {
      for (const score of option.scores ?? []) {
        const variable = ctx.variables.get(score.variableId);
        if (!variable || variable.type !== "number") {
          push({
            severity: "error",
            code: "missing_variable",
            message: `${label}: an option gives points to a score that doesn't exist.`,
            questionId: q.id,
          });
        }
      }
    }
  }

  // A minimum above the maximum makes the question unanswerable (QA
  // FC17-07). A draft keeps it; publishing refuses it.
  for (const q of ordered) {
    if (q.type !== "short_text" && q.type !== "long_text") continue;
    const { minLength, maxLength } = q.settings as {
      minLength?: number;
      maxLength?: number;
    };
    if (minLength !== undefined && maxLength !== undefined && minLength > maxLength) {
      push({
        severity: "error",
        code: "length_range",
        message: `Question ${number(ctx, q.id)}: the minimum length (${minLength}) is more than the maximum (${maxLength}), so no answer could fit.`,
        questionId: q.id,
      });
    }
  }

  // A rule that jumps back to this question or an earlier one could send
  // respondents round forever; the builder says forward only (QA FC15-43).
  // A draft keeps it; publishing refuses it.
  for (const rule of schema.rules ?? []) {
    if (rule.disabled || rule.on.event !== "question_answered") continue;
    const from = ctx.position.get(rule.on.questionId);
    for (const action of rule.then) {
      if (action.type !== "jump_to_question") continue;
      const to = ctx.position.get(action.questionId);
      if (from !== undefined && to !== undefined && to <= from) {
        push({
          severity: "error",
          code: "rule_jumps_back",
          message: `${rule.name?.trim() || "A rule"} on question ${number(ctx, rule.on.questionId)} jumps back to question ${number(ctx, action.questionId)}. Jumps go forward only: pick a later question or an ending.`,
          questionId: rule.on.questionId,
          ruleId: rule.id,
        });
      }
    }
  }

  // Placeholders that would show as blank (QA FC15-41).
  const where = (text: string | undefined, label: string, questionId?: string) => {
    for (const token of unknownRecallTokens(text, schema, questionId)) {
      push({
        severity: "warning",
        code: "unknown_recall",
        message: `${label}: ${token} doesn't match an earlier answer, a score or a URL field, so it shows as blank. Type @ in the text to pick one.`,
        questionId,
      });
    }
  };
  for (const q of ordered) {
    const label = `Question ${number(ctx, q.id)}`;
    where(q.label, label, q.id);
    where(q.description, label, q.id);
  }
  for (const ending of schema.endings) {
    const label = `The ending “${titleOf(ending.title, "Untitled")}”`;
    where(ending.title, label);
    where((ending as { description?: string }).description, label);
  }

  checkOutcomes(ctx);
  checkDependent(ctx);
  return ctx.issues;
}

/** Dependent dropdowns (P3 spec 57): each level's parent is the level
 * above, of the same list or Places, and comes earlier in the form; a
 * list's level is used by one question. */
function checkDependent(ctx: Ctx) {
  const used = new Map<string, string>();
  for (const q of ctx.ordered) {
    if (q.type !== "dropdown" || !q.settings.dependent) continue;
    const dep = q.settings.dependent;
    const label = `Question ${number(ctx, q.id)}`;
    const push = (code: string, message: string) =>
      ctx.issues.push({ severity: "error", code, message, questionId: q.id });
    if (dep.source === "list" && dep.listId) {
      const key = `${dep.listId}:${dep.level}`;
      const other = used.get(key);
      if (other) {
        push(
          "dependent_level_taken",
          `${label} uses the same list level as Question ${number(ctx, other)}. A list's level can be used by one question.`,
        );
      } else used.set(key, q.id);
    }
    if (dep.level === 1) continue;
    const parent = dep.parentQuestionId
      ? ctx.questions.get(dep.parentQuestionId)
      : undefined;
    const parentDep = parent?.type === "dropdown" ? parent.settings.dependent : undefined;
    if (!parent || !parentDep) {
      push(
        "dependent_parent_missing",
        `${label}'s choices depend on a question that isn't a dependent dropdown in this form.`,
      );
      continue;
    }
    if ((ctx.position.get(parent.id) ?? 0) >= (ctx.position.get(q.id) ?? 0)) {
      push(
        "dependent_parent_after",
        `${label} comes before the question its choices depend on. A level can't come before its parent.`,
      );
    }
    if (
      parentDep.source !== dep.source ||
      parentDep.listId !== dep.listId ||
      parentDep.level !== dep.level - 1
    ) {
      push(
        "dependent_parent_level",
        `${label} must depend on the level above it in the same ${dep.source === "places" ? "Places chain" : "list"}.`,
      );
    }
  }
}

/** Outcome quizzes (P3 spec 56): the outcomes, their endings, the
 * tie-break's question and the points. */
function checkOutcomes(ctx: Ctx) {
  const outcomes = outcomesOf(ctx.schema);
  if (!outcomes) return;
  const push = (
    severity: LogicIssue["severity"],
    code: string,
    message: string,
    questionId?: string,
  ) => ctx.issues.push({ severity, code, message, questionId });
  const active = activeOutcomes(outcomes);
  // {{outcome}} is the outcome's.
  const named = [
    ...(ctx.schema.variables ?? []).map((v) => v.name),
    ...(ctx.schema.hiddenFields ?? []).map((h) => h.name),
    ...(ctx.schema.calculations ?? []).map((c) => c.name),
  ];
  if (named.includes("outcome")) {
    push(
      "error",
      "reserved_name",
      "“outcome” is the quiz's outcome in recall. Rename the variable, calculation or URL field called “outcome”.",
    );
  }
  if (active.length < MIN_OUTCOMES) {
    push("error", "too_few_outcomes", "An outcome quiz needs at least 2 outcomes.");
  }
  if (outcomes.list.length > MAX_OUTCOMES) {
    push("error", "too_many_outcomes", "An outcome quiz can have up to 12 outcomes.");
  }
  for (const outcome of outcomes.list) {
    if (outcome.endingId && !ctx.endings.has(outcome.endingId)) {
      push(
        "error",
        "missing_ending",
        `Outcome “${outcome.label}”: its ending page was deleted. Pick another.`,
      );
    }
  }
  if (outcomes.minimum && !ctx.endings.has(outcomes.minimum.endingId)) {
    push(
      "error",
      "missing_ending",
      "No clear outcome: its fallback ending was deleted. Pick another.",
    );
  }
  if (outcomes.tie === "deciding" && outcomes.decidingQuestionId) {
    const q = ctx.questions.get(outcomes.decidingQuestionId);
    if (!q) {
      push(
        "error",
        "missing_question",
        "When outcomes tie: the deciding question was deleted.",
      );
    } else if (q.type !== "single_select") {
      push(
        "error",
        "deciding_not_single",
        "When outcomes tie: the deciding question must be a single-choice question.",
        q.id,
      );
    }
  }
  const withPoints = ctx.schema.questions.filter(givesPoints);
  if (withPoints.length > MAX_POINTS_QUESTIONS) {
    push(
      "error",
      "too_many_point_questions",
      `Up to ${MAX_POINTS_QUESTIONS} questions can give points.`,
    );
  }
  for (const q of withPoints) {
    const w = q.weight ?? 1;
    if (w !== 1 && w !== 2 && w !== 3) {
      push(
        "error",
        "outcome_weight",
        `Question ${number(ctx, q.id)}: its weight must be 1, 2 or 3 on an outcome quiz.`,
        q.id,
      );
    }
  }
  if (withPoints.length === 0) {
    push(
      "warning",
      "no_points",
      "No answer gives points yet, so every respondent ties. Add points in each question's Points grid.",
    );
  }
}
