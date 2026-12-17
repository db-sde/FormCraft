"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEdit } from "@/domains/workspaces";
import { recordAudit } from "@/domains/audit/record";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { getPublishedSchema } from "@/domains/forms/queries";
import { audienceOf, sendTest } from "@/domains/surveys/sends";
import {
  audienceLine,
  defaultEmail,
  TEST_SENDS_PER_HOUR,
  validTimeZone,
} from "@/domains/surveys/model";
import {
  createSchedule,
  deleteDraftSchedule,
  endSchedule,
  pauseSchedule,
  RECURRING_GATE,
  recurringAllowed,
  saveSchedule,
  scheduleDefaults,
  startSchedule,
} from "@/domains/surveys/schedules";
import { DEFAULT_RULE } from "@/domains/surveys/schedule-rules";

/**
 * Recurring surveys (P3 spec 42): Share → Recurring surveys. Editors
 * only; the form and the schedule must be this workspace's.
 */

type Fail = { ok: false; message: string };
const fail = (message: string): Fail => ({ ok: false, message });
const uuid = z.string().uuid();
const EDITORS = "Only editors can change recurring surveys.";

async function editorFor(formId: string, scheduleId?: string) {
  const ctx = await getCurrentWorkspace();
  if (!canEdit(ctx.workspace.role)) return null;
  if (
    !uuid.safeParse(formId).success ||
    (scheduleId && !uuid.safeParse(scheduleId).success)
  )
    return null;
  const admin = createAdminClient();
  const { data: form } = await admin
    .from("forms")
    .select("id, title")
    .eq("id", formId)
    .eq("workspace_id", ctx.workspace.id)
    .maybeSingle();
  if (!form) return null;
  if (scheduleId) {
    const { data: sch } = await admin
      .from("survey_schedules")
      .select("id")
      .eq("id", scheduleId)
      .eq("form_id", formId)
      .eq("workspace_id", ctx.workspace.id)
      .maybeSingle();
    if (!sch) return null;
  }
  return { ...ctx, admin, form };
}

const done = (formId: string, scheduleId?: string) => {
  revalidatePath(`/forms/${formId}/share`);
  if (scheduleId) revalidatePath(`/forms/${formId}/share/recurring/${scheduleId}`);
};

export async function newScheduleAction(formId: string, timeZone: string): Promise<Fail> {
  const ctx = await editorFor(formId);
  if (!ctx) return fail(EDITORS);
  const { ctx: sending, entitled } = await recurringAllowed(ctx.admin, ctx.workspace.id);
  if (!entitled) return fail(RECURRING_GATE);
  const tz = sending.timeZone ?? (validTimeZone(timeZone) ? timeZone : "UTC");
  const schema = await getPublishedSchema(ctx.admin, formId).catch(() => null);
  const defaults = scheduleDefaults(schema, DEFAULT_RULE, tz);
  const email = defaultEmail(ctx.workspace.name, ctx.user.email ?? "");
  const id = await createSchedule(ctx.admin, {
    workspaceId: ctx.workspace.id,
    formId,
    userId: ctx.user.id,
    name: `${ctx.form.title}, recurring`.slice(0, 80),
    email: {
      ...email,
      reminders: email.reminders.slice(0, 1).map((r) => ({ ...r, days: 3 })),
    },
    timeZone: tz,
    trendQuestionId: defaults.trendQuestionId,
    startsOn: defaults.startsOn,
    rule: DEFAULT_RULE,
  });
  done(formId);
  redirect(`/forms/${formId}/share/recurring/${id}`);
}

export async function saveScheduleAction(
  formId: string,
  scheduleId: string,
  input: unknown,
): Promise<{ ok: true } | Fail> {
  const ctx = await editorFor(formId, scheduleId);
  if (!ctx) return fail(EDITORS);
  const problem = await saveSchedule(ctx.admin, ctx.workspace.id, scheduleId, input);
  if (problem) return fail(problem);
  done(formId, scheduleId);
  return { ok: true };
}

