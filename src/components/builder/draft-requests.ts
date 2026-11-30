import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { SaveDraftResult } from "@/app/(form)/forms/[id]/actions";

/** How long a save may take before the builder stops waiting for it and
 * tries again (QA FC17-B02). The first try may still land: the builder
 * recognises its own write when it does (see the "stale" handling). */
export const SAVE_TIMEOUT_MS = 20_000;

/** Saves the draft through /api/forms/[id]/draft. Never throws: a lost
 * connection, a timeout or a server error is "unknown" (retried). */
export async function saveDraftRequest(
  formId: string,
  draftVersionId: string,
  revision: number,
  schema: FormSchemaV1,
): Promise<SaveDraftResult> {
  const failed: SaveDraftResult = {
    ok: false,
    code: "unknown",
    message: "Failed to save. Please try again.",
  };
  try {
    const response = await fetch(`/api/forms/${formId}/draft`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ draftVersionId, revision, schema }),
      signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) return failed;
    return (await response.json()) as SaveDraftResult;
  } catch {
    return failed;
  }
}

/** A builder event for the creator's own analytics. Fire and forget. */
export function sendBuilderEvent(
  formId: string,
  eventType: "question_added" | "form_previewed",
  questionType?: string,
) {
  void fetch(`/api/forms/${formId}/builder-event`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ eventType, questionType: questionType?.slice(0, 40) }),
    keepalive: true,
  }).catch(() => undefined);
}
