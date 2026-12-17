import {
  EXPRESSION_FUNCTIONS,
  type Expr,
  type ExpressionFunction,
} from "@/domains/forms/schema/logic-model";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";

/**
 * Formulas as creators type them — `q2 * price + 10`,
 * `ROUND(score / max_score * 100)`, `"Hi " + q1.name` — parsed into the
 * engine's expression AST (never evaluated as code). Questions are
 * written `q<number>` as numbered in the builder and stored by id, so a
 * formula survives reordering; variables and URL fields by name.
 */

type Token = (
  | { t: "num"; v: number }
  | { t: "str"; v: string }
  | { t: "id"; v: string }
  | { t: "op"; v: string }
  /** A reference by id, `{q:q_7aa}` or `{calc:calc_8f2k}`: how the
   * builder's chip for a deleted question or calculation is written,
   * so editing the rest of the formula keeps it (as 0) until it's
   * replaced. */
  | { t: "ref"; kind: "q" | "calc"; v: string }
) &
  /** Where it is in the text, so the builder can underline it. */
  Span;

/** Characters [start, end) of the formula text. */
export type Span = { start: number; end: number };

export type FormulaResult =
  | { ok: true; expr: Expr }
  /** `at`: the part of the text the problem is about (QA NF26-19). */
  | { ok: false; message: string; at?: Span };

type TokenizeError = { message: string; at: Span };

function tokenize(input: string): Token[] | TokenizeError {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const c = input[i];
    if (/\s/.test(c)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      const m = /^\d*\.?\d+(?:[eE][-+]?\d+)?/.exec(input.slice(i));
      if (!m) return { message: `“${c}” isn't a number.`, at: { start: i, end: i + 1 } };
      const v = Number(m[0]);
      if (!Number.isFinite(v) || m[0].replace(/\D/g, "").length > 15)
        return {
          message: "That number is too long. Use up to 15 digits.",
          at: { start: i, end: i + m[0].length },
        };
      tokens.push({ t: "num", v, start: i, end: i + m[0].length });
      i += m[0].length;
      continue;
    }
    if (c === "{") {
      const m = /^\{(q|calc):([A-Za-z0-9_-]{1,64})\}/.exec(input.slice(i, i + 72));
      if (!m)
        return {
          message: "“{” can't be used in a formula.",
          at: { start: i, end: i + 1 },
        };
      tokens.push({
        t: "ref",
        kind: m[1] as "q" | "calc",
        v: m[2],
        start: i,
        end: i + m[0].length,
      });
      i += m[0].length;
      continue;
    }
    if (c === '"' || c === "'") {
      const end = input.indexOf(c, i + 1);
      if (end < 0)
        return {
          message: "A piece of text is missing its closing quote.",
          at: { start: i, end: i + 1 },
        };
      tokens.push({ t: "str", v: input.slice(i + 1, end), start: i, end: end + 1 });
      i = end + 1;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_]+)?/.exec(input.slice(i))!;
      tokens.push({ t: "id", v: m[0], start: i, end: i + m[0].length });
      i += m[0].length;
      continue;
    }
    // Comparisons (inside IF): <=, >=, !=, <>, ==, =, <, >.
    const two = input.slice(i, i + 2);
    if (two === "<=" || two === ">=" || two === "!=" || two === "<>" || two === "==") {
      tokens.push({
        t: "op",
        v: two === "<>" ? "!=" : two === "==" ? "=" : two,
        start: i,
        end: i + 2,
      });
      i += 2;
      continue;
    }
    // The builder's keys show ×, ÷ and −; they mean *, / and -.
    const symbol = c === "×" ? "*" : c === "÷" ? "/" : c === "−" ? "-" : c;
    if ("+-*/%(),=<>".includes(symbol)) {
      tokens.push({ t: "op", v: symbol, start: i, end: i + 1 });
      i += 1;
      continue;
    }
    return {
      message: `“${c}” can't be used in a formula.`,
      at: { start: i, end: i + 1 },
    };
  }
  return tokens;
}

