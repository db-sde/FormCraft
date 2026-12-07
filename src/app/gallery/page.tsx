import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { categoryName, categoryRank, listPublicTemplates } from "@/domains/templates";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { FormPreviewArt } from "@/components/forms/form-preview-art";

export const metadata: Metadata = {
  title: "Form templates",
  description:
    "Sign-up sheets, surveys, quizzes, feedback and order forms, ready to use and make your own.",
  alternates: { canonical: "/templates" },
};

/**
 * The template gallery for visitors who aren't signed in (phone fixes
 * P2-12): /templates shows this instead of a sign-in wall (the proxy
 * rewrites to it), with a preview of each. Templates are Haikuform's own
 * gallery, not anyone's data; the table is for signed-in users, so this
 * reads the gallery's columns through public_templates().
 */
export default async function GalleryPage() {
  const supabase = await createServerSupabaseClient();
  const [templates, { data: auth }] = await Promise.all([
    listPublicTemplates(supabase),
    supabase.auth.getUser(),
  ]);
  const signedIn = Boolean(auth.user);
  const categories = [...new Set(templates.map((t) => t.category))].sort(
    (a, b) => categoryRank(a) - categoryRank(b),
  );

  return (
    <div className="bg-background min-h-dvh">
      <SiteHeader signedIn={signedIn} current="templates" />
      <main className="mx-auto box-content flex max-w-[1200px] flex-col gap-10 px-[clamp(16px,4vw,40px)] pt-6 pb-16">
        <div className="flex flex-col gap-3">
          <h1 className="font-heading text-[clamp(34px,5vw,56px)] leading-[1.05] font-bold tracking-[-0.015em]">
            Form templates
          </h1>
          <p className="text-muted-foreground max-w-[560px] text-[16px] leading-relaxed">
            Start from something that works, then make it yours. Try any of them first.
          </p>
        </div>
        {templates.length === 0 && (
          <p className="text-muted-foreground">
            We&apos;re still stocking the shelves. A blank form is just as quick.
          </p>
        )}
        {categories.map((category) => {
          const items = templates.filter((t) => t.category === category);
          return (
            <section key={category} className="flex flex-col gap-4">
              <h2 className="font-heading text-[clamp(22px,3vw,28px)] font-bold">
                {categoryName(category)}
              </h2>
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-4">
                {items.map((t) => (
                  <li
                    key={t.id}
                    className="bg-card shadow-card relative flex flex-col overflow-hidden rounded-[18px] border"
                  >
                    <FormPreviewArt
                      preview={t.preview}
                      progress={false}
                      className="h-[136px] border-b"
                    />
                    <div className="flex flex-1 flex-col gap-1.5 p-4">
                      <h3 className="font-heading text-[17px] leading-[1.3] font-bold">
                        <Link
                          href={`/gallery/${t.id}`}
                          className="fc-focus rounded-xs after:absolute after:inset-0 after:content-['']"
                        >
                          {t.title}
                        </Link>
                      </h3>
                      {t.description && (
                        <p className="text-muted-foreground flex-1 text-sm leading-[1.45]">
                          {t.description}
                        </p>
                      )}
                      <p className="text-primary mt-1 flex items-center gap-1 text-[14px] font-bold">
                        Try it
                        <ArrowRight aria-hidden className="size-3.5" />
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </main>
      <SiteFooter />
    </div>
  );
}
