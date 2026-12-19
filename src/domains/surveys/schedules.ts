import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { defaultSender, type Send } from "@/domains/notifications/mailer";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { adminEmails } from "@/domains/connectors/upkeep";
import { checkAvailability } from "@/domains/forms/availability";
import { getPublishedSchema } from "@/domains/forms/queries";
import { syncList } from "./contacts";
import {
  LINK_DAYS,
  localParts,
  SendEmail,
  STOPPED_MESSAGE,
  validTimeZone,
} from "./model";
import {
  dayLabel,
  defaultTrendQuestion,
  MIN_START_AHEAD_MS,
  nextRun,
  ScheduleRule,
  ScheduleSettings,
  trendKindOf,
  withinEnd,
  type TrendKind,
  type WaveItem,
} from "./schedule-rules";
import { REPLY_TO_MESSAGE, replyToAllowed, sendingContext } from "./sends";

type Client = SupabaseClient<Database>;
export type ScheduleRow = Database["public"]["Tables"]["survey_schedules"]["Row"];

/**
 * Recurring surveys (P3 spec 42): a schedule's settings, turning it on,
 * pausing, resuming and ending it, and the scheduler that starts each
 * wave. A wave is a spec 40 send, so the worker sends it, within the
 * day's cap, like any other.
 */

export const RECURRING_GATE = "Recurring surveys are on Pro and up.";
export const DOWNGRADE_PAUSE =
  "Recurring surveys need Pro. Waves are paused, not deleted.";
export const MISSED_NOTE = "Missed: our scheduler was down";
/** A date missed by more than this is skipped, never sent late. */
export const MISSED_AFTER_MS = 24 * 3600_000;
/** A wave sends from its time for up to 10 hours each day. */
const WAVE_WINDOW_MINUTES = 600;

export function waveWindow(time: number): { start: number; end: number } {
  return { start: time, end: Math.min(1440, time + WAVE_WINDOW_MINUTES) };
}

export async function recurringAllowed(admin: Client, workspaceId: string) {
  const [ctx, plan] = await Promise.all([
    sendingContext(admin, workspaceId),
    getWorkspacePlan(admin, workspaceId),
  ]);
  return { ctx, entitled: Boolean(plan.entitlements.recurring_surveys) && ctx.entitled };
}

