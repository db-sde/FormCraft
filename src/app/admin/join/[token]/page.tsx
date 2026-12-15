import type { Metadata } from "next";
import { AuthCard, AuthNotice } from "@/components/auth/auth-ui";
import { createAdminClient } from "@/lib/supabase/admin";
import { INVITE_TOKEN, inviteHash } from "../invite-token";
import { JoinForm } from "./join-form";

export const metadata: Metadata = { title: "Join Haikuform staff" };

const ROLE_LABEL: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  support: "Support",
  billing: "Billing",
  privacy: "Privacy",
  read_only: "Read only",
  support_responses: "Support (with responses)",
  engineer: "Engineer",
};

const CLOSED: Record<string, string> = {
  used: "This invite has already been used. If it was you, sign in instead.",
  revoked: "This invite was revoked. Ask whoever invited you for a new one.",
  expired: "This invite has expired. Ask whoever invited you for a new one.",
  rejected: "This invite wasn't approved. Ask whoever invited you for a new one.",
  awaiting_approval:
    "This invite is waiting for a second person's approval. Open this link again once it's approved.",
};

/**
 * Where an invited person joins the staff portal (decided 1 Dec 2026): the
 * link's secret names the invite; the email and role are fixed by it.
 */
export default async function JoinPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const valid = INVITE_TOKEN.test(token);
  const { data } = valid
    ? await createAdminClient().rpc("staff_invite_lookup", {
        p_token_hash: inviteHash(token),
      })
    : { data: null };
  const invite = data as {
    ok: boolean;
    email?: string;
    role?: string;
    display_name?: string;
    status?: string;
  } | null;

  if (!invite?.ok) {
    return (
      <main className="grid min-h-dvh place-items-center px-4 py-10">
        <div className="w-full sm:max-w-[420px]">
          <AuthCard title="Invite not found" subtitle="This invite link isn't valid.">
            <AuthNotice tone="error">Ask whoever invited you for a new link.</AuthNotice>
          </AuthCard>
        </div>
      </main>
    );
  }
  if (invite.status !== "ready") {
    return (
      <main className="grid min-h-dvh place-items-center px-4 py-10">
        <div className="w-full sm:max-w-[420px]">
          <AuthCard title="Can't use this invite" subtitle={invite.email}>
            <AuthNotice tone="info">
              {CLOSED[invite.status ?? ""] ?? CLOSED.expired}
            </AuthNotice>
          </AuthCard>
        </div>
      </main>
    );
  }
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full sm:max-w-[420px]">
        <AuthCard
          title={`Welcome, ${invite.display_name}`}
          subtitle={`You're invited to Haikuform staff as ${ROLE_LABEL[invite.role ?? ""] ?? invite.role}. Choose a password; next you'll set up your authenticator app.`}
        >
          <JoinForm token={token} email={invite.email ?? ""} />
        </AuthCard>
      </div>
    </main>
  );
}
