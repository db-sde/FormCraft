"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEdit } from "@/domains/workspaces";
import { recordAudit } from "@/domains/audit/record";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import {
  audienceOf,
  cancelRest,
  confirmSend,
  createDraft,
  pauseSend,
  remindNow,
  resumeSend,
  saveDraft,
  sendingContext,
  sendTest,
  usedToday,
  type DraftInput,
} from "@/domains/surveys/sends";
import {
  audienceLine,
  defaultEmail,
  spreadMessage,
  spreadOverDays,
  TEST_SENDS_PER_HOUR,
  validTimeZone,
  zonedInstant,
} from "@/domains/surveys/model";

/**
 * A form's sends to contact lists (P3 spec 40): Share → Email to a list.
 * Editors only; the form and the send must be this workspace's.
 */

type Fail = { ok: false; message: string };
const fail = (message: string): Fail => ({ ok: false, message });
const uuid = z.string().uuid();
const PLAN = "Email surveys are on Starter and up.";

async function editorFor(formId: string, sendId?: string) {
  const ctx = await getCurrentWorkspace();
  if (!canEdit(ctx.workspace.role)) return null;
  if (!uuid.safeParse(formId).success || (sendId && !uuid.safeParse(sendId).success))
    return null;
  const admin = createAdminClient();
  const { data: form } = await admin
    .from("forms")
    .select("id, title")
    .eq("id", formId)
    .eq("workspace_id", ctx.workspace.id)
    .maybeSingle();
  if (!form) return null;
  if (sendId) {
    const { data: send } = await admin
      .from("survey_sends")
      .select("id")
      .eq("id", sendId)
      .eq("form_id", formId)
      .eq("workspace_id", ctx.workspace.id)
      .maybeSingle();
    if (!send) return null;
  }
  return { ...ctx, admin, form };
}

const done = (formId: string, sendId?: string) => {
  revalidatePath(`/forms/${formId}/share`);
  if (sendId) revalidatePath(`/forms/${formId}/share/email/${sendId}`);
};

export async function newSendAction(formId: string, timeZone: string): Promise<Fail> {
  const ctx = await editorFor(formId);
  if (!ctx) return fail("Only editors can send surveys.");
  const sending = await sendingContext(ctx.admin, ctx.workspace.id);
  if (!sending.entitled) return fail(PLAN);
  const month = new Intl.DateTimeFormat("en-GB", { month: "long" }).format(new Date());
  const id = await createDraft(ctx.admin, {
    workspaceId: ctx.workspace.id,
    formId,
    userId: ctx.user.id,
    name: `${ctx.form.title}, ${month}`.slice(0, 80),
    email: defaultEmail(ctx.workspace.name, ctx.user.email ?? ""),
    timeZone: sending.timeZone ?? (validTimeZone(timeZone) ? timeZone : "UTC"),
  });
  done(formId);
  redirect(`/forms/${formId}/share/email/${id}`);
}

export async function saveSendAction(
  formId: string,
  sendId: string,
  input: DraftInput,
): Promise<{ ok: true } | Fail> {
  const ctx = await editorFor(formId, sendId);
  if (!ctx) return fail("Only editors can send surveys.");
  const problem = await saveDraft(ctx.admin, ctx.workspace.id, sendId, input);
  if (problem) return fail(problem);
  done(formId, sendId);
  return { ok: true };
}

export type SendPreview = {
  audience: string;
  reach: number;
  spread: string | null;
  usedToday: number;
  cap: number | null;
  planName: string;
};

