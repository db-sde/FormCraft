import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { MAX_DELIVERY_ATTEMPTS } from "@/domains/webhooks/backoff";
import { respondentFromAnswers } from "@/domains/webhooks/log";
import { loadResponseContext } from "@/domains/responses/context";
import { applyMapping, emailFrom, type MappingRow } from "./mapping";

type Client = SupabaseClient<Database>;

/**
 * An app's delivery log on one form (P2 spec 1, screen int-02): newest
 * first, filtered by result and date, 50 rows at a time. Read as the
 * caller: row-level security shows jobs only to members who may see
 * responses. Rows carry field names and sizes, never answer values.
 */

export const LOG_FILTERS = ["all", "failed", "retrying", "waiting", "tests"] as const;
export type LogFilter = (typeof LOG_FILTERS)[number];
export const LOG_RANGES = ["24h", "7d", "30d", "90d"] as const;
export type LogRange = (typeof LOG_RANGES)[number];
const RANGE_MS: Record<LogRange, number> = {
  "24h": 86_400_000,
  "7d": 7 * 86_400_000,
  "30d": 30 * 86_400_000,
  "90d": 90 * 86_400_000,
};
export const LOG_PAGE = 50;

export type LogStatus =
  "pending" | "running" | "succeeded" | "failed" | "exhausted" | "skipped" | "held";

export type ConnectorLogRow = {
  id: string;
  createdAt: string;
  event: "response.created" | "response.updated" | "test" | "other";
  responseId: string | null;
  respondent: string | null;
  status: LogStatus;
  attemptCount: number;
  maxAttempts: number;
  /** The app's last HTTP status, when it answered. */
  code: number | null;
  durationMs: number | null;
  /** The plain-words reason it failed, waited or was skipped. */
  message: string | null;
  heldReason: "reconnect" | "paused" | "plan" | null;
  nextAttemptAt: string | null;
  lastAttemptAt: string | null;
  /** Field names and sizes sent; never values. */
  request: { field: string; size: number }[];
};

export type ConnectorLog = {
  rows: ConnectorLogRow[];
  counts: Record<LogFilter, number>;
  olderThan: string | null;
};

export function parseLogQuery(params: {
  filter?: string | null;
  range?: string | null;
  before?: string | null;
}) {
  const filter = LOG_FILTERS.includes(params.filter as LogFilter)
    ? (params.filter as LogFilter)
    : "all";
  const range = LOG_RANGES.includes(params.range as LogRange)
    ? (params.range as LogRange)
    : "7d";
  const before =
    params.before && !Number.isNaN(Date.parse(params.before)) ? params.before : null;
  return { filter, range, before };
}

function summary(value: unknown): { field: string; size: number }[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (v): v is { field: string; size: number } =>
        !!v &&
        typeof v === "object" &&
        typeof (v as { field?: unknown }).field === "string" &&
        typeof (v as { size?: unknown }).size === "number",
    )
    .slice(0, 100);
}

