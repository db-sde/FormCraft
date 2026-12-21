import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { getWorkspacePlan, type Entitlements } from "@/domains/billing/entitlements";
import { quotaUsed, takeQuota } from "@/domains/billing/quotas";
import {
  conditionHolds,
  loadResponseContext,
  type ResponseContext,
} from "@/domains/responses/context";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { defaultSender } from "@/domains/notifications/mailer";
import { ownerEmailRecipients } from "@/domains/notifications/owner-queue";
import { workspaceEmailBrand } from "@/domains/notifications/branding";
import { appBaseUrlFor } from "@/domains/white-label/app-host";
import { nextBackoffDelayMs } from "@/domains/webhooks/backoff";
import {
  Definition,
  Trigger,
  STEP_LABELS,
  tagsIn,
  textFields,
  type Step,
  type TriggerKind,
} from "./definition";
import { findStep, flatten, nextStep, numbering } from "./tree";
import { nextScheduleTime, safeZone } from "./schedule";
import {
  runStep,
  type AutomationDeps,
  type StepContext,
  type StepOutcome,
  type StepRecord,
} from "./steps";

type Client = SupabaseClient<Database>;
type AutomationRow = Database["public"]["Tables"]["automations"]["Row"];
export type RunRow = Database["public"]["Tables"]["automation_runs"]["Row"];

/**
 * The automation engine (P3 spec 27). Events insert runs (after the
 * conditions and the monthly count); the worker claims due runs and
 * walks their steps, recording each result in `steps`. A Wait, an
 * approval or signatures park the run as Waiting; errors worth retrying
 * park it as Retrying at 1, 5, 30 min, 2, 6 and 12 h.
 */

/** Seven tries in all (the first and six retries). */
export const MAX_ATTEMPTS = 7;
export const PAUSE_AFTER = 20;
export const MAX_DEPTH = 3;
export const RUN_DAYS = 90;
export const OVER_LIMIT_DAYS = 7;
export const SCHEDULE_CAP = 500;
export const RETRY_ALL_CAP = 200;
/** How long one worker call walks steps before handing back. */
const BUDGET_MS = 40_000;

export type AutomationEvent = {
  kind: TriggerKind;
  responseId: string;
  /** With the automation and response, unique: an event fires once. */
  eventId: string;
  depth?: number;
  /** response_edited: the questions that changed. */
  changed?: string[];
  /** approval_decided. */
  decision?: "approved" | "rejected";
  /** payment_received, in minor units. */
  amountMinor?: number;
  currency?: string;
  /** signing_finished. */
  signing?: "completed" | "declined" | "expired";
  /** new_response fired for a partial response. */
  partial?: boolean;
};

export type StoredAutomation = AutomationRow & { triggerParsed: Trigger };

