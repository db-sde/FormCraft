import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { renderPublicForm, type PublicQuery } from "@/app/f/[slug]/form-page";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveTestToken, TEST_LINK_EXPIRED } from "@/domains/testing/links";
import { TestLinkMessage } from "@/components/runtime/test-banner";
import { headerCountry } from "@/domains/geo/countries";
import { COUNTRY_HEADER } from "@/domains/geo/server";
import { testLinkBlockedPage } from "@/domains/geo/test-gate";

export const metadata: Metadata = {
  title: "Test mode",
  robots: { index: false, follow: false },
};

/**
 * A test link (P3 spec 55): the real form, run without counting. The
 * token is checked on every load, so a revoked link stops at once.
 */
export default async function TestLinkPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<
    Pick<PublicQuery, "embed" | "lang" | "theme"> & { country_preview?: string }
  >;
}) {
  const { token } = await params;
  const admin = createAdminClient();
  const link = await resolveTestToken(admin, token);
  if (!link) {
    return <TestLinkMessage title="Test link expired" message={TEST_LINK_EXPIRED} />;
  }
  const query = await searchParams;
  // Restrict by country applies to a test as it does live (HF-108).
  const preview = query.country_preview === "1";
  const blocked = await testLinkBlockedPage(admin, link.form, {
    country: headerCountry((await headers()).get(COUNTRY_HEADER)),
    preview,
    lang: typeof query.lang === "string" ? query.lang : null,
  });
  if (blocked) redirect(`/t/${token}/blocked${preview ? "?country_preview=1" : ""}`);
  return renderPublicForm(
    link.form.slug,
    { embed: query.embed, lang: query.lang, theme: query.theme },
    { token, draft: link.target === "draft" },
  );
}
