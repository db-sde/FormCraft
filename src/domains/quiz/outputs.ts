import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { extraTimeText, type ExtraSource } from "./timer";
import { outcomeLabel } from "./outcomes";

/**
 * Quiz timer (P3 spec 49): what a timed response carries everywhere its
 * answers go (the responses table, CSV, webhooks and apps).
 */

/** The columns to read with a response (PostgREST embed). */
export const QUIZ_RESPONSE_COLUMNS =
  "time_taken_ms, timed_out, quiz_attempts(extra_factor, extra_source, timed_out_questions, quiz_extra_time_links(label))";

export type QuizResponseRow = {
  time_taken_ms?: number | null;
  timed_out?: boolean | null;
  quiz_attempts?: {
    extra_factor: number;
    extra_source: string | null;
    timed_out_questions: string[] | null;
    quiz_extra_time_links: { label: string } | null;
  } | null;
};

export type QuizOutput = {
  /** Capped at the time allowed. */
  timeTakenMs: number | null;
  /** Submitted because time ran out (by the browser or the server). */
  timedOut: boolean;
  /** Questions whose own time ran out, by id. */
  timedOutQuestions: string[];
  /** "Extra time: 2x (link for Farah Qureshi)". */
  extraTime: string | null;
  /** "2x (link for Farah Qureshi)", for a cell. */
  extraShort: string | null;
};

/** Null for a response that wasn't timed. */
export function quizOutput(row: QuizResponseRow): QuizOutput | null {
  const attempt = row.quiz_attempts;
  if (!attempt) return null;
  const extraTime = extraTimeText(
    Number(attempt.extra_factor),
    (attempt.extra_source as ExtraSource | null) ?? null,
    attempt.quiz_extra_time_links?.label ?? null,
  );
  return {
    timeTakenMs: row.time_taken_ms ?? null,
    timedOut: !!row.timed_out,
    timedOutQuestions: attempt.timed_out_questions ?? [],
    extraTime,
    extraShort: extraTime ? extraTime.replace(/^Extra time: /, "") : null,
  };
}

/** The same fields, by name, for exports and payloads. */
export function quizFields(output: QuizOutput) {
  return {
    time_taken_seconds:
      output.timeTakenMs === null ? null : Math.round(output.timeTakenMs / 1000),
    timed_out: output.timedOut,
    timed_out_questions: output.timedOutQuestions,
    extra_time: output.extraShort,
  };
}

/** "18:42", for a table cell. */
export function takenText(ms: number): string {
  const total = Math.round(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
    : `${minutes}:${seconds}`;
}

/**
 * Outcome quizzes (P3 spec 56): the outcome a response was scored with,
 * everywhere its answers go (responses table, CSV, Sheets, webhooks and
 * apps). Labels come from the given schema (the form's latest).
 */
export const OUTCOME_RESPONSE_COLUMNS = "outcome_key, outcome_points";

export type OutcomeRow = {
  outcome_key?: string | null;
  outcome_points?: unknown;
};

export type OutcomeOutput = {
  /** Null: no clear outcome. */
  key: string | null;
  label: string;
  /** By outcome key. */
  points: Record<string, number>;
};

/** Null for a response that wasn't scored for outcomes. */
export function outcomeOutput(
  row: OutcomeRow,
  schema: Pick<FormSchemaV1, "outcomes"> | null | undefined,
): OutcomeOutput | null {
  const raw = row.outcome_points;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const points = Object.fromEntries(
    Object.entries(raw as Record<string, unknown>).filter(
      (e): e is [string, number] => typeof e[1] === "number",
    ),
  );
  const key = row.outcome_key ?? null;
  return { key, label: outcomeLabel(schema ?? {}, key), points };
}

/** "Outcome", "Outcome key" and "Points: The Explorer" for each outcome. */
export function outcomeFields(
  output: OutcomeOutput,
  schema: Pick<FormSchemaV1, "outcomes"> | null | undefined,
): Record<string, string | number> {
  const fields: Record<string, string | number> = {
    Outcome: output.label,
    "Outcome key": output.key ?? "",
  };
  for (const [key, label] of outcomePointColumns(schema, [output])) {
    fields[`Points: ${label}`] = output.points[key] ?? "";
  }
  return fields;
}

/** The points columns: the schema's outcomes, then any key only old
 * responses have. */
export function outcomePointColumns(
  schema: Pick<FormSchemaV1, "outcomes"> | null | undefined,
  outputs: readonly OutcomeOutput[] = [],
): [key: string, label: string][] {
  const columns = new Map<string, string>(
    (schema?.outcomes?.list ?? []).map((o) => [o.key, o.label]),
  );
  for (const output of outputs) {
    for (const key of Object.keys(output.points))
      if (!columns.has(key)) columns.set(key, key);
  }
  return [...columns];
}

/** The webhook / API shape: `outcome: {key, label, points, tie}`. */
export function outcomePayload(output: OutcomeOutput): {
  key: string | null;
  label: string;
  points: Record<string, number>;
  tie: boolean;
} {
  const values = Object.values(output.points);
  const top = values.length ? Math.max(...values) : 0;
  return {
    key: output.key,
    label: output.label,
    points: output.points,
    tie: values.filter((v) => v === top).length > 1,
  };
}