function parseTrigger(raw: Json): Trigger | null {
  const parsed = Trigger.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** The definition a run uses: its own version, kept for running runs. */
export function definitionFor(
  automation: AutomationRow,
  version: number,
): Definition | null {
  if (version === automation.version) {
    const parsed = Definition.safeParse(automation.definition);
    return parsed.success ? parsed.data : null;
  }
  const kept =
    (automation.versions as { version?: number; definition?: unknown }[] | null) ?? [];
  const old = kept.find((v) => v.version === version);
  if (!old) return null;
  const parsed = Definition.safeParse(old.definition);
  return parsed.success ? parsed.data : null;
}

function triggerMatches(
  trigger: Trigger,
  event: AutomationEvent,
  ctx: ResponseContext,
): boolean {
  if (trigger.kind !== event.kind) return false;
  switch (trigger.kind) {
    case "new_response":
      return event.partial ? trigger.includePartial : true;
    case "response_edited":
      return (
        !trigger.questions.length ||
        (event.changed ?? []).some((q) => trigger.questions.includes(q))
      );
    case "approval_decided":
      return trigger.outcome === "either" || trigger.outcome === event.decision;
    case "payment_received": {
      if (trigger.minimumAmount === null) return true;
      const digits = ["JPY", "KRW", "VND", "CLP", "ISK", "UGX"].includes(
        (event.currency ?? ctx.payment?.currency ?? "").toUpperCase(),
      )
        ? 0
        : 2;
      const amount = (event.amountMinor ?? ctx.payment?.amount ?? 0) / 10 ** digits;
      return amount >= trigger.minimumAmount;
    }
    case "signing_finished":
      return event.signing === "completed" || trigger.alsoDeclinedOrExpired;
    case "schedule":
      return true;
  }
}

// --- plans ------------------------------------------------------------------------

/**
 * Pauses what the plan no longer allows (newest first; nothing is
 * deleted): automations past the per-form count, and Wait steps or
 * schedules without `automation_waits`.
 */
export async function applyPlanPauses(
  admin: Client,
  formId: string,
  entitlements: Entitlements,
): Promise<void> {
  const { data: rows } = await admin
    .from("automations")
    .select("id, enabled, paused_reason, trigger, definition, created_at")
    .eq("form_id", formId)
    .eq("enabled", true)
    .is("paused_reason", null)
    .order("created_at", { ascending: true });
  if (!rows?.length) return;
  const pause = async (ids: string[], reason: string) => {
    if (ids.length) {
      await admin.from("automations").update({ paused_reason: reason }).in("id", ids);
    }
  };
  if (!entitlements.automations) {
    await pause(
      rows.map((r) => r.id),
      "Paused: automations are available on Starter and up.",
    );
    return;
  }
  const waits = entitlements.automation_waits;
  const needWaits = rows.filter((r) => {
    if (waits) return false;
    const t = parseTrigger(r.trigger);
    const d = Definition.safeParse(r.definition);
    return (
      t?.kind === "schedule" ||
      (d.success && flatten(d.data.steps).some((e) => e.step.kind === "wait"))
    );
  });
  await pause(
    needWaits.map((r) => r.id),
    "Paused: Wait steps and schedules are available on Pro and up.",
  );
  const limit = entitlements.automations_per_form;
  const rest = rows.filter((r) => !needWaits.includes(r));
  if (limit !== null && rest.length > limit) {
    await pause(
      rest.slice(limit).map((r) => r.id),
      `Paused: your plan allows ${limit} automation${limit === 1 ? "" : "s"} per form.`,
    );
  }
}

// --- firing ------------------------------------------------------------------------

/**
 * Inserts the runs an event starts, one per matching automation (the
 * unique key makes a repeated event a no-op). Returns the new run ids
 * the caller may process right away. Never throws.
 */
export async function fireAutomations(
  admin: Client,
  event: AutomationEvent,
  deps: AutomationDeps = {},
): Promise<string[]> {
  try {
    const { data: response } = await admin
      .from("responses")
      .select("id, form_id, status, is_test, forms!inner(workspace_id)")
      .eq("id", event.responseId)
      .maybeSingle();
    if (!response || response.is_test) return [];
    if (!event.partial && response.status !== "completed") return [];
    const workspaceId = (response.forms as unknown as { workspace_id: string })
      .workspace_id;
    const { data: automations } = await admin
      .from("automations")
      .select("*")
      .eq("form_id", response.form_id)
      .eq("enabled", true)
      .is("paused_reason", null)
      .eq("trigger->>kind", event.kind);
    if (!automations?.length) return [];
    const plan = await getWorkspacePlan(admin, workspaceId);
    await applyPlanPauses(admin, response.form_id, plan.entitlements);
    const ctx = await loadResponseContext(admin, event.responseId);
    if (!ctx) return [];
    const made: string[] = [];
    for (const automation of automations) {
      const { data: still } = await admin
        .from("automations")
        .select("paused_reason")
        .eq("id", automation.id)
        .maybeSingle();
      if (still?.paused_reason) continue;
      const trigger = parseTrigger(automation.trigger);
      const def = definitionFor(automation, automation.version);
      if (!trigger || !def || !triggerMatches(trigger, event, ctx)) continue;
      if (def.condition && !conditionHolds(ctx, def.condition)) continue;
      const id = await insertRun(admin, automation, event, plan.entitlements, deps);
      if (id) made.push(id);
    }
    return made;
  } catch (error) {
    console.error("automations: fire failed", error);
    return [];
  }
}

async function insertRun(
  admin: Client,
  automation: AutomationRow,
  event: AutomationEvent,
  entitlements: Entitlements,
  deps: AutomationDeps,
): Promise<string | null> {
  const now = deps.now ?? new Date();
  const depth = event.depth ?? 0;
  const tooDeep = depth > MAX_DEPTH;
  const { data: row } = await admin
    .from("automation_runs")
    .upsert(
      {
        workspace_id: automation.workspace_id,
        automation_id: automation.id,
        automation_version: automation.version,
        response_id: event.responseId,
        trigger_kind: event.kind,
        event_id: event.eventId.slice(0, 200),
        depth: Math.min(depth, 10),
        status: tooDeep ? "stopped" : "over_limit",
        error: tooDeep ? "Stopped to prevent a loop" : "Over limit",
        ended_at: tooDeep ? now.toISOString() : null,
      },
      { onConflict: "automation_id,response_id,event_id", ignoreDuplicates: true },
    )
    .select("id")
    .maybeSingle();
  if (!row || tooDeep) return null;
  // A run is one trigger that passed the conditions; steps aren't counted.
  if (
    !(await takeQuota(admin, automation.workspace_id, "automation_runs", 1, {
      entitlements,
    }))
  ) {
    await usageAlert(admin, automation.workspace_id, entitlements, deps, true);
    return null;
  }
  await admin
    .from("automation_runs")
    .update({ status: "running", error: null, resume_at: now.toISOString() })
    .eq("id", row.id);
  await usageAlert(admin, automation.workspace_id, entitlements, deps, false);
  return row.id;
}

/** The 80% and 100% emails, once each a month. */
async function usageAlert(
  admin: Client,
  workspaceId: string,
  entitlements: Entitlements,
  deps: AutomationDeps,
  refused: boolean,
): Promise<void> {
  const limit = entitlements.automation_runs_per_month;
  if (limit === null || limit <= 0) return;
  const used = refused ? limit : await quotaUsed(admin, workspaceId, "automation_runs");
  const level = used >= limit ? 100 : used >= limit * 0.8 ? 80 : null;
  if (!level) return;
  const period = new Date().toISOString().slice(0, 8) + "01";
  const { data: inserted } = await admin
    .from("automation_usage_alerts")
    .upsert(
      { workspace_id: workspaceId, period_start: period, level },
      { onConflict: "workspace_id,period_start,level", ignoreDuplicates: true },
    )
    .select("level")
    .maybeSingle();
  if (!inserted) return;
  const send = deps.send === undefined ? defaultSender() : deps.send;
  if (!send) return;
  const { data: owner } = await admin
    .from("workspaces")
    .select("owner_id, name")
    .eq("id", workspaceId)
    .maybeSingle();
  if (!owner) return;
  const { data: user } = await admin.auth.admin.getUserById(owner.owner_id);
  const to = user?.user?.email;
  if (!to) return;
  const base = await appBaseUrlFor(admin, workspaceId);
  const title =
    level === 100
      ? "Your automation runs for this month are used up"
      : "You've used 80% of this month's automation runs";
  const body =
    level === 100
      ? `${owner.name} has used all ${limit.toLocaleString("en-US")} automation runs this month. New runs wait as "Over limit" for up to 7 days and start in order after an upgrade or the monthly reset.`
      : `${owner.name} has used ${used.toLocaleString("en-US")} of ${limit.toLocaleString("en-US")} automation runs this month.`;
  const { brand, fromName, from } = await workspaceEmailBrand(admin, workspaceId);
  await send({
    to: [to],
    subject: title,
    html: renderEmailHtml({
      tag: "Automations",
      tagColor: "#fdecc8",
      title,
      body,
      button: { label: "See plans", href: `${base}/settings/billing` },
      fine: "You're getting this as the workspace's owner.",
      brand,
    }),
    text: [title, "", body, "", `See plans: ${base}/settings/billing`].join("\n"),
    fromName,
    from,
    idempotencyKey: `automation-usage:${workspaceId}:${period}:${level}`,
  });
}

// --- the worker ---------------------------------------------------------------------

type Loaded = {
  run: RunRow;
  automation: AutomationRow;
  def: Definition;
  records: Map<string, StepRecord>;
};

function recordsOf(run: RunRow): Map<string, StepRecord> {
  const list = (run.steps as unknown as StepRecord[] | null) ?? [];
  return new Map(list.map((r) => [r.id, r]));
}

async function save(
  admin: Client,
  runId: string,
  records: Map<string, StepRecord>,
  patch: Database["public"]["Tables"]["automation_runs"]["Update"],
): Promise<void> {
  await admin
    .from("automation_runs")
    .update({ ...patch, steps: [...records.values()] as unknown as Json })
    .eq("id", runId);
}

/** Claims due runs (or the given ones) and walks their steps. */
export async function processAutomationRuns(
  admin: Client,
  options: { runIds?: string[]; limit?: number; budgetMs?: number } = {},
  deps: AutomationDeps = {},
): Promise<{ processed: number; payloads: Map<string, Map<string, unknown>> }> {
  const { data: claimed, error } = await admin.rpc("automation_claim", {
    p_limit: options.limit ?? 20,
    ...(options.runIds ? { p_ids: options.runIds } : {}),
  });
  if (error) throw error;
  const started = Date.now();
  const budget = options.budgetMs ?? BUDGET_MS;
  const payloads = new Map<string, Map<string, unknown>>();
  for (const run of claimed ?? []) {
    const left = budget - (Date.now() - started);
    if (left <= 1000) {
      await admin.from("automation_runs").update({ locked_until: null }).eq("id", run.id);
      continue;
    }
    const mine = new Map<string, unknown>();
    payloads.set(run.id, mine);
    try {
      await walk(admin, run, deps, started + budget, mine);
    } catch (e) {
      console.error("automations: run failed", run.id, e);
      await admin
        .from("automation_runs")
        .update({
          locked_until: null,
          resume_at: new Date(Date.now() + 60_000).toISOString(),
        })
        .eq("id", run.id);
    }
  }
  return { processed: claimed?.length ?? 0, payloads };
}

async function stop(
  admin: Client,
  run: RunRow,
  records: Map<string, StepRecord>,
  reason: string,
  now: Date,
) {
  await save(admin, run.id, records, {
    status: "stopped",
    error: reason,
    ended_at: now.toISOString(),
    resume_at: null,
    waiting_on: null,
    locked_until: null,
  });
}

async function walk(
  admin: Client,
  run: RunRow,
  deps: AutomationDeps,
  deadline: number,
  payloads: Map<string, unknown>,
): Promise<void> {
  const now = () => deps.now ?? new Date();
  const records = recordsOf(run);
  const { data: automation } = await admin
    .from("automations")
    .select("*")
    .eq("id", run.automation_id)
    .maybeSingle();
  if (!automation) return;
  if (
    !run.is_test &&
    now().getTime() - new Date(run.created_at).getTime() > RUN_DAYS * 86_400_000
  ) {
    return stop(admin, run, records, "Timed out", now());
  }
  if (!run.response_id) return stop(admin, run, records, "Response was deleted", now());
  const { data: alive } = await admin
    .from("responses")
    .select("id")
    .eq("id", run.response_id)
    .maybeSingle();
  if (!alive) return stop(admin, run, records, "Response was deleted", now());
  const def = definitionFor(automation, run.automation_version);
  if (!def)
    return stop(
      admin,
      run,
      records,
      "That version of the automation is no longer kept",
      now(),
    );
  const ctx = await loadResponseContext(admin, run.response_id);
  if (!ctx) return stop(admin, run, records, "Response was deleted", now());
  const loaded: Loaded = { run, automation, def, records };
  let { current } = { current: run.current_step };

  // A parked step: a Wait ends; an approval, signatures or an app call
  // is checked again.
  if (run.status === "waiting" && current) {
    const step = findStep(def.steps, current);
    const record = records.get(current);
    if (!step || !record)
      return stop(admin, run, records, "The automation changed under this run", now());
    const on = (run.waiting_on ?? {}) as Record<string, string>;
    if (on.approval || on.signature_request_id) {
      const settled = await settledWait(admin, on);
      if (!settled) {
        await save(admin, run.id, records, {
          resume_at: new Date(now().getTime() + 6 * 3600_000).toISOString(),
          locked_until: null,
        });
        return;
      }
      record.output = { ...record.output, status: settled };
      record.detail =
        settled === "approved" || settled === "rejected"
          ? `Decision: ${settled}`
          : `Signing ${settled}`;
    }
    record.status = "done";
    record.ended_at = now().toISOString();
    const next = nextStep(def.steps, current);
    current = next?.id ?? null;
    if (!next) return finish(admin, loaded, deps, now());
    await save(admin, run.id, records, {
      status: "running",
      current_step: current,
      waiting_on: null,
    });
  } else if (!current && records.size === 0) {
    current = def.steps[0]?.id ?? null;
    if (!current) return finish(admin, loaded, deps, now());
  }

  while (current) {
    if (Date.now() > deadline) {
      await save(admin, run.id, records, {
        status: "running",
        current_step: current,
        resume_at: now().toISOString(),
        locked_until: null,
      });
      return;
    }
    const step = findStep(def.steps, current);
    if (!step)
      return stop(admin, run, records, "The automation changed under this run", now());
    const numbers = numbering(def.steps);

    // A step that needs an output of a step that failed (and was
    // skipped past) is skipped too.
    const needs = neededSteps(step).filter((id) => records.get(id)?.status === "failed");
    if (needs.length) {
      records.set(step.id, {
        id: step.id,
        kind: step.kind,
        status: "skipped",
        attempts: 0,
        started_at: now().toISOString(),
        ended_at: now().toISOString(),
        detail: `Skipped: needs step ${numbers.get(needs[0]) ?? needs[0]}, which failed`,
        error: null,
        input: null,
        output: {},
      });
      const next = nextStep(def.steps, step.id);
      current = next?.id ?? null;
      await save(admin, run.id, records, { current_step: current, status: "running" });
      continue;
    }

    const previous = records.get(step.id);
    const attempts = (previous?.status === "retrying" ? previous.attempts : 0) + 1;
    const record: StepRecord = {
      id: step.id,
      kind: step.kind,
      status: "retrying",
      attempts,
      started_at:
        previous?.status === "retrying" ? previous.started_at : now().toISOString(),
      ended_at: null,
      detail: null,
      error: null,
      input: previous?.input ?? null,
      output: previous?.status === "retrying" ? previous.output : {},
    };
    records.set(step.id, record);
    const stepCtx: StepContext = {
      admin,
      runId: run.id,
      depth: run.depth,
      automation: {
        id: automation.id,
        name: automation.name,
        workspace_id: automation.workspace_id,
        form_id: automation.form_id,
      },
      ctx,
      records,
      deps,
      deliveryId: `${run.id}:${step.id}:${run.attempt_group}`,
      test: run.is_test
        ? { email: await testerEmail(admin, run.tester_id), callApps: run.call_apps }
        : null,
      payloads,
      now: now(),
    };
    let outcome: StepOutcome;
    try {
      outcome = await runStep(step, stepCtx);
    } catch (e) {
      console.error("automations: step threw", step.kind, e);
      outcome = {
        ok: false,
        retry: true,
        error: "Something went wrong running this step",
      };
    }
    record.input = outcome.input ?? record.input;
    if (outcome.ok) {
      record.status = outcome.would ? "would_send" : outcome.wait ? "waiting" : "done";
      record.detail = outcome.detail;
      record.output = { ...stripPending(record.output), ...(outcome.output ?? {}) };
      record.error = null;
      if (outcome.wait) {
        record.ended_at = null;
        await save(admin, run.id, records, {
          status: "waiting",
          current_step: step.id,
          resume_at: outcome.wait.until.toISOString(),
          waiting_on: (outcome.wait.on ?? {
            until: outcome.wait.until.toISOString(),
          }) as Json,
          locked_until: null,
        });
        return;
      }
      record.ended_at = now().toISOString();
      const next = nextStep(def.steps, step.id, outcome.branch);
      current = next?.id ?? null;
      await save(admin, run.id, records, {
        current_step: current,
        status: "running",
        error: null,
      });
      continue;
    }

    record.error = outcome.error.slice(0, 500);
    if (outcome.attempts !== undefined) record.attempts = Math.max(1, outcome.attempts);
    const tries = record.attempts;
    const delay =
      outcome.retry && tries < MAX_ATTEMPTS ? nextBackoffDelayMs(tries) : null;
    if (delay !== null) {
      record.status = "retrying";
      const wait = Math.min(Math.max(delay, outcome.retryAfterMs ?? 0), 12 * 3600_000);
      await save(admin, run.id, records, {
        status: "retrying",
        current_step: step.id,
        resume_at: new Date(now().getTime() + (run.is_test ? 0 : wait)).toISOString(),
        locked_until: null,
        error: `${STEP_LABELS[step.kind]}: try ${tries + 1} of ${MAX_ATTEMPTS}`,
      });
      // A test doesn't wait for retries: it reports the first failure.
      if (!run.is_test) return;
    }
    record.status = "failed";
    record.ended_at = now().toISOString();
    if (step.onFail === "skip") {
      record.skipped_failure = true;
      const next = nextStep(def.steps, step.id);
      current = next?.id ?? null;
      await save(admin, run.id, records, {
        current_step: current,
        status: "running",
        error: null,
      });
      continue;
    }
    return failRun(admin, loaded, step, record, deps, now());
  }
  return finish(admin, loaded, deps, now());
}

function stripPending(output: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(output).filter(([k]) => k !== "pending"));
}

