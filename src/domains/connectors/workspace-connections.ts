import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { decryptJson, encryptJson, type EncryptedPayload } from "@/lib/crypto/encryption";
import { revokeToken, sheetsContext, type OAuthTokens } from "@/domains/sheets";
import { connectionContext, revokeConnection } from "./framework";
import { appInfo } from "./catalog";
import { OAUTH_PROVIDERS, type Tokens } from "./oauth";
import { adminEmails } from "./upkeep";
import { defaultSender, type Send } from "@/domains/notifications/mailer";
import { renderEmailHtml } from "@/domains/notifications/email-layout";

type Client = SupabaseClient<Database>;

/**
 * Every account a workspace has connected by signing in to another app
 * (bug list HF-84: a Google account connected for Sheets couldn't be
 * seen or removed). Two stores: the app connections (Airtable,
 * Salesforce, Google Sheets for choices, Drive, a shared calendar…) and
 * the older per-form Google Sheets export. Never a token, only the
 * account's label and the forms that use it.
 */
export type OAuthConnection = {
  /** `app:<connection id>` or `sheets` (the per-form export). */
  key: string;
  name: string;
  account: string | null;
  needsReconnect: boolean;
  forms: { id: string; title: string }[];
};

const GOOGLE = new Set(["google_calendar", "google_drive", "google_sheets"]);

function nameOf(provider: string): string {
  return OAUTH_PROVIDERS[provider]?.label ?? appInfo(provider)?.label ?? provider;
}

export async function listOAuthConnections(
  admin: Client,
  workspaceId: string,
): Promise<OAuthConnection[]> {
  const [{ data: apps }, { data: sheets }, { data: forms }] = await Promise.all([
    admin
      .from("connector_connections")
      .select("id, provider, label, status")
      .eq("workspace_id", workspaceId)
      .is("user_id", null)
      .neq("status", "revoked")
      .order("created_at"),
    admin
      .from("sheets_connections")
      .select("form_id, disconnected_at")
      .eq("workspace_id", workspaceId)
      .is("disconnected_at", null),
    admin
      .from("forms")
      .select("id, title")
      .eq("workspace_id", workspaceId)
      .is("deleted_at", null),
  ]);
  const titles = new Map((forms ?? []).map((f) => [f.id, f.title]));
  const formIds = [...titles.keys()];
  const [{ data: links }, { data: choices }, { data: prefills }] = await Promise.all([
    formIds.length
      ? admin.from("connector_links").select("form_id, provider").in("form_id", formIds)
      : Promise.resolve({ data: [] as { form_id: string; provider: string }[] }),
    // Choices and prefill from a sheet or table (P2 spec 11) use one too.
    admin
      .from("choice_sources")
      .select("form_id, connection_id")
      .eq("workspace_id", workspaceId),
    admin
      .from("prefill_sources")
      .select("form_id, connection_id")
      .eq("workspace_id", workspaceId),
  ]);
  const sourceForms = (connectionId: string) =>
    [...(choices ?? []), ...(prefills ?? [])]
      .filter((r) => r.connection_id === connectionId && r.form_id)
      .map((r) => r.form_id as string);
  const formsOf = (ids: string[]) =>
    [...new Set(ids)]
      .filter((id) => titles.has(id))
      .map((id) => ({ id, title: titles.get(id) || "Untitled form" }))
      .sort((a, b) => a.title.localeCompare(b.title));

  const out: OAuthConnection[] = (apps ?? [])
    // Payments and keys have their own section; only sign-in connections.
    .filter((c) => OAUTH_PROVIDERS[c.provider])
    .map((c) => ({
      key: `app:${c.id}`,
      name: nameOf(c.provider),
      account: c.label,
      needsReconnect: c.status === "invalid",
      forms: formsOf([
        ...(links ?? []).filter((l) => l.provider === c.provider).map((l) => l.form_id),
        ...sourceForms(c.id),
      ]),
    }));
  if (sheets?.length) {
    out.push({
      key: "sheets",
      name: "Google Sheets (response export)",
      account: null,
      needsReconnect: false,
      forms: formsOf(sheets.map((s) => s.form_id)),
    });
  }
  return out;
}

