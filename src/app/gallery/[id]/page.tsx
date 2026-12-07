import { notFound, permanentRedirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicTemplate } from "@/domains/templates";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The old address of a template's page (phone fixes P2-12): templates
 * now live at /templates/<slug> (library stage 2). */
export default async function GalleryTemplatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const template = UUID.test(id)
    ? await getPublicTemplate(await createServerSupabaseClient(), id)
    : null;
  if (!template?.slug) notFound();
  permanentRedirect(`/templates/${template.slug}`);
}