/** Earlier steps whose outputs this step uses (tags and attachments). */
function neededSteps(step: Step): string[] {
  const ids = new Set<string>();
  for (const text of textFields(step)) {
    for (const tag of tagsIn(text)) {
      const head = tag.split(".")[0];
      if (/^step\d+$/.test(head)) ids.add(head);
    }
  }
  const attach = (step.config as { attach?: unknown }).attach;
  if (Array.isArray(attach))
    for (const id of attach) if (typeof id === "string") ids.add(id);
  return [...ids];
}

async function settledWait(
  admin: Client,
  on: Record<string, string>,
): Promise<string | null> {
  if (on.approval) {
    const { data } = await admin
      .from("responses")
      .select("approval_status")
      .eq("id", on.approval)
      .maybeSingle();
    const s = data?.approval_status;
    return s === "approved" || s === "rejected"
      ? s
      : s === "none" || s === "cancelled"
        ? "cancelled"
        : null;
  }
  const { data } = await admin
    .from("signature_requests")
    .select("status")
    .eq("id", on.signature_request_id)
    .maybeSingle();
  const s = data?.status;
  return !s
    ? "voided"
    : ["completed", "declined", "expired", "voided", "failed"].includes(s)
      ? s
      : null;
}

async function testerEmail(admin: Client, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const { data } = await admin.auth.admin.getUserById(userId);
  return data?.user?.email ?? null;
}