export function parseFormula(input: string, schema: FormSchemaV1): FormulaResult {
  const tokenized = tokenize(input);
  if (!Array.isArray(tokenized)) return { ok: false, ...tokenized };
  if (tokenized.length === 0) return { ok: false, message: "Enter a formula." };
  const tokens: Token[] = tokenized;

  const ordered = [...schema.questions]
    .sort((a, b) => a.order - b.order)
    .filter((q) => q.type !== "welcome_screen" && q.type !== "page_break");
  const variables = new Map((schema.variables ?? []).map((v) => [v.name, v]));
  const calculations = new Map((schema.calculations ?? []).map((c) => [c.name, c]));
  const hidden = new Set((schema.hiddenFields ?? []).map((h) => h.name));
  const COMPARISONS = ["=", "!=", "<", "<=", ">", ">="];

  let pos = 0;
  const peek = () => tokens[pos];
  const isOp = (v: string) => peek()?.t === "op" && peek()?.v === v;

  class Problem extends Error {
    constructor(
      message: string,
      readonly at?: Span,
    ) {
      super(message);
    }
  }
  const span = (token: Token | undefined): Span | undefined =>
    token && { start: token.start, end: token.end };
  /** The problem, and the token it's about (by default the last one
   * read, so "subtotal *" points at the "*"). */
  function fail(message: string, token: Token | undefined = tokens[pos - 1]): never {
    throw new Problem(message, span(token));
  }

  /** A sum, optionally compared with another (true or false). */
  function comparison(): Expr {
    const left = expression();
    const token = peek();
    if (token?.t === "op" && COMPARISONS.includes(token.v)) {
      pos += 1;
      const right = expression();
      return {
        type: "binary",
        op: token.v as "=" | "!=" | "<" | "<=" | ">" | ">=",
        left,
        right,
      };
    }
    return left;
  }

  function expression(): Expr {
    let left = term();
    while (isOp("+") || isOp("-")) {
      const op = (tokens[pos++] as { v: "+" | "-" }).v;
      left = { type: "binary", op, left, right: term() };
    }
    return left;
  }

  function term(): Expr {
    let left = factor();
    while (isOp("*") || isOp("/") || isOp("%")) {
      const op = (tokens[pos++] as { v: "*" | "/" | "%" }).v;
      left = { type: "binary", op, left, right: factor() };
    }
    return left;
  }

  function factor(): Expr {
    const token = tokens[pos++];
    if (!token) fail("The formula ends too early.", tokens[tokens.length - 1]);
    if (token.t === "num") return { type: "literal", value: token.v };
    if (token.t === "str") return { type: "literal", value: token.v };
    if (token.t === "op" && token.v === "-") {
      return {
        type: "binary",
        op: "-",
        left: { type: "literal", value: 0 },
        right: factor(),
      };
    }
    if (token.t === "op" && token.v === "(") {
      const inner = comparison();
      if (!isOp(")")) fail("A bracket is missing its closing “)”.", token);
      pos += 1;
      return inner;
    }
    if (token.t === "id") return identifier(token.v);
    if (token.t === "ref") {
      if (token.kind === "q") return { type: "answer", questionId: token.v };
      const byName = calculations.get(token.v);
      return { type: "calc", calcId: byName?.id ?? token.v };
    }
    fail(`“${token.v}” is in the wrong place.`, token);
  }

  function identifier(name: string): Expr {
    const upper = name.toUpperCase();
    const named = tokens[pos - 1];
    if (isOp("(")) {
      if (!(EXPRESSION_FUNCTIONS as readonly string[]).includes(upper)) {
        fail(`${name} isn't a function you can use.`, named);
      }
      pos += 1;
      const args: Expr[] = [];
      if (!isOp(")")) {
        args.push(comparison());
        while (isOp(",")) {
          pos += 1;
          args.push(comparison());
        }
      }
      if (!isOp(")")) fail(`${upper}( is missing its closing “)”.`, named);
      pos += 1;
      return { type: "call", fn: upper as ExpressionFunction, args };
    }
    if (name === "true" || name === "false")
      return { type: "literal", value: name === "true" };
    const question = /^q(\d+)(?:\.([a-z]+))?$/i.exec(name);
    if (question) {
      const q = ordered[Number(question[1]) - 1];
      if (!q) fail(`There's no question ${question[1]}.`, named);
      return { type: "answer", questionId: q.id, field: question[2]?.toLowerCase() };
    }
    const variable = variables.get(name);
    if (variable) return { type: "variable", variableId: variable.id };
    const calculation = calculations.get(name);
    if (calculation) return { type: "calc", calcId: calculation.id };
    if (hidden.has(name)) return { type: "hidden", name };
    fail(`“${name}” isn't a question, calculation, variable or URL field.`, named);
  }

  try {
    const expr = comparison();
    if (pos < tokens.length) {
      const extra = tokens[pos];
      return {
        ok: false,
        message: `“${extra.t === "ref" ? "" : extra.v}” is in the wrong place.`,
        at: span(extra),
      };
    }
    return { ok: true, expr };
  } catch (error) {
    return {
      ok: false,
      message: (error as Error).message,
      ...(error instanceof Problem && error.at ? { at: error.at } : {}),
    };
  }
}

