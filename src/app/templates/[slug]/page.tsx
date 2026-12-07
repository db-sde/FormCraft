import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { notFound } from "next/navigation";
import { ArrowLeft, Info } from "lucide-react";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  SETUP_NEED_COPY,
  getPublicTemplateBySlug,
  listPublicTemplates,
  templateSetupNeeds,
  templatesHref,
  workspaceSetup,
  type SetupNeed,
} from "@/domains/templates";
import { compileFormSchema } from "@/domains/forms/schema/compile";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createFormFromTemplateAction } from "@/app/(dashboard)/actions";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SubmitButton } from "@/components/submit-button";
import { FormPreviewArt } from "@/components/forms/form-preview-art";
import { TemplatePreview } from "@/app/gallery/template-preview";
import { TemplateQuestions } from "@/components/templates/template-questions";
import { KindLabel, templateMeta } from "@/components/templates/template-browser";

/** What a template's `requires` list says, in words. */
const FEATURE_LABEL: Record<string, string> = {
  payments: "Takes payments",
  bookings: "Books appointments",
  file_upload: "File uploads",
  address: "Address lookup",
  audio: "Voice answers",
  logic: "Logic jumps",
  scoring: "Scoring",
  recall: "Answers recalled",
  hidden_fields: "Hidden fields",
};

const load = cache(async (slug: string) =>
  getPublicTemplateBySlug(await createServerSupabaseClient(), slug),
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const template = await load(slug);
  if (!template) return { title: "Page not found" };
  const title = template.seo?.title ?? `${template.title} template`;
  const description = template.seo?.meta_description ?? template.description ?? undefined;
  return {
    // seo.title already ends "| Haikuform".
    title: template.seo ? { absolute: title } : title,
    description,
    alternates: { canonical: `/templates/${template.slug}` },
    openGraph: { title, description, type: "website" },
  };
}

/**
 * A template's public page (library README §9): open without signing
 * in, with its SEO title, heading and intro, the questions as text, a
 * try-it preview (nothing is saved), and "Use this template", which
 * goes through sign-up or log-in and back here.
 */
