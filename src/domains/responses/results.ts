import type { Value } from "@/domains/forms/schema/logic-model";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { compileFormSchema, parseFormSchema } from "@/domains/forms/schema";
import { walkForm } from "@/domains/logic/walk";
import { hasRecall, renderRecall } from "@/domains/logic/recall";
import { formatCalculation, storedCalculations } from "@/domains/logic/calculations";
import { hasPipes, pipeSchema, shownLabels } from "@/domains/logic/pipes";

export type ResponseResults = {
  /** Final variable values, by variable name (scores, totals, segments…). */
  variables: Record<string, Value>;
  /** The URL values the response started with. */
  hidden: Record<string, string>;
  /** Kept calculations (store on), by name: the numbers… */
  calculations: Record<string, number>;
  /** …and as the form shows them (₹24,780). */
  calculationText: Record<string, string>;
};

export const NO_RESULTS: ResponseResults = {
  variables: {},
  hidden: {},
  calculations: {},
  calculationText: {},
};

type ResultsInput = {
  /** The response's own form version (parsed or raw). */
  schema: unknown;
  answers: Record<string, unknown>;
  hidden: unknown;
  completedAt: string | null;
  /** The response's random seed (question pools). */
  seed?: string | null;
  /** Outcome quizzes: the saved outcome, so "You're {{outcome}}" reads
   * as the respondent saw it (HF-117). */
  outcome?: { key: string | null; label: string; points: Record<string, number> } | null;
};

function hiddenOf(raw: unknown): Record<string, string> {
  return raw && typeof raw === "object" && !Array.isArray(raw)
    ? Object.fromEntries(
        Object.entries(raw as Record<string, unknown>).filter(
          (e): e is [string, string] => typeof e[1] === "string",
        ),
      )
    : {};
}

/** Replays the response through its form version: final variables and
 * calculations by id (empty when the form has neither). */
function replay(input: ResultsInput) {
  const hidden = hiddenOf(input.hidden);
  const schema: FormSchemaV1 = parseFormSchema(input.schema);
  if (!schema.variables?.length && !schema.calculations?.length) {
    return { schema, hidden, variables: {}, calculations: {} };
  }
  const walk = walkForm(compileFormSchema(schema), input.answers, {
    hidden,
    now: input.completedAt ? new Date(input.completedAt) : undefined,
    seed: input.seed ?? undefined,
  });
  return { schema, hidden, variables: walk.variables, calculations: walk.calculations };
}

/**
 * A completed response's computed results, re-derived from its own form
 * version and answers with the clock pinned to its submission time — so
 * the dashboard, CSV and webhooks always agree with what the respondent
 * was shown, and nothing derived is stored as truth.
 */
export function computeResponseResults(input: ResultsInput): ResponseResults {
  const { schema, hidden, variables, calculations } = replay(input);
  const kept = (schema.calculations ?? []).filter((c) => c.store);
  return {
    variables: Object.fromEntries(
      (schema.variables ?? []).map((v) => [v.name, variables[v.id] ?? null]),
    ),
    hidden,
    calculations: storedCalculations(schema, calculations),
    calculationText: Object.fromEntries(
      kept.map((c) => [c.name, formatCalculation(calculations[c.id] ?? 0, c.format)]),
    ),
  };
}

/** Text with recall (`{{score}}`, `{{answer:…}}`) filled in as this
 * respondent saw it — for an ending's title in the creator's views. */
export function renderForResponse(text: string, input: ResultsInput): string {
  if (!hasRecall(text)) return text;
  const { schema, hidden, variables } = replay(input);
  return renderRecall(text, {
    schema,
    answers: input.answers,
    variables,
    hidden,
    outcome: input.outcome ? { ...input.outcome, tie: false } : null,
  });
}

/**
 * The response's own form version with its choices, "Other" and button
 * labels as this respondent saw them (P1 spec 14): "New listings in
 * Baner". Versions never change once published, so this re-derives the
 * label shown exactly, and every view (table, CSV, PDF, emails, API,
 * webhooks) reads the same one. Choice ids are untouched.
 */
export function shownSchema(
  schema: FormSchemaV1,
  input: Omit<ResultsInput, "schema">,
): FormSchemaV1 {
  if (!schema.questions.some(hasPipes)) return schema;
  const { hidden, variables } = replay({ ...input, schema });
  return pipeSchema(schema, { schema, answers: input.answers, variables, hidden });
}

/** Each choice answer's labels as shown, by question id, for the API
 * and webhooks (P1 spec 14): `{ "q7": ["New listings in Baner"] }`. */
export function choiceLabelsAsShown(
  shown: FormSchemaV1,
  answers: Record<string, unknown>,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const q of shown.questions) {
    if (answers[q.id] === undefined) continue;
    const labels = shownLabels(q, answers[q.id]);
    if (labels.length > 0) out[q.id] = labels;
  }
  return out;
}

/** The labels as shown for a raw stored version and its answers. */
export function labelsForResponse(input: ResultsInput): Record<string, string[]> {
  const schema = parseFormSchema(input.schema);
  return choiceLabelsAsShown(shownSchema(schema, input), input.answers);
}
