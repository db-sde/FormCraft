import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { Send } from "@/domains/notifications/mailer";
import { renderEmailHtml } from "@/domains/notifications/email-layout";

type Client = SupabaseClient<Database>;

/**
 * 14 days before a cancelled Agency plan ends, the owner gets the list
 * of clients with a link to hand each one over (P1 spec 1). Once per
 * end date; without email set up nothing is marked, so it goes out once
 * email works.
 */
export async function sendAgencyEndingEmails(
  admin: Client,
  send: Send | null,
): Promise<number> {
  if (!send) return 0;
  const { data, error } = await admin.rpc("ops_agencies_ending");
  if (error) throw error;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  let sent = 0;
  for (const a of data ?? []) {
    if (!a.owner_email) continue;
    const when = new Date(a.ends_at).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
    const list = a.clients.length
      ? a.clients.map((c) => `• ${c}`).join("\n")
      : "(no active client workspaces)";
    const body = `Your Agency plan for ${a.agency_name} ends on ${when}. After that each client workspace becomes a Free workspace: its data is kept, and its first client admin becomes its owner (you, where it has none). To let a client keep their plan, hand their workspace over before then from Clients.`;
    const result = await send({
      to: [a.owner_email],
      subject: `${a.agency_name}'s Agency plan ends on ${when}`,
      text: `${body}\n\nClient workspaces:\n${list}\n\nHand them over: ${appUrl}/clients`,
      html: renderEmailHtml({
        tag: "Agency plan",
        tagColor: "#fdf0d5",
        title: `Your Agency plan ends on ${when}`,
        body: `${body}\n\nClient workspaces:\n${list}`,
        button: { label: "Hand clients over", href: `${appUrl}/clients` },
        fine: "Changed your mind? Restart the plan from Settings → Plan before then.",
        sentTo: a.owner_email,
      }),
      idempotencyKey: `agency-ending:${a.agency_id}:${a.ends_at}`,
    });
    if (!result.ok) continue;
    await admin.rpc("agency_ending_noticed", {
      p_agency_id: a.agency_id,
      p_ends_at: a.ends_at,
    });
    sent++;
  }
  return sent;
}
