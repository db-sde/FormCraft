import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { compileFormSchema, parseFormSchema } from "@/domains/forms/schema";
import { walkForm } from "@/domains/logic/walk";
import { storedHidden } from "@/domains/responses/queries";
import { outcomesOf, scoringFingerprint } from "./outcomes";

export { summarizeOutcomeCounts, type OutcomeChart } from "./outcomes";

type Client = SupabaseClient<Database>;

/**
 * Outcome quizzes (P3 spec 56) across responses: how many got each
 * outcome, whether some were scored with older points, and
 * "Recalculate outcomes".
 */

export type ScoringStatus = {
  /** Responses scored with points other than the live form's. */
  staleCount: number;
  /** When the live scoring was published. */
  changedAt: string | null;
};

/** Whether points changed since some responses were scored. Read as the
 * caller (RLS). Null when the live form isn't an outcome quiz. */
export async function outcomeScoringStatus(
  supabase: Client,
  formId: string,
): Promise<ScoringStatus | null> {
  const { data: versions, error } = await supabase
    .from("form_versions")
    .select("schema, status, published_at")
    .eq("form_id", formId)
    .not("published_at", "is", null)
    .order("published_at", { ascending: false })
    .limit(30);
  if (error) throw error;
  const live = versions?.find((v) => v.status === "published");
  if (!live) return null;
  const liveSchema = parseFormSchema(live.schema);
  if (!outcomesOf(liveSchema)) return null;
  const fingerprint = scoringFingerprint(liveSchema);

  const { count, error: countError } = await supabase
    .from("responses")
    .select("id", { count: "exact", head: true })
    .eq("form_id", formId)
    .eq("status", "completed")
    .not("outcome_points", "is", null)
    .or(`outcome_scored_with.is.null,outcome_scored_with.neq.${fingerprint}`);
  if (countError) throw countError;

  // The oldest of the latest run of versions that score the same way.
  let changedAt: string | null = null;
  for (const version of versions ?? []) {
    let same = false;
    try {
      same = scoringFingerprint(parseFormSchema(version.schema)) === fingerprint;
    } catch {
      same = false;
    }
    if (!same) break;
    changedAt = version.published_at;
  }
  return { staleCount: count ?? 0, changedAt };
}

/** One recalculation an hour per form. */
export const RECALCULATE_EVERY_MS = 3_600_000;
export const RECALCULATE_BATCH = 500;

/**
 * Rescoring saved responses with the live form's points, in batches of
 * 500 (one statement each). Only the outcome changes: the ending they
 * saw and their answers stay, and nothing is sent to integrations again.
 */
export async function recalculateOutcomes(
  admin: Client,
  formId: string,
): Promise<{ updated: number }> {
  const { data: live, error } = await admin
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .eq("status", "published")
    .maybeSingle();
  if (error) throw error;
  if (!live) return { updated: 0 };
  const schema = parseFormSchema(live.schema);
  if (!outcomesOf(schema)) return { updated: 0 };
  const compiled = compileFormSchema(schema);
  const fingerprint = scoringFingerprint(schema);

  let updated = 0;
  // Each pass takes the next stale batch; a rescored response isn't stale.
  for (let pass = 0; pass < 1000; pass += 1) {
    const { data: rows, error: rowsError } = await admin
      .from("responses")
      .select("id, hidden_fields, random_seed, completed_at")
      .eq("form_id", formId)
      .eq("status", "completed")
      .not("outcome_points", "is", null)
      .or(`outcome_scored_with.is.null,outcome_scored_with.neq.${fingerprint}`)
      .order("id")
      .limit(RECALCULATE_BATCH);
    if (rowsError) throw rowsError;
    if (!rows?.length) break;

    const answersByResponse = new Map<string, Record<string, unknown>>(
      rows.map((r) => [r.id, {}]),
    );
    for (let from = 0; ; from += 1000) {
      const { data: answers, error: answersError } = await admin
        .from("answers")
        .select("response_id, question_id, value")
        .in(
          "response_id",
          rows.map((r) => r.id),
        )
        .order("response_id")
        .order("question_id")
        .range(from, from + 999);
      if (answersError) throw answersError;
      for (const a of answers ?? []) {
        const map = answersByResponse.get(a.response_id);
        if (map) map[a.question_id] = a.value;
      }
      if ((answers?.length ?? 0) < 1000) break;
    }

    const batch = rows.map((row) => {
      const walk = walkForm(compiled, answersByResponse.get(row.id) ?? {}, {
        hidden: storedHidden(row.hidden_fields),
        now: row.completed_at ? new Date(row.completed_at) : undefined,
        seed: row.random_seed ?? undefined,
      });
      return {
        id: row.id,
        key: walk.outcome?.key ?? null,
        points: walk.outcome?.points ?? {},
        scored_with: fingerprint,
      };
    });
    const { data: count, error: updateError } = await admin.rpc("recalculate_outcomes", {
      p_form_id: formId,
      p_rows: batch as unknown as Json,
    });
    if (updateError) throw updateError;
    updated += count ?? 0;
    if (rows.length < RECALCULATE_BATCH) break;
  }
  return { updated };
}

/**
 * Outcome keys that responses have (P3 spec 56): fixed, and their
 * outcomes can't be deleted, only hidden. Checks each key any version
 * of the form has used, through the (form_id, outcome_key) index. Read
 * as the caller.
 */
export async function usedOutcomeKeys(
  supabase: Client,
  formId: string,
): Promise<string[]> {
  const { data: versions, error } = await supabase
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .order("version_number", { ascending: false })
    .limit(50);
  if (error) throw error;
  const keys = new Set<string>();
  for (const v of versions ?? []) {
    const list = (v.schema as { outcomes?: { list?: { key?: unknown }[] } } | null)
      ?.outcomes?.list;
    for (const o of Array.isArray(list) ? list : [])
      if (typeof o?.key === "string") keys.add(o.key);
  }
  if (keys.size === 0) return [];
  const found = await Promise.all(
    [...keys].slice(0, 60).map(async (key) => {
      const { data } = await supabase
        .from("responses")
        .select("id")
        .eq("form_id", formId)
        .eq("outcome_key", key)
        .limit(1);
      return data?.length ? key : null;
    }),
  );
  return found.filter((k): k is string => k !== null);
}

/** Outcomes with responses must stay in the form, with the same key
 * (hidden is fine). The message to publish with, or null. */
export function missingUsedOutcome(
  schema: Pick<FormSchemaV1, "outcomes">,
  used: readonly string[],
): string | null {
  const keys = new Set((schema.outcomes?.list ?? []).map((o) => o.key));
  const missing = used.find((k) => !keys.has(k));
  return missing
    ? `Responses have the outcome “${missing}”, so it can't be deleted or have its key changed. Hide it instead.`
    : null;
}
