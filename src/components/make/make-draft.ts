import type { FormSchemaV1 } from "@/domains/forms/schema/v1";

/**
 * The /make draft (growth flywheel v1): kept only in this browser until
 * Publish, and dropped after 7 days. One at a time.
 */
export const DRAFT_KEY = "haikuform:make-draft";
export const DRAFT_DAYS = 7;
const DRAFT_MS = DRAFT_DAYS * 24 * 60 * 60 * 1000;

export type MakeDraft = {
  v: 1;
  /** Publishing the same draft twice makes one form. */
  draftId: string;
  templateSlug: string;
  schema: FormSchemaV1;
  savedAt: number;
};

export function readDraft(now = Date.now()): MakeDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as MakeDraft;
    if (
      draft?.v !== 1 ||
      typeof draft.draftId !== "string" ||
      typeof draft.templateSlug !== "string" ||
      typeof draft.savedAt !== "number" ||
      !draft.schema
    ) {
      localStorage.removeItem(DRAFT_KEY);
      return null;
    }
    if (now - draft.savedAt > DRAFT_MS) {
      localStorage.removeItem(DRAFT_KEY);
      return null;
    }
    return draft;
  } catch {
    return null;
  }
}

export function writeDraft(draft: MakeDraft): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Full or private: the draft lives in the page until it closes.
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing to clear.
  }
}
