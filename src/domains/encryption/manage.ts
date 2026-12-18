import "server-only";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { fingerprintOf } from "./crypto";
import {
  EncryptionSettings,
  GrantInputSchema,
  KeyInputSchema,
  FormKeyInputSchema,
  LAST_READER_MESSAGE,
  downgradeMessage,
  encryptableQuestions,
  encryptionDowngrade,
  publishDowngradeMessage,
  readEncryptionSettings,
  type EncryptionContext,
} from "./rules";
import { EXPORT_LIMIT } from "./limits";
import { encryptionContext, formEncryption } from "./state";
import {
  EncryptionDbError,
  addGrants,
  newFormKey,
  removeAccess,
  saveMemberKey,
  type GrantInput,
  type KeyInput,
} from "./server";

/**
 * Encrypted forms (P3 spec 38): who may change what, checked on the
 * server before any write. Keys arrive already made in the member's
 * browser; the server checks their shape and fingerprint and that the
 * person asking may do it. It can't decrypt anything.
 *
 * - Anyone in the workspace sets up, changes, restores or resets their
 *   own personal key.
 * - Turning encryption on (with no form key yet) needs a publisher; they
 *   become its first reader.
 * - Everything after that (settings, sharing, rotating) needs a
 *   publisher who is on the list; sharing needs only to be on the list
 *   (they share from their own browser). Turning it off with nobody left
 *   on the list is allowed, so a form is never stuck.
 * - Owners and admins may remove someone's access (they can't read it).
 */

type Client = SupabaseClient<Database>;

/** Rows per request: the API's own cap (max_rows) is 1,000. */
const EXPORT_PAGE = 1000;
/** Responses per answers query (kept short for the URL). */
const ANSWER_CHUNK = 200;

const z_grantsWithKey = GrantInputSchema.extend({ formKeyId: z.string().uuid() })
  .array()
  .min(1)
  .max(200);

export class EncryptionError extends Error {
  constructor(
    message: string,
    public code = "refused",
  ) {
    super(message);
  }
}

function friendly(error: unknown): never {
  if (error instanceof EncryptionError) throw error;
  if (error instanceof EncryptionDbError) {
    const messages: Record<string, string> = {
      last_reader: LAST_READER_MESSAGE,
      key_exists: "You already have a key. Change its passphrase instead.",
      no_key: "Set up your key first.",
      different_key: "That recovery file is for a different key.",
      member_without_key: "That person hasn't set up their key yet.",
      not_a_member: "That person isn't in this workspace.",
      no_readers: LAST_READER_MESSAGE,
      wrong_form_key: "That key isn't this form's.",
      form_not_found: "This form doesn't exist any more.",
    };
    throw new EncryptionError(
      messages[error.code] ?? "Couldn't save that. Try again.",
      error.code,
    );
  }
  throw error;
}

/** The key's public half must give the fingerprint it claims. */
async function checkedKey(raw: unknown): Promise<KeyInput> {
  const parsed = KeyInputSchema.safeParse(raw);
  if (!parsed.success) throw new EncryptionError("That key isn't valid.", "invalid");
  if ((await fingerprintOf(parsed.data.publicKey)) !== parsed.data.fingerprint)
    throw new EncryptionError("That key's fingerprint doesn't match.", "invalid");
  return parsed.data;
}

async function checkedFormKey(raw: unknown) {
  const parsed = FormKeyInputSchema.safeParse(raw);
  if (!parsed.success) throw new EncryptionError("That key isn't valid.", "invalid");
  if ((await fingerprintOf(parsed.data.publicKey)) !== parsed.data.fingerprint)
    throw new EncryptionError("That key's fingerprint doesn't match.", "invalid");
  return parsed.data;
}

function checkedGrants(raw: unknown): GrantInput[] {
  const parsed = GrantInputSchema.array().min(1).max(200).safeParse(raw);
  if (!parsed.success) throw new EncryptionError("Those keys aren't valid.", "invalid");
  return parsed.data;
}

// --- personal keys -------------------------------------------------------------

export async function saveOwnKey(
  admin: Client,
  input: {
    workspaceId: string;
    memberId: string;
    key: unknown;
    mode: "setup" | "rewrap" | "reset";
  },
): Promise<{ removedGrants: number; fingerprint: string }> {
  const key = await checkedKey(input.key);
  try {
    const { removedGrants } = await saveMemberKey(admin, {
      workspaceId: input.workspaceId,
      memberId: input.memberId,
      key,
      mode: input.mode,
    });
    return { removedGrants, fingerprint: key.fingerprint };
  } catch (error) {
    friendly(error);
  }
}

