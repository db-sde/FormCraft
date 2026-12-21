import { getViewer } from "@/lib/time/viewer-server";
import type { Viewer } from "@/lib/time/viewer";
import { formatDateTime } from "@/lib/time/format";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublicFormBySlug } from "@/domains/forms";
import { termsView } from "@/domains/gamification/game";
import { GAME_KIND_LABEL, LIMIT_BY_LABEL } from "@/domains/gamification/prizes";
import { effectiveWhiteLabel } from "@/domains/white-label";
import { createAdminClient } from "@/lib/supabase/admin";
import { Stage, stageTitleClass } from "@/components/runtime/stage";
import { respondentMetadata } from "../respondent-metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const admin = createAdminClient();
  const form = await getPublicFormBySlug(admin, slug).catch(() => null);
  const whiteLabel = form
    ? await effectiveWhiteLabel(admin, form.workspaceId).catch(() => null)
    : null;
  return respondentMetadata("Prize terms", whiteLabel, { robots: { index: false } });
}

// The app's one style in the visitor's zone (round-two retest HF-38).
const dateIn = (viewer: Viewer) => (iso: string) =>
  formatDateTime(iso, { ...viewer, style: "datetime" });

/**
 * The generated terms of a form's reward game (P3 spec 58): each prize,
 * its chance, its stock and the end date, with the promoter's business
 * name and address. Always from the live settings.
 */
export default async function PrizeTermsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const admin = createAdminClient();
  const form = await getPublicFormBySlug(admin, slug).catch(() => null);
  if (!form) notFound();
  const terms = await termsView(admin, form.formId);
  if (!terms) notFound();
  return (
    <Stage theme={form.compiled.schema.theme} className="min-h-dvh">
      <article
        data-testid="prize-terms"
        className="mx-auto flex w-full max-w-[640px] flex-col gap-4 py-10 text-left text-[15px] text-(--st-text)"
      >
        <h1 className={stageTitleClass}>Prize terms and chances</h1>
        <p className="text-(--st-muted)">
          {GAME_KIND_LABEL[terms.kind]} at the end of “{terms.formTitle}”. Entry is free:
          filling in the form is all it takes. {LIMIT_BY_LABEL[terms.limitBy]}, at most
          once per response.
          {terms.ageCheck ? " Players must be 18 or over." : ""}
        </p>
        <table className="w-full text-[14px]">
          <thead>
            <tr className="border-b border-(--st-line) text-left">
              <th className="py-2">Prize</th>
              <th className="py-2">Chance</th>
              <th className="py-2">Stock</th>
            </tr>
          </thead>
          <tbody>
            {terms.prizes.map((p) => (
              <tr key={p.label} className="border-b border-(--st-line)">
                <td className="py-2">{p.label}</td>
                <td className="py-2 tabular-nums">{p.chance}</td>
                <td className="py-2">{p.stock}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          When a prize runs out, it comes off the wheel and its chance goes to “No prize
          this time”. Each result is drawn by our server when the form is sent, at random,
          against the chances above, and kept with the chances at that moment so it can be
          checked later. Points earned while answering have no money value.
        </p>
        <p>
          <b>Ends:</b>{" "}
          {terms.endsAt ? dateIn(await getViewer())(terms.endsAt) : "No end date set."}
        </p>
        <p>
          <b>Promoter:</b> {terms.promoter.name || "Not given"}
          {terms.promoter.address ? `, ${terms.promoter.address}` : ""}
        </p>
        <p className="text-[13px] text-(--st-muted)">
          The promoter runs this promotion and is responsible for it and for giving out
          the prizes. Haikuform provides the form only.
        </p>
      </article>
    </Stage>
  );
}
