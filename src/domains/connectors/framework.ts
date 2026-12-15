import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { decryptJson, encryptJson, type EncryptedPayload } from "@/lib/crypto/encryption";
import { isExhausted, nextBackoffDelayMs } from "@/domains/webhooks/backoff";
import { refreshIfNeeded, TokenError, type Tokens } from "./oauth";
import { appInfo, isReplayable } from "./catalog";
import { SQL_NULL } from "@/lib/supabase/sql-null";
import { connectorAllowed } from "./plans";

type Client = SupabaseClient<Database>;
type JobRow = Database["public"]["Tables"]["connector_jobs"]["Row"];

/**
 * The shared connector framework (master spec §5.3). Every connector —
 * Google Calendar here, Airtable, Salesforce, Notion, Mailchimp, Zoho
 * and Pipedrive in Phase 6 — is a set of actions run by one worker:
 *
 * - A job is queued once per idempotency key ("gcal:create:<booking>",
 *   "airtable:record:<response>"), so retries, recovery sweeps and manual
 *   replays never create a second one.
 * - The worker claims due jobs (skip locked, leased), refreshes the
 *   connection's tokens when needed, runs the action, and records the
 *   outcome: succeeded (with what the provider returned), failed (to
 *   retry with backoff) or exhausted (stops; shown with its error). An
 *   auth failure marks the connection invalid and stops its jobs.
 * - Actions must be safe to run again after a timeout: they use the
 *   provider's own idempotency (a deterministic id, an upsert on a
 *   dedupe field) — never "create" blindly twice.
 */

export type Connection = {
  id: string;
  workspaceId: string;
  userId: string | null;
  provider: string;
  label: string | null;
  settings: Record<string, unknown>;
  status: "ok" | "invalid" | "revoked";
  tokens: Tokens;
};

/** Why a delivery waits instead of running (P2 spec 1): its connection
 * needs reconnecting, its link is paused, or the plan no longer
 * includes the app. Held jobs don't use up tries. */
export type HeldReason = "reconnect" | "paused" | "plan";

export type ActionResult =
  | {
      ok: true;
      result?: Record<string, unknown>;
      /** Nothing to do, on purpose (no consent, nothing mapped): shown
       * as skipped with this reason. */
      skipped?: string;
      /** Not run now: waits for this (a paused link). */
      held?: HeldReason;
      /** The app's HTTP status, for the delivery log. */
      code?: number;
    }
  | {
      ok: false;
      retry: boolean;
      error: string;
      auth?: boolean;
      code?: number;
      /** The app's Retry-After, honoured when it's longer than backoff. */
      retryAfterMs?: number;
      /** The list or table it sends to is gone there (spec 2): no retry,
       * and the link pauses until the owner picks another. */
      missing?: boolean;
    };

export type ActionContext = {
  admin: Client;
  connection: Connection;
  fetch: typeof fetch;
};

export type ConnectorAction = (job: JobRow, ctx: ActionContext) => Promise<ActionResult>;

const ACTIONS = new Map<string, ConnectorAction>();

/** Connectors register their actions as `${provider}:${action}`. */
export function registerAction(provider: string, action: string, run: ConnectorAction) {
  ACTIONS.set(`${provider}:${action}`, run);
}

// --- connections -------------------------------------------------------------

/** Where a connection's tokens are stored: they only decrypt there. */
export function connectionContext(c: {
  workspace_id: string;
  provider: string;
  user_id: string | null;
}): string {
  return `connector:${c.workspace_id}:${c.provider}:${c.user_id ?? "workspace"}`;
}

function toConnection(
  row: Database["public"]["Tables"]["connector_connections"]["Row"],
): Connection {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    userId: row.user_id,
    provider: row.provider,
    label: row.label,
    settings: (row.settings ?? {}) as Record<string, unknown>,
    status: row.status as Connection["status"],
    tokens: decryptJson<Tokens>(
      row.encrypted as unknown as EncryptedPayload,
      connectionContext(row),
    ),
  };
}