export async function createSchedule(
  admin: Client,
  input: {
    workspaceId: string;
    formId: string;
    userId: string;
    name: string;
    email: SendEmail;
    timeZone: string;
    trendQuestionId: string | null;
    startsOn: string;
    rule: ScheduleRule;
  },
): Promise<string> {
  const { data, error } = await admin
    .from("survey_schedules")
    .insert({
      workspace_id: input.workspaceId,
      form_id: input.formId,
      name: input.name.slice(0, 80),
      rule: input.rule as never,
      time_zone: validTimeZone(input.timeZone) ? input.timeZone : "UTC",
      starts_on: input.startsOn,
      skip_recent_days: 30,
      email: input.email as never,
      first_question_in_email: input.email.inmail.on,
      trend_question_id: input.trendQuestionId,
      created_by: input.userId,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

/** Saves a schedule's settings (a draft, or one that's on: the next
 * wave moves to match). Returns the problem, if any. */
export async function saveSchedule(
  admin: Client,
  workspaceId: string,
  scheduleId: string,
  input: unknown,
  now = Date.now(),
): Promise<string | null> {
  const parsed = ScheduleSettings.safeParse(input);
  if (!parsed.success)
    return parsed.error.issues[0]?.message ?? "Check the schedule's settings.";
  const s = parsed.data;
  const { data: sch } = await admin
    .from("survey_schedules")
    .select("*")
    .eq("id", scheduleId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!sch) return "Schedule not found.";
  if (sch.status === "ended") return "This schedule has ended.";
  if (s.listId) {
    const { data: list } = await admin
      .from("contact_lists")
      .select("id")
      .eq("id", s.listId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!list) return "Pick a list.";
  }
  if (s.ends.kind === "on" && s.ends.date < s.startsOn)
    return "The end date must be after the start.";
  // A new or moved last date that has already passed would end it
  // without a word (V-5). One already saved may stay.
  if (
    s.ends.kind === "on" &&
    s.ends.date !== sch.ends_on &&
    s.ends.date < localParts(Date.now(), sch.time_zone).date
  )
    return "Pick an end date in the future.";
  if (s.ends.kind === "after" && s.ends.waves <= sch.waves_sent)
    return `This schedule has already sent ${sch.waves_sent} waves.`;
  let trendKind: TrendKind | null = null;
  if (s.trendQuestionId) {
    const schema = await getPublishedSchema(admin, sch.form_id).catch(() => null);
    const q = schema?.questions.find((x) => x.id === s.trendQuestionId);
    trendKind = q ? trendKindOf(q) : null;
    if (!trendKind) return "Pick an opinion scale, rating or single choice question.";
  }
  const update = {
    name: s.name,
    list_id: s.listId,
    rule: s.rule as never,
    starts_on: s.startsOn,
    ends_on: s.ends.kind === "on" ? s.ends.date : null,
    max_waves: s.ends.kind === "after" ? s.ends.waves : null,
    skip_recent_days: s.skipRecentDays,
    link_days: s.linkDays,
    email: s.email as never,
    first_question_in_email: s.email.inmail.on,
    trend_question_id: s.trendQuestionId,
    trend_kind: trendKind,
    updated_at: new Date(now).toISOString(),
  };
  if (sch.status === "active") {
    const next = firstRun({ ...sch, ...update, rule: s.rule }, now);
    if (!next) return "No more waves fit before the end.";
    Object.assign(update, { next_run_at: new Date(next).toISOString() });
  }
  const { error } = await admin
    .from("survey_schedules")
    .update(update)
    .eq("id", scheduleId)
    .eq("workspace_id", workspaceId);
  if (error) throw error;
  if (s.trendQuestionId !== sch.trend_question_id) await refreshWaves(admin, scheduleId);
  return null;
}

/** The next wave from now (at least 10 minutes ahead), within the end. */
export function firstRun(
  sch: Pick<
    ScheduleRow,
    "time_zone" | "starts_on" | "ends_on" | "max_waves" | "waves_sent"
  > & { rule: unknown },
  now: number,
): number | null {
  const rule = ScheduleRule.safeParse(sch.rule);
  if (!rule.success) return null;
  const at = nextRun(rule.data, sch.time_zone, now + MIN_START_AHEAD_MS, sch.starts_on);
  return withinEnd(
    at,
    sch.waves_sent + 1,
    { endsOn: sch.ends_on, maxWaves: sch.max_waves },
    sch.time_zone,
  )
    ? at
    : null;
}

/** Why the form can't go out now, if it can't. */
async function formProblem(admin: Client, formId: string): Promise<string | null> {
  const { data: form } = await admin
    .from("forms")
    .select("archived_at, deleted_at, title")
    .eq("id", formId)
    .maybeSingle();
  if (!form || form.deleted_at) return "The form was moved to trash.";
  if (form.archived_at) return "The form is archived.";
  const schema = await getPublishedSchema(admin, formId).catch(() => null);
  if (!schema) return "Publish the form first.";
  const open = await checkAvailability(admin, formId);
  if (!open.open) return "The form is closed, so its links wouldn't work.";
  return null;
}

/** Turns a draft (or paused) schedule on: the next matching date. */
export async function startSchedule(
  admin: Client,
  input: { workspaceId: string; scheduleId: string; now?: number },
): Promise<{ ok: true; nextRunAt: number } | { ok: false; message: string }> {
  const now = input.now ?? Date.now();
  const { ctx, entitled } = await recurringAllowed(admin, input.workspaceId);
  if (!entitled) return { ok: false, message: RECURRING_GATE };
  if (ctx.stopped) return { ok: false, message: STOPPED_MESSAGE };
  const { data: sch } = await admin
    .from("survey_schedules")
    .select("*")
    .eq("id", input.scheduleId)
    .eq("workspace_id", input.workspaceId)
    .maybeSingle();
  if (!sch || !["draft", "paused"].includes(sch.status))
    return { ok: false, message: "This schedule is already on." };
  if (!sch.list_id) return { ok: false, message: "Pick a list." };
  const email = SendEmail.safeParse(sch.email);
  if (!email.success) return { ok: false, message: "Check the email's settings." };
  if (!(await replyToAllowed(admin, input.workspaceId, email.data.replyTo)))
    return { ok: false, message: REPLY_TO_MESSAGE };
  const problem = await formProblem(admin, sch.form_id);
  if (problem) return { ok: false, message: problem };
  const next = firstRun(sch, now);
  if (!next) return { ok: false, message: "No more waves fit before the end." };
  if (!ctx.timeZone) {
    await admin
      .from("workspaces")
      .update({ time_zone: sch.time_zone })
      .eq("id", input.workspaceId)
      .is("time_zone", null);
  }
  const { count } = await admin
    .from("survey_schedules")
    .update(
      {
        status: "active",
        paused_reason: null,
        next_run_at: new Date(next).toISOString(),
        updated_at: new Date(now).toISOString(),
      },
      { count: "exact" },
    )
    .eq("id", sch.id)
    .in("status", ["draft", "paused"]);
  if (!count) return { ok: false, message: "This schedule is already on." };
  return { ok: true, nextRunAt: next };
}

/** Pause stops future waves; the current wave carries on. */
export async function pauseSchedule(
  admin: Client,
  workspaceId: string,
  scheduleId: string,
  reason: string | null = null,
): Promise<boolean> {
  const { count } = await admin
    .from("survey_schedules")
    .update(
      {
        status: "paused",
        paused_reason: reason,
        next_run_at: null,
        updated_at: new Date().toISOString(),
      },
      { count: "exact" },
    )
    .eq("id", scheduleId)
    .eq("workspace_id", workspaceId)
    .eq("status", "active");
  return Boolean(count);
}

/** End now: no more waves. Past waves and their responses stay. */
export async function endSchedule(
  admin: Client,
  workspaceId: string,
  scheduleId: string,
  now = Date.now(),
): Promise<boolean> {
  const { data: sch } = await admin
    .from("survey_schedules")
    .select("time_zone")
    .eq("id", scheduleId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!sch) return false;
  const { count } = await admin
    .from("survey_schedules")
    .update(
      {
        status: "ended",
        ends_on: localParts(now, sch.time_zone).date,
        max_waves: null,
        next_run_at: null,
        updated_at: new Date(now).toISOString(),
      },
      { count: "exact" },
    )
    .eq("id", scheduleId)
    .eq("workspace_id", workspaceId)
    .in("status", ["draft", "active", "paused"]);
  return Boolean(count);
}

/** Deletes a schedule that never sent a wave. */
export async function deleteDraftSchedule(
  admin: Client,
  workspaceId: string,
  scheduleId: string,
): Promise<boolean> {
  const { count } = await admin
    .from("survey_schedules")
    .delete({ count: "exact" })
    .eq("id", scheduleId)
    .eq("workspace_id", workspaceId)
    .eq("waves_sent", 0)
    .in("status", ["draft", "paused", "ended"]);
  return Boolean(count);
}

async function refreshWaves(admin: Client, scheduleId: string) {
  const { data: waves } = await admin
    .from("survey_sends")
    .select("id")
    .eq("schedule_id", scheduleId);
  for (const w of waves ?? [])
    await admin.rpc("survey_wave_refresh", { p_send_id: w.id });
}

// ---- The scheduler ----------------------------------------------------------

export type SchedulerDeps = { send?: Send | null; now?: number };
export type SchedulerResult = { waves: number; missed: number; paused: number };

/**
 * Starts each due wave: claims due schedules (skip locked, so two
 * workers never take the same one), pauses those that can't go on, skips
 * a date missed by more than a day, re-reads the list, then makes the
 * wave in one transaction (survey_start_wave).
 */
export async function runSchedules(
  admin: Client,
  deps: SchedulerDeps = {},
): Promise<SchedulerResult> {
  const now = deps.now ?? Date.now();
  const result: SchedulerResult = { waves: 0, missed: 0, paused: 0 };
  const { data: due, error } = await admin.rpc("survey_schedule_claim", { p_limit: 20 });
  if (error) throw error;
  for (const sch of (due ?? []) as ScheduleRow[]) {
    const release = () =>
      admin.from("survey_schedules").update({ locked_until: null }).eq("id", sch.id);
    const rule = ScheduleRule.safeParse(sch.rule);
    const dueAt = sch.next_run_at ? Date.parse(sch.next_run_at) : now;
    if (!rule.success) {
      await pauseAndTell(admin, sch, "The schedule's settings need checking.", deps);
      result.paused += 1;
      continue;
    }
    const { ctx, entitled } = await recurringAllowed(admin, sch.workspace_id);
    if (!entitled) {
      await pauseAndTell(admin, sch, DOWNGRADE_PAUSE, deps);
      result.paused += 1;
      continue;
    }
    const problem = ctx.stopped
      ? STOPPED_MESSAGE
      : !sch.list_id
        ? "Its contact list was deleted."
        : await formProblem(admin, sch.form_id);
    if (problem) {
      await pauseAndTell(admin, sch, problem, deps);
      result.paused += 1;
      continue;
    }
    const waveNo = sch.waves_sent + 1;
    const after = nextAfter(rule.data, sch, Math.max(now, dueAt), waveNo + 1);
    // Missed by more than a day: skip it and move on; never send late.
    if (now - dueAt > MISSED_AFTER_MS) {
      const next = nextAfter(rule.data, sch, now, waveNo);
      await admin
        .from("survey_schedules")
        .update({
          missed_note: `${MISSED_NOTE} on ${dayLabel(dueAt, sch.time_zone)}.`,
          next_run_at: next ? new Date(next).toISOString() : null,
          status: next ? "active" : "ended",
          locked_until: null,
        })
        .eq("id", sch.id);
      result.missed += 1;
      continue;
    }
    const { data: list } = await admin
      .from("contact_lists")
      .select("id, workspace_id, source, source_ref")
      .eq("id", sch.list_id!)
      .maybeSingle();
    if (!list) {
      await pauseAndTell(admin, sch, "Its contact list was deleted.", deps);
      result.paused += 1;
      continue;
    }
    await syncList(admin, list, { maxPerList: ctx.maxPerList }).catch(() => undefined);
    const window = waveWindow(rule.data.time);
    const { data: sendId, error: waveError } = await admin.rpc("survey_start_wave", {
      p_schedule_id: sch.id,
      p_wave_no: waveNo,
      p_due: new Date(dueAt).toISOString(),
      p_next_run_at: (after ? new Date(after).toISOString() : null) as string,
      p_window_start: window.start,
      p_window_end: window.end,
    });
    if (waveError || !sendId) {
      await release();
      if (waveError) throw waveError;
      continue;
    }
    result.waves += 1;
    const { count } = await admin
      .from("survey_send_recipients")
      .select("id", { count: "exact", head: true })
      .eq("send_id", sendId)
      .eq("status", "queued");
    if (!count) {
      await admin
        .from("survey_sends")
        .update({ status: "sent", finished_at: new Date(now).toISOString() })
        .eq("id", sendId)
        .eq("status", "sending");
      await tellOwner(admin, sch, deps, {
        subject: `Wave ${waveNo} of ${sch.name} reached nobody`,
        body: `Nobody on the list could get wave ${waveNo}: it's empty, or everyone was skipped, unsubscribed or bounced. The schedule carries on.`,
        key: `survey-wave-empty-${sendId}`,
      });
    }
  }
  return result;
}

/** The first matching date after `after` for wave `waveNo`, within the
 * schedule's end. */
function nextAfter(
  rule: ScheduleRule,
  sch: ScheduleRow,
  after: number,
  waveNo: number,
): number | null {
  const at = nextRun(rule, sch.time_zone, after, sch.starts_on);
  return withinEnd(
    at,
    waveNo,
    { endsOn: sch.ends_on, maxWaves: sch.max_waves },
    sch.time_zone,
  )
    ? at
    : null;
}

async function pauseAndTell(
  admin: Client,
  sch: ScheduleRow,
  reason: string,
  deps: SchedulerDeps,
) {
  const { count } = await admin
    .from("survey_schedules")
    .update(
      { status: "paused", paused_reason: reason, next_run_at: null, locked_until: null },
      { count: "exact" },
    )
    .eq("id", sch.id)
    .eq("status", "active");
  if (!count) return;
  await tellOwner(admin, sch, deps, {
    subject: `Paused: ${sch.name}`,
    body: `We paused '${sch.name}'. ${reason}`,
    key: `survey-schedule-paused-${sch.id}-${sch.next_run_at ?? ""}`,
  });
}

async function tellOwner(
  admin: Client,
  sch: ScheduleRow,
  deps: SchedulerDeps,
  msg: { subject: string; body: string; key: string },
) {
  const sender = deps.send === undefined ? defaultSender() : deps.send;
  if (!sender) return;
  const to = await adminEmails(admin, sch.workspace_id).catch(() => [] as string[]);
  if (!to.length) return;
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
  const href = `${base}/forms/${sch.form_id}/share/recurring/${sch.id}`;
  await sender({
    to,
    subject: msg.subject,
    html: renderEmailHtml({
      tag: "Recurring survey",
      tagColor: "#c2410c",
      title: msg.subject,
      body: msg.body,
      button: { label: "Open the schedule", href },
      fine: "You get this because you manage recurring surveys in this workspace.",
    }),
    text: `${msg.body}\n\n${href}`,
    idempotencyKey: msg.key,
  }).catch(() => undefined);
}

/** The default trend question and start date for a new schedule. */
export function scheduleDefaults(
  schema: Awaited<ReturnType<typeof getPublishedSchema>> | null,
  rule: ScheduleRule,
  timeZone: string,
  now = Date.now(),
) {
  const next = nextRun(rule, timeZone, now + MIN_START_AHEAD_MS);
  return {
    trendQuestionId: schema ? defaultTrendQuestion(schema) : null,
    startsOn: localParts(next, timeZone).date,
  };
}

// ---- The schedule page ------------------------------------------------------

/** A schedule's waves, oldest first, with their numbers. */
export async function listWaves(
  admin: Client,
  scheduleId: string,
  now = Date.now(),
): Promise<WaveItem[]> {
  const { data, error } = await admin
    .from("survey_sends")
    .select(
      "id, wave_no, scheduled_at, started_at, finished_at, status, links_close_at, survey_wave_stats(*)",
    )
    .eq("schedule_id", scheduleId)
    .order("wave_no", { ascending: true })
    .limit(200);
  if (error) throw error;
  return (data ?? []).map((w) => {
    const stats = (
      Array.isArray(w.survey_wave_stats) ? w.survey_wave_stats[0] : w.survey_wave_stats
    ) as Database["public"]["Tables"]["survey_wave_stats"]["Row"] | null | undefined;
    const started = Date.parse(
      w.started_at ?? w.scheduled_at ?? new Date(now).toISOString(),
    );
    const closes = w.links_close_at
      ? Date.parse(w.links_close_at)
      : started + LINK_DAYS * 86_400_000;
    return {
      id: w.id,
      waveNo: w.wave_no ?? 0,
      at: w.scheduled_at ?? w.started_at ?? new Date(now).toISOString(),
      status: w.status,
      open: w.status !== "cancelled" && now < closes,
      sent: stats?.sent ?? 0,
      skipped: stats?.skipped ?? 0,
      responses: stats?.responses ?? 0,
      promoters: stats?.promoters ?? 0,
      passives: stats?.passives ?? 0,
      detractors: stats?.detractors ?? 0,
      trendValue:
        stats?.trend_value === null || stats?.trend_value === undefined
          ? null
          : Number(stats.trend_value),
      trendN: stats?.trend_n ?? 0,
      breakdown: (stats?.breakdown as Record<string, number> | null) ?? null,
    };
  });
}
