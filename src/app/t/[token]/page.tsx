import type { Metadata } from "next";
import { renderPublicForm, type PublicQuery } from "@/app/f/[slug]/form-page";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveTestToken, TEST_LINK_EXPIRED } from "@/domains/testing/links";
import { TestLinkMessage } from "@/components/runtime/test-banner";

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
  searchParams: Promise<Pick<PublicQuery, "embed" | "lang" | "theme">>;
}) {
  const { token } = await params;
  const link = await resolveTestToken(createAdminClient(), token);
  if (!link) {
    return <TestLinkMessage title="Test link expired" message={TEST_LINK_EXPIRED} />;
  }
  const query = await searchParams;
  return renderPublicForm(
    link.form.slug,
    { embed: query.embed, lang: query.lang, theme: query.theme },
    { token, draft: link.target === "draft" },
  );
}