export async function saveConnection(
  admin: Client,
  input: {
    workspaceId: string;
    userId: string | null;
    provider: string;
    tokens: Tokens;
    label: string | null;
    settings?: Record<string, unknown>;
    createdBy: string;
  },
): Promise<string> {
  // One per workspace (or per member, for personal ones): replace.
  let existing = admin
    .from("connector_connections")
    .select("id")
    .eq("workspace_id", input.workspaceId)
    .eq("provider", input.provider);
  existing = input.userId
    ? existing.eq("user_id", input.userId)
    : existing.is("user_id", null);
  const { data: found } = await existing.maybeSingle();
  const row = {
    workspace_id: input.workspaceId,
    user_id: input.userId,
    provider: input.provider,
    encrypted: encryptJson(
      input.tokens,
      connectionContext({
        workspace_id: input.workspaceId,
        provider: input.provider,
        user_id: input.userId,
      }),
    ) as unknown as Json,
    label: input.label?.slice(0, 200) ?? null,
    status: "ok" as const,
    broken_at: null,
    alerted_at: null,
    created_by: input.createdBy,
    updated_at: new Date().toISOString(),
    ...(input.settings ? { settings: input.settings as Json } : {}),
  };
  const { data, error } = found
    ? await admin
        .from("connector_connections")
        .update(row)
        .eq("id", found.id)
        .select("id")
        .single()
    : await admin.from("connector_connections").insert(row).select("id").single();
  if (error || !data) throw error ?? new Error("connection not saved");
  // Reconnected: deliveries held for it go out (under 7 days old).
  if (found) await releaseHeldJobs(admin, { connectionId: data.id, reason: "reconnect" });
  return data.id;
}

export async function getConnection(
  admin: Client,
  id: string,
): Promise<Connection | null> {
  const { data } = await admin
    .from("connector_connections")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  return data ? toConnection(data) : null;
}

export async function findConnection(
  admin: Client,
  workspaceId: string,
  provider: string,
  userId: string | null = null,
): Promise<Connection | null> {
  let q = admin
    .from("connector_connections")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("provider", provider);
  q = userId ? q.eq("user_id", userId) : q.is("user_id", null);
  const { data } = await q.maybeSingle();
  return data ? toConnection(data) : null;
}

export async function updateConnectionSettings(
  admin: Client,
  id: string,
  settings: Record<string, unknown>,
) {
  await admin
    .from("connector_connections")
    .update({ settings: settings as Json, updated_at: new Date().toISOString() })
    .eq("id", id);
}

/** Tokens fit to use now: refreshed and stored when they were expiring.
 * A refresh the provider refuses marks the connection invalid. */
export async function usableTokens(
  admin: Client,
  connection: Connection,
  fetcher: typeof fetch = fetch,
  options: { force?: boolean } = {},
): Promise<Tokens> {
  try {
    const { tokens, refreshed } = await refreshIfNeeded(
      connection.provider,
      // Forced: some providers (Salesforce) don't say when tokens expire,
      // so a refusal is the first sign.
      options.force ? { ...connection.tokens, expiresAt: 0 } : connection.tokens,
      fetcher,
    );
    if (refreshed) {
      await admin
        .from("connector_connections")
        .update({
          encrypted: encryptJson(
            tokens,
            connectionContext({
              workspace_id: connection.workspaceId,
              provider: connection.provider,
              user_id: connection.userId,
            }),
          ) as unknown as Json,
          updated_at: new Date().toISOString(),
        })
        .eq("id", connection.id);
      connection.tokens = tokens;
    }
    return tokens;
  } catch (error) {
    if (error instanceof TokenError) {
      await markConnection(admin, connection.id, "invalid");
    }
    throw error;
  }
}

