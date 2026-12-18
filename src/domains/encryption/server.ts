import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { PublicJwk } from "./crypto";
import { readEncryptionSettings, type EncryptionSettings } from "./rules";
import type { FormKeyring } from "./state";
export * from "./state";

/**
 * Encrypted forms (P3 spec 38): reading and writing keys, grants and
 * settings. Service-role client; callers check who is asking first.
 * Nothing here can decrypt: the server only ever holds public keys,
 * passphrase-locked private keys, wrapped form keys and ciphertext.
 */

type Client = SupabaseClient<Database>;

/** Is this form encrypting anything now? (Turns off edit-after-submit,
 * custom code and third-party scripts.) */
export async function isEncryptedForm(admin: Client, formId: string): Promise<boolean> {
  const { data } = await admin
    .from("forms")
    .select("encryption")
    .eq("id", formId)
    .maybeSingle();
  return readEncryptionSettings(data?.encryption)?.enabled === true;
}

export async function keyring(
  admin: Client,
  workspaceId: string,
  memberId: string,
  formId: string | null,
): Promise<FormKeyring> {
  const { data, error } = await admin.rpc("encryption_keyring", {
    p_workspace_id: workspaceId,
    p_member_id: memberId,
    ...(formId ? { p_form_id: formId } : {}),
  });
  if (error) throw error;
  const value = (data ?? {}) as unknown as FormKeyring;
  return { memberKey: value.memberKey ?? null, grants: value.grants ?? [] };
}

export type EncryptionMember = {
  id: string;
  name: string;
  email: string;
  role: string;
  fingerprint: string | null;
  /** Their personal key's public half, to wrap the form key for them. */
  publicKey: PublicJwk | null;
  keyCreatedAt: string | null;
  canRead: boolean;
};

/** Workspace members, their key fingerprints and whether they can read
 * this form's answers now (a grant on the active key). */
export async function encryptionMembers(
  admin: Client,
  workspaceId: string,
  activeKeyId: string | null,
): Promise<EncryptionMember[]> {
  const [{ data: members }, { data: keys }, { data: grants }] = await Promise.all([
    admin
      .from("workspace_members")
      .select("user_id, role, profiles(full_name, email)")
      .eq("workspace_id", workspaceId)
      .order("created_at"),
    admin
      .from("member_keys")
      .select("member_id, fingerprint, public_key, created_at")
      .eq("workspace_id", workspaceId),
    activeKeyId
      ? admin.from("form_key_grants").select("member_id").eq("form_key_id", activeKeyId)
      : Promise.resolve({ data: [] as { member_id: string }[] }),
  ]);
  const memberKeys = new Map((keys ?? []).map((k) => [k.member_id, k]));
  const readers = new Set((grants ?? []).map((g) => g.member_id));
  return (members ?? []).map((m) => {
    const p = m.profiles as { full_name: string | null; email: string } | null;
    return {
      id: m.user_id,
      name: p?.full_name || p?.email || "Teammate",
      email: p?.email ?? "",
      role: m.role,
      fingerprint: memberKeys.get(m.user_id)?.fingerprint ?? null,
      publicKey:
        (memberKeys.get(m.user_id)?.public_key as unknown as PublicJwk | undefined) ??
        null,
      keyCreatedAt: memberKeys.get(m.user_id)?.created_at ?? null,
      canRead: readers.has(m.user_id),
    };
  });
}

/** Completed responses received before encryption was turned on (or of
 * the form at all without encryption): they stay readable. */
export async function plainResponseCount(admin: Client, formId: string): Promise<number> {
  const { count } = await admin
    .from("responses")
    .select("id", { count: "exact", head: true })
    .eq("form_id", formId)
    .eq("status", "completed")
    .eq("is_test", false)
    .is("encrypted_question_ids", null);
  return count ?? 0;
}

export type KeyInput = {
  publicKey: PublicJwk;
  encryptedPrivateKey: string;
  salt: string;
  iterations: number;
  iv: string;
  fingerprint: string;
};

export async function saveMemberKey(
  admin: Client,
  input: {
    workspaceId: string;
    memberId: string;
    key: KeyInput;
    mode: "setup" | "rewrap" | "reset";
  },
): Promise<{ removedGrants: number }> {
  const { data, error } = await admin.rpc("encryption_save_member_key", {
    p_workspace_id: input.workspaceId,
    p_member_id: input.memberId,
    p_key: input.key as unknown as Json,
    p_mode: input.mode,
  });
  if (error) throw new EncryptionDbError(error.message);
  return {
    removedGrants: Number((data as { removedGrants?: number })?.removedGrants ?? 0),
  };
}

export type GrantInput = {
  memberId: string;
  wrapped: string;
  epk: PublicJwk;
  iv: string;
};

export async function newFormKey(
  admin: Client,
  input: {
    formId: string;
    actorId: string;
    key: { publicKey: PublicJwk; fingerprint: string };
    grants: GrantInput[];
    settings?: EncryptionSettings;
  },
): Promise<{ id: string; version: number }> {
  const { data, error } = await admin.rpc("encryption_new_form_key", {
    p_form_id: input.formId,
    p_actor: input.actorId,
    p_key: input.key as unknown as Json,
    p_grants: input.grants as unknown as Json,
    ...(input.settings ? { p_settings: input.settings as unknown as Json } : {}),
  });
  if (error) throw new EncryptionDbError(error.message);
  return data as unknown as { id: string; version: number };
}

export async function addGrants(
  admin: Client,
  input: {
    formId: string;
    actorId: string;
    grants: (GrantInput & { formKeyId: string })[];
  },
): Promise<number> {
  const { data, error } = await admin.rpc("encryption_add_grants", {
    p_form_id: input.formId,
    p_actor: input.actorId,
    p_grants: input.grants as unknown as Json,
  });
  if (error) throw new EncryptionDbError(error.message);
  return Number(data ?? 0);
}

export async function removeAccess(
  admin: Client,
  formId: string,
  memberId: string,
): Promise<number> {
  const { data, error } = await admin.rpc("encryption_remove_access", {
    p_form_id: formId,
    p_member_id: memberId,
  });
  if (error) throw new EncryptionDbError(error.message);
  return Number(data ?? 0);
}

/** A database refusal, by its code word (last_reader, key_exists, ...). */
export class EncryptionDbError extends Error {
  code: string;
  constructor(message: string) {
    super(message);
    this.code =
      /\b(last_reader|key_exists|no_key|different_key|member_without_key|not_a_member|no_readers|wrong_form_key|form_not_found)\b/.exec(
        message,
      )?.[1] ?? "unknown";
  }
}
