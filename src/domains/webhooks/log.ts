import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { MAX_WEBHOOK_ATTEMPTS } from "./backoff";

type Client = SupabaseClient<Database>;

/**
 * The webhook delivery log (other screens §4): filter tabs with counts,
 * search by respondent or response ID, a date range, and 50 rows at a
 * time with "Load older". Read as the caller: row-level security only
 * shows deliveries of the caller's own workspace.
 */

export const DELIVERY_FILTERS = ["all", "failed", "retrying", "tests"] as const;
export type DeliveryFilter = (typeof DELIVERY_FILTERS)[number];

export const DELIVERY_RANGES = ["24h", "7d", "15d"] as const;
export type DeliveryRange = (typeof DELIVERY_RANGES)[number];

const RANGE_MS: Record<DeliveryRange, number> = {
  "24h": 86_400_000,
  "7d": 7 * 86_400_000,
  "15d": 15 * 86_400_000,
};

export const DELIVERY_PAGE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DeliveryLogRow = {
  id: string;
  createdAt: string;
  eventType: string;
  responseId: string | null;
  /** A name or email from the answers, when there is one. */
  respondent: string | null;
  statusCode: number | null;
  durationMs: number | null;
  status: "pending" | "succeeded" | "failed" | "exhausted";
  attemptCount: number;
  maxAttempts: number;
  nextAttemptAt: string | null;
  lastError: string | null;
  isTest: boolean;
  redeliveryOf: string | null;
  /** The JSON body as sent. */
  body: string;
};

export type DeliveryLog = {
  rows: DeliveryLogRow[];
  counts: Record<DeliveryFilter, number>;
  /** Pass as `before` for the next page; null at the end. */
  olderThan: string | null;
};

export function parseDeliveryQuery(params: {
  filter?: string | null;
  range?: string | null;
  q?: string | null;
  before?: string | null;
}) {
  const filter = DELIVERY_FILTERS.includes(params.filter as DeliveryFilter)
    ? (params.filter as DeliveryFilter)
    : "all";
  const range = DELIVERY_RANGES.includes(params.range as DeliveryRange)
    ? (params.range as DeliveryRange)
    : "15d";
  const q = (params.q ?? "").trim().slice(0, 100);
  const before =
    params.before && !Number.isNaN(Date.parse(params.before)) ? params.before : null;
  return { filter, range, q, before };
}

/**
 * Someone to show for a delivery, from its answers: a contact's name,
 * else an email address someone gave. Null when there's neither.
 */
export function respondentFromAnswers(answers: unknown): string | null {
  if (!answers || typeof answers !== "object") return null;
  let email: string | null = null;
  for (const value of Object.values(answers as Record<string, unknown>)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const v = value as Record<string, unknown>;
      const name =
        typeof v.name === "string"
          ? v.name
          : [v.firstName, v.lastName].filter((p) => typeof p === "string").join(" ");
      if (name.trim()) return name.trim().slice(0, 80);
      if (!email && typeof v.email === "string" && v.email.includes("@")) email = v.email;
    } else if (
      !email &&
      typeof value === "string" &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
    ) {
      email = value;
    }
  }
  return email ? email.slice(0, 80) : null;
}

/** Response ids on this form whose answers mention the search, for the
 * "name" half of the search box. */
async function responsesMatching(
  supabase: Client,
  formId: string,
  q: string,
): Promise<string[]> {
  const pattern = `%${q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const { data } = await supabase
    .from("answers")
    .select("response_id, responses!inner(form_id)")
    .eq("responses.form_id", formId)
    .ilike("search_text", pattern)
    .limit(200);
  return [...new Set((data ?? []).map((a) => a.response_id))];
}

export async function listDeliveryLog(
  supabase: Client,
  endpointId: string,
  formId: string,
  query: ReturnType<typeof parseDeliveryQuery>,
  now: number = Date.now(),
): Promise<DeliveryLog> {
  const since = new Date(now - RANGE_MS[query.range]).toISOString();
  let responseIds: string[] | null = null;
  if (query.q) {
    responseIds = UUID.test(query.q)
      ? [query.q.toLowerCase()]
      : await responsesMatching(supabase, formId, query.q);
  }

  const base = (filter: DeliveryFilter, head: boolean) => {
    let b = supabase
      .from("webhook_deliveries")
      .select(
        head
          ? "id"
          : "id, created_at, event_type, response_id, last_status_code, duration_ms, status, attempt_count, next_attempt_at, last_error, is_test, redelivery_of, payload",
        head ? { count: "exact", head: true } : undefined,
      )
      .eq("endpoint_id", endpointId)
      .gte("created_at", since);
    if (responseIds) {
      b = b.in(
        "response_id",
        responseIds.length ? responseIds : ["00000000-0000-0000-0000-000000000000"],
      );
    }
    // A failed test counts as failed too, marked "Test" (bug list HF-86).
    if (filter === "failed") b = b.eq("status", "exhausted");
    if (filter === "retrying")
      b = b.in("status", ["failed", "pending"]).gt("attempt_count", 0);
    if (filter === "tests") b = b.eq("is_test", true);
    return b;
  };

  let rowsQuery = base(query.filter, false)
    .order("created_at", { ascending: false })
    .limit(DELIVERY_PAGE + 1);
  if (query.before) rowsQuery = rowsQuery.lt("created_at", query.before);

  const [rowsResult, ...countResults] = await Promise.all([
    rowsQuery,
    ...DELIVERY_FILTERS.map((f) => base(f, true)),
  ]);
  if (rowsResult.error) throw rowsResult.error;
  type Row = {
    id: string;
    created_at: string;
    event_type: string;
    response_id: string | null;
    last_status_code: number | null;
    duration_ms: number | null;
    status: DeliveryLogRow["status"];
    attempt_count: number;
    next_attempt_at: string;
    last_error: string | null;
    is_test: boolean;
    redelivery_of: string | null;
    payload: Json;
  };
  const raw = (rowsResult.data ?? []) as unknown as Row[];
  const page = raw.slice(0, DELIVERY_PAGE);
  const counts = Object.fromEntries(
    DELIVERY_FILTERS.map((f, i) => [f, countResults[i]?.count ?? 0]),
  ) as Record<DeliveryFilter, number>;

  return {
    counts,
    olderThan: raw.length > DELIVERY_PAGE ? (page.at(-1)?.created_at ?? null) : null,
    rows: page.map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      eventType: r.event_type,
      responseId: r.response_id,
      respondent: r.is_test
        ? null
        : respondentFromAnswers((r.payload as { answers?: unknown } | null)?.answers),
      statusCode: r.last_status_code,
      durationMs: r.duration_ms,
      status: r.status,
      attemptCount: r.attempt_count,
      maxAttempts: MAX_WEBHOOK_ATTEMPTS,
      nextAttemptAt:
        r.status === "failed" || (r.status === "pending" && r.attempt_count > 0)
          ? r.next_attempt_at
          : null,
      lastError: r.last_error,
      isTest: r.is_test,
      redeliveryOf: r.redelivery_of,
      body: JSON.stringify(r.payload, null, 2),
    })),
  };
}
