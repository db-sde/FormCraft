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

/** The stored draft, or null when it can't be read. */
export async function readDraftRequest(
  formId: string,
  draftVersionId: string,
): Promise<{ revision: number; schema: unknown } | null> {
  try {
    const response = await fetch(
      `/api/forms/${formId}/draft?v=${encodeURIComponent(draftVersionId)}`,
      { cache: "no-store", signal: AbortSignal.timeout(SAVE_TIMEOUT_MS) },
    );
    if (!response.ok) return null;
    return (await response.json()) as { revision: number; schema: unknown };
  } catch {
    return null;
  }
}

/** Edits a stale tab couldn't save, kept in this browser so they can be
 * offered back after the reload instead of being lost (QA FC17-B01). */
const STASH_PREFIX = "fc-unsaved-draft:";
const STASH_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function stashUnsaved(formId: string, schema: unknown) {
  try {
    localStorage.setItem(
      STASH_PREFIX + formId,
      JSON.stringify({ at: Date.now(), schema }),
    );
  } catch {
    // Storage full or blocked: nothing more to do.
  }
}

export function takeStash(formId: string): { at: number; schema: unknown } | null {
  try {
    const raw = localStorage.getItem(STASH_PREFIX + formId);
    if (!raw) return null;
    const stash = JSON.parse(raw) as { at: number; schema: unknown };
    if (Date.now() - stash.at > STASH_MAX_AGE_MS) {
      localStorage.removeItem(STASH_PREFIX + formId);
      return null;
    }
    return stash;
  } catch {
    return null;
  }
}

export function dropStash(formId: string) {
  try {
    localStorage.removeItem(STASH_PREFIX + formId);
  } catch {
    // Nothing to do.
  }
}