async function finish(
  admin: Client,
  loaded: Loaded,
  deps: AutomationDeps,
  now: Date,
): Promise<void> {
  await save(admin, loaded.run.id, loaded.records, {
    status: "done",
    current_step: null,
    error: null,
    ended_at: now.toISOString(),
    resume_at: null,
    waiting_on: null,
    locked_until: null,
  });
  if (!loaded.run.is_test && loaded.automation.consecutive_failures > 0) {
    await admin
      .from("automations")
      .update({ consecutive_failures: 0 })
      .eq("id", loaded.automation.id);
  }
  void deps;
}

async function failRun(
  admin: Client,
  loaded: Loaded,
  step: Step,
  record: StepRecord,
  deps: AutomationDeps,
  now: Date,
): Promise<void> {
  await save(admin, loaded.run.id, loaded.records, {
    status: "failed",
    current_step: step.id,
    error: record.error,
    ended_at: now.toISOString(),
    resume_at: null,
    waiting_on: null,
    locked_until: null,
  });
  if (loaded.run.is_test) return;
  const { data: fresh } = await admin
    .from("automations")
    .select("consecutive_failures, last_failure_email_at, paused_reason")
    .eq("id", loaded.automation.id)
    .maybeSingle();
  const failures = (fresh?.consecutive_failures ?? 0) + 1;
  const patch: Database["public"]["Tables"]["automations"]["Update"] = {
    consecutive_failures: failures,
  };
  if (failures >= PAUSE_AFTER && !fresh?.paused_reason) {
    patch.paused_reason = `Paused after ${PAUSE_AFTER} failures. Fix the step and resume.`;
  }
  // The first failure in a day is emailed at once; the cron sends a
  // digest of later ones (failureDigests).
  const last = fresh?.last_failure_email_at
    ? new Date(fresh.last_failure_email_at).getTime()
    : 0;
  if (now.getTime() - last >= 86_400_000) {
    patch.last_failure_email_at = now.toISOString();
    await admin.from("automations").update(patch).eq("id", loaded.automation.id);
    const number = numbering(loaded.def.steps).get(step.id);
    await emailFailure(admin, loaded.automation, deps, {
      subject: `Automation failed: ${loaded.automation.name}`,
      title: `${STEP_LABELS[step.kind]}${record.error ? `: ${record.error.replace(/^\d{3}: /, "")}` : " failed"}`,
      body: `A run of "${loaded.automation.name}" failed${number ? ` at step ${number}` : ""}. Fix the step, then retry the run from the run log. Steps that already ran won't run again.`,
      key: `automation-failed:${loaded.automation.id}:${now.toISOString().slice(0, 10)}`,
    });
    return;
  }
  await admin.from("automations").update(patch).eq("id", loaded.automation.id);
}

