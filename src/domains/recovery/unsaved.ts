import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { neverSaved } from "./model";

/** Recovery emails (P3 spec 62): kept apart from ./server (server-only)
 * because saving answers, which many modules import, uses it. */

/** Question ids whose answers aren't kept in unfinished responses while
 * recovery is on (null: recovery is off, nothing extra is left out). */
export async function unsavedQuestionIds(
  admin: SupabaseClient<Database>,
  formId: string,
  schema: FormSchemaV1,
): Promise<Set<string> | null> {
  const { data } = await admin
    .from("recovery_settings")
    .select("enabled, excluded_question_ids")
    .eq("form_id", formId)
    .maybeSingle();
  if (!data?.enabled) return null;
  return new Set([
    ...schema.questions.filter(neverSaved).map((q) => q.id),
    ...data.excluded_question_ids,
  ]);
}