// --- who can read --------------------------------------------------------------

/** Holds a wrapped copy of the form's active key. */
export async function isReader(
  admin: Client,
  formId: string,
  memberId: string,
): Promise<boolean> {
  const { data } = await admin
    .from("form_key_grants")
    .select("member_id, form_keys!inner(form_id, status)")
    .eq("member_id", memberId)
    .eq("form_keys.form_id", formId)
    .eq("form_keys.status", "active")
    .maybeSingle();
  return !!data;
}

export async function activeReaders(admin: Client, formId: string): Promise<string[]> {
  const { data } = await admin
    .from("form_key_grants")
    .select("member_id, form_keys!inner(form_id, status)")
    .eq("form_keys.form_id", formId)
    .eq("form_keys.status", "active");
  return (data ?? []).map((g) => g.member_id);
}

// --- settings ------------------------------------------------------------------

/** The form's newest schema (the draft, else what's live). */
export async function latestSchema(
  admin: Client,
  formId: string,
): Promise<FormSchemaV1 | null> {
  const { data } = await admin
    .from("form_versions")
    .select("schema, status")
    .eq("form_id", formId)
    .in("status", ["draft", "published"]);
  const row = data?.find((v) => v.status === "draft") ?? data?.[0];
  return row ? parseFormSchema(row.schema) : null;
}

/** Chosen questions must exist and be encryptable. */
export function settingsProblem(
  schema: FormSchemaV1 | null,
  settings: EncryptionSettings,
  context: EncryptionContext,
): string | null {
  if (!settings.enabled) return null;
  if (!settings.acknowledged)
    return 'Tick "I understand" to say you\'ve read what stops working.';
  if (!schema) return "Add questions to the form first.";
  const rows = new Map(encryptableQuestions(schema, context).map((r) => [r.id, r]));
  if (settings.scope === "chosen") {
    if (settings.questionIds.length === 0) return "Choose at least one question.";
    for (const id of settings.questionIds) {
      const row = rows.get(id);
      if (!row) return "One of the chosen questions isn't on the form any more.";
      if (row.reason) return `“${row.label}” can't be encrypted: ${row.reason}`;
    }
  } else if (![...rows.values()].some((r) => r.reason === null)) {
    return "None of this form's questions can be encrypted.";
  }
  return null;
}

async function cleanSettings(
  admin: Client,
  formId: string,
  raw: unknown,
): Promise<EncryptionSettings> {
  const parsed = EncryptionSettings.safeParse(raw);
  if (!parsed.success)
    throw new EncryptionError("Check the settings and try again.", "invalid");
  const settings = {
    ...parsed.data,
    questionIds: [...new Set(parsed.data.questionIds)],
    changedAt: new Date().toISOString(),
  };
  const schema = await latestSchema(admin, formId);
  const problem = settingsProblem(
    schema,
    settings,
    schema ? await encryptionContext(admin, formId, schema) : {},
  );
  if (problem) throw new EncryptionError(problem, "invalid");
  // Chat-agent forms (P3 spec 51) send answers through the server's AI,
  // so a form set to chat style can't be encrypted.
  if (settings.enabled) {
    const { data: form } = await admin
      .from("forms")
      .select("chat_agent")
      .eq("id", formId)
      .maybeSingle();
    if (form?.chat_agent != null)
      throw new EncryptionError(
        "This form is set to chat style, which the server needs to read. Switch it to the classic form first.",
        "invalid",
      );
  }
  return settings;
}

/**
 * Turning encryption on for the first time: the form's first key pair,
 * shared with the person turning it on, and the settings, together.
 */
export async function turnOn(
  admin: Client,
  input: {
    formId: string;
    actorId: string;
    settings: unknown;
    key: unknown;
    grant: unknown;
  },
): Promise<{ version: number }> {
  const state = await formEncryption(admin, input.formId);
  if (state.active)
    throw new EncryptionError(
      "This form already has a key. Change its settings instead.",
      "exists",
    );
  const settings = await cleanSettings(admin, input.formId, {
    ...(input.settings as object),
    enabled: true,
  });
  const key = await checkedFormKey(input.key);
  const [grant] = checkedGrants([input.grant]);
  if (grant.memberId !== input.actorId)
    throw new EncryptionError("Share the key with yourself first.", "invalid");
  try {
    const made = await newFormKey(admin, {
      formId: input.formId,
      actorId: input.actorId,
      key,
      grants: [grant],
      settings,
    });
    return { version: made.version };
  } catch (error) {
    friendly(error);
  }
}

