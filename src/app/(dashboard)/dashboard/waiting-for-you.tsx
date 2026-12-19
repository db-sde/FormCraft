import { createAdminClient } from "@/lib/supabase/admin";
import { invitationsWaitingFor, ROLE_LABEL } from "@/domains/workspaces";
import { handoversWaitingFor } from "@/domains/agencies";
import { WaitingAnswer } from "./waiting-answer";

/**
 * Invitations and handovers sent to the signed-in address (bug list
 * HF-23), so they can be answered here without the email. Matched to the
 * address the account signed in with, which Haikuform has confirmed.
 */
export async function WaitingForYou({ email }: { email: string | undefined }) {
  if (!email) return null;
  const admin = createAdminClient();
  const [invites, handovers] = await Promise.all([
    invitationsWaitingFor(admin, email).catch(() => []),
    handoversWaitingFor(admin, email).catch(() => []),
  ]);
  if (invites.length === 0 && handovers.length === 0) return null;
  return (
    <section
      aria-label="Waiting for you"
      data-testid="waiting-for-you"
      className="bg-card mb-4 flex flex-col gap-2 rounded-lg border p-4"
    >
      {invites.map((i) => (
        <WaitingAnswer
          key={i.id}
          kind="invite"
          id={i.id}
          text={`You've been invited to ${i.workspaceName} as ${ROLE_LABEL[i.role].toLowerCase()}.`}
        />
      ))}
      {handovers.map((h) => (
        <WaitingAnswer
          key={h.id}
          kind="handover"
          id={h.id}
          text={`${h.agencyName} is handing ${h.workspaceName} over to you.`}
        />
      ))}
    </section>
  );
}
