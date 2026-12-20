import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { getWorkspacePlan, hasFeature } from "@/domains/billing/entitlements";
import { timerLimits, timerOf, type ExtraSource, type QuizTimer } from "./timer";

type Client = SupabaseClient<Database>;

/**
 * Quiz timer (P3 spec 49), on the server. A timed response's attempt
 * (public.quiz_attempts) holds when it started and its deadlines; every
 * change goes through a database function that locks it and reads the
 * database's clock. The answers stay where every response keeps them.
 */

/** A browser window's id: the attempt belongs to one window at a time. */
export const TAB_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

/** What the database functions return (times are epoch ms). */
export type AttemptJson = {
  outcome:
    | "started"
    | "running"
    | "elsewhere"
    | "submitted"
    | "not_found"
    | "not_started"
    | "link_used"
    | "link_invalid";
  status?: "running" | "submitted";
  server_now?: number;
  started_at?: number;
  deadline?: number | null;
  factor?: number;
  extra?: ExtraSource | null;
  question?: { id: string; deadline: number } | null;
  timed_out?: string[];
  elsewhere?: boolean;
  on_question_end?: QuizTimer["onQuestionEnd"];
  grace_ms?: number;
};

export class QuizTimeOverError extends Error {
  constructor(
    public readonly scope: "quiz" | "question",
    public readonly questionId: string | null = null,
  ) {
    super(scope === "quiz" ? "quiz time over" : "question time over");
  }
}

export class QuizMovedError extends Error {
  constructor() {
    super("quiz moved to another window");
  }
}

/** The timer a response's form runs with, if its plan allows it. */
export async function activeTimer(
  admin: Client,
  schema: FormSchemaV1,
  workspaceId: string,
): Promise<QuizTimer | null> {
  const timer = timerOf(schema);
  if (!timer) return null;
  const { entitlements } = await getWorkspacePlan(admin, workspaceId);
  return hasFeature(entitlements, "quiz_timer") ? timer : null;
}

/** Whether extra-time links work for this workspace. */
export async function extraLinksAllowed(admin: Client, workspaceId: string) {
  const { entitlements } = await getWorkspacePlan(admin, workspaceId);
  return hasFeature(entitlements, "quiz_extra_time_links");
}

/**
 * An extra-time link as the start screen needs it (bug list HF-116):
 * its extra time while it can still be used, "used" once used or turned
 * off, "invalid" when no such link exists for this form.
 */
export type ExtraLinkState =
  { state: "ok"; factor: number } | { state: "used" } | { state: "invalid" };

export async function extraLinkState(
  admin: Client,
  input: { formId: string; workspaceId: string; token: string },
): Promise<ExtraLinkState> {
  if (!EXTRA_TOKEN_PATTERN.test(input.token)) return { state: "invalid" };
  const { data, error } = await admin
    .from("quiz_extra_time_links")
    .select("factor, used_at, revoked_at, form_id")
    .eq("token_hash", hashExtraTimeToken(input.token))
    .maybeSingle();
  if (error) throw error;
  if (!data || data.form_id !== input.formId) return { state: "invalid" };
  if (
    data.used_at ||
    data.revoked_at ||
    !(await extraLinksAllowed(admin, input.workspaceId))
  )
    return { state: "used" };
  return { state: "ok", factor: Number(data.factor) };
}

export async function attemptExists(admin: Client, responseId: string) {
  const { data, error } = await admin
    .from("quiz_attempts")
    .select("status")
    .eq("response_id", responseId)
    .maybeSingle();
  if (error) throw error;
  return data?.status ?? null;
}

/** 32 random bytes, base64url: 43 characters. */
export function newExtraTimeToken(): string {
  return randomBytes(32).toString("base64url");
}

export const EXTRA_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function hashExtraTimeToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/**
 * Start quiz: the attempt and its deadlines, or the running one again
 * (a refresh). Extra time comes from the form's setting (the tick box)
 * or a link, never from a number the browser sends.
 */
