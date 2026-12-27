import { readableTitle } from "@/domains/logic/recall-pattern";
import type { CalculationV1 } from "@/domains/forms/schema/logic-model";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { questionNumbers } from "@/domains/forms/question-numbers";
import { CALC_CHOICE_TYPES, CALC_NUMBER_TYPES, exprRefs } from "./calculations";

/**
 * The builder's side of calculations (Formflow features, stage 2): the
 * test answers a formula is tried with, where a calculation is used, and
 * adding or removing one without leaving anything pointing at nothing.
 */

type Option = { id: string; label?: string; value?: number };

function optionsOf(q: QuestionV1): Option[] {
  return ((q.settings as { options?: Option[] }).options ?? []).filter((o) => o?.id);
}

/**
 * The answer each question a formula can read is tried with, so the
 * builder can show "₹6,500 with test answers": each question's first
 * option (yes for yes/no), or 1 for numbers, kept within the question's
 * limits (Formflow spec, Builder UI). `edited` holds the ones the owner
 * changed with "Edit test answers" (NF26-07).
 */
export function testAnswers(
  schema: FormSchemaV1,
  edited: Record<string, unknown> = {},
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const q of schema.questions) {
    if (q.id in edited) {
      out[q.id] = edited[q.id];
      continue;
    }
    const settings = q.settings as Record<string, unknown>;
    if (q.type === "yes_no") out[q.id] = true;
    else if (CALC_CHOICE_TYPES.has(q.type)) {
      const first = optionsOf(q)[0];
      if (first) out[q.id] = q.type === "multi_select" ? [first.id] : first.id;
    } else if (CALC_NUMBER_TYPES.has(q.type)) {
      const min = typeof settings.min === "number" ? settings.min : -Infinity;
      const max =
        typeof settings.max === "number"
          ? settings.max
          : q.type === "rating" && typeof settings.scale === "number"
            ? settings.scale
            : Infinity;
      out[q.id] = Math.min(max, Math.max(min, 1));
    }
  }
  return out;
}

/** The options a test answer can pick from, for "Edit test answers". */
export function testAnswerOptions(q: QuestionV1): { id: string; label: string }[] {
  return optionsOf(q).map((o) => ({ id: o.id, label: o.label || "Untitled" }));
}

/** How a test answer reads: "Advanced", "3", "Yes". */
export function describeTestAnswer(q: QuestionV1, value: unknown): string {
  if (q.type === "yes_no") return value ? "Yes" : "No";
  if (CALC_CHOICE_TYPES.has(q.type)) {
    const ids = Array.isArray(value) ? value : [value];
    return ids
      .map((id) => optionsOf(q).find((o) => o.id === id)?.label ?? "")
      .filter(Boolean)
      .join(", ");
  }
  return String(value ?? "");
}

export type CalculationUse =
  | { kind: "calculation"; id: string; name: string }
  | { kind: "summary"; questionId: string; label: string; number?: number }
  | {
      kind: "text";
      questionId?: string;
      endingId?: string;
      label: string;
      number?: number;
    }
  | { kind: "logic" };

const usesRecall = (text: string | undefined, name: string) =>
  !!text && (text.includes(`{{${name}}}`) || text.includes(`{{calc:${name}}}`));

/** Where a calculation is used: other formulas, summary screens, text
 * and logic. (The payment amount is a form setting, shown on its page.) */
export function calculationUses(schema: FormSchemaV1, calcId: string): CalculationUse[] {
  const calc = schema.calculations?.find((c) => c.id === calcId);
  if (!calc) return [];
  const numbers = questionNumbers(
    [...schema.questions].sort((a, b) => a.order - b.order),
  );
  const uses: CalculationUse[] = [];
  for (const other of schema.calculations ?? []) {
    if (other.id !== calcId && exprRefs(other.expr).calcs.includes(calcId)) {
      uses.push({ kind: "calculation", id: other.id, name: other.name });
    }
  }
  for (const q of schema.questions) {
    const summary =
      q.type === "statement"
        ? (
            q.settings as {
              summary?: { lines: { calcId: string }[]; total?: { calcId: string } };
            }
          ).summary
        : undefined;
    const lines = summary
      ? [...summary.lines, ...(summary.total ? [summary.total] : [])]
      : [];
    if (lines.some((l) => l.calcId === calcId)) {
      uses.push({
        kind: "summary",
        questionId: q.id,
        label: readableTitle(q.label, schema.questions),
        number: numbers.get(q.id),
      });
    }
    if (usesRecall(q.label, calc.name) || usesRecall(q.description, calc.name)) {
      uses.push({
        kind: "text",
        questionId: q.id,
        label: readableTitle(q.label, schema.questions),
        number: numbers.get(q.id),
      });
    }
  }
  for (const e of schema.endings) {
    if (usesRecall(e.title, calc.name) || usesRecall(e.description, calc.name)) {
      uses.push({
        kind: "text",
        endingId: e.id,
        label: readableTitle(e.title, schema.questions, "Ending"),
      });
    }
  }
  const logicText = JSON.stringify({
    rules: schema.rules ?? [],
    logic: schema.logic,
    shown: schema.questions.map((q) => [q.visibleIf, q.validations]),
  });
  if (logicText.includes(`"calcId":"${calcId}"`)) uses.push({ kind: "logic" });
  return uses;
}

/** The next free name: calculation, calculation_2… */
export function freeCalculationName(schema: FormSchemaV1, base = "calculation"): string {
  const taken = new Set([
    ...(schema.calculations ?? []).map((c) => c.name),
    ...(schema.variables ?? []).map((v) => v.name),
    ...(schema.hiddenFields ?? []).map((h) => h.name),
  ]);
  if (!taken.has(base)) return base;
  for (let i = 2; ; i += 1) if (!taken.has(`${base}_${i}`)) return `${base}_${i}`;
}

/** Why a name can't be used, or null. */
export function calculationNameProblem(
  schema: FormSchemaV1,
  calcId: string,
  name: string,
): string | null {
  if (!/^[a-z][a-z0-9_]{0,31}$/.test(name)) {
    return "Use lowercase letters, numbers and _, starting with a letter (up to 32).";
  }
  if ((schema.calculations ?? []).some((c) => c.id !== calcId && c.name === name)) {
    return "Another calculation has this name.";
  }
  if ((schema.variables ?? []).some((v) => v.name === name)) {
    return "A variable has this name.";
  }
  if ((schema.hiddenFields ?? []).some((h) => h.name === name)) {
    return "A URL field has this name.";
  }
  if (/^q\d+$/.test(name)) return "Names like q3 mean a question.";
  return null;
}

/** The form without this calculation, or its lines on summary screens. */
export function withoutCalculation(schema: FormSchemaV1, calcId: string): FormSchemaV1 {
  return {
    ...schema,
    calculations: (schema.calculations ?? []).filter((c) => c.id !== calcId),
    questions: schema.questions.map((q) => {
      if (q.type !== "statement" || !q.settings.summary) return q;
      const { lines, total } = q.settings.summary;
      const kept = {
        lines: lines.filter((l) => l.calcId !== calcId),
        ...(total && total.calcId !== calcId ? { total } : {}),
      };
      return { ...q, settings: { ...q.settings, summary: kept } };
    }),
  };
}

export function newCalculation(schema: FormSchemaV1, id: string): CalculationV1 {
  return {
    id,
    name: freeCalculationName(schema),
    format: { kind: "number", decimals: 0 },
    store: true,
  };
}