/** Changing what's encrypted, the relock time, or turning it off. */
export async function saveSettings(
  admin: Client,
  input: { formId: string; actorId: string; settings: unknown },
): Promise<{ settings: EncryptionSettings; was: EncryptionSettings | null }> {
  const state = await formEncryption(admin, input.formId);
  if (!state.active) throw new EncryptionError("Turn encryption on first.", "no_key");
  const settings = await cleanSettings(admin, input.formId, input.settings);
  const reader = await isReader(admin, input.formId, input.actorId);
  const nobody = (await activeReaders(admin, input.formId)).length === 0;
  if (!reader && !(nobody && !settings.enabled))
    throw new EncryptionError(
      "Only people who can read this form's answers can change its encryption.",
      "not_reader",
    );
  const { error } = await admin
    .from("forms")
    .update({ encryption: settings as never })
    .eq("id", input.formId);
  if (error) throw error;
  return { settings, was: state.settings };
}

/** Sharing the form's keys (each version the sharer holds) with more
 * people: wrapped in the sharer's browser. */
export async function share(
  admin: Client,
  input: {
    formId: string;
    workspaceId: string;
    actorId: string;
    grants: unknown;
  },
): Promise<{ memberIds: string[]; added: number }> {
  if (!(await isReader(admin, input.formId, input.actorId)))
    throw new EncryptionError(
      "Only people who can read this form's answers can share them.",
      "not_reader",
    );
  const parsed = z_grantsWithKey.safeParse(input.grants);
  if (!parsed.success) throw new EncryptionError("Those keys aren't valid.", "invalid");
  // Only versions the sharer holds.
  const { data: held } = await admin
    .from("form_key_grants")
    .select("form_key_id, form_keys!inner(form_id)")
    .eq("member_id", input.actorId)
    .eq("form_keys.form_id", input.formId);
  const heldIds = new Set((held ?? []).map((h) => h.form_key_id));
  if (parsed.data.some((g) => !heldIds.has(g.formKeyId)))
    throw new EncryptionError("You can only share keys you hold.", "invalid");
  let added = 0;
  try {
    // A copy someone already holds is kept: the server can't tell a good
    // wrap from a bad one, so nobody's access is replaced by another's.
    added = await addGrants(admin, {
      formId: input.formId,
      actorId: input.actorId,
      grants: parsed.data,
    });
  } catch (error) {
    friendly(error);
  }
  return { memberIds: [...new Set(parsed.data.map((g) => g.memberId))], added };
}

/** Removing someone's access: every wrapped copy for this form goes. */
export async function remove(
  admin: Client,
  input: { formId: string; actorId: string; memberId: string; isAdmin: boolean },
): Promise<number> {
  if (!input.isAdmin && !(await isReader(admin, input.formId, input.actorId)))
    throw new EncryptionError(
      "Only people who can read this form's answers, or an admin, can remove access.",
      "not_reader",
    );
  try {
    return await removeAccess(admin, input.formId, input.memberId);
  } catch (error) {
    friendly(error);
  }
}

/** "Rotate the form key": a new key pair for future responses, shared
 * again with everyone still on the list. Old responses keep theirs. */
export async function rotate(
  admin: Client,
  input: { formId: string; actorId: string; key: unknown; grants: unknown },
): Promise<{ version: number }> {
  if (!(await isReader(admin, input.formId, input.actorId)))
    throw new EncryptionError(
      "Only people who can read this form's answers can rotate its key.",
      "not_reader",
    );
  const key = await checkedFormKey(input.key);
  const grants = checkedGrants(input.grants);
  const readers = new Set(await activeReaders(admin, input.formId));
  const given = new Set(grants.map((g) => g.memberId));
  if (readers.size !== given.size || [...readers].some((id) => !given.has(id)))
    throw new EncryptionError(
      "The list changed meanwhile. Reload the page and rotate again.",
      "stale",
    );
  try {
    const made = await newFormKey(admin, {
      formId: input.formId,
      actorId: input.actorId,
      key,
      grants,
    });
    return { version: made.version };
  } catch (error) {
    friendly(error);
  }
}

// --- reading -------------------------------------------------------------------

export type ExportRow = {
  id: string;
  completedAt: string | null;
  formVersionId: string;
  answers: Record<string, unknown>;
  envelope: unknown;
};

