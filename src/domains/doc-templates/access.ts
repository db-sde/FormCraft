import "server-only";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canEdit } from "@/domains/workspaces";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { parseFormSchema } from "@/domains/forms/schema";

/**
 * The form a document-template request is about, if the caller may edit
 * it: the current member, their workspace's plan, and the form's draft
 * (what the tags are checked against). Null for anyone else.
 */
export async function editableFormForDocs(formId: string) {
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) return null;
  const { data: form } = await supabase
    .from("forms")
    .select("id, title")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) return null;
  const [{ data: draft }, { entitlements }] = await Promise.all([
    supabase
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .eq("status", "draft")
      .maybeSingle(),
    getWorkspacePlan(supabase, workspace.id),
  ]);
  if (!draft) return null;
  return {
    supabase,
    user,
    workspace,
    form,
    schema: parseFormSchema(draft.schema),
    entitlements,
  };
}
