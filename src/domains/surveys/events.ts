import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { createHash } from "node:crypto";

type Client = SupabaseClient<Database>;

/**
 * What happens to a survey email afterwards (P3 spec 40): the provider's
 * webhooks (opened, bounced, complained), the open pixel, and
 * unsubscribing. Status only moves forward, except Bounced and
 * Unsubscribed, which win at any point. A hard bounce or a complaint
 * also goes on Haikuform's suppression list (the address's SHA-256), so
 * no workspace can email it from the shared subdomain.
 */

export const emailHash = (email: string) =>
  createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

export type SurveyEvent =
  | { kind: "opened"; messageId: string }
  | { kind: "hard_bounce"; messageId: string; message: string | null }
  | { kind: "complaint"; messageId: string };

/** Applies a provider event once (by its event id). Returns false when
 * the email wasn't a survey email or the event was seen before. */
export async function applySurveyEvent(
  admin: Client,
  eventId: string | null,
  event: SurveyEvent,
  now = new Date(),
): Promise<boolean> {
  const { data: message } = await admin
    .from("survey_messages")
    .select("recipient_id, kind")
    .eq("message_id", event.messageId)
    .maybeSingle();
  if (!message) return false;
  if (eventId) {
    const { error } = await admin
      .from("survey_email_events")
      .insert({ event_id: eventId.slice(0, 200) });
    // Seen before (a retried webhook).
    if (error) return false;
  }
  const at = now.toISOString();
  const { data: r } = await admin
    .from("survey_send_recipients")
    .select("id, contact_id, status, contacts(email)")
    .eq("id", message.recipient_id)
    .maybeSingle();
  if (!r) return false;
  if (event.kind === "opened") {
    await markOpened(admin, r.id, now);
    return true;
  }
  const email = (r.contacts as unknown as { email: string } | null)?.email ?? null;
  const bounce = event.kind === "hard_bounce";
  await admin
    .from("survey_send_recipients")
    .update({
      status: bounce ? "bounced" : "unsubscribed",
      skip_reason: bounce
        ? (event.message ?? "The mailbox doesn't exist.").slice(0, 300)
        : "complained",
      last_change_at: at,
    })
    .eq("id", r.id);
  await admin
    .from("contacts")
    .update({ status: bounce ? "bounced" : "complained", status_at: at })
    .eq("id", r.contact_id);
  await skipQueued(admin, r.contact_id, bounce ? "bounced" : "complained", at);
  if (email) {
    await admin
      .from("survey_suppressions")
      .upsert(
        { email_hash: emailHash(email), reason: bounce ? "bounced" : "complained" },
        { onConflict: "email_hash", ignoreDuplicates: true },
      );
  }
  return true;
}

/** Queued emails to this contact in any send are dropped. */
async function skipQueued(admin: Client, contactId: string, reason: string, at: string) {
  await admin
    .from("survey_send_recipients")
    .update({ status: "skipped", skip_reason: reason, last_change_at: at })
    .eq("contact_id", contactId)
    .eq("status", "queued");
}

/** Opened (approximate: some mail apps and filters open everything). */
export async function markOpened(admin: Client, recipientId: string, now = new Date()) {
  const at = now.toISOString();
  await admin
    .from("survey_send_recipients")
    .update({ status: "opened", opened_at: at, last_change_at: at })
    .eq("id", recipientId)
    .eq("status", "sent");
}

/**
 * Unsubscribes the recipient's contact from the whole workspace: no
 * more surveys from it, whatever the list. Returns the workspace's name
 * for "You won't get more surveys from Lotus Fibre."
 */
export async function unsubscribe(
  admin: Client,
  recipientId: string,
  now = new Date(),
): Promise<{ workspaceName: string } | null> {
  const { data: r } = await admin
    .from("survey_send_recipients")
    .select("id, contact_id, workspace_id, status, workspaces(name), contacts(status)")
    .eq("id", recipientId)
    .maybeSingle();
  if (!r) return null;
  const at = now.toISOString();
  const contactStatus = (r.contacts as unknown as { status: string } | null)?.status;
  if (contactStatus === "active") {
    await admin
      .from("contacts")
      .update({ status: "unsubscribed", status_at: at })
      .eq("id", r.contact_id);
  }
  // Someone who already answered stays Completed; they just get nothing more.
  if (!["unsubscribed", "bounced", "completed"].includes(r.status)) {
    await admin
      .from("survey_send_recipients")
      .update({ status: "unsubscribed", last_change_at: at })
      .eq("id", r.id);
  }
  await skipQueued(admin, r.contact_id, "unsubscribed", at);
  return {
    workspaceName:
      (r.workspaces as unknown as { name: string } | null)?.name ?? "this sender",
  };
}

/** The workspace an unsubscribe link belongs to, for its page. */
export async function unsubscribeTarget(
  admin: Client,
  recipientId: string,
): Promise<{ workspaceName: string; done: boolean } | null> {
  const { data: r } = await admin
    .from("survey_send_recipients")
    .select("workspaces(name), contacts(status)")
    .eq("id", recipientId)
    .maybeSingle();
  if (!r) return null;
  return {
    workspaceName:
      (r.workspaces as unknown as { name: string } | null)?.name ?? "this sender",
    done: (r.contacts as unknown as { status: string } | null)?.status !== "active",
  };
}