/** Who the list reaches now, and the day's cap, for the cap warning. */
export async function scheduleAudienceAction(
  formId: string,
  listId: string,
): Promise<{ ok: true; audience: string; reach: number; cap: number | null } | Fail> {
  const ctx = await editorFor(formId);
  if (!ctx) return fail(EDITORS);
  if (!uuid.safeParse(listId).success) return fail("Pick a list.");
  const { data: list } = await ctx.admin
    .from("contact_lists")
    .select("id")
    .eq("id", listId)
    .eq("workspace_id", ctx.workspace.id)
    .maybeSingle();
  if (!list) return fail("Pick a list.");
  const [audience, { ctx: sending }] = await Promise.all([
    audienceOf(ctx.admin, listId),
    recurringAllowed(ctx.admin, ctx.workspace.id),
  ]);
  return {
    ok: true,
    audience: audienceLine(audience),
    reach: audience.reach,
    cap: sending.cap,
  };
}

export async function startScheduleAction(
  formId: string,
  scheduleId: string,
): Promise<{ ok: true; nextRunAt: number } | Fail> {
  const ctx = await editorFor(formId, scheduleId);
  if (!ctx) return fail(EDITORS);
  const { data: before } = await ctx.admin
    .from("survey_schedules")
    .select("status")
    .eq("id", scheduleId)
    .single();
  const r = await startSchedule(ctx.admin, {
    workspaceId: ctx.workspace.id,
    scheduleId,
  });
  if (!r.ok) return r;
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action:
      before?.status === "paused" ? "survey_schedule.resumed" : "survey_schedule.started",
    target: { type: "survey_schedule", id: scheduleId },
    metadata: { next_run_at: new Date(r.nextRunAt).toISOString() },
  });
  done(formId, scheduleId);
  return r;
}

export async function testScheduleAction(
  formId: string,
  scheduleId: string,
): Promise<{ ok: true; to: string } | Fail> {
  const ctx = await editorFor(formId, scheduleId);
  if (!ctx || !ctx.user.email) return fail(EDITORS);
  if (
    !(
      await hitRateLimit(
        ctx.admin,
        `survey-test:${ctx.user.id}`,
        TEST_SENDS_PER_HOUR,
        3600_000,
      )
    ).allowed
  )
    return fail("That's 10 tests this hour. Try again later.");
  const { data: profile } = await ctx.admin
    .from("profiles")
    .select("full_name")
    .eq("id", ctx.user.id)
    .maybeSingle();
  const problem = await sendTest(ctx.admin, {
    workspaceId: ctx.workspace.id,
    scheduleId,
    to: ctx.user.email,
    firstName: (profile?.full_name ?? "").split(/\s+/)[0] ?? "",
  });
  return problem ? fail(problem) : { ok: true, to: ctx.user.email };
}

export async function scheduleAction(
  formId: string,
  scheduleId: string,
  act: "pause" | "end" | "delete",
): Promise<{ ok: true } | Fail> {
  const ctx = await editorFor(formId, scheduleId);
  if (!ctx) return fail(EDITORS);
  const ws = ctx.workspace.id;
  if (act === "pause") {
    if (!(await pauseSchedule(ctx.admin, ws, scheduleId)))
      return fail("This schedule isn't on.");
  } else if (act === "end") {
    if (!(await endSchedule(ctx.admin, ws, scheduleId)))
      return fail("This schedule has already ended.");
  } else {
    if (!(await deleteDraftSchedule(ctx.admin, ws, scheduleId)))
      return fail("A schedule that has sent waves can only be ended.");
    done(formId);
    redirect(`/forms/${formId}/share`);
  }
  await recordAudit({
    workspaceId: ws,
    actorId: ctx.user.id,
    action: act === "pause" ? "survey_schedule.paused" : "survey_schedule.ended",
    target: { type: "survey_schedule", id: scheduleId },
  });
  done(formId, scheduleId);
  return { ok: true };
}