/**
 * Disconnects one: the provider is asked to revoke the token (Google),
 * our copy is discarded, and every form that used it stops sending to
 * it and shows "Reconnect". Returns the forms affected, for the notice.
 */
export async function disconnectOAuth(
  admin: Client,
  workspaceId: string,
  key: string,
  revoke: (token: string) => Promise<boolean> = revokeToken,
): Promise<{ name: string; forms: string[] } | null> {
  const list = await listOAuthConnections(admin, workspaceId);
  const found = list.find((c) => c.key === key);
  if (!found) return null;
  const forms = found.forms.map((f) => f.id);

  if (key === "sheets") {
    const { data: rows } = await admin
      .from("sheets_connections")
      .select("id, form_id, encrypted_tokens")
      .eq("workspace_id", workspaceId)
      .is("disconnected_at", null);
    for (const row of rows ?? []) {
      try {
        const tokens = decryptJson<OAuthTokens>(
          row.encrypted_tokens as unknown as EncryptedPayload,
          sheetsContext(row.form_id),
        );
        await revoke(tokens.refreshToken);
      } catch {
        // Unreadable tokens can't be revoked; they're discarded below.
      }
      // Kept (with its sheet) so the form can say "Reconnect".
      await admin
        .from("sheets_connections")
        .update({
          enabled: false,
          disconnected_at: new Date().toISOString(),
          encrypted_tokens: encryptJson(
            { accessToken: "", refreshToken: "", expiresAt: 0 },
            sheetsContext(row.form_id),
          ) as unknown as Json,
        })
        .eq("id", row.id);
      // What was waiting for it isn't sent with no account.
      await admin
        .from("sheets_sync_log")
        .update({ status: "skipped", last_error: "Disconnected" })
        .eq("connection_id", row.id)
        .in("status", ["pending", "failed"]);
    }
    return { name: found.name, forms };
  }

  const id = key.slice("app:".length);
  const { data: row } = await admin
    .from("connector_connections")
    .select("id, workspace_id, provider, user_id, encrypted")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!row) return null;
  if (GOOGLE.has(row.provider)) {
    try {
      const tokens = decryptJson<Tokens>(
        row.encrypted as unknown as EncryptedPayload,
        connectionContext(row),
      );
      await revoke(tokens.refreshToken || tokens.accessToken);
    } catch {
      // Discarded below either way.
    }
  }
  await revokeConnection(admin, row.id);
  if (forms.length) {
    await admin
      .from("connector_links")
      .update({ enabled: false, updated_at: new Date().toISOString() })
      .in("form_id", forms)
      .eq("provider", row.provider);
  }
  return { name: found.name, forms };
}

/**
 * The notice (HF-84): the workspace's owner and admins hear which forms
 * stopped sending, and that each form's page offers "Reconnect". Best
 * effort; the forms say so either way.
 */
export async function emailDisconnected(
  admin: Client,
  input: { workspaceId: string; name: string; formTitles: string[]; by: string | null },
  send: Send | null = defaultSender(),
): Promise<boolean> {
  if (!send || input.formTitles.length === 0) return false;
  const to = await adminEmails(admin, input.workspaceId);
  if (!to.length) return false;
  const href = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/settings?tab=connections`;
  const list = input.formTitles.slice(0, 10).join(", ");
  const more =
    input.formTitles.length > 10 ? ` and ${input.formTitles.length - 10} more` : "";
  const body = `${input.by ?? "Someone"} disconnected ${input.name} from your workspace, so these forms stopped sending to it: ${list}${more}. Responses are still saved in Haikuform. To start again, open a form's integrations and choose Reconnect.`;
  const result = await send({
    to,
    subject: `${input.name} was disconnected`,
    html: renderEmailHtml({
      tag: "Integration off",
      tagColor: "#fdecea",
      title: `${input.name} was disconnected`,
      body,
      button: { label: "Open Connections", href },
      fine: "You're getting this because you're an owner or admin of this workspace.",
      sentTo: to.join(", "),
    }),
    text: `${body}\n\nOpen Connections: ${href}`,
  });
  return result.ok;
}
