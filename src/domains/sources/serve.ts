import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { FormSchemaV1, OptionV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { readSnapshot, type SourceOption } from "./choices";

type Client = SupabaseClient<Database>;

/**
 * Choices from a sheet (P2 spec 11) where the form is served and read:
 * respondents and the server's answer checks get the latest snapshot;
 * the responses pages also know every option the sheet ever gave, so an
 * answer keeps its label after the row leaves the sheet.
 */

const fromSheet = (q: QuestionV1) =>
  (q.type === "single_select" || q.type === "multi_select" || q.type === "dropdown") &&
  (q.settings as { fromSheet?: boolean }).fromSheet === true;

export function hasSheetChoices(schema: FormSchemaV1): boolean {
  return schema.questions.some(fromSheet);
}

/** The snapshot's options in place of the question's own, keeping what
 * the owner set per option (points, quiz answers, values, by id). */
export function applySnapshots(
  schema: FormSchemaV1,
  snapshots: ReadonlyMap<string, SourceOption[]>,
): FormSchemaV1 {
  let changed = false;
  const questions = schema.questions.map((q) => {
    const snapshot = snapshots.get(q.id);
    if (!fromSheet(q) || !snapshot?.length) return q;
    changed = true;
    const own = new Map(
      ((q.settings as { options: OptionV1[] }).options ?? []).map((o) => [o.id, o]),
    );
    const options = snapshot.map((o) => ({ ...own.get(o.id), id: o.id, label: o.label }));
    return { ...q, settings: { ...q.settings, options } } as QuestionV1;
  });
  return changed ? { ...schema, questions } : schema;
}

/** The form as respondents get it: the latest snapshot of each sheet. */
export async function withChoiceSnapshots(
  admin: Client,
  formId: string,
  schema: FormSchemaV1,
): Promise<FormSchemaV1> {
  if (!hasSheetChoices(schema)) return schema;
  const { data } = await admin
    .from("choice_sources")
    .select("question_id, snapshot")
    .eq("form_id", formId)
    .not("snapshot", "is", null);
  const map = new Map((data ?? []).map((r) => [r.question_id, readSnapshot(r.snapshot)]));
  return applySnapshots(schema, map);
}

/** For reading responses: the question's options plus every option its
 * sheet ever gave (after them), so old answers keep their labels. */
export async function withKnownOptions(
  admin: Client,
  formId: string,
  schema: FormSchemaV1,
): Promise<FormSchemaV1> {
  if (!hasSheetChoices(schema)) return schema;
  const ids = schema.questions.filter(fromSheet).map((q) => q.id);
  const { data } = await admin
    .from("choice_source_options")
    .select("question_id, option_id, label")
    .eq("form_id", formId)
    .in("question_id", ids)
    .limit(50_000);
  if (!data?.length) return schema;
  const byQuestion = new Map<string, { id: string; label: string }[]>();
  for (const r of data) {
    const list = byQuestion.get(r.question_id) ?? [];
    list.push({ id: r.option_id, label: r.label });
    byQuestion.set(r.question_id, list);
  }
  const questions = schema.questions.map((q) => {
    const known = byQuestion.get(q.id);
    if (!fromSheet(q) || !known) return q;
    const options = (q.settings as { options: OptionV1[] }).options ?? [];
    const have = new Set(options.map((o) => o.id));
    const extra = known.filter((o) => !have.has(o.id));
    if (!extra.length) return q;
    return {
      ...q,
      settings: { ...q.settings, options: [...options, ...extra] },
    } as QuestionV1;
  });
  return { ...schema, questions };
}