async function emailFailure(
  admin: Client,
  automation: Pick<AutomationRow, "id" | "form_id" | "workspace_id">,
  deps: AutomationDeps,
  words: { subject: string; title: string; body: string; key: string },
): Promise<void> {
  const send = deps.send === undefined ? defaultSender() : deps.send;
  if (!send) return;
  const people = await ownerEmailRecipients(admin, automation.form_id, {
    evenWhenOff: true,
  });
  const to = people?.recipients ?? [];
  if (!to.length) return;
  if (!(await takeQuota(admin, automation.workspace_id, "emails", to.length))) return;
  const base = await appBaseUrlFor(admin, automation.workspace_id);
  const url = `${base}/forms/${automation.form_id}/automations/${automation.id}?tab=log&status=failed`;
  const { brand, fromName, from } = await workspaceEmailBrand(
    admin,
    automation.workspace_id,
  );
  await send({
    to,
    subject: words.subject.slice(0, 200),
    html: renderEmailHtml({
      tag: "Automations",
      tagColor: "#fbe3dc",
      title: words.title.slice(0, 200),
      body: words.body,
      button: { label: "Open the run log", href: url },
      fine: "You get one email a day about failed runs of an automation.",
      brand,
    }),
    text: [words.title, "", words.body, "", `Open the run log: ${url}`].join("\n"),
    fromName,
    from,
    idempotencyKey: words.key.slice(0, 250),
  });
}

