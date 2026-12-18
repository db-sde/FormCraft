import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicTemplateBySlug } from "@/domains/templates";
import { templatePagePath } from "@/lib/site/pages";
import { createFromTemplate } from "@/app/(dashboard)/from-template";
import { madeHere, websiteSource } from "@/domains/site/template-use";

/**
 * A copy of a template in the signed-in creator's workspace, then the
 * builder: where the website's "Use this template" ends up (after sign-up,
 * if needed). Under /forms, so the proxy has already required a session
 * and two-factor. A link that brought someone here from another site
 * shows the template's page instead, where one click makes the copy: a
 * stranger's link can't add forms to anyone's workspace.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const page = templatePagePath(slug) ?? "/templates";
  if (!madeHere(request.headers.get("sec-fetch-site"))) {
    return NextResponse.redirect(new URL(page, request.url), 303);
  }
  const template = await getPublicTemplateBySlug(
    await createServerSupabaseClient(),
    slug,
  );
  if (!template) return NextResponse.redirect(new URL(page, request.url), 303);
  return createFromTemplate(template.id, null, {
    src: websiteSource(request.nextUrl.searchParams.get("src")),
  });
}
