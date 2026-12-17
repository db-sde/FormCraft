import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { readSignedRecipient } from "@/domains/surveys/tokens";
import { unsubscribeTarget } from "@/domains/surveys/events";
import { SurveyNotice } from "@/components/surveys/notice";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Unsubscribe",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

/**
 * The Unsubscribe link in a survey email's footer (P3 spec 40). Opening
 * it only asks (mail filters open links); the button unsubscribes from
 * every survey this workspace sends. No sign-in.
 */
export default async function UnsubscribePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const { token } = await params;
  const id = readSignedRecipient("unsubscribe", token);
  const target = id ? await unsubscribeTarget(createAdminClient(), id) : null;
  if (!target) return <SurveyNotice title="This link isn't valid." />;
  const { done } = await searchParams;
  if (done === "1" || target.done)
    return (
      <SurveyNotice
        title="You're unsubscribed."
        body={`You won't get more surveys from ${target.workspaceName}.`}
      />
    );
  return (
    <SurveyNotice
      title={`Unsubscribe from ${target.workspaceName}?`}
      body={`You won't get more surveys from ${target.workspaceName}.`}
    >
      <form
        method="post"
        action={`/api/surveys/unsubscribe?t=${encodeURIComponent(token)}`}
      >
        <button
          type="submit"
          className="mt-5 rounded-[10px] bg-[#17181c] px-5 py-2.5 text-[14px] font-semibold text-white"
        >
          Unsubscribe
        </button>
      </form>
    </SurveyNotice>
  );
}