/** Daily digests: failures after the last email, once it's a day old. */
export async function failureDigests(
  admin: Client,
  deps: AutomationDeps = {},
): Promise<number> {
  const now = deps.now ?? new Date();
  const dayAgo = new Date(now.getTime() - 86_400_000).toISOString();
  const { data: rows } = await admin
    .from("automations")
    .select("id, name, form_id, workspace_id, last_failure_email_at")
    .lt("last_failure_email_at", dayAgo)
    .limit(200);
  let sent = 0;
  for (const a of rows ?? []) {
    const { count } = await admin
      .from("automation_runs")
      .select("id", { count: "exact", head: true })
      .eq("automation_id", a.id)
      .eq("status", "failed")
      .eq("is_test", false)
      .gt("ended_at", a.last_failure_email_at!);
    if (!count) continue;
    await admin
      .from("automations")
      .update({ last_failure_email_at: now.toISOString() })
      .eq("id", a.id);
    await emailFailure(admin, a, deps, {
      subject: `${count} failed run${count === 1 ? "" : "s"}: ${a.name}`,
      title: `${count} more run${count === 1 ? "" : "s"} of "${a.name}" failed`,
      body: "Since our last email. Open the run log to see why, then retry them.",
      key: `automation-digest:${a.id}:${now.toISOString().slice(0, 10)}`,
    });
    sent += 1;
  }
  return sent;
}

// --- waking ---------------------------------------------------------------------------

/** Runs waiting on this approval or signing request carry on now. */
export async function wakeWaiting(
  admin: Client,
  on: { approval: string } | { signature_request_id: string },
  deps: AutomationDeps = {},
): Promise<number> {
  const { data } = await admin
    .from("automation_runs")
    .update({ resume_at: new Date().toISOString() })
    .eq("status", "waiting")
    .contains("waiting_on", on as Record<string, string>)
    .select("id, depth");
  const ids = (data ?? []).map((r) => r.id);
  if (ids.length)
    await processAutomationRuns(admin, { runIds: ids }, deps).catch(() => undefined);
  return ids.length;
}

/** Stops runs of responses that went to Trash or were deleted. */
export async function stopRunsForResponses(
  admin: Client,
  responseIds: string[],
): Promise<void> {
  if (!responseIds.length) return;
  await admin
    .from("automation_runs")
    .update({
      status: "stopped",
      error: "Response was deleted",
      ended_at: new Date().toISOString(),
      resume_at: null,
      waiting_on: null,
    })
    .in("response_id", responseIds)
    .in("status", ["running", "waiting", "retrying", "over_limit"]);
}

// --- retries ---------------------------------------------------------------------------

/**
 * "Retry from this step": reruns the step and the ones after it. Steps
 * before it keep their results and are never sent again; the attempt
 * group in each delivery id changes, so the retried calls are new.
 */
export async function retryFromStep(
  admin: Client,
  runId: string,
  stepId: string | null,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { data: run } = await admin
    .from("automation_runs")
    .select("*")
    .eq("id", runId)
    .maybeSingle();
  if (!run || run.is_test) return { ok: false, message: "That run is gone." };
  if (run.status !== "failed" && run.status !== "stopped") {
    return { ok: false, message: "Only failed or stopped runs can be retried." };
  }
  if (!run.response_id) return { ok: false, message: "The response was deleted." };
  const { data: automation } = await admin
    .from("automations")
    .select("*")
    .eq("id", run.automation_id)
    .maybeSingle();
  if (!automation) return { ok: false, message: "That automation is gone." };
  const def = definitionFor(automation, run.automation_version);
  if (!def)
    return { ok: false, message: "That version of the automation is no longer kept." };
  const records = recordsOf(run);
  const from = stepId ?? run.current_step;
  if (!from || !findStep(def.steps, from))
    return { ok: false, message: "That step isn't in this run." };
  // Drop the step's result and everything recorded after it.
  const order = [...records.keys()];
  const at = order.indexOf(from);
  for (const id of at >= 0 ? order.slice(at) : [from]) records.delete(id);
  await save(admin, run.id, records, {
    status: "running",
    current_step: from,
    error: null,
    ended_at: null,
    resume_at: new Date().toISOString(),
    waiting_on: null,
    locked_until: null,
    attempt_group: run.attempt_group + 1,
  });
  return { ok: true };
}

/** "Retry all failed": up to 200 failed runs, each from its failed step. */
export async function retryAllFailed(
  admin: Client,
  automationId: string,
): Promise<number> {
  const { data: runs } = await admin
    .from("automation_runs")
    .select("id")
    .eq("automation_id", automationId)
    .eq("status", "failed")
    .eq("is_test", false)
    .order("created_at", { ascending: true })
    .limit(RETRY_ALL_CAP);
  let n = 0;
  for (const r of runs ?? []) if ((await retryFromStep(admin, r.id, null)).ok) n += 1;
  return n;
}

