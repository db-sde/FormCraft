import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { defaultSender } from "@/domains/notifications/mailer";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { hostOfUrl } from "./url-host";

type Client = SupabaseClient<Database>;

/**
 * Tells the form's owner that a webhook paused itself after 20 failed
 * attempts in a row (other screens §4). Best effort: without a sender,
 * the paused badge on the Integrations page is how they find out.
 */
export async function sendWebhookPausedEmail(
  admin: Client,
  endpointId: string,
): Promise<boolean> {
  const send = defaultSender();
  if (!send) return false;
  const { data: endpoint } = await admin
    .from("webhook_endpoints")
    .select("url, config, form_id, forms(title, workspace_id, workspaces(owner_id))")
    .eq("id", endpointId)
    .maybeSingle();
  const form = endpoint?.forms as
    | { title: string; workspace_id: string; workspaces: { owner_id: string } | null }
    | null
    | undefined;
  if (!endpoint || !form?.workspaces) return false;
  const { data: owner } = await admin
    .from("profiles")
    .select("email")
    .eq("id", form.workspaces.owner_id)
    .maybeSingle();
  if (!owner?.email) return false;

  const name =
    typeof (endpoint.config as { name?: unknown } | null)?.name === "string"
      ? (endpoint.config as { name: string }).name
      : hostOfUrl(endpoint.url);
  const link = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/forms/${endpoint.form_id}/integrations?section=webhooks&webhook=${endpointId}`;
  const subject = `Webhook paused: ${name} on ${form.title}`;
  const body = `The webhook ${name} on ${form.title} failed 20 times in a row, so FormCraft paused it. Responses are still saved. Check the delivery log for what your endpoint answered, fix it, then turn the webhook back on.`;
  const result = await send({
    to: [owner.email],
    subject,
    html: renderEmailHtml({
      tag: "Webhook paused",
      tagColor: "#f08a6c",
      title: `${name} is paused`,
      body,
      button: { label: "Open the delivery log", href: link },
      fine: "You're getting this because you own this form.",
      sentTo: owner.email,
    }),
    text: `${body}\n\nOpen the delivery log: ${link}`,
    idempotencyKey: `webhook-paused:${endpointId}:${new Date().toISOString().slice(0, 13)}`,
  });
  return result.ok;
}
