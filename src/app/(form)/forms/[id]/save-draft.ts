import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import {
  saveDraftSchema,
  StaleDraftError,
  FormSchemaError,
  schemaErrorMessage,
} from "@/domains/forms";
import type { FormSchemaV1 } from "@/domains/forms";
import { parseFormSchema } from "@/domains/forms/schema";
import {
  draftPlanWarning,
  withoutUnavailableChecks,
} from "@/domains/billing/schema-features";
import { getWorkspacePlan } from "@/domains/billing";

export type SaveDraftResult =
  /** `planWarning`: paid features in the draft its plan lacks (saved
   * anyway; publishing is what refuses them). */
  | { ok: true; revision: number; planWarning?: string | null }
  /** `current`, on a stale save: what's stored now, so the builder can
   * tell its own earlier save (whose reply it never got) from an edit
   * made somewhere else (QA FC17-B01). */
  | {
      ok: false;
      code: "stale";
      message: string;
      current?: { revision: number; schema: unknown };
    }
  | { ok: false; code: "invalid" | "unknown"; message: string };

/**
 * Saves the builder's draft if it's still at the revision the builder
 * last saw (an optimistic lock: see saveDraftSchema). Row-level security
 * decides who may write it (editors and up).
 */
export async function saveDraft(
  supabase: SupabaseClient<Database>,
  workspaceId: string,
  draftVersionId: string,
  expectedRevision: number,
  schema: FormSchemaV1,
): Promise<SaveDraftResult> {
  try {
    // Lead checks the plan doesn't include are left out of what's saved
    // (bug list HF-12): the server ignores them below Pro anyway.
    const entitlements = await getWorkspacePlan(supabase, workspaceId).then(
      (p) => p.entitlements,
      () => null,
    );
    const { revision } = await saveDraftSchema(
      supabase,
      draftVersionId,
      expectedRevision,
      entitlements ? withoutUnavailableChecks(schema, entitlements) : schema,
    );
    // The plan check runs on save too, as a warning (QA run 15).
    let planWarning: string | null = null;
    try {
      if (entitlements)
        planWarning = draftPlanWarning(parseFormSchema(schema), entitlements);
    } catch {
      // The save landed; the warning is a courtesy.
    }
    return { ok: true, revision, planWarning };
  } catch (error) {
    if (error instanceof StaleDraftError) {
      const { data } = await supabase
        .from("form_versions")
        .select("revision, schema")
        .eq("id", draftVersionId)
        .eq("status", "draft")
        .maybeSingle();
      return {
        ok: false,
        code: "stale",
        message: error.message,
        current: data ? { revision: data.revision, schema: data.schema } : undefined,
      };
    }
    if (error instanceof FormSchemaError) {
      return { ok: false, code: "invalid", message: schemaErrorMessage(error) };
    }
    return { ok: false, code: "unknown", message: "Failed to save. Please try again." };
  }
}
