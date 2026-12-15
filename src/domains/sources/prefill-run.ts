import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { parseFormSchema } from "@/domains/forms/schema";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { defaultSender, type Send } from "@/domains/notifications/mailer";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { adminEmails } from "@/domains/connectors/upkeep";
import { decryptJson, type EncryptedPayload } from "@/lib/crypto/encryption";
import { withChoiceSnapshots } from "./serve";
import { lookupRow, SourceError, type SourceProvider } from "./read";
import {
  linkSecretContext,
  lockToken,
  PREFILL_TIMEOUT_MS,
  PrefillField,
  PrefillKey,
  readSignedKey,
  rowAnswers,
} from "./prefill";

type Client = SupabaseClient<Database>;

export type PrefillOutcome = {
  status: "filled" | "no_match" | "unavailable" | "off";
  answers: Record<string, unknown>;
  /** Shown greyed with a lock: "From your records". */
  locked: string[];
  /** Sent back on submit so the server keeps the locked values. */
  token?: string;
  /** No row matched and the owner chose to stop. */
  stop?: string;
};

const OFF: PrefillOutcome = { status: "off", answers: {}, locked: [] };

/** A key's fingerprint for logs: keys are personal data. */
export const keyHash = (key: string) =>
  createHash("sha256").update(key.trim().toLowerCase()).digest("hex").slice(0, 12);

export type PrefillRow = Database["public"]["Tables"]["prefill_sources"]["Row"];

export function prefillSecret(row: Pick<PrefillRow, "link_secret" | "form_id">): string {
  return decryptJson<string>(
    row.link_secret as unknown as EncryptedPayload,
    linkSecretContext(row.form_id),
  );
}

/**
 * The lookup when a form opens. Never throws and never takes much over
 * 3 seconds: anything wrong opens the form empty.
 */
export async function runPrefill(
  admin: Client,
  formId: string,
  input: {
    pf?: string;
    params?: Record<string, string>;
    hidden?: Record<string, string>;
  },
  options: {
    fetcher?: typeof fetch;
    timeoutMs?: number;
    now?: number;
    send?: Send | null;
  } = {},
): Promise<PrefillOutcome> {
  const { data: source } = await admin
    .from("prefill_sources")
    .select("*")
    .eq("form_id", formId)
    .maybeSingle();
  if (!source || !source.enabled || source.paused || !source.connection_id) return OFF;
  const key = PrefillKey.safeParse(source.key);
  const fields = PrefillField.array().safeParse(source.fields);
  if (!key.success || !fields.success) return OFF;

  // Which key, and whether it was signed.
  let value: string | null = null;
  let signed = false;
  if (key.data.from === "signed") {
    if (input.pf) {
      try {
        value = readSignedKey(prefillSecret(source), formId, input.pf);
      } catch {
        value = null;
      }
      signed = value !== null;
    }
  } else if (key.data.from === "param") {
    value = input.params?.[key.data.name] ?? null;
  } else {
    value = input.hidden?.[key.data.name] ?? null;
  }
  // No key in the link: an ordinary visit.
  if (!value?.trim() || value.length > 320) return OFF;

  const plan = await getWorkspacePlan(admin, source.workspace_id).catch(() => null);
  if (!plan?.entitlements.data_lookups) return OFF;

  const { data: version } = await admin
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .eq("status", "published")
    .maybeSingle();
  if (!version) return OFF;
  const schema = await withChoiceSnapshots(
    admin,
    formId,
    parseFormSchema(version.schema),
  );

  const timeoutMs = options.timeoutMs ?? PREFILL_TIMEOUT_MS;
  const wanted = [...new Set(fields.data.map((f) => f.column))];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const outcome = await Promise.race([
    lookupRow(
      admin,
      {
        provider: source.provider as SourceProvider,
        connection_id: source.connection_id,
        locator: source.locator,
      },
      key.data.column,
      value,
      wanted,
      { timeoutMs, fetcher: options.fetcher },
    ).then(
      (row) => ({ kind: "row" as const, row }),
      (error: unknown) => ({ kind: "error" as const, error }),
    ),
    new Promise<{ kind: "timeout" }>((resolve) => {
      timer = setTimeout(() => resolve({ kind: "timeout" }), timeoutMs);
    }),
  ]);
  clearTimeout(timer);

  const count = (o: "matched" | "no_match" | "timeout" | "failed") =>
    admin.rpc("count_prefill_lookup", { p_form_id: formId, p_outcome: o }).then(
      () => undefined,
      () => undefined,
    );

  if (outcome.kind === "timeout") {
    console.warn(`[prefill] timeout form=${formId} key=${keyHash(value)}`);
    await count("timeout");
    return { ...OFF, status: "unavailable" };
  }
  if (outcome.kind === "error") {
    await count("failed");
    await noteFailure(
      admin,
      source,
      outcome.error,
      options.now ?? Date.now(),
      options.send,
    );
    return { ...OFF, status: "unavailable" };
  }
  if (source.last_error)
    await admin
      .from("prefill_sources")
      .update({ last_error: null, failing_since: null, failure_emailed_at: null })
      .eq("id", source.id);
  if (!outcome.row) {
    await count("no_match");
    return {
      ...OFF,
      status: "no_match",
      ...(source.on_no_match === "stop"
        ? {
            stop:
              source.stop_message?.trim() ||
              "We couldn't find your details. Check the link in your email.",
          }
        : {}),
    };
  }
  await count("matched");
  const { answers, locked } = rowAnswers(schema.questions, fields.data, outcome.row, {
    signed,
  });
  const lockedIds = Object.keys(locked);
  return {
    status: "filled",
    answers,
    locked: lockedIds,
    ...(lockedIds.length ? { token: lockToken(formId, locked, options.now) } : {}),
  };
}

