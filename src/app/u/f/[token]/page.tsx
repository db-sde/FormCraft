import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { optOutTarget, readOptOutToken } from "@/domains/recovery/server";
import { SurveyNotice } from "@/components/surveys/notice";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Stop these emails",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

const button =
  "mt-5 rounded-[10px] bg-[#17181c] px-5 py-2.5 text-[14px] font-semibold text-white";
const quiet =
  "mt-3 rounded-[10px] border border-[#d9d6cf] px-5 py-2.5 text-[14px] font-semibold";

/**
 * "Don't email me about this form again" in a recovery email's footer
 * (P3 spec 62). Opening it only asks (mail filters open links); the
 * first button stops recovery emails about this form, the second about
 * every form of the workspace. No sign-in.
 */
export default async function RecoveryOptOutPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const id = readOptOutToken(token);
  const target = id ? await optOutTarget(createAdminClient(), id) : null;
  if (!target) return <SurveyNotice title="This link isn't valid." />;
  const action = `/api/recovery/unsubscribe?t=${encodeURIComponent(token)}`;
  if (target.allDone)
    return (
      <SurveyNotice
        title="You're unsubscribed."
        body={`You won't get emails like this from ${target.workspaceName} again.`}
      />
    );
  if (target.formDone)
    return (
      <SurveyNotice
        title="Done. No more emails about this form."
        body={`You won't get reminders about ${target.formTitle} again.`}
      >
        <form method="post" action={action}>
          <input type="hidden" name="scope" value="all" />
          <button type="submit" className={quiet}>
            Stop all emails from {target.workspaceName}
          </button>
        </form>
      </SurveyNotice>
    );
  return (
    <SurveyNotice
      title={`Stop emails about ${target.formTitle}?`}
      body="You won't get reminders to finish this form again."
    >
      <form method="post" action={action}>
        <button type="submit" className={button}>
          Don&apos;t email me about this form again
        </button>
      </form>
      <form method="post" action={action}>
        <input type="hidden" name="scope" value="all" />
        <button type="submit" className={quiet}>
          Stop all emails from {target.workspaceName}
        </button>
      </form>
    </SurveyNotice>
  );
}
