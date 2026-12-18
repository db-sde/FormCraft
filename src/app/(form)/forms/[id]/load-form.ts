import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { canEdit } from "@/domains/workspaces";
import { everLive, getPublishInfo, publishStateFrom } from "@/domains/forms";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";

/** The form a /forms/[id]/* page is about, scoped to the caller's
 * workspace (404 otherwise) — shared by those pages' headers. Pages
 * that only make sense for people who can edit send viewers to the
 * form's responses (RLS would refuse their changes anyway). */
export async function loadFormForPage(
  formId: string,
  options: { editorsOnly?: boolean } = {},
) {
  const loaded = await loadForm(formId);
  if (options.editorsOnly && loaded.viewOnly) redirect(`/forms/${formId}/responses`);
  return loaded;
}

const loadForm = cache(async (formId: string) => {
  const { supabase, workspace, user } = await getCurrentWorkspace();
  const { data: form } = await supabase
    .from("forms")
    .select("id, title, slug, archived_at, staff_paused_at")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) notFound();

  const [publishInfo, { data: versions }] = await Promise.all([
    getPublishInfo(supabase, formId),
    supabase.from("form_versions").select("status, published_at").eq("form_id", formId),
  ]);
  return {
    // Archived says so, not "Unpublished" (QA FC17-P16).
    publishState: form.archived_at
      ? ("archived" as const)
      : publishStateFrom((versions ?? []).filter(everLive).map((v) => v.status)),
    supabase,
    workspace,
    user,
    form,
    // Suspended by Haikuform: read-only, like a viewer.
    viewOnly: !canEdit(workspace.role) || workspace.status === "suspended",
    isLive: publishInfo?.isPublished ?? false,
    // Paused by Haikuform staff (migration 102): takes no responses.
    staffPaused: form.staff_paused_at !== null,
    hasUnpublishedChanges: publishInfo?.hasUnpublishedChanges ?? false,
  };
});
