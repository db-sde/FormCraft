import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import {
  BUILDER_DRAFT_LINK,
  DEFAULT_TEST_SETTINGS,
  expiresAt,
  isActive,
  readTestSettings,
  TEST_LINKS_FULL,
  type TestExpiry,
  type TestLinkRow,
  type TestLinkSettings,
} from "./settings";

export * from "./settings";

type Client = SupabaseClient<Database>;

/**
 * Test links (P3 spec 55): a link that runs the form for real without
 * counting. Only the SHA-256 of a link's token is stored, so a link can
 * be copied only when it's made.
 */

/** 32 random bytes, base64url: 43 characters. */
export function newTestToken(): string {
  return randomBytes(32).toString("base64url");
}

export const TEST_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function hashTestToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export type ResolvedTestLink = TestLinkRow & {
  form: { slug: string; workspace_id: string };
};

/**
 * The link a token belongs to, when it still works: not revoked, not
 * expired, its form not in Trash. Anything else is null, and the page
 * says the link has expired.
 */
export async function resolveTestToken(
  admin: Client,
  token: string,
): Promise<ResolvedTestLink | null> {
  if (!TEST_TOKEN_PATTERN.test(token)) return null;
  const { data, error } = await admin
    .from("form_test_links")
    .select(
      "id, workspace_id, form_id, name, target, settings, expires_at, revoked_at, created_at, forms!inner(slug, workspace_id, deleted_at)",
    )
    .eq("token_hash", hashTestToken(token))
    .maybeSingle();
  if (error) throw error;
  if (!data || !isActive(data)) return null;
  const form = data.forms as {
    slug: string;
    workspace_id: string;
    deleted_at: string | null;
  };
  if (form.deleted_at || form.workspace_id !== data.workspace_id) return null;
  return {
    id: data.id,
    workspace_id: data.workspace_id,
    form_id: data.form_id,
    name: data.name,
    target: data.target === "draft" ? "draft" : "live",
    settings: readTestSettings(data.settings),
    expires_at: data.expires_at,
    revoked_at: data.revoked_at,
    created_at: data.created_at,
    form: { slug: form.slug, workspace_id: form.workspace_id },
  };
}

export type NewTestLink = {
  workspaceId: string;
  formId: string;
  name: string;
  target: "live" | "draft";
  expiry: TestExpiry;
  settings: TestLinkSettings;
  createdBy: string;
};

/** Makes a link; its token is returned this once and never again. */
export async function createTestLink(
  admin: Client,
  input: NewTestLink,
): Promise<{ ok: true; id: string; token: string } | { ok: false; message: string }> {
  const name = input.name.trim().slice(0, 60);
  if (!name) return { ok: false, message: "Give the link a name." };
  const token = newTestToken();
  const { data, error } = await admin
    .from("form_test_links")
    .insert({
      workspace_id: input.workspaceId,
      form_id: input.formId,
      name,
      token_hash: hashTestToken(token),
      target: input.target,
      settings: input.settings as unknown as Json,
      expires_at: expiresAt(input.expiry),
      created_by: input.createdBy,
    })
    .select("id")
    .single();
  if (error?.message.includes("test_links_limit"))
    return { ok: false, message: TEST_LINKS_FULL };
  if (error || !data)
    return { ok: false, message: "Couldn't make the link. Please try again." };
  return { ok: true, id: data.id, token };
}

export async function revokeTestLink(
  admin: Client,
  workspaceId: string,
  linkId: string,
): Promise<boolean> {
  const { data, error } = await admin
    .from("form_test_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", linkId)
    .eq("workspace_id", workspaceId)
    .is("revoked_at", null)
    .select("id");
  return !error && (data?.length ?? 0) > 0;
}

/**
 * "Test the draft" in the builder: a fresh 24-hour draft link. Tokens
 * aren't kept, so an earlier one can't be handed out again; this
 * member's earlier builder link is revoked instead, so repeated clicks
 * don't use up the form's five.
 */
export async function builderDraftLink(
  admin: Client,
  input: { workspaceId: string; formId: string; userId: string },
): Promise<{ ok: true; token: string } | { ok: false; message: string }> {
  await admin
    .from("form_test_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("form_id", input.formId)
    .eq("created_by", input.userId)
    .eq("name", BUILDER_DRAFT_LINK)
    .eq("target", "draft")
    .is("revoked_at", null);
  const made = await createTestLink(admin, {
    workspaceId: input.workspaceId,
    formId: input.formId,
    name: BUILDER_DRAFT_LINK,
    target: "draft",
    expiry: "24h",
    settings: DEFAULT_TEST_SETTINGS,
    createdBy: input.userId,
  });
  return made.ok ? { ok: true, token: made.token } : made;
}
