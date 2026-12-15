import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { defaultSender, type Send } from "@/domains/notifications/mailer";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { appInfo } from "./catalog";
import { connectorAllowed } from "./plans";
import { releaseHeldJobs, setLinkAutoPausedHandler } from "./framework";

type Client = SupabaseClient<Database>;

/**
 * The integration hub's background upkeep (P2 spec 1), run by the
 * connectors cron: emails about broken connections and paused links,
 * resuming links whose plan came back, and the 90-day clean-up.
 */

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL ?? "";
const label = (provider: string) => appInfo(provider)?.label ?? provider;

/** A workspace's owner and admins: who hears about broken connections. */
export async function adminEmails(admin: Client, workspaceId: string): Promise<string[]> {
  const { data } = await admin
    .from("workspace_members")
    .select("role, profiles(email)")
    .eq("workspace_id", workspaceId)
    .in("role", ["owner", "admin"]);
  const emails = (data ?? [])
    .map((m) => (m.profiles as { email?: string | null } | null)?.email ?? null)
    .filter((e): e is string => Boolean(e));
  return [...new Set(emails)];
}

/** Tells the form's owners that a link paused itself: after 20 failures
 * in a row, or because its list was deleted in the app (spec 2). Best
 * effort: the page shows the pause either way. */
export async function emailLinkPaused(
  admin: Client,
  linkId: string,
  send: Send | null = defaultSender(),
  reason: "auto_paused_failures" | "destination_missing" = "auto_paused_failures",
): Promise<boolean> {
  if (!send) return false;
  const { data: link } = await admin
    .from("connector_links")
    .select("provider, form_id, forms(title, workspace_id)")
    .eq("id", linkId)
    .maybeSingle();
  const form = link?.forms as { title: string; workspace_id: string } | null | undefined;
  if (!link || !form) return false;
  const to = await adminEmails(admin, form.workspace_id);
  if (!to.length) return false;
  const app = label(link.provider);
  const href = `${appUrl()}/forms/${link.form_id}/integrations?section=apps&app=${link.provider}`;
  const what = appInfo(link.provider)?.destination ?? "list";
  const body =
    reason === "destination_missing"
      ? `The ${app} ${what} that ${form.title} sends to was deleted (or Haikuform can no longer see it), so Haikuform paused sending there. Responses are still saved, and new ones wait. Pick another ${what} on the form's ${app} page, then resume: everything waiting goes out.`
      : `Sending ${form.title}'s responses to ${app} failed 20 times in a row, so Haikuform paused it. Responses are still saved, and new ones wait. Check the delivery log for what ${app} said, fix it, then resume: everything waiting goes out.`;
  const result = await send({
    to,
    subject:
      reason === "destination_missing"
        ? `Your ${app} ${what} was deleted`
        : `${app} paused on ${form.title}`,
    html: renderEmailHtml({
      tag: "Integration paused",
      tagColor: "#fdecea",
      title: `${app} is paused`,
      body,
      button: { label: "Open the delivery log", href },
      fine: "You're getting this because you're an owner or admin of this workspace.",
      sentTo: to.join(", "),
    }),
    text: `${body}\n\nOpen the delivery log: ${href}`,
    idempotencyKey: `link-paused:${reason}:${linkId}:${new Date().toISOString().slice(0, 10)}`,
  });
  return result.ok;
}

setLinkAutoPausedHandler(async (admin, linkId, reason) => {
  await emailLinkPaused(admin, linkId, defaultSender(), reason).catch(() => false);
});

/**
 * Emails a workspace's admins about each connection that needs
 * reconnecting, once a day until it's fixed (spec 1), with how many
 * responses are waiting for it.
 */