// --- tests ------------------------------------------------------------------------------

/**
 * "Test with a response": runs the saved automation now, in test mode
 * (emails only to the tester; apps, documents, approvals and signatures
 * show what they would send unless `callApps`; waits are skipped). Test
 * runs don't count toward the month and aren't in the log.
 */
export async function testRun(
  admin: Client,
  input: {
    automationId: string;
    responseId: string;
    testerId: string;
    callApps: boolean;
  },
  deps: AutomationDeps = {},
): Promise<{
  run: RunRow;
  payloads: Record<string, unknown>;
  /** False: the response doesn't meet the trigger's filter or the
   * condition, and the test ran anyway (HF-112). */
  conditionMet: boolean;
} | null> {
  const { data: automation } = await admin
    .from("automations")
    .select("*")
    .eq("id", input.automationId)
    .maybeSingle();
  if (!automation) return null;
  const trigger = parseTrigger(automation.trigger);
  const def = definitionFor(automation, automation.version);
  const ctx = await loadResponseContext(admin, input.responseId).catch(() => null);
  const conditionMet =
    !ctx ||
    ((!trigger ||
      !("filter" in trigger) ||
      !trigger.filter ||
      conditionHolds(ctx, trigger.filter)) &&
      (!def?.condition || conditionHolds(ctx, def.condition)));
  const { data: row, error } = await admin
    .from("automation_runs")
    .insert({
      workspace_id: automation.workspace_id,
      automation_id: automation.id,
      automation_version: automation.version,
      response_id: input.responseId,
      trigger_kind: (parseTrigger(automation.trigger)?.kind ?? "new_response") as string,
      event_id: `test:${randomUUID()}`,
      status: "running",
      is_test: true,
      tester_id: input.testerId,
      call_apps: input.callApps,
      resume_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error) throw error;
  const result = await processAutomationRuns(
    admin,
    { runIds: [row.id], budgetMs: 50_000 },
    deps,
  );
  const { data: run } = await admin
    .from("automation_runs")
    .select("*")
    .eq("id", row.id)
    .single();
  return {
    run: run!,
    payloads: Object.fromEntries(result.payloads.get(row.id) ?? []),
    conditionMet,
  };
}

// --- the cron -----------------------------------------------------------------------------

/** Scheduled automations whose time has come: one run per matching response. */
export async function runSchedules(
  admin: Client,
  deps: AutomationDeps = {},
): Promise<number> {
  const now = deps.now ?? new Date();
  const { data: due } = await admin
    .from("automations")
    .select("*")
    .eq("enabled", true)
    .is("paused_reason", null)
    .lte("next_run_at", now.toISOString())
    .limit(20);
  let fired = 0;
  for (const automation of due ?? []) {
    const trigger = parseTrigger(automation.trigger);
    if (trigger?.kind !== "schedule") {
      await admin
        .from("automations")
        .update({ next_run_at: null })
        .eq("id", automation.id);
      continue;
    }
    const { data: version } = await admin
      .from("form_versions")
      .select("schema")
      .eq("form_id", automation.form_id)
      .order("version_number", { ascending: false })
      .limit(1)
      .maybeSingle();
    const zone = safeZone(
      (version?.schema as { meta?: { timezone?: string } } | null)?.meta?.timezone,
    );
    const occurrence = automation.next_run_at!;
    // Claim the occurrence first, so a second worker doesn't fire it.
    const { data: claimed } = await admin
      .from("automations")
      .update({
        next_run_at: nextScheduleTime(trigger.schedule, zone, now).toISOString(),
        last_scheduled_at: occurrence,
      })
      .eq("id", automation.id)
      .eq("next_run_at", occurrence)
      .select("id")
      .maybeSingle();
    if (!claimed) continue;
    const plan = await getWorkspacePlan(admin, automation.workspace_id);
    await applyPlanPauses(admin, automation.form_id, plan.entitlements);
    const { data: still } = await admin
      .from("automations")
      .select("paused_reason")
      .eq("id", automation.id)
      .maybeSingle();
    if (still?.paused_reason) continue;
    let query = admin
      .from("responses")
      .select("id")
      .eq("form_id", automation.form_id)
      .eq("status", "completed")
      .eq("is_test", false)
      .order("completed_at", { ascending: true })
      .limit(SCHEDULE_CAP);
    if (trigger.schedule.window === "since_last" && automation.last_scheduled_at) {
      query = query.gt("completed_at", automation.last_scheduled_at);
    }
    const { data: responses } = await query;
    const def = definitionFor(automation, automation.version);
    if (!def) continue;
    for (const r of responses ?? []) {
      const ctx = await loadResponseContext(admin, r.id);
      if (!ctx) continue;
      if (trigger.filter && !conditionHolds(ctx, trigger.filter)) continue;
      if (def.condition && !conditionHolds(ctx, def.condition)) continue;
      const id = await insertRun(
        admin,
        automation,
        { kind: "schedule", responseId: r.id, eventId: `schedule:${occurrence}` },
        plan.entitlements,
        deps,
      );
      if (id) fired += 1;
    }
  }
  return fired;
}

/** Over-limit runs start (oldest first) once there's room; after 7 days they stop. */
export async function releaseOverLimit(
  admin: Client,
  deps: AutomationDeps = {},
): Promise<number> {
  const now = deps.now ?? new Date();
  await admin
    .from("automation_runs")
    .update({
      status: "stopped",
      error: "Monthly runs ran out",
      ended_at: now.toISOString(),
    })
    .eq("status", "over_limit")
    .lt(
      "created_at",
      new Date(now.getTime() - OVER_LIMIT_DAYS * 86_400_000).toISOString(),
    );
  const { data: waiting } = await admin
    .from("automation_runs")
    .select("id, workspace_id")
    .eq("status", "over_limit")
    .order("created_at", { ascending: true })
    .limit(500);
  let released = 0;
  const full = new Set<string>();
  const plans = new Map<string, Entitlements>();
  for (const run of waiting ?? []) {
    if (full.has(run.workspace_id)) continue;
    let ent = plans.get(run.workspace_id);
    if (!ent) {
      ent = (await getWorkspacePlan(admin, run.workspace_id)).entitlements;
      plans.set(run.workspace_id, ent);
    }
    if (
      !(await takeQuota(admin, run.workspace_id, "automation_runs", 1, {
        entitlements: ent,
      }))
    ) {
      full.add(run.workspace_id);
      continue;
    }
    await admin
      .from("automation_runs")
      .update({ status: "running", error: null, resume_at: now.toISOString() })
      .eq("id", run.id)
      .eq("status", "over_limit");
    released += 1;
  }
  return released;
}

/**
 * New-response runs an event should have made but didn't (the callback
 * after submit was killed): responses completed in the last 2 hours.
 */
export async function recoverMissedRuns(
  admin: Client,
  deps: AutomationDeps = {},
): Promise<number> {
  const now = deps.now ?? new Date();
  const since = new Date(now.getTime() - 2 * 3600_000).toISOString();
  const { data: automations } = await admin
    .from("automations")
    .select("id, form_id, created_at")
    .eq("enabled", true)
    .is("paused_reason", null)
    .eq("trigger->>kind", "new_response")
    .limit(500);
  let recovered = 0;
  for (const a of automations ?? []) {
    const { data: responses } = await admin
      .from("responses")
      .select("id")
      .eq("form_id", a.form_id)
      .eq("status", "completed")
      .eq("is_test", false)
      .gt("completed_at", since > a.created_at ? since : a.created_at)
      .lt("completed_at", new Date(now.getTime() - 5 * 60_000).toISOString())
      .limit(100);
    const ids = (responses ?? []).map((r) => r.id);
    if (!ids.length) continue;
    const { data: runs } = await admin
      .from("automation_runs")
      .select("response_id")
      .eq("automation_id", a.id)
      .in("response_id", ids);
    const have = new Set((runs ?? []).map((r) => r.response_id));
    for (const id of ids.filter((x) => !have.has(x))) {
      recovered += (
        await fireAutomations(
          admin,
          { kind: "new_response", responseId: id, eventId: "completed" },
          deps,
        )
      ).length;
    }
  }
  return recovered;
}

/**
 * "Include partial responses": a partial response with no activity for
 * 30 minutes (left, not still being filled in) starts one run.
 */
export async function firePartials(
  admin: Client,
  deps: AutomationDeps = {},
): Promise<number> {
  const now = deps.now ?? new Date();
  const { data: automations } = await admin
    .from("automations")
    .select("form_id, trigger")
    .eq("enabled", true)
    .is("paused_reason", null)
    .eq("trigger->>kind", "new_response")
    .limit(500);
  const forms = [
    ...new Set(
      (automations ?? [])
        .filter(
          (a) =>
            parseTrigger(a.trigger)?.kind === "new_response" &&
            (a.trigger as { includePartial?: boolean }).includePartial,
        )
        .map((a) => a.form_id),
    ),
  ];
  let fired = 0;
  for (const formId of forms) {
    const { data: responses } = await admin
      .from("responses")
      .select("id")
      .eq("form_id", formId)
      .eq("status", "partial")
      .eq("is_test", false)
      .lt("last_active_at", new Date(now.getTime() - 30 * 60_000).toISOString())
      .gt("last_active_at", new Date(now.getTime() - 7 * 86_400_000).toISOString())
      .limit(200);
    for (const r of responses ?? []) {
      fired += (
        await fireAutomations(
          admin,
          { kind: "new_response", responseId: r.id, eventId: "partial", partial: true },
          deps,
        )
      ).length;
    }
  }
  return fired;
}

/** Logs are kept 90 days. */
export async function pruneRuns(admin: Client, now = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - RUN_DAYS * 86_400_000).toISOString();
  await admin
    .from("automation_runs")
    .delete()
    .lt("created_at", cutoff)
    .not("ended_at", "is", null);
  // Test runs only matter while the builder shows them.
  await admin
    .from("automation_runs")
    .delete()
    .eq("is_test", true)
    .lt("created_at", new Date(now.getTime() - 86_400_000).toISOString());
}

export async function runAutomationCron(
  admin: Client,
  deps: AutomationDeps = {},
): Promise<Record<string, number>> {
  const scheduled = await runSchedules(admin, deps);
  const released = await releaseOverLimit(admin, deps);
  const recovered = await recoverMissedRuns(admin, deps);
  const partials = await firePartials(admin, deps);
  const { processed } = await processAutomationRuns(
    admin,
    { limit: 50, budgetMs: 45_000 },
    deps,
  );
  const digests = await failureDigests(admin, deps);
  await pruneRuns(admin, deps.now ?? new Date());
  return { scheduled, released, recovered, partials, processed, digests };
}