/** Lost access (sharing changed, token revoked): the form opens empty,
 * the settings show why and the admins hear once a day. */
async function noteFailure(
  admin: Client,
  source: PrefillRow,
  error: unknown,
  now: number,
  sendOverride?: Send | null,
) {
  const message =
    error instanceof SourceError ? error.message : "Couldn't read the sheet.";
  await admin
    .from("prefill_sources")
    .update({
      last_error: message.slice(0, 500),
      failing_since: source.failing_since ?? new Date(now).toISOString(),
    })
    .eq("id", source.id);
  if (
    !(error instanceof SourceError) ||
    (error.kind !== "access" && error.kind !== "missing")
  )
    return;
  if (
    source.failure_emailed_at &&
    now - Date.parse(source.failure_emailed_at) < 23 * 60 * 60_000
  )
    return;
  const send = sendOverride === undefined ? defaultSender() : sendOverride;
  if (!send) return;
  const { data: form } = await admin
    .from("forms")
    .select("title")
    .eq("id", source.form_id)
    .maybeSingle();
  const to = await adminEmails(admin, source.workspace_id);
  if (!form || !to.length) return;
  const href = `${(process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "")}/forms/${source.form_id}/settings?section=prefill`;
  const body = `${form.title} couldn't look up respondents' details: ${message} Until it's fixed the form opens empty, so people can still answer.`;
  const result = await send({
    to,
    subject: `Prefill stopped on ${form.title}`,
    html: renderEmailHtml({
      tag: "Prefill stopped",
      tagColor: "#fdecea",
      title: "Prefill can't read the sheet",
      body,
      button: { label: "Open prefill settings", href },
      fine: "You're getting this at most once a day, because you're an owner or admin of this workspace.",
      sentTo: to.join(", "),
    }),
    text: `${body}\n\nOpen prefill settings: ${href}`,
    idempotencyKey: `prefill-failing:${source.id}:${new Date(now).toISOString().slice(0, 10)}`,
  });
  if (result.ok)
    await admin
      .from("prefill_sources")
      .update({ failure_emailed_at: new Date(now).toISOString() })
      .eq("id", source.id);
}

/** Where the public form finds the key (no secrets): null when the form
 * has no prefill from a sheet, or it's off. */
export async function sheetPrefillKey(
  admin: Client,
  formId: string,
): Promise<{ from: "signed" | "param" | "hidden"; name: string } | null> {
  const { data } = await admin
    .from("prefill_sources")
    .select("key, enabled, paused, connection_id")
    .eq("form_id", formId)
    .maybeSingle();
  if (!data || !data.enabled || data.paused || !data.connection_id) return null;
  const key = PrefillKey.safeParse(data.key);
  if (!key.success) return null;
  return { from: key.data.from, name: key.data.from === "signed" ? "pf" : key.data.name };
}
