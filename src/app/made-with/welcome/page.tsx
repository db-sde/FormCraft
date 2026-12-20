import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SystemPage } from "@/components/shared/system-page";
import { readSource } from "@/domains/flywheel/source";
import { cardWords } from "@/domains/flywheel/headlines";
import { makeHref, signupHref } from "@/domains/flywheel/links";
import { formOrigin, makeCardFor } from "@/domains/flywheel/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = {
  title: "Made with Haikuform",
  robots: { index: false, follow: true },
};

/**
 * Where a form's "Made with Haikuform" badge lands (bug list HF-81; the
 * badge went to the home page). Says what Haikuform is in the words of
 * the form's kind, and offers a template of the same kind and sign-up.
 * The link's values come along so sign-up can still see them (the
 * cookie set by /made-with has them too).
 */
export default async function MadeWithWelcomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const one = (key: string) => {
    const value = query[key];
    return typeof value === "string" ? value : undefined;
  };
  const source = readSource({ form: one("form"), t: one("t"), src: one("src") });
  const category = source?.category ?? null;
  const words = cardWords(category);
  // The template the form started from, else one of its kind.
  const admin = createAdminClient();
  const origin = source?.formId
    ? await formOrigin(admin, source.formId).catch(() => null)
    : null;
  const card = await makeCardFor(admin, {
    category,
    sourceTemplateSlug: origin?.sourceTemplateSlug ?? null,
  }).catch(() => null);
  const make =
    card && source?.formId
      ? makeHref("", {
          templateSlug: card.templateSlug,
          formId: source.formId,
          src: source.src ?? "badge",
        })
      : null;

  return (
    <SystemPage
      glyph="H"
      title={words.closedTitle}
      body={`That form was made with Haikuform. ${words.closedBody}`}
      actions={
        <>
          {make && (
            <Button asChild className="shadow-card h-11 px-[18px]">
              <Link href={make}>Make a form like this</Link>
            </Button>
          )}
          <Button
            asChild
            variant={make ? "outline" : "default"}
            className="h-11 px-[18px]"
          >
            <Link href={signupHref(query)}>Start free</Link>
          </Button>
          <Button asChild variant="ghost" className="h-11 px-[18px]">
            <Link href="/templates">See templates</Link>
          </Button>
        </>
      }
    />
  );
}
