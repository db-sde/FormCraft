import { publishMadeFormAction } from "@/app/make/actions";
import { clearDraft, type MakeDraft } from "./make-draft";

/**
 * Saves the browser's draft to the signed-in account and publishes it,
 * then says where to go: the "Your form is live" page, or the builder
 * when it was saved but couldn't go live yet (its message says why).
 */
export async function claimDraft(
  draft: MakeDraft,
): Promise<{ href: string } | { error: string }> {
  const result = await publishMadeFormAction({
    templateSlug: draft.templateSlug,
    draftId: draft.draftId,
    schema: draft.schema,
  });
  if (result.ok) {
    clearDraft();
    return { href: `/forms/${result.formId}/live` };
  }
  if (result.code === "duplicate") {
    clearDraft();
    return { href: "/dashboard" };
  }
  if (result.formId) {
    clearDraft();
    return { href: `/forms/${result.formId}` };
  }
  return { error: result.message };
}
