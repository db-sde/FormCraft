import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { parseFormSchema } from "@/domains/forms/schema";
import { matchQuestion, readDuplicateBlocking } from "@/domains/forms/duplicate-blocking";
import { readPaymentConfig } from "@/domains/payments/config";
import type { PublicJwk, StoredMemberKey, WrappedKey } from "./crypto";
import {
  calculationsReadingEncrypted,
  encryptedQuestionIds,
  readEncryptionSettings,
  type EncryptionContext,
  type EncryptionSettings,
  type FormKeyState,
} from "./rules";

/**
 * Encrypted forms (P3 spec 38): what a form encrypts and with which key,
 * read with the service role by the form page, the submit and partial
 * saves. Public keys and settings only: nothing here is secret.
 */

type Client = SupabaseClient<Database>;

export type ActiveFormKey = {
  id: string;
  version: number;
  publicKey: PublicJwk;
  fingerprint: string;
  createdAt: string;
};

export type FormKeyring = {
  memberKey: StoredMemberKey | null;
  grants: (WrappedKey & { formKeyId: string; version: number; status: string })[];
};

export async function formEncryption(
  admin: Client,
  formId: string,
): Promise<{
  settings: EncryptionSettings | null;
  active: ActiveFormKey | null;
  previous: { version: number; retiredAt: string } | null;
}> {
  const [{ data: form, error: formError }, { data: keys, error: keysError }] =
    await Promise.all([
      admin.from("forms").select("encryption").eq("id", formId).maybeSingle(),
      admin
        .from("form_keys")
        .select("id, version, public_key, fingerprint, status, retired_at, created_at")
        .eq("form_id", formId)
        .order("version", { ascending: false })
        .limit(2),
    ]);
  // Fails closed: a read that went wrong never looks like "not encrypted".
  if (formError) throw formError;
  if (keysError) throw keysError;
  const activeRow = (keys ?? []).find((k) => k.status === "active");
  const previousRow = (keys ?? []).find((k) => k.status === "retired" && k.retired_at);
  return {
    settings: readEncryptionSettings(form?.encryption),
    active: activeRow
      ? {
          id: activeRow.id,
          version: activeRow.version,
          publicKey: activeRow.public_key as unknown as PublicJwk,
          fingerprint: activeRow.fingerprint,
          createdAt: activeRow.created_at,
        }
      : null,
    previous: previousRow
      ? { version: previousRow.version, retiredAt: previousRow.retired_at! }
      : null,
  };
}

/** What else the form uses its questions for (sending email, the
 * portal, duplicate blocking, the payment amount). */
export async function encryptionContext(
  admin: Client,
  formId: string,
  schema: FormSchemaV1,
): Promise<EncryptionContext> {
  const [
    { data: confirmation, error: confirmationError },
    { data: portal, error: portalError },
    { data: form, error: formError },
  ] = await Promise.all([
    admin
      .from("confirmation_emails")
      .select("enabled, recipient_question_id")
      .eq("form_id", formId)
      .maybeSingle(),
    admin
      .from("portal_forms")
      .select("identity_question_id")
      .eq("form_id", formId)
      .maybeSingle(),
    admin
      .from("forms")
      .select("duplicate_blocking, payment_config")
      .eq("id", formId)
      .maybeSingle(),
  ]);
  if (confirmationError) throw confirmationError;
  if (portalError) throw portalError;
  if (formError) throw formError;
  return {
    confirmationRecipientId: confirmation?.enabled
      ? confirmation.recipient_question_id
      : null,
    portalIdentityId: portal?.identity_question_id ?? null,
    duplicateQuestionId:
      matchQuestion(schema, readDuplicateBlocking(form?.duplicate_blocking))?.id ?? null,
    paymentVariableId:
      readPaymentConfig(form?.payment_config ?? null)?.amountVariableId ?? null,
  };
}

/** What the form page tells the respondent's browser: the key to
 * encrypt with and which questions. Null when nothing is encrypted. */
export type RuntimeEncryption = {
  kid: number;
  publicKey: PublicJwk;
  questionIds: string[];
  /** Stored calculations that read an encrypted answer. */
  calculations: string[];
};

export async function runtimeEncryption(
  admin: Client,
  formId: string,
  schema: FormSchemaV1,
): Promise<RuntimeEncryption | null> {
  const state = await formEncryption(admin, formId);
  if (!state.settings?.enabled || !state.active) return null;
  const ids = encryptedQuestionIds(
    schema,
    state.settings,
    await encryptionContext(admin, formId, schema),
  );
  if (ids.length === 0) return null;
  return {
    kid: state.active.version,
    publicKey: state.active.publicKey,
    questionIds: ids,
    calculations: calculationsReadingEncrypted(schema, ids),
  };
}

/** What the submit checks against: the encrypted questions for this
 * version of the form, and the key state. */
export async function submitEncryption(
  admin: Client,
  formId: string,
  schema: FormSchemaV1,
): Promise<{ encryptedIds: string[]; key: FormKeyState | null }> {
  const state = await formEncryption(admin, formId);
  if (!state.settings?.enabled || !state.active) return { encryptedIds: [], key: null };
  return {
    encryptedIds: encryptedQuestionIds(
      schema,
      state.settings,
      await encryptionContext(admin, formId, schema),
    ),
    key: { version: state.active.version, previous: state.previous },
  };
}

/** Partial saves (spec 62, P1 unfinished responses): the encrypted
 * questions of this response's form, whose answers are never kept
 * before submit. One cheap read when the form encrypts nothing. */
export async function partialSaveEncryptedIds(
  admin: Client,
  responseId: string,
): Promise<string[]> {
  const { data, error } = await admin
    .from("responses")
    .select("form_id, form_version_id, forms!inner(encryption)")
    .eq("id", responseId)
    .maybeSingle();
  if (error) throw error;
  const settings = readEncryptionSettings(
    (data?.forms as { encryption: unknown } | null)?.encryption,
  );
  if (!data || !settings?.enabled) return [];
  const { data: version } = await admin
    .from("form_versions")
    .select("schema")
    .eq("id", data.form_version_id)
    .maybeSingle();
  if (!version) return [];
  const schema = parseFormSchema(version.schema);
  return encryptedQuestionIds(
    schema,
    settings,
    await encryptionContext(admin, data.form_id, schema),
  );
}