export async function listConnectorLog(
  supabase: Client,
  linkId: string,
  query: ReturnType<typeof parseLogQuery>,
  now: number = Date.now(),
): Promise<ConnectorLog> {
  const since = new Date(now - RANGE_MS[query.range]).toISOString();
  const base = (filter: LogFilter, head: boolean) => {
    let b = supabase
      .from("connector_jobs")
      .select(
        head
          ? "id"
          : "id, created_at, event, response_id, status, attempt_count, last_code, duration_ms, last_error, held_reason, next_attempt_at, last_attempt_at, request_summary",
        head ? { count: "exact", head: true } : undefined,
      )
      .eq("link_id", linkId)
      .gte("created_at", since);
    if (filter === "failed")
      b = b.in("status", ["exhausted", "skipped"]).neq("event", "test");
    if (filter === "retrying") b = b.in("status", ["failed", "pending", "running"]);
    if (filter === "waiting") b = b.eq("status", "held");
    if (filter === "tests") b = b.eq("event", "test");
    return b;
  };
  let rowsQuery = base(query.filter, false)
    .order("created_at", { ascending: false })
    .limit(LOG_PAGE + 1);
  if (query.before) rowsQuery = rowsQuery.lt("created_at", query.before);
  const [rowsResult, ...countResults] = await Promise.all([
    rowsQuery,
    ...LOG_FILTERS.map((f) => base(f, true)),
  ]);
  if (rowsResult.error) throw rowsResult.error;
  type Row = {
    id: string;
    created_at: string;
    event: ConnectorLogRow["event"];
    response_id: string | null;
    status: LogStatus;
    attempt_count: number;
    last_code: number | null;
    duration_ms: number | null;
    last_error: string | null;
    held_reason: ConnectorLogRow["heldReason"];
    next_attempt_at: string | null;
    last_attempt_at: string | null;
    request_summary: unknown;
  };
  const raw = (rowsResult.data ?? []) as unknown as Row[];
  const page = raw.slice(0, LOG_PAGE);

  // Who answered: a name or email from each response, shown in the row.
  const ids = [...new Set(page.map((r) => r.response_id).filter(Boolean))] as string[];
  const byResponse = new Map<string, Record<string, unknown>>();
  if (ids.length) {
    const { data: answers } = await supabase
      .from("answers")
      .select("response_id, question_id, value")
      .in("response_id", ids)
      .limit(5000);
    for (const a of answers ?? []) {
      const map = byResponse.get(a.response_id) ?? {};
      map[a.question_id] = a.value;
      byResponse.set(a.response_id, map);
    }
  }

  return {
    counts: Object.fromEntries(
      LOG_FILTERS.map((f, i) => [f, countResults[i]?.count ?? 0]),
    ) as Record<LogFilter, number>,
    olderThan: raw.length > LOG_PAGE ? (page.at(-1)?.created_at ?? null) : null,
    rows: page.map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      event: r.event,
      responseId: r.response_id,
      respondent: r.response_id
        ? respondentFromAnswers(byResponse.get(r.response_id))
        : null,
      status: r.status,
      attemptCount: r.attempt_count,
      maxAttempts: MAX_DELIVERY_ATTEMPTS,
      code: r.last_code,
      durationMs: r.duration_ms,
      message: r.last_error,
      heldReason: r.held_reason,
      nextAttemptAt: r.status === "failed" ? r.next_attempt_at : null,
      lastAttemptAt: r.last_attempt_at,
      request: summary(r.request_summary),
    })),
  };
}

/** The 7-day numbers in the right rail (connector_link_stats). */
export type LinkStats = {
  delivered: number;
  retried: number;
  failed: number;
  waiting: number;
  lastStatus: LogStatus | null;
  lastAt: string | null;
};

export async function linkStats(
  supabase: Client,
  linkId: string,
  since: Date,
): Promise<LinkStats> {
  const { data } = await supabase.rpc("connector_link_stats", {
    p_link_id: linkId,
    p_since: since.toISOString(),
  });
  const d = (data ?? {}) as Record<string, unknown>;
  const n = (k: string) => (typeof d[k] === "number" ? (d[k] as number) : 0);
  return {
    delivered: n("delivered"),
    retried: n("retried"),
    failed: n("failed"),
    waiting: n("waiting"),
    lastStatus: typeof d.last_status === "string" ? (d.last_status as LogStatus) : null,
    lastAt: typeof d.last_at === "string" ? d.last_at : null,
  };
}

/** The last 7 days of each of a form's links, by link id. */
export async function weekStatsByLink(
  supabase: Client,
  linkIds: string[],
): Promise<Map<string, LinkStats>> {
  const since = new Date(Date.now() - 7 * 86_400_000);
  return new Map(
    await Promise.all(
      linkIds.map(async (id) => [id, await linkStats(supabase, id, since)] as const),
    ),
  );
}

/**
 * What the app would get from the form's newest response with the saved
 * settings (P2 spec 2's "Example: latest response"): field names and
 * values, for people who may read responses. The page blurs the values
 * until clicked. Null when there's no response yet or the form is
 * confidential (nothing is sent then).
 */
export async function linkPreview(
  admin: Client,
  link: { formId: string; mapping: MappingRow[]; settings: Record<string, unknown> },
): Promise<{ responseId: string; rows: { field: string; value: string }[] } | null> {
  const [{ data: form }, { data: newest }] = await Promise.all([
    admin.from("forms").select("confidential").eq("id", link.formId).maybeSingle(),
    admin
      .from("responses")
      .select("id")
      .eq("form_id", link.formId)
      .eq("status", "completed")
      .order("completed_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (!newest || form?.confidential) return null;
  const ctx = await loadResponseContext(admin, newest.id);
  if (!ctx) return null;
  const rows: { field: string; value: string }[] = [];
  const email =
    typeof link.settings.emailSource === "string"
      ? emailFrom(ctx, link.settings.emailSource)
      : null;
  if (email) rows.push({ field: "Email", value: email });
  for (const [field, value] of Object.entries(applyMapping(ctx, link.mapping)))
    rows.push({ field, value: String(value).slice(0, 120) });
  return { responseId: newest.id, rows: rows.slice(0, 30) };
}
