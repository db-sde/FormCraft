import { notFound, permanentRedirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicTemplate } from "@/domains/templates";
import { templatePagePath } from "@/lib/site/pages";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The old address of a template's page (phone fixes P2-12): templates
 * now live on the website, /templates/<category>/<slug> (18 Dec 2026). */
export default async function GalleryTemplatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const template = UUID.test(id)
    ? await getPublicTemplate(await createServerSupabaseClient(), id)
    : null;
  const to = template?.slug ? templatePagePath(template.slug) : null;
  if (!to) notFound();
  permanentRedirect(to);
}
