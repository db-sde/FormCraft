import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { renderPublicForm, type PublicQuery } from "@/app/f/[slug]/form-page";
import { createAdminClient } from "@/lib/supabase/admin";
import { ANSWERED, CLOSED, resolveInvite } from "@/domains/surveys/invite";
import { EDIT_PATH } from "@/domains/responses/edits";
import { SurveyNotice } from "@/components/surveys/notice";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

/**
 * A respondent's personal survey link (P3 spec 40): the form with their
 * details filled in, tied to them. Once answered it says so (or opens the
 * edit when the form allows edits); closed with the form or 30 days
 * after the invite. The token is the only key: no Referer, never cached.
 * `?a=` opens it with an answer tapped in the email (P3 spec 41).
 */
export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Pick<PublicQuery, "embed" | "lang" | "a">>;
}) {
  const { token } = await params;
  const invite = await resolveInvite(createAdminClient(), token);
  if (invite.kind === "invalid" || invite.kind === "closed")
    return <SurveyNotice title={CLOSED.title} body={CLOSED.body} />;
  if (invite.kind === "answered")
    return <SurveyNotice title={ANSWERED.title} body={ANSWERED.body} />;
  if (invite.kind === "edit") redirect(`${EDIT_PATH}${invite.token}`);
  const query = await searchParams;
  // `?a=` is an answer tapped in the email (P3 spec 41): the page saves
  // it with a POST once it's on screen, never on this GET.
  return renderPublicForm(invite.slug, { lang: query.lang, a: query.a }, undefined, {
    token,
    answers: invite.fill.answers,
    locked: invite.fill.locked,
    lockToken: invite.fill.token,
    hidden: invite.fill.hidden,
    firstName: invite.firstName,
    inmail: invite.inmail,
  });
}
