import { createHmac } from "node:crypto";
import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { signingKey } from "@/lib/crypto/keys";
import type { FormSchemaV1, QuestionV1 as Question } from "@/domains/forms/schema";
import {
  matchQuestion,
  repeatSince,
  type DuplicateBlocking,
  type RepeatMethod,
} from "@/domains/forms/duplicate-blocking";

type Client = SupabaseClient<Database>;

/**
 * Duplicate response blocking (P1 spec 8), the server's half: values are
 * normalised, then kept only as an HMAC keyed per form with the app's
 * secret, never as a second copy. Blocked attempts keep a masked value.
 */

function phoneE164(raw: string, country: string | undefined): string {
  const parsed = parsePhoneNumberFromString(raw, country as CountryCode | undefined);
  if (parsed?.number) return parsed.number;
  const digits = raw.replace(/[^\d+]/g, "");
  return digits.startsWith("+") ? digits : digits.replace(/^0+/, "");
}

/** The value compared, or null when there's nothing to compare. */
export function normalizeForMatch(question: Question, value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (question.type === "number") {
    const n = typeof value === "number" ? value : Number(String(value).trim());
    return Number.isFinite(n) ? String(n) : null;
  }
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  switch (question.type) {
    // Dots and +tags stay: some providers treat them as other mailboxes.
    case "email":
      return text.toLowerCase();
    case "phone":
      return phoneE164(text, question.settings.defaultCountry) || null;
    case "url":
      return (
        text
          .toLowerCase()
          .replace(/\s+/g, " ")
          .replace(/^https?:\/\//, "")
          .replace(/^www\./, "")
          .replace(/\/+$/, "") || null
      );
    default:
      return text.toLowerCase().replace(/\s+/g, " ");
  }
}

export function fingerprintOf(formId: string, kind: string, value: string): string {
  return createHmac("sha256", signingKey("repeat-fingerprint"))
    .update(`${formId}\u0000${kind}\u0000${value}`)
    .digest("hex");
}

export const answerKind = (questionId: string) => `q:${questionId}`;

const DOTS = "•••••";

/** "+91 98•••••345", "pr•••••@gmail.com": enough to recognise, not to
 * contact. */
export function maskValue(question: Question, normalized: string): string {
  if (question.type === "phone") {
    const parsed = parsePhoneNumberFromString(normalized);
    if (parsed) {
      const national = String(parsed.nationalNumber);
      return `+${parsed.countryCallingCode} ${national.slice(0, 2)}${DOTS}${national.slice(-3)}`;
    }
  }
  if (question.type === "email") {
    const at = normalized.lastIndexOf("@");
    if (at > 0)
      return `${normalized.slice(0, Math.min(2, at))}${DOTS}${normalized.slice(at)}`.slice(
        0,
        80,
      );
  }
  if (normalized.length <= 4) return `${normalized.slice(0, 1)}${DOTS}`;
  return `${normalized.slice(0, 2)}${DOTS}${normalized.slice(-2)}`;
}

export type RepeatKey = {
  method: RepeatMethod;
  kind: string;
  fingerprint: string;
  masked: string | null;
};

/** The fingerprint an "answer" or "ip" setting checks for these answers
 * and this address (null for "browser", which uses the visitor id). */
export function repeatKey(
  formId: string,
  schema: FormSchemaV1,
  settings: DuplicateBlocking,
  input: { answers?: Record<string, unknown>; ip?: string | null },
): RepeatKey | null {
  if (settings.method === "ip") {
    if (!input.ip || input.ip === "unknown") return null;
    return {
      method: "ip",
      kind: "ip",
      fingerprint: fingerprintOf(formId, "ip", input.ip),
      masked: null,
    };
  }
  if (settings.method !== "answer") return null;
  const question = matchQuestion(schema, settings);
  if (!question) return null;
  const normalized = normalizeForMatch(question, input.answers?.[question.id]);
  if (!normalized) return null;
  const kind = answerKind(question.id);
  return {
    method: "answer",
    kind,
    fingerprint: fingerprintOf(formId, kind, normalized),
    masked: maskValue(question, normalized),
  };
}

/** Whether an earlier response already has this fingerprint. A check
 * only: the submit's own check (inside complete_response_atomic) is the
 * one that counts. */
export async function repeatExists(
  admin: Client,
  formId: string,
  settings: DuplicateBlocking,
  key: Pick<RepeatKey, "kind" | "fingerprint">,
  exceptResponseId?: string,
): Promise<boolean> {
  const { data, error } = await admin.rpc("repeat_exists", {
    p_form_id: formId,
    p_kind: key.kind,
    p_fingerprint: key.fingerprint,
    // All responses: from the beginning.
    p_since: repeatSince(settings.window) ?? new Date(0).toISOString(),
    p_count_partial: settings.countPartial ?? false,
    p_except: exceptResponseId,
  });
  if (error) throw error;
  return data === true;
}

/** "Same browser": an earlier response from this visitor. */
export async function browserRepeatExists(
  admin: Client,
  formId: string,
  settings: DuplicateBlocking,
  visitorId: string,
  exceptResponseId?: string,
): Promise<boolean> {
  const since = repeatSince(settings.window);
  const statuses: ("completed" | "partial")[] = settings.countPartial
    ? ["completed", "partial"]
    : ["completed"];
  let query = admin
    .from("responses")
    .select("id")
    .eq("form_id", formId)
    .eq("visitor_id", visitorId)
    .in("status", statuses)
    .eq("is_preview", false)
    .eq("spam_suspected", false)
    .limit(1);
  if (since) query = query.gte("last_active_at", since);
  if (exceptResponseId) query = query.neq("id", exceptResponseId);
  const { data, error } = await query;
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

/** Keeps a response's fingerprint (partial answers, an address at start). */
export async function saveFingerprint(
  admin: Client,
  responseId: string,
  formId: string,
  key: Pick<RepeatKey, "kind" | "fingerprint">,
): Promise<void> {
  const { error } = await admin.from("response_fingerprints").upsert(
    {
      response_id: responseId,
      form_id: formId,
      kind: key.kind,
      fingerprint: key.fingerprint,
    },
    { onConflict: "response_id,kind" },
  );
  if (error) throw error;
}

export async function recordBlocked(
  admin: Client,
  formId: string,
  method: RepeatMethod,
  masked: string | null,
): Promise<void> {
  const { error } = await admin
    .from("blocked_repeats")
    .insert({ form_id: formId, method, masked: masked?.slice(0, 80) ?? null });
  if (error) throw error;
}

const BACKFILL_PAGE = 1000;
const BACKFILL_MAX = 20_000;

/**
 * Fingerprints for answers already given to the chosen question, so a
 * new setting (or a different question) covers earlier responses at once.
 * Up to the latest 20,000 answers.
 */
export async function backfillAnswerFingerprints(
  admin: Client,
  formId: string,
  question: Question,
): Promise<number> {
  const kind = answerKind(question.id);
  let written = 0;
  for (let from = 0; from < BACKFILL_MAX; from += BACKFILL_PAGE) {
    const { data, error } = await admin
      .from("answers")
      .select("response_id, value, responses!inner(form_id)")
      .eq("responses.form_id", formId)
      .eq("question_id", question.id)
      .order("updated_at", { ascending: false })
      .range(from, from + BACKFILL_PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []).flatMap((a) => {
      const normalized = normalizeForMatch(question, a.value);
      return normalized
        ? [
            {
              response_id: a.response_id,
              form_id: formId,
              kind,
              fingerprint: fingerprintOf(formId, kind, normalized),
            },
          ]
        : [];
    });
    if (rows.length > 0) {
      const { error: upsertError } = await admin
        .from("response_fingerprints")
        .upsert(rows, { onConflict: "response_id,kind" });
      if (upsertError) throw upsertError;
      written += rows.length;
    }
    if ((data?.length ?? 0) < BACKFILL_PAGE) break;
  }
  return written;
}

export type BlockedRepeat = {
  id: string;
  method: RepeatMethod;
  masked: string | null;
  createdAt: string;
};

export const BLOCKED_KEEP_DAYS = 30;

/** The last blocked attempts (newest first) and how many in 30 days,
 * as the signed-in member sees them (RLS). */
export async function listBlockedRepeats(
  supabase: Client,
  formId: string,
  limit = 20,
): Promise<{ total: number; latest: BlockedRepeat[] }> {
  const since = new Date(Date.now() - BLOCKED_KEEP_DAYS * 86_400_000).toISOString();
  const { data, count, error } = await supabase
    .from("blocked_repeats")
    .select("id, method, masked, created_at", { count: "exact" })
    .eq("form_id", formId)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return {
    total: count ?? 0,
    latest: (data ?? []).map((r) => ({
      id: r.id,
      method: r.method as RepeatMethod,
      masked: r.masked,
      createdAt: r.created_at,
    })),
  };
}

/** Retention: blocked attempts go after 30 days. */
export async function purgeOldBlockedRepeats(admin: Client): Promise<number> {
  const before = new Date(Date.now() - BLOCKED_KEEP_DAYS * 86_400_000).toISOString();
  const { data, error } = await admin
    .from("blocked_repeats")
    .delete()
    .lt("created_at", before)
    .select("id");
  if (error) throw error;
  return data?.length ?? 0;
}

/** A blocked attempt's uploaded files (read before the response goes:
 * deleting it removes the rows that name them). */
export async function uploadPathsOf(
  admin: Client,
  responseId: string,
): Promise<string[]> {
  const { data, error } = await admin
    .from("uploads")
    .select("storage_path")
    .eq("response_id", responseId);
  if (error) throw error;
  return (data ?? []).map((u) => u.storage_path);
}

export async function removeUploadFiles(admin: Client, paths: string[]): Promise<void> {
  for (let i = 0; i < paths.length; i += 100) {
    await admin.storage.from("response-uploads").remove(paths.slice(i, i + 100));
  }
}

/** Nothing of a blocked attempt is kept: the response, its answers and
 * its files go. */
export async function discardResponse(admin: Client, responseId: string): Promise<void> {
  const paths = await uploadPathsOf(admin, responseId);
  const { error } = await admin.from("responses").delete().eq("id", responseId);
  if (error) throw error;
  await removeUploadFiles(admin, paths).catch(() => {});
}