export default async function TemplatePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const template = await load(slug);
  if (!template) notFound();
  const supabase = await createServerSupabaseClient();
  const [{ data: auth }, all] = await Promise.all([
    supabase.auth.getUser(),
    listPublicTemplates(supabase),
  ]);
  const signedIn = Boolean(auth.user);
  let needs: SetupNeed[] = [];
  if (signedIn) {
    const { supabase: scoped, workspace } = await getCurrentWorkspace();
    needs = templateSetupNeeds(
      template.requires,
      await workspaceSetup(scoped, workspace.id),
    );
  }
  const here = `/templates/${template.slug}`;
  const related = all
    .filter((t) => t.category === template.category && t.id !== template.id)
    .slice(0, 4);
  const compiled = compileFormSchema(template.schema);
  const features = template.requires.filter((r) => FEATURE_LABEL[r]);

  return (
    <div className="bg-background min-h-dvh">
      <SiteHeader signedIn={signedIn} current="templates" />
      <main className="mx-auto box-content flex max-w-[1200px] flex-col gap-14 px-[clamp(16px,4vw,40px)] pt-6 pb-16">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:items-start">
          <div className="flex flex-col gap-4">
            <nav
              aria-label="Breadcrumb"
              className="text-muted-foreground -ml-1 flex flex-wrap items-center gap-x-1.5 text-sm font-semibold"
            >
              <Link
                href="/templates"
                className="fc-focus hover:text-foreground flex min-h-11 items-center gap-1.5 rounded-xs px-1"
              >
                <ArrowLeft aria-hidden className="size-4" />
                Templates
              </Link>
              <span aria-hidden>/</span>
              <Link
                href={templatesHref({ category: template.category })}
                className="fc-focus hover:text-foreground flex min-h-11 items-center rounded-xs px-1"
              >
                {template.categoryLabel}
              </Link>
            </nav>
            <KindLabel kind={template.kind} />
            <h1 className="font-heading text-[clamp(30px,4.4vw,48px)] leading-[1.08] font-bold tracking-[-0.015em] text-balance">
              {template.seo?.h1 ?? template.title}
            </h1>
            <p className="text-muted-foreground text-[16px] leading-relaxed text-pretty">
              {template.seo?.intro ?? template.description}
            </p>
            <p className="text-[14px] font-medium">{templateMeta(template)}</p>
            {features.length > 0 && (
              <ul aria-label="What it uses" className="flex flex-wrap gap-1.5">
                {features.map((f) => (
                  <li
                    key={f}
                    className="bg-secondary text-secondary-foreground rounded-full px-2.5 py-0.5 text-[12.5px] font-semibold"
                  >
                    {FEATURE_LABEL[f]}
                  </li>
                ))}
              </ul>
            )}
            {signedIn ? (
              <form
                action={createFormFromTemplateAction.bind(null, template.id)}
                className="mt-1"
              >
                <SubmitButton
                  className="h-12 rounded-full px-6 text-[15px] font-bold max-sm:w-full"
                  pendingLabel="Creating form…"
                >
                  Use this template
                </SubmitButton>
              </form>
            ) : (
              <div className="mt-1 flex flex-col gap-2">
                <Link
                  href={`/signup?next=${encodeURIComponent(here)}`}
                  className="fc-focus bg-primary hover:bg-primary-hover inline-flex min-h-12 w-fit items-center rounded-full px-6 text-[15px] font-bold text-white max-sm:w-full max-sm:justify-center"
                >
                  Use this template, free
                </Link>
                <p className="text-muted-foreground text-[13.5px]">
                  Have an account?{" "}
                  <Link
                    href={`/login?next=${encodeURIComponent(here)}`}
                    className="text-foreground font-semibold underline"
                  >
                    Log in
                  </Link>
                </p>
              </div>
            )}
            {needs.map((need) => (
              <p
                key={need}
                role="note"
                className="border-ink bg-accent flex gap-2.5 rounded-[12px] border px-3.5 py-3 text-[14px] leading-snug"
              >
                <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
                <span>
                  {SETUP_NEED_COPY[need].text} You can use the template now and do that
                  after.
                </span>
              </p>
            ))}
          </div>
          <section aria-label="Try the template" className="flex flex-col gap-2">
            <TemplatePreview compiled={compiled} />
            <p className="text-muted-foreground text-[13.5px]">
              Try it here as your respondents would. Nothing you type is saved.
            </p>
          </section>
        </div>

        <section aria-labelledby="inside" className="flex max-w-[760px] flex-col gap-4">
          <h2
            id="inside"
            className="font-heading text-[clamp(22px,3vw,28px)] leading-[1.15] font-bold"
          >
            What&apos;s in this template
          </h2>
          <TemplateQuestions schema={template.schema} />
        </section>

        {related.length > 0 && (
          <section aria-labelledby="related" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <h2
                id="related"
                className="font-heading text-[clamp(22px,3vw,28px)] leading-[1.15] font-bold"
              >
                More {template.categoryLabel.toLowerCase()} templates
              </h2>
              <Link
                href={templatesHref({ category: template.category })}
                className="fc-focus text-primary flex min-h-11 items-center rounded-xs text-[14px] font-bold"
              >
                See all
              </Link>
            </div>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,240px),1fr))] gap-4">
              {related.map((t) => (
                <li
                  key={t.id}
                  className="bg-card shadow-card relative flex flex-col overflow-hidden rounded-[18px] border"
                >
                  <FormPreviewArt
                    preview={t.preview}
                    progress={false}
                    className="h-[112px] border-b"
                  />
                  <div className="flex flex-col gap-1 p-4">
                    <KindLabel kind={t.kind} />
                    <Link
                      href={`/templates/${t.slug}`}
                      className="fc-focus font-heading rounded-xs text-[16px] leading-[1.3] font-bold after:absolute after:inset-0 after:content-['']"
                    >
                      {t.title}
                    </Link>
                    <p className="text-muted-foreground text-[12.5px]">
                      {templateMeta(t)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