/** The completed responses for a decrypted export (up to 10,000, newest
 * first, tests left out): plain answers and the ciphertext. */
export async function exportRows(
  admin: Client,
  formId: string,
): Promise<{ rows: ExportRow[]; truncated: boolean }> {
  // Paged: the API returns at most 1,000 rows a request (max_rows).
  const list: {
    id: string;
    completed_at: string | null;
    form_version_id: string;
    encrypted_payload: unknown;
  }[] = [];
  for (let from = 0; list.length <= EXPORT_LIMIT; from += EXPORT_PAGE) {
    const { data, error } = await admin
      .from("responses")
      .select("id, completed_at, form_version_id, encrypted_payload")
      .eq("form_id", formId)
      .eq("status", "completed")
      .eq("is_test", false)
      .eq("spam_suspected", false)
      .order("completed_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, Math.min(from + EXPORT_PAGE, EXPORT_LIMIT + 1) - 1);
    if (error) throw error;
    list.push(...(data ?? []));
    if ((data ?? []).length < EXPORT_PAGE) break;
  }
  const truncated = list.length > EXPORT_LIMIT;
  const kept = list.slice(0, EXPORT_LIMIT);
  const answers = new Map<string, Record<string, unknown>>();
  const ids = kept.map((r) => r.id);
  for (let i = 0; i < ids.length; i += ANSWER_CHUNK) {
    const chunk = ids.slice(i, i + ANSWER_CHUNK);
    for (let from = 0; ; from += EXPORT_PAGE) {
      const { data: rows, error: answersError } = await admin
        .from("answers")
        .select("response_id, question_id, value")
        .in("response_id", chunk)
        .order("response_id", { ascending: true })
        .order("question_id", { ascending: true })
        .range(from, from + EXPORT_PAGE - 1);
      if (answersError) throw answersError;
      for (const a of rows ?? []) {
        const map = answers.get(a.response_id) ?? {};
        map[a.question_id] = a.value;
        answers.set(a.response_id, map);
      }
      if ((rows ?? []).length < EXPORT_PAGE) break;
    }
  }
  return {
    rows: kept.map((r) => ({
      id: r.id,
      completedAt: r.completed_at,
      formVersionId: r.form_version_id,
      answers: answers.get(r.id) ?? {},
      envelope: r.encrypted_payload,
    })),
    truncated,
  };
}

/**
 * Fail closed (P3 spec 38): a change elsewhere that would stop encrypting
 * a question this form encrypts is refused, never applied quietly.
 * `context`: another setting about to use a question (the confirmation
 * email's recipient, the portal's sign-in email, duplicate blocking's
 * question, the payment's amount), checked against the live form and the
 * draft. `publish`: the draft about to go live, against the live form.
 * The message to show, or null when nothing changes for encryption.
 */
export async function encryptionConflict(
  admin: Client,
  formId: string,
  change: { context?: Partial<EncryptionContext>; publish?: true },
): Promise<string | null> {
  const { data: form } = await admin
    .from("forms")
    .select("encryption")
    .eq("id", formId)
    .maybeSingle();
  const settings = readEncryptionSettings(form?.encryption);
  if (!settings?.enabled) return null;
  const { data: versions } = await admin
    .from("form_versions")
    .select("schema, status")
    .eq("form_id", formId)
    .in("status", ["draft", "published"]);
  const live = versions?.find((v) => v.status === "published");
  const draft = versions?.find((v) => v.status === "draft");
  const withContext = async (raw: unknown) => {
    const schema = parseFormSchema(raw);
    return { schema, context: await encryptionContext(admin, formId, schema) };
  };
  if (change.publish) {
    if (!draft) return null;
    const found = encryptionDowngrade(
      settings,
      live ? await withContext(live.schema) : null,
      await withContext(draft.schema),
    );
    return found ? publishDowngradeMessage(found) : null;
  }
  for (const version of [live, draft]) {
    if (!version) continue;
    const before = await withContext(version.schema);
    const found = encryptionDowngrade(settings, before, {
      schema: before.schema,
      context: { ...before.context, ...change.context },
    });
    if (found) return downgradeMessage(found);
  }
  return null;
}

/** Is the form encrypting answers now? */
export async function encryptionOn(admin: Client, formId: string): Promise<boolean> {
  const { data } = await admin
    .from("forms")
    .select("encryption")
    .eq("id", formId)
    .maybeSingle();
  return readEncryptionSettings(data?.encryption)?.enabled === true;
}
