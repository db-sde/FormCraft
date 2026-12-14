import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicTemplateBySlug } from "@/domains/templates";
import { googleSignInEnabled } from "@/domains/identity/providers";
import { currentAppHost } from "@/lib/white-label/current-app-host";
import { AuthProviders } from "@/components/auth/auth-providers";
import { MakeBuilder } from "@/components/make/make-builder";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string; src?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const supabase = await createServerSupabaseClient();
  const template = await getPublicTemplateBySlug(supabase, slug).catch(() => null);
  return {
    title: template ? `Make your own: ${template.title}` : "Make a form",
    robots: { index: false, follow: false },
  };
}

/**
 * "Make one like this" (growth flywheel v1, part 2): a library template
 * in the builder with no account. Haikuform's own address only: an
 * agency's sign-in address has no such page.
 */
export default async function MakePage({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  if ((await currentAppHost()).brand) notFound();
  const supabase = await createServerSupabaseClient();
  const template = await getPublicTemplateBySlug(supabase, slug).catch(() => null);
  if (!template) notFound();
  const [
    {
      data: { user },
    },
    google,
  ] = await Promise.all([supabase.auth.getUser(), googleSignInEnabled()]);
  return (
    <AuthProviders google={google}>
      <MakeBuilder
        template={{ slug, title: template.title, schema: template.schema }}
        from={typeof query.from === "string" ? query.from : null}
        src={typeof query.src === "string" ? query.src : null}
        signedIn={!!user}
      />
    </AuthProviders>
  );
}