const PRECEDENCE: Record<string, number> = {
  "=": 0,
  "!=": 0,
  "<": 0,
  "<=": 0,
  ">": 0,
  ">=": 0,
  "+": 1,
  "-": 1,
  "*": 2,
  "/": 2,
  "%": 2,
};

/** The formula text for an expression (inverse of parseFormula). A
 * deleted question shows as q?. */
export function printFormula(expr: Expr, schema: FormSchemaV1, parent = 0): string {
  return print(expr, schema, parent, false);
}

/** As printFormula, for the builder's formula box: a deleted question
 * or calculation is written by id ({q:…}, {calc:…}), which parses back
 * to the same reference, and the box shows it as a red chip. */
export function printFormulaForEditor(expr: Expr, schema: FormSchemaV1): string {
  return print(expr, schema, 0, true);
}

function print(expr: Expr, schema: FormSchemaV1, parent: number, byId: boolean): string {
  const printFormula = (e: Expr, s: FormSchemaV1, p = 0) => print(e, s, p, byId);
  switch (expr.type) {
    case "literal":
      if (typeof expr.value === "string") return JSON.stringify(expr.value);
      if (Array.isArray(expr.value))
        return expr.value.map((v) => JSON.stringify(v)).join(", ");
      return String(expr.value);
    case "answer": {
      const ordered = [...schema.questions]
        .sort((a, b) => a.order - b.order)
        .filter((q) => q.type !== "welcome_screen" && q.type !== "page_break");
      const n = ordered.findIndex((q) => q.id === expr.questionId) + 1;
      const base = n > 0 ? `q${n}` : byId ? `{q:${expr.questionId}}` : "q?";
      return expr.field ? `${base}.${expr.field}` : base;
    }
    case "variable":
      return (
        (schema.variables ?? []).find((v) => v.id === expr.variableId)?.name ?? "unknown"
      );
    case "hidden":
      return expr.name;
    case "outcome":
      return "outcome";
    case "calc":
      return (
        (schema.calculations ?? []).find((c) => c.id === expr.calcId)?.name ??
        (byId ? `{calc:${expr.calcId}}` : "missing_calculation")
      );
    case "call":
      return `${expr.fn}(${expr.args.map((a) => printFormula(a, schema)).join(", ")})`;
    case "binary": {
      // Unary minus round-trips as written.
      if (expr.op === "-" && expr.left.type === "literal" && expr.left.value === 0) {
        return `-${printFormula(expr.right, schema, 3)}`;
      }
      const p = PRECEDENCE[expr.op];
      const text = `${printFormula(expr.left, schema, p)} ${expr.op} ${printFormula(
        expr.right,
        schema,
        p + 1,
      )}`;
      return p < parent ? `(${text})` : text;
    }
  }
}
