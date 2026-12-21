import {
  CLASSIC_COLUMNS,
  chatColumnsFor,
  formUsesChat,
} from "@/domains/chat-forms/records";
import {
  computeResponseResults,
  labelsForResponse,
  shownSchema,
} from "@/domains/responses/results";
import { gameOutput } from "@/domains/gamification/output";
import {
  QUIZ_RESPONSE_COLUMNS,
  OUTCOME_RESPONSE_COLUMNS,
  outcomeOutput,
  outcomePayload,
  quizFields,
  quizOutput,
  type QuizResponseRow,
} from "@/domains/quiz/outputs";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { readTestSettings } from "@/domains/testing/settings";
import type { AnswerMap } from "@/domains/logic";
import { markEncrypted } from "@/domains/encryption/marker";
import {
  buildWebhookPayload,
  serializeWebhookPayload,
  WEBHOOK_EVENTS,
  type WebhookEvent,
  type ApprovalPayload,
  type SignaturePayload,
  type WebhookPayload,
} from "./payload";
import { signatureHeaders, withLegacyNames } from "./signing";
import { isRetryableStatus, nextWebhookRetryMs } from "./backoff";
import { customHeadersFrom, maskHeaderValue, type CustomHeader } from "./headers";
import { sendWebhookPausedEmail } from "./paused-email";
import { outboundUrlProblem, resolvesToDisallowedAddress, safeFetch } from "./url-safety";
import { buildSlackMessage } from "./slack";
import {
  alertFacts,
  chatMessage,
  quietUntil,
  readAlertConfig,
  type AlertConfig,
  type ChatKind,
} from "./chat-alerts";
import { decryptJson, type EncryptedPayload } from "@/lib/crypto/encryption";
import { conditionHolds, loadResponseContext } from "@/domains/responses/context";
import { sendToHubspot } from "@/domains/integrations/hubspot";
import { enrichmentPayload, readCompany } from "@/domains/enrichment/settings";
import { parseFormSchema } from "@/domains/forms/schema";
import { withKnownOptions } from "@/domains/sources/serve";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";

type Client = SupabaseClient<Database>;

export type EndpointKind =
  "webhook" | "slack" | "zapier" | "make" | "hubspot" | "n8n" | "teams" | "discord";

export type WebhookEndpoint = {
  id: string;
  formId: string;
  url: string;
  enabled: boolean;
  createdAt: string;
  kind: EndpointKind;
  /** Slack: the questions included in the message (empty = first ten). */
  questionIds: string[];
  /** What it's sent (F-53): completed responses unless it chose more. */
  events: WebhookEvent[];
  /** Minutes without activity before "abandoned" (F-53). */
  abandonAfterMinutes: number;
  /** The creator's own name for it, to tell several apart (QA FC15-70). */
  name: string | null;
  /** When it paused itself after 20 failures in a row (migration 98). */
  pausedAt: string | null;
  consecutiveFailures: number;
  /** Teams and Discord (P2 spec 3): the alert's settings. */
  alert?: AlertConfig;
};

export const DEFAULT_ABANDON_MINUTES = 30;

export function endpointEvents(config: unknown): WebhookEvent[] {
  const list = (config as { events?: unknown } | null)?.events;
  if (!Array.isArray(list)) return ["response.completed"];
  return WEBHOOK_EVENTS.filter((e) => list.includes(e));
}

export function abandonMinutes(config: unknown): number {
  const n = Number(
    (config as { abandonAfterMinutes?: unknown } | null)?.abandonAfterMinutes,
  );
  return Number.isInteger(n) ? Math.min(1440, Math.max(5, n)) : DEFAULT_ABANDON_MINUTES;
}

export async function listWebhookEndpoints(
  supabase: Client,
  formId: string,
): Promise<WebhookEndpoint[]> {
  const { data, error } = await supabase
    .from("webhook_endpoints")
    .select(
      "id, form_id, url, enabled, created_at, kind, config, paused_at, consecutive_failures",
    )
    .eq("form_id", formId)
    .order("created_at", { ascending: true });
  if (error) throw error;

  return (data ?? []).map((row) => ({
    id: row.id,
    formId: row.form_id,
    url: row.url,
    enabled: row.enabled,
    createdAt: row.created_at,
    kind: row.kind as EndpointKind,
    questionIds: Array.isArray((row.config as { questionIds?: unknown })?.questionIds)
      ? (row.config as { questionIds: string[] }).questionIds
      : [],
    events: endpointEvents(row.config),
    abandonAfterMinutes: abandonMinutes(row.config),
    name:
      typeof (row.config as { name?: unknown } | null)?.name === "string"
        ? ((row.config as { name: string }).name as string)
        : null,
    pausedAt: row.paused_at,
    consecutiveFailures: row.consecutive_failures,
    ...(row.kind === "teams" || row.kind === "discord"
      ? { alert: readAlertConfig(row.config) }
      : {}),
  }));
}

function generateSigningSecret(): string {
  return `whsec_${crypto.randomUUID().replace(/-/g, "")}`;
}

export async function createWebhookEndpoint(
  supabase: Client,
  formId: string,
  url: string,
  options: {
    kind?: EndpointKind;
    config?: Json;
    apiKeyId?: string;
    /** Teams and Discord: the encrypted link (`url` is masked). */
    secretUrl?: Json;
  } = {},
): Promise<{ id: string; signingSecret: string }> {
  const signingSecret = generateSigningSecret();
  const { data, error } = await supabase
    .from("webhook_endpoints")
    .insert({
      form_id: formId,
      url,
      signing_secret: signingSecret,
      kind: options.kind ?? "webhook",
      config: options.config ?? {},
      api_key_id: options.apiKeyId ?? null,
      ...(options.secretUrl ? { secret_url: options.secretUrl } : {}),
    })
    .select("id")
    .single();
  if (error) throw error;
  return { id: data.id, signingSecret };
}

/** A new signing secret for an endpoint (the old one stops working at
 * once). Runs as the caller: row-level security lets only people who
 * manage integrations change it. Returns the secret to show once. */
