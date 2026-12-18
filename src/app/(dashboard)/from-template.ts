import "server-only";
import { redirect } from "next/navigation";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canEdit } from "@/domains/workspaces";
import { cannotCreate } from "@/domains/workspaces/status";
import { createFormWithDraft } from "@/domains/forms";
import { getTemplateById } from "@/domains/templates";
import { trackEvent } from "@/lib/analytics/track";
import type { WebsiteSource } from "@/domains/site/template-use";

/**
 * A new draft form in the current workspace, copied from a template, then
 * the builder. Shared by the app's gallery (a server action) and the
 * website's "Use this template" link (src/app/(form)/forms/from-template).
 * Not a server action itself: this file isn't "use server".
 */
export async function createFromTemplate(
  templateId: string,
  name: string | null,
  website?: { src: WebsiteSource | null },
): Promise<never> {
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) redirect("/dashboard");
  // Said, not silent (QA AR1-30): the dashboard explains why.
  if (cannotCreate(workspace)) redirect("/dashboard?blocked=create");
  const template = await getTemplateById(supabase, templateId);
  if (!template) redirect("/templates");

  const title = name ?? template.schema.meta.title;
  const { id } = await createFormWithDraft(supabase, workspace.id, user.id, title, {
    ...template.schema,
    meta: { ...template.schema.meta, title },
  });
  // Its kind, for the "Make one like this" card on Free (growth flywheel
  // v1). Older templates name their category instead of an id: none.
  await supabase
    .from("forms")
    .update({
      category: /^[a-z0-9]+(-[a-z0-9]+)*$/.test(template.category)
        ? template.category
        : null,
      source_template_slug: template.slug,
    })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  trackEvent({
    formId: id,
    eventType: "form_created",
    actorId: user.id,
    metadata: website
      ? { source: "template", templateId, via: "website", src: website.src }
      : { source: "template", templateId },
  });
  redirect(`/forms/${id}`);
}