export async function emailBrokenConnections(
  admin: Client,
  options: { send?: Send | null; now?: number } = {},
): Promise<number> {
  const send = options.send === undefined ? defaultSender() : options.send;
  if (!send) return 0;
  const now = options.now ?? Date.now();
  const dayAgo = new Date(now - 23 * 60 * 60_000).toISOString();
  const { data: broken } = await admin
    .from("connector_connections")
    .select("id, workspace_id, provider, label, broken_at, alerted_at")
    .eq("status", "invalid")
    .is("user_id", null)
    .or(`alerted_at.is.null,alerted_at.lt.${dayAgo}`)
    .limit(100);
  let sent = 0;
  for (const c of broken ?? []) {
    // Only connections forms still use.
    const { data: links } = await admin
      .from("connector_links")
      .select("form_id, forms!inner(title, workspace_id)")
      .eq("provider", c.provider)
      .eq("enabled", true)
      .eq("forms.workspace_id", c.workspace_id)
      .limit(1);
    if (!links?.length) continue;
    const { count } = await admin
      .from("connector_jobs")
      .select("id", { count: "exact", head: true })
      .eq("connection_id", c.id)
      .eq("status", "held");
    const to = await adminEmails(admin, c.workspace_id);
    if (!to.length) continue;
    const app = label(c.provider);
    const waiting = count ?? 0;
    const href = `${appUrl()}/forms/${links[0].form_id}/integrations?section=apps&app=${c.provider}`;
    const body = `Haikuform can't reach ${app} with the workspace's connection${c.label ? ` (${c.label})` : ""}: its sign-in or key stopped working. ${waiting ? `${waiting} response${waiting === 1 ? " is" : "s are"} waiting to be sent. ` : ""}Reconnect it and they go out; nothing is lost if you do it within 7 days.`;
    const result = await send({
      to,
      subject: `${app} needs reconnecting`,
      html: renderEmailHtml({
        tag: "Connection broken",
        tagColor: "#fdecea",
        title: `Reconnect ${app}`,
        body,
        button: { label: `Reconnect ${app}`, href },
        fine: "You're getting this once a day until it's reconnected, because you're an owner or admin of this workspace.",
        sentTo: to.join(", "),
      }),
      text: `${body}\n\nReconnect: ${href}`,
      idempotencyKey: `connection-broken:${c.id}:${new Date(now).toISOString().slice(0, 10)}`,
    });
    if (result.ok) {
      sent += 1;
      await admin
        .from("connector_connections")
        .update({ alerted_at: new Date(now).toISOString() })
        .eq("id", c.id);
    }
  }
  return sent;
}

/** Links paused for the plan resume once the plan includes the app
 * again, and what waited goes out (spec 1: nothing is deleted). */
export async function resumePlanPaused(admin: Client): Promise<number> {
  const { data: held } = await admin
    .from("connector_jobs")
    .select("workspace_id, provider")
    .eq("status", "held")
    .eq("held_reason", "plan")
    .limit(1000);
  const { data: links } = await admin
    .from("connector_links")
    .select("id, provider, forms!inner(workspace_id)")
    .eq("paused_reason", "plan")
    .limit(1000);
  const pairs = new Map<string, { workspaceId: string; provider: string }>();
  for (const j of held ?? [])
    pairs.set(`${j.workspace_id}:${j.provider}`, {
      workspaceId: j.workspace_id,
      provider: j.provider,
    });
  for (const l of links ?? []) {
    const ws = (l.forms as { workspace_id: string } | null)?.workspace_id;
    if (ws) pairs.set(`${ws}:${l.provider}`, { workspaceId: ws, provider: l.provider });
  }
  let resumed = 0;
  for (const p of pairs.values()) {
    if (!(await connectorAllowed(admin, p.workspaceId, p.provider))) continue;
    const ids = (links ?? [])
      .filter(
        (l) =>
          l.provider === p.provider &&
          (l.forms as { workspace_id: string } | null)?.workspace_id === p.workspaceId,
      )
      .map((l) => l.id);
    if (ids.length)
      await admin
        .from("connector_links")
        .update({ paused_reason: null, paused_at: null })
        .in("id", ids)
        .eq("paused_reason", "plan");
    resumed += await releaseHeldJobs(admin, { ...p, reason: "plan" });
  }
  return resumed;
}

/** Deletes response deliveries over 90 days old (spec 1). */
export async function purgeOldDeliveries(admin: Client): Promise<number> {
  const { data } = await admin.rpc("purge_old_connector_deliveries", { p_limit: 5000 });
  return data ?? 0;
}