export async function rotateSigningSecret(
  supabase: Client,
  endpointId: string,
): Promise<string | null> {
  const signingSecret = generateSigningSecret();
  const { data, error } = await supabase
    .from("webhook_endpoints")
    .update({ signing_secret: signingSecret })
    .eq("id", endpointId)
    .eq("kind", "webhook")
    .select("id");
  if (error) throw error;
  return data?.length ? signingSecret : null;
}

export async function setWebhookEndpointEnabled(
  supabase: Client,
  id: string,
  enabled: boolean,
): Promise<void> {
  const { error } = await supabase
    .from("webhook_endpoints")
    .update({ enabled })
    .eq("id", id);
  if (error) throw error;
}

/** Deletes as the caller; false when row-level security left it there. */
export async function deleteWebhookEndpoint(
  supabase: Client,
  id: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("webhook_endpoints")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

export type DeliveryLogEntry = {
  id: string;
  eventType: string;
  status: "pending" | "succeeded" | "failed" | "exhausted" | "skipped";
  attemptCount: number;
  lastError: string | null;
  /** The endpoint's HTTP status on the last attempt. */
  statusCode: number | null;
  createdAt: string;
  updatedAt: string;
};

/** The latest test send to each endpoint, for the cards' "Last test"
 * while there's no real delivery yet (round-two retest HF-86). */
export async function lastTestDeliveries(
  supabase: Client,
  endpointIds: string[],
): Promise<
  Record<string, { createdAt: string; statusCode: number | null; status: string }>
> {
  if (endpointIds.length === 0) return {};
  const { data, error } = await supabase
    .from("webhook_deliveries")
    .select("endpoint_id, status, last_status_code, created_at")
    .in("endpoint_id", endpointIds)
    .eq("is_test", true)
    .order("created_at", { ascending: false })
    .limit(Math.min(500, endpointIds.length * 20));
  if (error) throw error;
  const out: Record<
    string,
    { createdAt: string; statusCode: number | null; status: string }
  > = {};
  for (const row of data ?? []) {
    if (out[row.endpoint_id]) continue;
    out[row.endpoint_id] = {
      createdAt: row.created_at,
      statusCode: row.last_status_code,
      status: row.status,
    };
  }
  return out;
}

export async function listDeliveries(
  supabase: Client,
  endpointId: string,
): Promise<DeliveryLogEntry[]> {
  const { data, error } = await supabase
    .from("webhook_deliveries")
    .select(
      "id, event_type, status, attempt_count, last_error, last_status_code, created_at, updated_at",
    )
    .eq("endpoint_id", endpointId)
    // Real deliveries only: a test doesn't make a webhook healthy.
    .eq("is_test", false)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;

  return (data ?? []).map((row) => ({
    id: row.id,
    eventType: row.event_type,
    status: row.status,
    attemptCount: row.attempt_count,
    lastError: row.last_error,
    statusCode: row.last_status_code,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

/** The delivery's payload comes from what is *stored* for the response
 * (completion time, ending, the answers on the path taken) — never from
 * the request that completed it — so every route to a delivery (right
 * after submit, or the recovery sweep) sends the same thing. */
async function loadResponseForDelivery(admin: Client, responseId: string) {
  const { data: response, error } = await admin
    .from("responses")
    .select(
      `form_id, form_version_id, status, spam_suspected, ending_id, completed_at, hidden_fields, random_seed, is_test, recovered_by_email, encrypted_payload, encrypted_question_ids, form_test_links(settings), ${QUIZ_RESPONSE_COLUMNS}, ${OUTCOME_RESPONSE_COLUMNS}`,
    )
    .eq("id", responseId)
    .maybeSingle();
  if (error) throw error;
  if (!response || response.status !== "completed" || response.spam_suspected)
    return null;

  const { data: version, error: versionError } = await admin
    .from("form_versions")
    .select("schema")
    .eq("id", response.form_version_id)
    .single();
  if (versionError) throw versionError;

  const { data: answerRows, error: answersError } = await admin
    .from("answers")
    .select("question_id, value")
    .eq("response_id", responseId);
  if (answersError) throw answersError;

  const { data: certificate } = await admin
    .from("consent_certificates")
    .select("id")
    .eq("response_id", responseId)
    .maybeSingle();
  // Lead enrichment (P3 spec 59): once it has finished.
  const { data: enriched } = await admin
    .from("response_enrichments")
    .select("status, domain, source, data")
    .eq("response_id", responseId)
    .neq("status", "pending")
    .maybeSingle();
  // AI chat-agent forms (P3 spec 51): on every response of a form that
  // uses the chat, "classic" ones included.
  const chat =
    (await chatColumnsFor(admin, [responseId])).get(responseId) ??
    ((await formUsesChat(admin, response.form_id)) ? CLASSIC_COLUMNS : null);

  const answers = Object.fromEntries(
    (answerRows ?? []).map((a) => [a.question_id, a.value]),
  ) as AnswerMap;
  return {
    formId: response.form_id,
    // A test (P3 spec 55): sent only to webhooks and Zapier, and only when
    // its link says so.
    test: response.is_test
      ? {
          webhooks: readTestSettings(
            (response.form_test_links as { settings: Json } | null)?.settings,
          ).webhooks,
        }
      : null,
    consentCertificateId: certificate?.id ?? null,
    // Brought back by a recovery email (P3 spec 62).
    recovered: response.recovered_by_email === true,
    chat,
    // A timed quiz (P3 spec 49).
    quiz: (() => {
      const quiz = quizOutput(response as QuizResponseRow);
      return quiz ? quizFields(quiz) : null;
    })(),
    // An outcome quiz (P3 spec 56).
    outcome: (() => {
      // A published version (validated when it was published).
      const outcome = outcomeOutput(
        response,
        version.schema as Pick<FormSchemaV1, "outcomes"> | null,
      );
      return outcome ? outcomePayload(outcome) : null;
    })(),
    // Points, badges and the reward game (P3 spec 58).
    ...(await gameOutput(admin, response.form_id, responseId)
      .then((g) => ({
        reward: g.played
          ? { prize: g.played.prize, code: g.played.code, play_id: g.played.playId }
          : null,
        game:
          g.points !== null || g.badges.length
            ? { points: g.points, badges: g.badges }
            : null,
      }))
      .catch(() => ({ reward: null, game: null }))),
    endingId: response.ending_id,
    submittedAt: response.completed_at ?? new Date().toISOString(),
    enrichment: enriched
      ? enrichmentPayload({ ...enriched, data: readCompany(enriched.data) })
      : null,
    // Encrypted forms (P3 spec 38): `{ encrypted: true }` for each
    // encrypted answer, and the ciphertext envelope as it was stored.
    answers: markEncrypted(answers, response.encrypted_question_ids),
    encryptedPayload: response.encrypted_payload ?? null,
    results: computeResponseResults({
      schema: version.schema,
      answers,
      hidden: response.hidden_fields,
      completedAt: response.completed_at,
      seed: response.random_seed,
    }),
    shownLabels: labelsForResponse({
      schema: version.schema,
      answers,
      hidden: response.hidden_fields,
      completedAt: response.completed_at,
      seed: response.random_seed,
    }),
  };
}

/** Kinds a test response may go to, when its link's setting is on. */
export const TEST_WEBHOOK_KINDS = new Set(["webhook", "zapier", "make", "n8n"]);
export const SKIPPED_TEST = "Skipped: test";

/** Why a test response isn't sent to this endpoint, or null to send it. */
export function testSkipReason(kind: string, test: { webhooks: boolean }): string | null {
  return test.webhooks && TEST_WEBHOOK_KINDS.has(kind) ? null : SKIPPED_TEST;
}

/**
 * Enqueues one `pending` delivery per enabled endpoint on the form for a
 * completed response. Enqueueing is separate from sending, so a slow or
 * unreachable consumer can never affect the respondent. Idempotent
 * (one delivery per endpoint + response): calling it twice, or racing
 * the recovery sweep, never produces a duplicate. Spam-flagged and
 * unfinished responses get nothing.
 */
export async function enqueueWebhookDeliveries(
  admin: Client,
  responseId: string,
  onlyEndpointIds?: string[],
): Promise<number> {
  const response = await loadResponseForDelivery(admin, responseId);
  if (!response) return 0;

  let endpointsQuery = admin
    .from("webhook_endpoints")
    .select("id, config, kind")
    .eq("form_id", response.formId)
    .eq("enabled", true);
  if (onlyEndpointIds) endpointsQuery = endpointsQuery.in("id", onlyEndpointIds);
  const { data: allEndpoints, error: endpointsError } = await endpointsQuery;
  if (endpointsError) throw endpointsError;
  // Only those that asked for completed responses (all, unless they
  // chose their own events, F-53).
  let endpoints = (allEndpoints ?? []).filter((e) =>
    endpointEvents(e.config).includes("response.completed"),
  );
  // HubSpot is a Starter-and-up app: after a downgrade it stops here.
  if (endpoints.some((e) => e.kind === "hubspot")) {
    const { data: form } = await admin
      .from("forms")
      .select("workspace_id")
      .eq("id", response.formId)
      .maybeSingle();
    const allowed =
      form &&
      (await getWorkspacePlan(admin, form.workspace_id)).entitlements.business_apps;
    if (!allowed) endpoints = endpoints.filter((e) => e.kind !== "hubspot");
  }
  if (endpoints.length === 0) return 0;

  // Teams and Discord alerts (P2 spec 3): a filter and quiet hours.
  let ctx: Awaited<ReturnType<typeof loadResponseContext>> | undefined;
  const chatTiming = new Map<string, { skip: boolean; until: Date | null }>();
  for (const endpoint of endpoints) {
    if (endpoint.kind !== "teams" && endpoint.kind !== "discord") continue;
    const config = readAlertConfig(endpoint.config);
    let skip = false;
    if (config.condition) {
      if (ctx === undefined) ctx = await loadResponseContext(admin, responseId);
      skip = !ctx || !conditionHolds(ctx, config.condition);
    }
    chatTiming.set(endpoint.id, {
      skip,
      until: skip ? null : quietUntil(config.quietHours, Date.now()),
    });
  }

  const rows = endpoints.map((endpoint) => {
    const payload = buildWebhookPayload({
      eventId: crypto.randomUUID(),
      formId: response.formId,
      responseId,
      submittedAt: response.submittedAt,
      endingId: response.endingId,
      answers: response.answers,
      variables: response.results.variables,
      hidden: response.results.hidden,
      calculations: response.results.calculations,
      shownLabels: response.shownLabels,
      consentCertificateId: response.consentCertificateId,
      test: !!response.test,
      recovered: response.recovered,
      quiz: response.quiz,
      outcome: response.outcome,
      reward: response.reward,
      game: response.game,
      chat: response.chat,
      encryptedPayload: response.encryptedPayload,
    });
    if (response.enrichment) payload.enrichment = response.enrichment;
    const timing = chatTiming.get(endpoint.id);
    const testSkip = response.test ? testSkipReason(endpoint.kind, response.test) : null;
    const skip = testSkip ?? (timing?.skip ? "Didn't match the alert's filter" : null);
    return {
      endpoint_id: endpoint.id,
      response_id: responseId,
      event_id: payload.eventId,
      event_type: payload.eventType,
      payload: payload as unknown as Json,
      status: skip ? ("skipped" as const) : ("pending" as const),
      ...(skip ? { last_error: skip } : {}),
      // Quiet hours: due when they end, sent with the others as a summary.
      ...(timing?.until
        ? {
            next_attempt_at: timing.until.toISOString(),
            dedupe_key: `quiet:${timing.until.toISOString()}`,
          }
        : {}),
    };
  });

  const { data: inserted, error: insertError } = await admin
    .from("webhook_deliveries")
    .upsert(rows, {
      onConflict: "endpoint_id,response_id,event_type,dedupe_key",
      ignoreDuplicates: true,
    })
    .select("id");
  if (insertError) throw insertError;
  return inserted?.length ?? 0;
}

/**
 * response.updated (P2 spec 6) to the endpoints that asked for it: the
 * full new answers, the questions that changed and the version. One per
 * version, so a retried edit isn't sent twice. Returns the queued ids.
 */
export async function enqueueResponseUpdated(
  admin: Client,
  responseId: string,
  edit: { version: number; changed: string[]; editedAt: string },
): Promise<string[]> {
  const response = await loadResponseForDelivery(admin, responseId);
  if (!response || (response.test && !response.test.webhooks)) return [];
  const { data: endpoints, error } = await admin
    .from("webhook_endpoints")
    .select("id, config")
    .eq("form_id", response.formId)
    .eq("enabled", true)
    .in("kind", ["webhook", "n8n"]);
  if (error) throw error;
  const rows = (endpoints ?? [])
    .filter((e) => endpointEvents(e.config).includes("response.updated"))
    .map((endpoint) => {
      const payload: WebhookPayload = {
        ...buildWebhookPayload({
          eventId: crypto.randomUUID(),
          formId: response.formId,
          responseId,
          submittedAt: response.submittedAt,
          endingId: response.endingId,
          answers: response.answers,
          variables: response.results.variables,
          hidden: response.results.hidden,
          calculations: response.results.calculations,
          shownLabels: response.shownLabels,
          consentCertificateId: response.consentCertificateId,
          test: !!response.test,
          recovered: response.recovered,
          quiz: response.quiz,
          outcome: response.outcome,
          reward: response.reward,
          game: response.game,
          encryptedPayload: response.encryptedPayload,
        }),
        eventType: "response.updated",
        version: edit.version,
        editedAt: edit.editedAt,
        changed: edit.changed,
      };
      return {
        endpoint_id: endpoint.id,
        response_id: responseId,
        event_id: payload.eventId,
        event_type: payload.eventType,
        dedupe_key: `v${edit.version}`,
        payload: payload as unknown as Json,
        status: "pending" as const,
      };
    });
  if (rows.length === 0) return [];
  const { data, error: insertError } = await admin
    .from("webhook_deliveries")
    .upsert(rows, {
      onConflict: "endpoint_id,response_id,event_type,dedupe_key",
      ignoreDuplicates: true,
    })
    .select("id");
  if (insertError) throw insertError;
  return (data ?? []).map((r) => r.id);
}

/**
 * approval.decided (P3 spec 26) to the endpoints that asked for it: the
 * response's answers with the decision. One per decision. Returns the
 * queued ids.
 */
export async function enqueueApprovalDecided(
  admin: Client,
  responseId: string,
  approval: ApprovalPayload,
): Promise<string[]> {
  const response = await loadResponseForDelivery(admin, responseId);
  if (!response || (response.test && !response.test.webhooks)) return [];
  const { data: endpoints, error } = await admin
    .from("webhook_endpoints")
    .select("id, config")
    .eq("form_id", response.formId)
    .eq("enabled", true)
    .in("kind", ["webhook", "n8n"]);
  if (error) throw error;
  const rows = (endpoints ?? [])
    .filter((e) => endpointEvents(e.config).includes("approval.decided"))
    .map((endpoint) => {
      const payload: WebhookPayload = {
        ...buildWebhookPayload({
          eventId: crypto.randomUUID(),
          formId: response.formId,
          responseId,
          submittedAt: response.submittedAt,
          endingId: response.endingId,
          answers: response.answers,
          variables: response.results.variables,
          hidden: response.results.hidden,
          calculations: response.results.calculations,
          shownLabels: response.shownLabels,
          consentCertificateId: response.consentCertificateId,
          test: !!response.test,
          recovered: response.recovered,
          quiz: response.quiz,
          outcome: response.outcome,
          encryptedPayload: response.encryptedPayload,
        }),
        eventType: "approval.decided",
        approval,
      };
      return {
        endpoint_id: endpoint.id,
        response_id: responseId,
        event_id: payload.eventId,
        event_type: payload.eventType,
        dedupe_key: approval.decisionId,
        payload: payload as unknown as Json,
        status: "pending" as const,
      };
    });
  if (rows.length === 0) return [];
  const { data, error: insertError } = await admin
    .from("webhook_deliveries")
    .upsert(rows, {
      onConflict: "endpoint_id,response_id,event_type,dedupe_key",
      ignoreDuplicates: true,
    })
    .select("id");
  if (insertError) throw insertError;
  return (data ?? []).map((r) => r.id);
}

/**
 * response.enriched (P3 spec 59): the company details, when they arrived
 * after response.completed had already left. To the endpoints that get
 * completed responses (or chose this event); one per enrichment.
 */
export async function enqueueResponseEnriched(
  admin: Client,
  responseId: string,
  dedupe: string,
): Promise<string[]> {
  const response = await loadResponseForDelivery(admin, responseId);
  if (!response || response.test || !response.enrichment) return [];
  const { data: endpoints, error } = await admin
    .from("webhook_endpoints")
    .select("id, config")
    .eq("form_id", response.formId)
    .eq("enabled", true)
    .in("kind", ["webhook", "n8n"]);
  if (error) throw error;
  const enrichment = response.enrichment;
  const rows = (endpoints ?? [])
    .filter((e) => {
      const events = endpointEvents(e.config);
      return (
        events.includes("response.enriched") || events.includes("response.completed")
      );
    })
    .map((endpoint) => {
      const payload: WebhookPayload = {
        ...buildWebhookPayload({
          eventId: crypto.randomUUID(),
          formId: response.formId,
          responseId,
          submittedAt: response.submittedAt,
          endingId: response.endingId,
          answers: response.answers,
          variables: response.results.variables,
          hidden: response.results.hidden,
          calculations: response.results.calculations,
          shownLabels: response.shownLabels,
          consentCertificateId: response.consentCertificateId,
          quiz: response.quiz,
          outcome: response.outcome,
        }),
        eventType: "response.enriched",
        enrichment,
      };
      return {
        endpoint_id: endpoint.id,
        response_id: responseId,
        event_id: payload.eventId,
        event_type: payload.eventType,
        dedupe_key: dedupe.slice(0, 64),
        payload: payload as unknown as Json,
        status: "pending" as const,
      };
    });
  if (rows.length === 0) return [];
  const { data, error: insertError } = await admin
    .from("webhook_deliveries")
    .upsert(rows, {
      onConflict: "endpoint_id,response_id,event_type,dedupe_key",
      ignoreDuplicates: true,
    })
    .select("id");
  if (insertError) throw insertError;
  return (data ?? []).map((r) => r.id);
}

/** signature.updated (P3 spec 28): once per request state. */
export async function enqueueSignatureUpdated(
  admin: Client,
  responseId: string,
  signature: SignaturePayload,
): Promise<string[]> {
  const response = await loadResponseForDelivery(admin, responseId);
  if (!response || (response.test && !response.test.webhooks)) return [];
  const { data: endpoints, error } = await admin
    .from("webhook_endpoints")
    .select("id, config")
    .eq("form_id", response.formId)
    .eq("enabled", true)
    .in("kind", ["webhook", "n8n"]);
  if (error) throw error;
  const rows = (endpoints ?? [])
    .filter((e) => endpointEvents(e.config).includes("signature.updated"))
    .map((endpoint) => {
      const payload: WebhookPayload = {
        ...buildWebhookPayload({
          eventId: crypto.randomUUID(),
          formId: response.formId,
          responseId,
          submittedAt: response.submittedAt,
          endingId: response.endingId,
          answers: response.answers,
          variables: response.results.variables,
          hidden: response.results.hidden,
          calculations: response.results.calculations,
          shownLabels: response.shownLabels,
          consentCertificateId: response.consentCertificateId,
          test: !!response.test,
          recovered: response.recovered,
          quiz: response.quiz,
          outcome: response.outcome,
          encryptedPayload: response.encryptedPayload,
        }),
        eventType: "signature.updated",
        signature,
      };
      return {
        endpoint_id: endpoint.id,
        response_id: responseId,
        event_id: payload.eventId,
        event_type: payload.eventType,
        dedupe_key: `${signature.requestId}:${signature.status}:${signature.signers.filter((x) => x.status === "signed").length}`,
        payload: payload as unknown as Json,
        status: "pending" as const,
      };
    });
  if (rows.length === 0) return [];
  const { data, error: insertError } = await admin
    .from("webhook_deliveries")
    .upsert(rows, {
      onConflict: "endpoint_id,response_id,event_type,dedupe_key",
      ignoreDuplicates: true,
    })
    .select("id");
  if (insertError) throw insertError;
  return (data ?? []).map((r) => r.id);
}

const RECOVERY_BATCH = 200;

/**
 * Creates the deliveries a completed response should have but doesn't —
 * because the work after the response was sent failed or the process was
 * killed. Run by the cron sweep before dispatching.
 */
export async function recoverMissingWebhookDeliveries(
  admin: Client,
): Promise<{ recovered: number }> {
  const { data, error } = await admin.rpc("responses_missing_webhook_delivery", {
    p_limit: RECOVERY_BATCH,
  });
  if (error) throw error;

  const byResponse = new Map<string, string[]>();
  for (const row of data ?? []) {
    byResponse.set(row.response_id, [
      ...(byResponse.get(row.response_id) ?? []),
      row.endpoint_id,
    ]);
  }
  let recovered = 0;
  for (const [responseId, endpointIds] of byResponse) {
    recovered += await enqueueWebhookDeliveries(admin, responseId, endpointIds);
  }
  return { recovered };
}

export type DeliveryAttemptResult = {
  status: "succeeded" | "failed" | "exhausted";
  error?: string;
  /** The HTTP status the endpoint answered with (QA FC15-70). */
  statusCode?: number;
  /** How long the request took, when one was made. */
  durationMs?: number;
  /** False when trying again can't help (a bad or blocked address). */
  retryable?: boolean;
};

async function attemptDelivery(
  url: string,
  body: string,
  headers: Record<string, string>,
): Promise<DeliveryAttemptResult> {
  // Defense in depth — the same host check already runs when a
  // creator adds the endpoint, but checking again immediately before
  // every actual outbound request costs nothing and protects against
  // a URL that was somehow stored before this check existed, or
  // edited directly.
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    return { status: "failed", error: "invalid URL", retryable: false };
  }
  const problem = outboundUrlProblem(parsedUrl);
  if (problem) return { status: "failed", error: problem, retryable: false };
  if (await resolvesToDisallowedAddress(parsedUrl.hostname)) {
    return { status: "failed", error: "endpoint host not allowed", retryable: false };
  }

  const started = performance.now();
  const took = () => Math.round(performance.now() - started);

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    // safeFetch checks the address it connects to and never follows a
    // redirect (see url-safety.ts). The reply's body is never read, let
    // alone shown to anyone: SSRF must not become a way to read pages.
    const res = await safeFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body,
      signal: controller.signal,
    });
    clearTimeout(timeout);
    void res.body?.cancel();

    const durationMs = took();
    if (res.ok) return { status: "succeeded", statusCode: res.status, durationMs };
    if (res.status >= 300 && res.status < 400) {
      return {
        status: "failed",
        statusCode: res.status,
        durationMs,
        retryable: false,
        error: `HTTP ${res.status} redirect — webhooks don't follow redirects; use the final URL`,
      };
    }
    return {
      status: "failed",
      statusCode: res.status,
      durationMs,
      retryable: isRetryableStatus(res.status),
      error: `HTTP ${res.status}`,
    };
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    return {
      status: "failed",
      durationMs: took(),
      retryable: true,
      error: aborted
        ? "timed out after 10 seconds"
        : error instanceof Error
          ? error.message
          : "network error",
    };
  }
}

const DISPATCH_BATCH_SIZE = 20;
/** How long a claimed job is reserved for its worker; if the worker dies
 * mid-attempt the job becomes due again after this. Comfortably longer
 * than the 10-second request timeout. */
const CLAIM_LEASE_SECONDS = 120;

/**
 * The delivery sweep: claims due deliveries (so overlapping sweeps never
 * take the same row), makes one HTTP attempt each, and records the
 * outcome with the bounded backoff schedule. Each job is isolated — one
 * that throws (or whose destination is gone) is recorded and the rest
 * still run. Meant to be called by /api/cron/webhooks/dispatch; there's
 * no long-running worker in this deployment model.
 */
export async function dispatchDueDeliveries(
  admin: Client,
  options: { responseId?: string } = {},
): Promise<{ processed: number }> {
  // Scoped: a request sends its own response's deliveries only; the
  // scheduled worker sends everything else.
  const { data: due, error } = options.responseId
    ? await admin.rpc("claim_response_webhook_deliveries", {
        p_response_id: options.responseId,
        p_limit: DISPATCH_BATCH_SIZE,
        p_lease_seconds: CLAIM_LEASE_SECONDS,
      })
    : await admin.rpc("claim_due_webhook_deliveries", {
        p_limit: DISPATCH_BATCH_SIZE,
        p_lease_seconds: CLAIM_LEASE_SECONDS,
      });
  if (error) throw error;
  if (!due || due.length === 0) return { processed: 0 };

  for (const delivery of due) {
    try {
      await processDelivery(admin, delivery);
    } catch (jobError) {
      await recordFailure(admin, delivery.id, delivery.attempt_count + 1, {
        error: jobError instanceof Error ? jobError.message : "delivery failed",
        status: "failed",
      });
    }
  }

  return { processed: due.length };
}

/** A failed attempt: due again per the retry rules, or given up. */
async function recordFailure(
  admin: Client,
  deliveryId: string,
  attemptCount: number,
  result: DeliveryAttemptResult,
) {
  const delayMs = nextWebhookRetryMs(
    attemptCount,
    result.retryable ?? isRetryableStatus(result.statusCode),
  );
  await admin
    .from("webhook_deliveries")
    .update({
      status: delayMs === null ? "exhausted" : "failed",
      attempt_count: attemptCount,
      last_error: (result.error ?? "unknown error").slice(0, 500),
      last_status_code: result.statusCode ?? null,
      duration_ms: result.durationMs ?? null,
      next_attempt_at: new Date(Date.now() + (delayMs ?? 0)).toISOString(),
    })
    .eq("id", deliveryId);
}

/** Counts the attempt on its endpoint; the 20th failure in a row pauses
 * it, and its owner hears about it once. */
async function countAttempt(admin: Client, endpointId: string, ok: boolean) {
  const { data: paused } = await admin.rpc("record_webhook_attempt", {
    p_endpoint_id: endpointId,
    p_ok: ok,
  });
  if (paused) await sendWebhookPausedEmail(admin, endpointId).catch(() => false);
}

/**
 * Sends queued deliveries at once, in this request (Trash's
 * `form.restored`, which has to go before the restore turns its
 * endpoints off). Rows are queued due later, so the sweep doesn't take
 * them too. Never throws.
 */
export async function deliverQueuedNow(
  admin: Client,
  deliveryIds: string[],
): Promise<void> {
  if (deliveryIds.length === 0) return;
  const { data } = await admin
    .from("webhook_deliveries")
    .select("id, endpoint_id, payload, attempt_count")
    .in("id", deliveryIds)
    .eq("status", "pending");
  for (const delivery of data ?? []) {
    try {
      await processDelivery(admin, delivery);
    } catch (jobError) {
      await recordFailure(admin, delivery.id, delivery.attempt_count + 1, {
        error: jobError instanceof Error ? jobError.message : "delivery failed",
        status: "failed",
      }).catch(() => {});
    }
  }
}

async function processDelivery(
  admin: Client,
  delivery: { id: string; endpoint_id: string; payload: Json; attempt_count: number },
) {
  const { data: endpoint } = await admin
    .from("webhook_endpoints")
    .select(
      "url, signing_secret, enabled, kind, config, custom_headers, secret_url, form_id",
    )
    .eq("id", delivery.endpoint_id)
    .maybeSingle();

  if (!endpoint || !endpoint.enabled) {
    // Terminal, not "failed": a failed row stays due and would be picked
    // up by every sweep, crowding out deliveries that can succeed.
    await admin
      .from("webhook_deliveries")
      .update({ status: "exhausted", last_error: "endpoint disabled or deleted" })
      .eq("id", delivery.id);
    return;
  }

  const attemptCount = delivery.attempt_count + 1;
  const payload = delivery.payload as unknown as WebhookPayload;
  if (endpoint.kind === "teams" || endpoint.kind === "discord") {
    await deliverChatAlert(admin, delivery, attemptCount, {
      ...endpoint,
      kind: endpoint.kind,
    });
    return;
  }
  if (endpoint.kind === "hubspot") {
    const result = await hubspotDelivery(admin, payload, endpoint.config);
    if (result.status === "succeeded") {
      await admin
        .from("webhook_deliveries")
        .update({ status: "succeeded", attempt_count: attemptCount, last_error: null })
        .eq("id", delivery.id);
    } else {
      await recordFailure(admin, delivery.id, attemptCount, {
        status: "failed",
        error: result.error ?? "HubSpot failed",
        retryable: true,
      });
    }
    await countAttempt(admin, delivery.endpoint_id, result.status === "succeeded");
    return;
  }
  const request =
    endpoint.kind === "slack"
      ? await slackRequest(admin, payload, endpoint.config)
      : signedRequest(
          endpoint.signing_secret,
          payload,
          customHeadersFrom(endpoint.custom_headers),
        );
  const result = await attemptDelivery(endpoint.url, request.body, {
    ...request.headers,
    // Differs on a redelivery; the payload's eventId doesn't.
    ...(endpoint.kind === "slack"
      ? {}
      : withLegacyNames({ "X-Haikuform-Delivery": delivery.id })),
    ...(payload.test && endpoint.kind !== "slack" ? { "X-Haikuform-Test": "1" } : {}),
  });

  if (result.status === "succeeded") {
    await admin
      .from("webhook_deliveries")
      .update({
        status: "succeeded",
        attempt_count: attemptCount,
        last_error: null,
        last_status_code: result.statusCode ?? null,
        duration_ms: result.durationMs ?? null,
      })
      .eq("id", delivery.id);
  } else {
    await recordFailure(admin, delivery.id, attemptCount, result);
  }
  await countAttempt(admin, delivery.endpoint_id, result.status === "succeeded");
}

/** Where a Teams or Discord link decrypts: only with its form. */
export const chatUrlContext = (formId: string) => `chat-alert:${formId}`;

function chatUrl(endpoint: { secret_url: Json | null; form_id: string }): string | null {
  if (!endpoint.secret_url) return null;
  try {
    return decryptJson<string>(
      endpoint.secret_url as unknown as EncryptedPayload,
      chatUrlContext(endpoint.form_id),
    );
  } catch {
    return null;
  }
}

const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");

/**
 * One Teams or Discord alert (P2 spec 3). A delivery queued in quiet
 * hours goes with the others of that window as one summary: it takes
 * them (marks them sent) before posting, and gives them back if the post
 * fails, so a window is summed up once.
 */
async function deliverChatAlert(
  admin: Client,
  delivery: { id: string; endpoint_id: string; payload: Json },
  attemptCount: number,
  endpoint: {
    kind: ChatKind;
    config: Json;
    secret_url: Json | null;
    form_id: string;
  },
) {
  const url = chatUrl(endpoint);
  if (!url) {
    await recordFailure(admin, delivery.id, attemptCount, {
      status: "failed",
      error: "The link can't be read. Paste it again.",
      retryable: false,
    });
    await countAttempt(admin, delivery.endpoint_id, false);
    return;
  }
  const { data: row } = await admin
    .from("webhook_deliveries")
    .select("status, dedupe_key")
    .eq("id", delivery.id)
    .maybeSingle();
  // Sent already as part of a summary.
  if (!row || row.status === "succeeded" || row.status === "skipped") return;
  const config = readAlertConfig(endpoint.config);
  const payload = delivery.payload as unknown as WebhookPayload;
  const { data: form } = await admin
    .from("forms")
    .select("title")
    .eq("id", endpoint.form_id)
    .maybeSingle();
  const title = form?.title ?? "your form";

  let body: unknown;
  let taken: string[] = [];
  if (row.dedupe_key.startsWith("quiet:")) {
    const { data: others } = await admin
      .from("webhook_deliveries")
      .update({ status: "succeeded", last_error: "Sent in the quiet-hours summary" })
      .eq("endpoint_id", delivery.endpoint_id)
      .eq("dedupe_key", row.dedupe_key)
      .in("status", ["pending", "failed"])
      .neq("id", delivery.id)
      .select("id");
    taken = (others ?? []).map((o) => o.id);
    const count = taken.length + 1;
    const q = config.quietHours;
    body = chatMessage(endpoint.kind, {
      title: `${count} new ${count === 1 ? "response" : "responses"} to ${title} during quiet hours${q ? ` (${q.start} to ${q.end})` : ""}`,
      facts: [],
      url: config.includeLink ? `${appUrl()}/forms/${endpoint.form_id}/responses` : null,
      linkLabel: "Open responses",
    });
  } else {
    const { data: response } = await admin
      .from("responses")
      .select("form_version_id, random_seed")
      .eq("id", payload.responseId)
      .single();
    const { data: version } = await admin
      .from("form_versions")
      .select("schema")
      .eq("id", response!.form_version_id)
      .single();
    body = chatMessage(endpoint.kind, {
      title: `New response: ${title}`,
      facts: alertFacts(
        asShown(
          await withKnownOptions(admin, payload.formId, parseFormSchema(version!.schema)),
          payload,
          response!.random_seed,
        ),
        payload.answers,
        config.questionIds,
      ),
      url: config.includeLink
        ? `${appUrl()}/forms/${payload.formId}/responses/${payload.responseId}`
        : null,
    });
  }

  const result = await attemptDelivery(url, JSON.stringify(body), {});
  if (result.status === "succeeded") {
    await admin
      .from("webhook_deliveries")
      .update({
        status: "succeeded",
        attempt_count: attemptCount,
        last_error: null,
        last_status_code: result.statusCode ?? null,
        duration_ms: result.durationMs ?? null,
      })
      .eq("id", delivery.id);
  } else {
    if (taken.length)
      await admin
        .from("webhook_deliveries")
        .update({ status: "pending", last_error: null })
        .in("id", taken);
    await recordFailure(admin, delivery.id, attemptCount, result);
  }
  await countAttempt(admin, delivery.endpoint_id, result.status === "succeeded");
}

/** The signed JSON body every webhook / Zapier / Make delivery gets,
 * with the endpoint's own headers (which can't replace ours). */
function signedRequest(
  signingSecret: string,
  payload: WebhookPayload,
  custom: CustomHeader[] = [],
) {
  const body = serializeWebhookPayload(payload);
  return {
    body,
    headers: {
      ...Object.fromEntries(custom.map((h) => [h.name, h.value])),
      ...signatureHeaders(signingSecret, body),
      ...withLegacyNames({ "X-Haikuform-Event": payload.eventType }),
    },
  };
}

/** The version with choices as the respondent saw them (P1 spec 14). */
function asShown(schema: FormSchemaV1, payload: WebhookPayload, seed: string | null) {
  return shownSchema(schema, {
    answers: payload.answers,
    hidden: payload.hidden,
    completedAt: payload.submittedAt,
    seed,
  });
}

/** The response's contact in HubSpot (P2.15), from its own version. */
async function hubspotDelivery(admin: Client, payload: WebhookPayload, config: Json) {
  const { data: response } = await admin
    .from("responses")
    .select("form_version_id, random_seed, forms(workspace_id)")
    .eq("id", payload.responseId)
    .single();
  const { data: version } = await admin
    .from("form_versions")
    .select("schema")
    .eq("id", response!.form_version_id)
    .single();
  const mapping = ((config as { mapping?: unknown })?.mapping ?? {}) as Record<
    string,
    string
  >;
  return sendToHubspot(admin, {
    workspaceId: (response!.forms as { workspace_id: string }).workspace_id,
    schema: asShown(
      await withKnownOptions(admin, payload.formId, parseFormSchema(version!.schema)),
      payload,
      response!.random_seed,
    ),
    answers: payload.answers,
    mapping,
    company: payload.enrichment?.company ?? null,
  });
}

/** A Slack message for the response, from its own form version. */
async function slackRequest(admin: Client, payload: WebhookPayload, config: Json) {
  const { data: response } = await admin
    .from("responses")
    .select("form_version_id, random_seed, forms(title)")
    .eq("id", payload.responseId)
    .single();
  const { data: version } = await admin
    .from("form_versions")
    .select("schema")
    .eq("id", response!.form_version_id)
    .single();
  const questionIds = Array.isArray((config as { questionIds?: unknown })?.questionIds)
    ? ((config as { questionIds: unknown[] }).questionIds.filter(
        (id) => typeof id === "string",
      ) as string[])
    : [];
  const message = buildSlackMessage({
    formTitle: (response!.forms as { title: string } | null)?.title ?? "your form",
    schema: asShown(
      await withKnownOptions(admin, payload.formId, parseFormSchema(version!.schema)),
      payload,
      response!.random_seed,
    ),
    answers: payload.answers,
    questionIds,
    responseUrl: `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/forms/${payload.formId}/responses/${payload.responseId}`,
  });
  return { body: JSON.stringify(message), headers: {} };
}

/** Sends a synthetic test payload immediately (no enqueue/retry) so a
 * creator can verify their endpoint works. Recorded in the delivery log
 * as a test (other screens §4), so "Tests" can be filtered; tests don't
 * count towards pausing the endpoint. Needs the service-role client
 * (signing secrets aren't readable by members); the caller checks the
 * person may manage this endpoint first. */
export async function sendTestDelivery(
  admin: Client,
  endpointId: string,
): Promise<DeliveryAttemptResult> {
  const { data: endpoint, error } = await admin
    .from("webhook_endpoints")
    .select("url, signing_secret, form_id, kind, custom_headers, secret_url, config")
    .eq("id", endpointId)
    .single();
  if (error) throw error;

  if (endpoint.kind === "teams" || endpoint.kind === "discord") {
    const url = chatUrl(endpoint);
    if (!url)
      return { status: "failed", error: "The link can't be read. Paste it again." };
    const { data: form } = await admin
      .from("forms")
      .select("title")
      .eq("id", endpoint.form_id)
      .single();
    return attemptDelivery(
      url,
      JSON.stringify(
        chatMessage(endpoint.kind, {
          title: `Haikuform is connected: new responses to ${form?.title ?? "this form"} will appear here.`,
          facts: [
            { title: "Example", value: "Each alert shows the answers you picked." },
          ],
          url: null,
        }),
      ),
      {},
    );
  }

  if (endpoint.kind === "slack") {
    const { data: form } = await admin
      .from("forms")
      .select("title")
      .eq("id", endpoint.form_id)
      .single();
    return attemptDelivery(
      endpoint.url,
      JSON.stringify({
        text: `Haikuform is connected: new responses to ${form?.title ?? "this form"} will appear here.`,
      }),
      {},
    );
  }

  const payload = buildWebhookPayload({
    eventId: crypto.randomUUID(),
    formId: endpoint.form_id,
    responseId: "test",
    submittedAt: new Date().toISOString(),
    endingId: null,
    answers: { example_question: "example answer" },
  });

  const request = signedRequest(
    endpoint.signing_secret,
    payload,
    customHeadersFrom(endpoint.custom_headers),
  );
  const result = await attemptDelivery(endpoint.url, request.body, request.headers);
  await admin.from("webhook_deliveries").insert({
    endpoint_id: endpointId,
    response_id: null,
    event_id: payload.eventId,
    event_type: payload.eventType,
    dedupe_key: `test:${payload.eventId}`,
    payload: payload as unknown as Json,
    is_test: true,
    status: result.status === "succeeded" ? "succeeded" : "exhausted",
    attempt_count: 1,
    last_error: result.status === "succeeded" ? null : (result.error ?? null),
    last_status_code: result.statusCode ?? null,
    duration_ms: result.durationMs ?? null,
  });
  return result;
}

/**
 * "Redeliver now" (other screens §4): the same payload again as a new
 * delivery, linked to the one it repeats and listed at the top of the
 * log. A test is simply sent again. Returns the new delivery's id.
 */
export async function redeliverDelivery(
  admin: Client,
  deliveryId: string,
): Promise<{ ok: true; id: string | null } | { ok: false; message: string }> {
  const { data: original } = await admin
    .from("webhook_deliveries")
    .select("id, endpoint_id, response_id, event_id, event_type, payload, is_test")
    .eq("id", deliveryId)
    .maybeSingle();
  if (!original) return { ok: false, message: "Delivery not found." };
  const { data: endpoint } = await admin
    .from("webhook_endpoints")
    .select("enabled")
    .eq("id", original.endpoint_id)
    .maybeSingle();
  if (!endpoint?.enabled) {
    return { ok: false, message: "Turn the webhook on to send it again." };
  }
  if (original.is_test || !original.response_id) {
    await sendTestDelivery(admin, original.endpoint_id);
    return { ok: true, id: null };
  }
  const { data: created, error } = await admin
    .from("webhook_deliveries")
    .insert({
      endpoint_id: original.endpoint_id,
      response_id: original.response_id,
      event_id: original.event_id,
      event_type: original.event_type,
      dedupe_key: `redeliver:${crypto.randomUUID()}`,
      payload: original.payload,
      redelivery_of: original.id,
      status: "pending",
    })
    .select("id")
    .single();
  if (error || !created) return { ok: false, message: "Couldn't send it again." };
  await dispatchDueDeliveries(admin, { responseId: original.response_id }).catch(
    () => null,
  );
  return { ok: true, id: created.id };
}

/** An endpoint's own headers with the values masked, for the screen.
 * Service-role read: members can't select the column. */
export async function maskedCustomHeaders(
  admin: Client,
  endpointId: string,
): Promise<{ name: string; masked: string }[]> {
  const { data } = await admin
    .from("webhook_endpoints")
    .select("custom_headers")
    .eq("id", endpointId)
    .maybeSingle();
  return customHeadersFrom(data?.custom_headers).map((h) => ({
    name: h.name,
    masked: maskHeaderValue(h.value),
  }));
}
