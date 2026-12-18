import type { Metadata } from "next";
import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  galleryCategories,
  listPublicTemplates,
  readTemplateFilters,
} from "@/domains/templates";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { FormPreviewArt } from "@/components/forms/form-preview-art";
import { templatePagePath } from "@/lib/site/pages";
import {
  KindLabel,
  TemplateBrowser,
  templateMeta,
} from "@/components/templates/template-browser";

export const metadata: Metadata = {
  title: "Form templates",
  description:
    "900+ free form, quiz and poll templates: registrations, surveys, quote requests, feedback, quizzes and more. Try any of them, then make it yours.",
  alternates: { canonical: "/templates" },
};

/**
 * The template gallery for visitors who aren't signed in (phone fixes
 * P2-12; library stage 2): /templates shows this instead of a sign-in
 * wall (the proxy rewrites to it). Each card opens the template's own
 * page, /templates/<slug>. Templates are Haikuform's own gallery, not
 * anyone's data; the table is for signed-in users, so this reads the
 * gallery's columns through public_templates().
 */
export default async function GalleryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await createServerSupabaseClient();
  const [templates, { data: auth }, params] = await Promise.all([
    listPublicTemplates(supabase),
    supabase.auth.getUser(),
    searchParams,
  ]);
  const filters = readTemplateFilters(
    params,
    galleryCategories(templates).map((c) => c.id),
  );

  return (
    <div className="bg-background min-h-dvh">
      <SiteHeader signedIn={Boolean(auth.user)} current="templates" />
      <main className="mx-auto box-content flex max-w-[1240px] flex-col gap-7 px-[clamp(16px,4vw,40px)] pt-6 pb-16">
        <div className="flex flex-col gap-3">
          <h1 className="font-heading text-[clamp(34px,5vw,56px)] leading-[1.05] font-bold tracking-[-0.015em]">
            Form templates
          </h1>
          <p className="text-muted-foreground max-w-[600px] text-[16px] leading-relaxed">
            {templates.length > 0 ? `${templates.length} forms, quizzes and polls. ` : ""}
            Start from something that works, then make it yours. Try any of them first.
          </p>
        </div>
        <TemplateBrowser
          templates={templates}
          filters={filters}
          card={(t) => (
            <article className="bg-card shadow-card relative flex w-full flex-col overflow-hidden rounded-[18px] border">
              <FormPreviewArt
                preview={t.preview}
                progress={false}
                className="h-[128px] border-b"
              />
              <div className="flex flex-1 flex-col gap-1.5 p-4">
                <KindLabel kind={t.kind} />
                <h3 className="font-heading text-[17px] leading-[1.3] font-bold">
                  <Link
                    href={(t.slug && templatePagePath(t.slug)) || `/gallery/${t.id}`}
                    className="fc-focus rounded-xs after:absolute after:inset-0 after:content-['']"
                  >
                    {t.title}
                  </Link>
                </h3>
                {t.description && (
                  <p className="text-muted-foreground line-clamp-3 flex-1 text-sm leading-[1.45]">
                    {t.description}
                  </p>
                )}
                <p className="text-muted-foreground mt-1 text-[12.5px]">
                  {templateMeta(t)}
                </p>
              </div>
            </article>
          )}
        />
      </main>
      <SiteFooter />
    </div>
  );
}