export async function markConnection(
  admin: Client,
  id: string,
  status: "invalid" | "revoked",
) {
  const now = new Date().toISOString();
  await admin
    .from("connector_connections")
    .update({ status, updated_at: now })
    .eq("id", id);
  // When it broke, for the page and the daily email (spec 1).
  if (status === "invalid")
    await admin
      .from("connector_connections")
      .update({ broken_at: now })
      .eq("id", id)
      .is("broken_at", null);
}

/** Disconnects: no further jobs run for it (theirs are skipped). */
export async function revokeConnection(admin: Client, id: string) {
  const { data: row } = await admin
    .from("connector_connections")
    .select("workspace_id, provider, user_id")
    .eq("id", id)
    .maybeSingle();
  if (!row) return;
  // The tokens are discarded, not just unused.
  await admin
    .from("connector_connections")
    .update({
      status: "revoked",
      encrypted: encryptJson(
        { accessToken: "" },
        connectionContext(row),
      ) as unknown as Json,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  await admin
    .from("connector_jobs")
    .update({
      status: "skipped",
      last_error: "Disconnected",
      updated_at: new Date().toISOString(),
    })
    .eq("connection_id", id)
    .in("status", ["pending", "failed"]);
}

// --- jobs --------------------------------------------------------------------

export async function enqueueJob(
  admin: Client,
  job: {
    connectionId: string | null;
    workspaceId: string;
    provider: string;
    action: string;
    idempotencyKey: string;
    responseId?: string | null;
    bookingId?: string | null;
    payload?: Record<string, unknown>;
    /** The form link a response delivery is for (the delivery log). */
    linkId?: string | null;
    event?: DeliveryEvent;
    /** Recorded as skipped with this reason instead of queued (a
     * condition that didn't match), so the timeline says why. */
    skipped?: string;
    /** Queued but waiting (a paused link). */
    held?: HeldReason;
  },
): Promise<void> {
  await admin.from("connector_jobs").upsert(
    {
      connection_id: job.connectionId,
      workspace_id: job.workspaceId,
      provider: job.provider,
      action: job.action,
      idempotency_key: job.idempotencyKey.slice(0, 300),
      response_id: job.responseId ?? null,
      booking_id: job.bookingId ?? null,
      payload: (job.payload ?? {}) as Json,
      link_id: job.linkId ?? null,
      event: job.event ?? (job.action === "sync_response" ? "response.created" : "other"),
      ...(job.skipped
        ? { status: "skipped" as const, last_error: job.skipped }
        : job.held
          ? {
              status: "held" as const,
              held_reason: job.held,
              last_error: HELD_TEXT[job.held],
            }
          : {}),
    },
    { onConflict: "idempotency_key", ignoreDuplicates: true },
  );
}

export type DeliveryEvent = "response.created" | "response.updated" | "test";

/** What a held delivery says in the log while it waits. */
export const HELD_TEXT: Record<HeldReason, string> = {
  reconnect: "Waiting for the connection to be reconnected",
  paused: "Waiting: this integration is paused",
  plan: "Waiting: the workspace's plan doesn't include this app",
};

/** Reconnected deliveries older than this aren't sent (spec 1). */
export const HELD_MAX_AGE_MS = 7 * 24 * 60 * 60_000;

/**
 * Sends held deliveries again: a reconnected connection's (those under 7
 * days old; older ones are given up, and can still be retried by hand),
 * a resumed link's, or a workspace's again on a plan with the app.
 */
export async function releaseHeldJobs(
  admin: Client,
  scope: { reason: HeldReason } & (
    | { connectionId: string }
    | { linkId: string }
    | { workspaceId: string; provider: string }
  ),
): Promise<number> {
  const now = Date.now();
  const filter = <Q extends { eq: (c: string, v: string) => Q }>(q: Q): Q => {
    let out = q.eq("status", "held").eq("held_reason", scope.reason);
    if ("connectionId" in scope) out = out.eq("connection_id", scope.connectionId);
    else if ("linkId" in scope) out = out.eq("link_id", scope.linkId);
    else out = out.eq("workspace_id", scope.workspaceId).eq("provider", scope.provider);
    return out;
  };
  if (scope.reason === "reconnect") {
    await filter(
      admin.from("connector_jobs").update({
        status: "exhausted",
        held_reason: null,
        last_error:
          "Waited over 7 days for the connection, so it wasn't sent. Retry it to send it now.",
        updated_at: new Date(now).toISOString(),
      }),
    ).lt("created_at", new Date(now - HELD_MAX_AGE_MS).toISOString());
  }
  const { data } = await filter(
    admin.from("connector_jobs").update({
      status: "pending",
      held_reason: null,
      last_error: null,
      // A minute back: due at once even if this server's clock is ahead.
      next_attempt_at: new Date(now - 60_000).toISOString(),
      updated_at: new Date(now).toISOString(),
    }),
  ).select("id");
  return data?.length ?? 0;
}

const BATCH = 25;
const LEASE_SECONDS = 120;

/** Runs due jobs. Never throws; each job's outcome is recorded on it. */
export async function dispatchConnectorJobs(
  admin: Client,
  options: {
    fetch?: typeof fetch;
    limit?: number;
    /** Only this response's (or booking's) jobs: what a request runs
     * itself. Unscoped is the scheduled worker. */
    responseId?: string | null;
    bookingId?: string | null;
  } = {},
): Promise<{ processed: number }> {
  const fetcher = options.fetch ?? fetch;
  const scoped = Boolean(options.responseId || options.bookingId);
  const { data: jobs } = scoped
    ? await admin.rpc("claim_scoped_connector_jobs", {
        p_response_id: options.responseId ?? SQL_NULL,
        p_booking_id: options.bookingId ?? SQL_NULL,
        p_limit: options.limit ?? BATCH,
        p_lease_seconds: LEASE_SECONDS,
      })
    : await admin.rpc("claim_connector_jobs", {
        p_limit: options.limit ?? BATCH,
        p_lease_seconds: LEASE_SECONDS,
      });
  for (const job of jobs ?? []) {
    await runJob(admin, job, fetcher);
  }
  return { processed: jobs?.length ?? 0 };
}

// --- the delivery log's notes -------------------------------------------------

/** What a sync sent, noted by loadSync for the log: field names and the
 * values to keep out of error messages. Keyed by the job being run. */
const SENT = new WeakMap<JobRow, Record<string, unknown>>();

export function noteSentFields(job: JobRow, fields: Record<string, unknown>) {
  SENT.set(job, fields);
}

/** Field names and sizes (characters), never values (spec 1). */
export function requestSummary(
  fields: Record<string, unknown>,
): { field: string; size: number }[] {
  return Object.entries(fields)
    .filter(([, v]) => v !== null && v !== undefined)
    .slice(0, 100)
    .map(([field, v]) => ({ field: field.slice(0, 120), size: String(v).length }));
}

/** An app's error with the response's own values taken out: apps quote
 * what they refused ("foo@bar is invalid"), and the log keeps no answers. */
export function redactValues(text: string, fields: Record<string, unknown>): string {
  const values = Object.values(fields)
    .filter((v): v is string | number => typeof v === "string" || typeof v === "number")
    .map((v) => String(v).trim())
    .filter((v) => v.length >= 3)
    .sort((a, b) => b.length - a.length);
  let out = text;
  for (const v of values) {
    out = out.replace(
      new RegExp(v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"),
      "[answer]",
    );
  }
  return out;
}

/** The last HTTP status an action's calls got, for the log. */
function trackFetch(fetcher: typeof fetch) {
  const state = { code: null as number | null };
  const tracked = (async (...args: Parameters<typeof fetch>) => {
    const res = await fetcher(...args);
    state.code = res.status;
    return res;
  }) as typeof fetch;
  return { fetch: tracked, state };
}

async function finish(
  admin: Client,
  job: JobRow,
  outcome: ActionResult,
  meta: { started: number; code: number | null } = { started: Date.now(), code: null },
) {
  const now = new Date().toISOString();
  const sent = SENT.get(job) ?? {};
  const delivery = job.action === "sync_response";
  const base = {
    last_code: outcome.code ?? meta.code,
    duration_ms: Math.max(0, Date.now() - meta.started),
    last_attempt_at: new Date(meta.started).toISOString(),
    ...(SENT.has(job)
      ? { request_summary: requestSummary(sent) as unknown as Json }
      : {}),
    updated_at: now,
  };
  if (outcome.ok && outcome.held) {
    await admin
      .from("connector_jobs")
      .update({
        ...base,
        status: "held",
        held_reason: outcome.held,
        // Waiting isn't a try.
        attempt_count: Math.max(0, job.attempt_count - 1),
        last_error: (outcome.skipped ?? HELD_TEXT[outcome.held]).slice(0, 500),
      })
      .eq("id", job.id);
    return;
  }
  if (outcome.ok && outcome.skipped) {
    await admin
      .from("connector_jobs")
      .update({
        ...base,
        status: "skipped",
        last_error: outcome.skipped.slice(0, 500),
        result: (outcome.result ?? null) as Json,
      })
      .eq("id", job.id);
    return;
  }
  if (outcome.ok) {
    await admin
      .from("connector_jobs")
      .update({
        ...base,
        status: "succeeded",
        // A note on a delivery that worked ("Sent without the phone"),
        // shown in the log; never an error.
        last_error:
          typeof outcome.result?.note === "string"
            ? outcome.result.note.slice(0, 500)
            : null,
        result: (outcome.result ?? null) as Json,
      })
      .eq("id", job.id);
    if (delivery && job.link_id && job.event !== "test")
      await admin.rpc("connector_link_outcome", {
        p_link_id: job.link_id,
        p_failed: false,
      });
    return;
  }
  const backoff =
    outcome.retry && !outcome.missing ? nextBackoffDelayMs(job.attempt_count) : null;
  const delay =
    backoff === null
      ? null
      : Math.max(backoff, Math.min(outcome.retryAfterMs ?? 0, MAX_RETRY_AFTER_MS));
  const final = delay === null || isExhausted(job.attempt_count);
  await admin
    .from("connector_jobs")
    .update({
      ...base,
      status: final ? "exhausted" : "failed",
      last_error: redactValues(outcome.error, sent).slice(0, 500),
      next_attempt_at: new Date(Date.now() + (delay ?? 0)).toISOString(),
    })
    .eq("id", job.id);
  // A deleted list pauses its link at once (spec 2); tests don't.
  if (outcome.missing && delivery && job.link_id && job.event !== "test") {
    const { data: paused } = await admin
      .from("connector_links")
      .update({ paused_reason: "destination_missing", paused_at: now })
      .eq("id", job.link_id)
      .is("paused_reason", null)
      .select("id");
    if (paused?.length)
      await onLinkAutoPaused?.(admin, job.link_id, "destination_missing");
    return;
  }
  // A delivery that's given up counts towards pausing its link.
  if (final && delivery && job.link_id && job.event !== "test") {
    const { data: paused } = await admin.rpc("connector_link_outcome", {
      p_link_id: job.link_id,
      p_failed: true,
    });
    if (paused) await onLinkAutoPaused?.(admin, job.link_id, "auto_paused_failures");
  }
}

/** Longest Retry-After honoured; past it, normal backoff applies. */
const MAX_RETRY_AFTER_MS = 12 * 60 * 60_000;

/** Set by the email module (kept out of this file's imports). */
type PausedHandler = (
  admin: Client,
  linkId: string,
  reason: "auto_paused_failures" | "destination_missing",
) => Promise<void>;
let onLinkAutoPaused: PausedHandler | null = null;
export function setLinkAutoPausedHandler(handler: PausedHandler) {
  onLinkAutoPaused = handler;
}

/** Defers a job without using a try (an app's rate limit). */
async function deferJob(admin: Client, job: JobRow, ms: number) {
  await admin
    .from("connector_jobs")
    .update({
      status: "pending",
      attempt_count: Math.max(0, job.attempt_count - 1),
      next_attempt_at: new Date(Date.now() + ms).toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", job.id);
}

/** Pauses a link (the plan no longer includes its app): later sends wait. */
export async function pauseLink(admin: Client, linkId: string, reason: "plan") {
  await admin
    .from("connector_links")
    .update({ paused_reason: reason, paused_at: new Date().toISOString() })
    .eq("id", linkId)
    .is("paused_reason", null);
}

export async function runJob(admin: Client, job: JobRow, fetcher: typeof fetch = fetch) {
  const started = Date.now();
  const tracker = trackFetch(fetcher);
  const done = (outcome: ActionResult) =>
    finish(admin, job, outcome, { started, code: tracker.state.code });
  const delivery = job.action === "sync_response";
  const test = job.event === "test";
  const run = ACTIONS.get(`${job.provider}:${job.action}`);
  if (!run) {
    await done({
      ok: false,
      retry: false,
      error: `No action ${job.provider}:${job.action}`,
    });
    return;
  }
  // The app is no longer on the workspace's plan (a downgrade): a
  // response delivery waits for the plan (spec 1); others are skipped.
  if (!(await connectorAllowed(admin, job.workspace_id, job.provider))) {
    if (delivery && !test) {
      if (job.link_id) await pauseLink(admin, job.link_id, "plan");
      await done({ ok: true, held: "plan" });
    } else {
      await done({
        ok: true,
        skipped: "This app isn't included in the workspace's plan any more.",
      });
    }
    return;
  }
  const connection = job.connection_id
    ? await getConnection(admin, job.connection_id)
    : null;
  if (!connection || connection.status === "revoked") {
    await done({ ok: true, skipped: "Disconnected" });
    return;
  }
  if (connection.status !== "ok") {
    // Needs reconnecting: deliveries wait and go out once it's fixed.
    await done(
      delivery && !test
        ? { ok: true, held: "reconnect" }
        : test
          ? { ok: false, retry: false, error: "The connection needs reconnecting" }
          : { ok: true, skipped: "The connection needs reconnecting" },
    );
    return;
  }
  const perMinute = delivery && !test ? appInfo(job.provider)?.maxPerMinute : undefined;
  if (perMinute) {
    const { count } = await admin
      .from("connector_jobs")
      .select("id", { count: "exact", head: true })
      .eq("connection_id", connection.id)
      .gte("last_attempt_at", new Date(started - 60_000).toISOString());
    if ((count ?? 0) >= perMinute) {
      await deferJob(admin, job, 30_000 + Math.floor(Math.random() * 30_000));
      return;
    }
  }
  try {
    await usableTokens(admin, connection, tracker.fetch);
    let outcome = await run(job, { admin, connection, fetch: tracker.fetch });
    // Refused: refresh once and try again before giving up on the
    // connection (a refresh the provider refuses throws TokenError).
    if (!outcome.ok && outcome.auth && connection.tokens.refreshToken) {
      await usableTokens(admin, connection, tracker.fetch, { force: true });
      outcome = await run(job, { admin, connection, fetch: tracker.fetch });
    }
    if (!outcome.ok && outcome.auth) {
      await markConnection(admin, connection.id, "invalid");
      // Held, with the app's words, until it's reconnected.
      if (delivery && !test)
        outcome = {
          ok: true,
          held: "reconnect",
          code: outcome.code,
          skipped: `${outcome.error} (waiting for the connection to be reconnected)`,
        };
    }
    await done(outcome);
  } catch (error) {
    const auth = error instanceof TokenError;
    await done(
      auth && delivery && !test
        ? { ok: true, held: "reconnect" }
        : {
            ok: false,
            retry: !auth,
            error: auth
              ? "The connection was refused; reconnect it"
              : error instanceof Error
                ? error.message
                : "failed",
          },
    );
  }
}

/** Puts a job back in the queue (manual replay): a failed or given-up
 * one, or an app sync skipped because the app wasn't connected — it goes
 * out on the workspace's current connection. The same row and
 * idempotency key: safe by construction. */
export async function replayJob(admin: Client, jobId: string): Promise<boolean> {
  const { data: job } = await admin
    .from("connector_jobs")
    .select("id, status, action, provider, workspace_id, last_error, connection_id")
    .eq("id", jobId)
    .maybeSingle();
  if (!job || !isReplayable(job)) return false;
  let connectionId = job.connection_id;
  if (job.action === "sync_response") {
    const current = await findConnection(admin, job.workspace_id, job.provider);
    connectionId = current?.status === "ok" ? current.id : null;
    if (!connectionId) return false;
  }
  const { data } = await admin
    .from("connector_jobs")
    .update({
      status: "pending",
      connection_id: connectionId,
      attempt_count: 0,
      last_error: null,
      // A minute back: due at once even if this server's clock is ahead
      // of the database's.
      next_attempt_at: new Date(Date.now() - 60_000).toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", jobId)
    .eq("status", job.status)
    .select("id");
  return Boolean(data?.length);
}

/** An HTTP call to a provider, classified for the worker: 401/403 are
 * auth problems, 429 and 5xx retry, other 4xx don't. */
export async function providerCall(
  fetcher: typeof fetch,
  url: string,
  /** `token` sends `Authorization: Bearer`; apps with another scheme
   * pass their own headers instead. */
  init: RequestInit & { token?: string },
): Promise<
  { ok: true; status: number; data: unknown } | { ok: false; result: ActionResult }
> {
  const { token, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetcher(url, {
      ...rest,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        accept: "application/json",
        ...(rest.body ? { "content-type": "application/json" } : {}),
        ...(headers as Record<string, string> | undefined),
      },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    return {
      ok: false,
      result: { ok: false, retry: true, error: `Network: ${(error as Error).message}` },
    };
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (res.ok) return { ok: true, status: res.status, data };
  const message = `HTTP ${res.status}: ${describeError(data)}`.slice(0, 400);
  const code = res.status;
  if (res.status === 401 || res.status === 403) {
    return {
      ok: false,
      result: { ok: false, retry: false, error: message, auth: res.status === 401, code },
    };
  }
  const retryAfterMs = parseRetryAfter(res.headers.get("retry-after"));
  return {
    ok: false,
    result: {
      ok: false,
      retry: res.status === 429 || res.status >= 500,
      error: message,
      code,
      ...(retryAfterMs !== null ? { retryAfterMs } : {}),
    },
  };
}

/** A Retry-After header (seconds, or an HTTP date) in ms, or null. */
export function parseRetryAfter(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  const v = value.trim();
  if (/^\d+$/.test(v)) return Number(v) * 1000;
  const at = Date.parse(v);
  return Number.isFinite(at) ? Math.max(0, at - now) : null;
}

/** The provider's own words: Salesforce answers with an array of
 * errors, Zoho with `data[0]`, Notion and Mailchimp with message/detail,
 * Airtable and Pipedrive with `error`. Field names are kept. */
export function describeError(data: unknown): string {
  if (typeof data === "string") return data.slice(0, 200);
  if (Array.isArray(data)) return describeError(data[0]);
  const o = (data ?? {}) as Record<string, unknown>;
  if (Array.isArray(o.data) && o.data.length) return describeError(o.data[0]);
  const nested = o.error as Record<string, unknown> | string | undefined;
  const message = String(
    (typeof nested === "object" ? nested?.message : nested) ??
      o.message ??
      o.detail ??
      o.title ??
      "error",
  );
  const details = o.details as { api_name?: unknown } | undefined;
  const fields = Array.isArray(o.fields) ? o.fields.join(", ") : details?.api_name;
  return (
    typeof fields === "string" && fields ? `${message} (${fields})` : message
  ).slice(0, 200);
}
