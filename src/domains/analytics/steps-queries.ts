import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";
import { questionNumbers } from "@/domains/forms/question-numbers";
import { readableRecall } from "@/domains/logic/recall-pattern";
import {
  STEP_DEVICES,
  buildStepReport,
  type StepDevice,
  type StepQuestionInfo,
  type StepReport,
} from "./steps";
import { hiddenQuestionIds } from "@/domains/forms/hidden-ids";

type Client = SupabaseClient<Database>;

const isDevice = (d: string): d is StepDevice =>
  (STEP_DEVICES as readonly string[]).includes(d);

/** A published version of the form, for the version filter. */
export type StepVersion = {
  id: string;
  versionNumber: number;
  publishedAt: string | null;
  live: boolean;
  schema: FormSchemaV1;
};

/**
 * The form's published versions, newest first: the live one, then the
 * ones it replaced. Row-level security scopes them to the caller.
 */
export async function listStepVersions(
  supabase: Client,
  formId: string,
  limit = 12,
): Promise<StepVersion[]> {
  const { data, error } = await supabase
    .from("form_versions")
    .select("id, version_number, published_at, status, schema")
    .eq("form_id", formId)
    .in("status", ["published", "archived"])
    .not("published_at", "is", null)
    .order("published_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((v) => ({
    id: v.id,
    versionNumber: v.version_number,
    publishedAt: v.published_at,
    live: v.status === "published",
    schema: v.schema as unknown as FormSchemaV1,
  }));
}

/**
 * The questions the report lists for a version: the answerable ones, in
 * form order, with the numbers people see in the builder. `describe`
 * turns a "shown only when" condition into words.
 */
export function stepQuestions(
  schema: FormSchemaV1,
  describe?: (question: FormSchemaV1["questions"][number]) => string | undefined,
): StepQuestionInfo[] {
  const ordered = [...schema.questions].sort((a, b) => a.order - b.order);
  const numbers = questionNumbers(ordered);
  const hidden = hiddenQuestionIds(schema);
  return (
    ordered
      // Hidden on the live form (P1 spec 10): nobody sees it, so it has
      // no drop-off.
      .filter((q) => !NON_ANSWERABLE_TYPES.has(q.type) && !hidden.has(q.id))
      .map((q) => {
        const note = describe?.(q);
        return {
          id: q.id,
          number: numbers.get(q.id) ?? 0,
          // Recall as words, never a raw token (round-two retest N-1).
          label: readableRecall(q.label.trim(), ordered) || "Untitled question",
          type: q.type,
          required: q.required,
          ...(note ? { branchNote: note } : {}),
        };
      })
  );
}

/** The report for a version and date range (UTC days, inclusive). */
export async function getStepReport(
  supabase: Client,
  params: {
    formId: string;
    /** One version, or several added up ("All versions", round-two
     * retest HF-41): a question's rows from each version are summed. */
    versionId: string | string[];
    from: string;
    to: string;
    device: StepDevice | null;
    questions: StepQuestionInfo[];
  },
): Promise<StepReport> {
  const ids = Array.isArray(params.versionId) ? params.versionId : [params.versionId];
  const results = await Promise.all(
    ids.map((id) => {
      const args = {
        p_form_id: params.formId,
        p_version_id: id,
        p_from: params.from,
        p_to: params.to,
      };
      return Promise.all([
        supabase.rpc("step_question_totals", args),
        supabase.rpc("step_form_totals", args),
      ]);
    }),
  );
  for (const [q, f] of results) {
    if (q.error) throw q.error;
    if (f.error) throw f.error;
  }
  const questionRows = { data: results.flatMap(([q]) => q.data ?? []) };
  const formRows = { data: results.flatMap(([, f]) => f.data ?? []) };
  return buildStepReport({
    questions: params.questions,
    device: params.device,
    questionRows: (questionRows.data ?? [])
      .filter((r) => isDevice(r.device))
      .map((r) => ({
        questionId: r.question_id,
        device: r.device as StepDevice,
        saw: r.saw,
        answered: r.answered,
        skipped: r.skipped,
        leftHere: r.left_here,
        timeBuckets: r.time_buckets ?? [],
      })),
    formRows: (formRows.data ?? [])
      .filter((r) => isDevice(r.device))
      .map((r) => ({
        device: r.device as StepDevice,
        views: r.views,
        starts: r.starts,
        completions: r.completions,
        finishBuckets: r.finish_buckets ?? [],
      })),
  });
}

/** Drop-off at one question per day, for the detail panel's line. */
export async function getStepDays(
  supabase: Client,
  params: {
    formId: string;
    /** One version, or several added up by day. */
    versionId: string | string[];
    questionId: string;
    from: string;
    to: string;
    device: StepDevice | null;
  },
): Promise<{ day: string; saw: number; leftHere: number }[]> {
  const ids = Array.isArray(params.versionId) ? params.versionId : [params.versionId];
  const results = await Promise.all(
    ids.map((id) =>
      supabase.rpc("step_question_days", {
        p_form_id: params.formId,
        p_version_id: id,
        p_question_id: params.questionId,
        p_from: params.from,
        p_to: params.to,
        p_devices: params.device ? [params.device] : [...STEP_DEVICES],
      }),
    ),
  );
  const byDay = new Map<string, { day: string; saw: number; leftHere: number }>();
  for (const { data, error } of results) {
    if (error) throw error;
    for (const r of data ?? []) {
      const row = byDay.get(r.day) ?? { day: r.day, saw: 0, leftHere: 0 };
      row.saw += r.saw;
      row.leftHere += r.left_here;
      byDay.set(r.day, row);
    }
  }
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
}