/** Who a send to this list reaches, and how it spreads over days. */
export async function previewSendAction(
  formId: string,
  input: {
    listId: string;
    when: "now" | "schedule";
    date?: string;
    time?: number;
    timeZone: string;
    windowStart: number;
    windowEnd: number;
  },
): Promise<({ ok: true } & SendPreview) | Fail> {
  const ctx = await editorFor(formId);
  if (!ctx) return fail("Only editors can send surveys.");
  if (!uuid.safeParse(input.listId).success) return fail("Pick a list.");
  const { data: list } = await ctx.admin
    .from("contact_lists")
    .select("id")
    .eq("id", input.listId)
    .eq("workspace_id", ctx.workspace.id)
    .maybeSingle();
  if (!list) return fail("Pick a list.");
  const sending = await sendingContext(ctx.admin, ctx.workspace.id);
  const tz = sending.timeZone ?? (validTimeZone(input.timeZone) ? input.timeZone : "UTC");
  const audience = await audienceOf(ctx.admin, input.listId);
  const now = Date.now();
  const start =
    input.when === "schedule" && input.date && input.time !== undefined
      ? zonedInstant(input.date, input.time, input.timeZone)
      : now;
  const used = await usedToday(ctx.admin, ctx.workspace.id, tz, now);
  const days = spreadOverDays({
    total: audience.reach,
    start,
    timeZone: input.timeZone,
    window: { start: input.windowStart, end: input.windowEnd },
    cap: sending.cap,
    usedOnStartDay: used,
  });
  return {
    ok: true,
    audience: audienceLine(audience),
    reach: audience.reach,
    spread: spreadMessage(days, sending.cap, { start: input.windowStart }),
    usedToday: used,
    cap: sending.cap,
    planName: sending.planName,
  };
}

export async function confirmSendAction(
  formId: string,
  sendId: string,
  input: { when: "now" | "schedule"; date?: string; time?: number; timeZone: string },
): Promise<{ ok: true; recipients: number } | Fail> {
  const ctx = await editorFor(formId, sendId);
  if (!ctx) return fail("Only editors can send surveys.");
  const scheduledAt =
    input.when === "schedule" && input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date)
      ? zonedInstant(input.date, input.time ?? 0, input.timeZone)
      : undefined;
  const r = await confirmSend(ctx.admin, {
    workspaceId: ctx.workspace.id,
    sendId,
    when: input.when,
    scheduledAt,
  });
  if (!r.ok) return r;
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "survey_send.started",
    target: { type: "survey_send", id: sendId },
    metadata: { recipients: r.recipients, when: input.when },
  });
  done(formId, sendId);
  return r;
}

export async function testSendAction(
  formId: string,
  sendId: string,
): Promise<{ ok: true; to: string } | Fail> {
  const ctx = await editorFor(formId, sendId);
  if (!ctx || !ctx.user.email) return fail("Only editors can send surveys.");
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
    sendId,
    to: ctx.user.email,
    firstName: (profile?.full_name ?? "").split(/\s+/)[0] ?? "",
  });
  return problem ? fail(problem) : { ok: true, to: ctx.user.email };
}

type Act = "pause" | "resume" | "cancel" | "remind" | "delete";

export async function sendAction(
  formId: string,
  sendId: string,
  act: Act,
): Promise<{ ok: true } | Fail> {
  const ctx = await editorFor(formId, sendId);
  if (!ctx) return fail("Only editors can send surveys.");
  const ws = ctx.workspace.id;
  let problem: string | null = null;
  if (act === "pause") {
    if (!(await pauseSend(ctx.admin, ws, sendId)))
      problem = "This send can't be paused now.";
  } else if (act === "resume") {
    problem = await resumeSend(ctx.admin, ws, sendId);
  } else if (act === "cancel") {
    if (!(await cancelRest(ctx.admin, ws, sendId))) problem = "This send has finished.";
  } else if (act === "remind") {
    if (
      !(await hitRateLimit(ctx.admin, `survey-remind:${sendId}`, 1, 24 * 3600_000))
        .allowed
    )
      problem = "A reminder went in the last 24 hours. Try again tomorrow.";
    else problem = await remindNow(ctx.admin, ws, sendId);
  } else {
    const { count } = await ctx.admin
      .from("survey_sends")
      .delete({ count: "exact" })
      .eq("id", sendId)
      .eq("workspace_id", ws)
      .eq("status", "draft");
    if (!count) problem = "Only drafts can be deleted.";
  }
  if (problem) return fail(problem);
  if (act !== "delete" && act !== "remind") {
    await recordAudit({
      workspaceId: ws,
      actorId: ctx.user.id,
      action:
        act === "pause"
          ? "survey_send.paused"
          : act === "resume"
            ? "survey_send.resumed"
            : "survey_send.cancelled",
      target: { type: "survey_send", id: sendId },
    });
  }
  done(formId, sendId);
  return { ok: true };
}
