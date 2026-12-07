import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { categoryName, getPublicTemplate } from "@/domains/templates";
import { compileFormSchema } from "@/domains/forms/schema/compile";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { TemplatePreview } from "../template-preview";
import { SIGNUP_FOR_TEMPLATES } from "../links";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function load(id: string) {
  if (!UUID.test(id)) return null;
  return getPublicTemplate(await createServerSupabaseClient(), id);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const template = await load((await params).id);
  return template
    ? {
        title: `${template.title} template`,
        description: template.description ?? undefined,
      }
    : {};
}

/** One template, to try before signing up (phone fixes P2-12). */
export default async function GalleryTemplatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const template = await load((await params).id);
  if (!template) notFound();
  const supabase = await createServerSupabaseClient();
  const { data: auth } = await supabase.auth.getUser();
  const signedIn = Boolean(auth.user);
  const compiled = compileFormSchema(template.schema);

  return (
    <div className="bg-background min-h-dvh">
      <SiteHeader signedIn={signedIn} current="templates" />
      <main className="mx-auto box-content grid max-w-[1200px] gap-8 px-[clamp(16px,4vw,40px)] pt-6 pb-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:items-start">
        <div className="flex flex-col gap-4">
          <Link
            href="/templates"
            className="fc-focus text-muted-foreground hover:text-foreground -ml-1 flex min-h-11 w-fit items-center gap-1.5 rounded-xs text-sm font-semibold"
          >
            <ArrowLeft aria-hidden className="size-4" />
            All templates
          </Link>
          <p className="text-muted-foreground text-[13.5px] font-medium">
            {categoryName(template.category)}
          </p>
          <h1 className="font-heading text-[clamp(30px,4.4vw,48px)] leading-[1.08] font-bold tracking-[-0.015em]">
            {template.title}
          </h1>
          {template.description && (
            <p className="text-muted-foreground text-[16px] leading-relaxed">
              {template.description}
            </p>
          )}
          <Link
            href={signedIn ? "/templates" : SIGNUP_FOR_TEMPLATES}
            className="fc-focus bg-primary hover:bg-primary-hover inline-flex min-h-12 w-fit items-center rounded-full px-6 text-[15px] font-bold text-white max-sm:w-full max-sm:justify-center"
          >
            {signedIn ? "Use it from your templates" : "Use this template, free"}
          </Link>
          <p className="text-muted-foreground text-[13.5px]">
            Try it here as your respondents would. Nothing you type is saved.
          </p>
        </div>
        <section aria-label="Try the template">
          <TemplatePreview compiled={compiled} />
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