export async function startAttempt(
  admin: Client,
  input: {
    responseId: string;
    schema: FormSchemaV1;
    timer: QuizTimer;
    workspaceId: string;
    tab: string | null;
    askedExtra?: boolean;
    linkToken?: string | null;
  },
): Promise<AttemptJson> {
  let linkHash: string | null = null;
  if (input.linkToken) {
    if (!EXTRA_TOKEN_PATTERN.test(input.linkToken)) return { outcome: "link_invalid" };
    linkHash = hashExtraTimeToken(input.linkToken);
    // A code that never existed says so, not "already used" (HF-116).
    const { data: link } = await admin
      .from("quiz_extra_time_links")
      .select("id")
      .eq("token_hash", linkHash)
      .maybeSingle();
    if (!link) return { outcome: "link_invalid" };
    if (!input.timer.extra.links || !(await extraLinksAllowed(admin, input.workspaceId)))
      return { outcome: "link_used" };
  }
  const asked = !linkHash && !!input.askedExtra && input.timer.extra.ask;
  const { data, error } = await admin.rpc("quiz_start", {
    p_response_id: input.responseId,
    p_limits: timerLimits(input.schema, input.timer) as unknown as Json,
    p_factor: asked ? input.timer.extra.factor : 1,
    p_source: asked ? "checkbox" : (null as unknown as string),
    p_link_hash: linkHash as unknown as string,
    p_tab: input.tab as unknown as string,
  });
  if (error) throw error;
  return data as unknown as AttemptJson;
}

export async function enterQuestion(
  admin: Client,
  responseId: string,
  questionId: string,
  tab: string | null,
  timedOut?: string | null,
): Promise<AttemptJson> {
  const { data, error } = await admin.rpc("quiz_enter", {
    p_response_id: responseId,
    p_question_id: questionId,
    p_tab: tab as unknown as string,
    p_timed_out: (timedOut ?? null) as unknown as string,
  });
  if (error) throw error;
  return data as unknown as AttemptJson;
}

export async function claimAttempt(
  admin: Client,
  responseId: string,
  tab: string,
): Promise<AttemptJson> {
  const { data, error } = await admin.rpc("quiz_claim", {
    p_response_id: responseId,
    p_tab: tab,
  });
  if (error) throw error;
  return data as unknown as AttemptJson;
}

/**
 * A timed response's attempt, started now if it wasn't (an API caller
 * that never pressed Start quiz gets the same limits from now). Null
 * when the response isn't timed.
 */
export async function ensureAttempt(
  admin: Client,
  responseId: string,
  schema: FormSchemaV1,
  workspaceId: string,
): Promise<"running" | "submitted" | null> {
  if (!timerOf(schema)) return null;
  const existing = await attemptExists(admin, responseId);
  if (existing === "running" || existing === "submitted") return existing;
  const timer = await activeTimer(admin, schema, workspaceId);
  if (!timer) return null;
  const started = await startAttempt(admin, {
    responseId,
    schema,
    timer,
    workspaceId,
    tab: null,
  });
  return started.outcome === "started" || started.outcome === "running"
    ? "running"
    : null;
}

/** What still counts at submit (quiz_submit_view). */
export type SubmitView = {
  outcome: "running" | "submitted" | "not_started";
  quiz_over: boolean;
  time_up: boolean;
  over: string[];
  ran_out: string[];
  stored: Record<string, unknown>;
};

export async function submitView(
  admin: Client,
  responseId: string,
  auto: boolean,
): Promise<SubmitView | null> {
  const { data, error } = await admin.rpc("quiz_submit_view", {
    p_response_id: responseId,
    p_auto: auto,
  });
  if (error) throw error;
  const view = data as unknown as SubmitView;
  return view.outcome === "not_started" ? null : view;
}

/**
 * The answers a timed submit may use: the server's own answer for any
 * question whose time is over, and only the server's once the quiz's
 * time is over.
 */
export function timedAnswers(
  view: SubmitView,
  given: Record<string, unknown>,
): Record<string, unknown> {
  if (view.quiz_over) return { ...view.stored };
  const out = { ...given };
  for (const id of view.over) {
    if (id in view.stored) out[id] = view.stored[id];
    else delete out[id];
  }
  return out;
}

export type FinalizedBy = "respondent" | "auto_browser" | "auto_server";

export async function finishAttempt(
  admin: Client,
  responseId: string,
  by: FinalizedBy,
  ranOut: string[],
): Promise<void> {
  const { error } = await admin.rpc("quiz_finish", {
    p_response_id: responseId,
    p_by: by,
    p_ran_out: ranOut,
  });
  if (error) throw error;
}

export async function dueAttempts(admin: Client, limit = 500): Promise<string[]> {
  const { data, error } = await admin.rpc("quiz_due_attempts", { p_limit: limit });
  if (error) throw error;
  return (data ?? []).map((row: { response_id: string }) => row.response_id);
}
