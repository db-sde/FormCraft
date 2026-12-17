import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { OutgoingEmail, Send, SendBatch } from "@/domains/notifications/mailer";
import { completeResponse, getResponseSummary, startResponse } from "@/domains/responses";
import { addToList, createList } from "@/domains/surveys/contacts";
import { runSurveySends } from "@/domains/surveys/worker";
import { linkResponse, resolveInvite } from "@/domains/surveys/invite";
import { inviteToken } from "@/domains/surveys/tokens";
import { defaultEmail, type ContactRow } from "@/domains/surveys/model";
import {
  createSchedule,
  DOWNGRADE_PAUSE,
  endSchedule,
  listWaves,
  MISSED_NOTE,
  pauseSchedule,
  runSchedules,
  saveSchedule,
  startSchedule,
} from "@/domains/surveys/schedules";
import type { ScheduleRule, ScheduleSettings } from "@/domains/surveys/schedule-rules";

vi.mock("server-only", () => ({}));

/**
 * Recurring surveys (P3 spec 42) against the real database (migration
 * 154): two workers make one wave, people who answered recently are
 * skipped with the date and wave, a wave's links close when the next
 * starts, NPS by wave, the Wave filter, a missed date skipped, pause,
 * and a downgrade pausing the schedule.
 */
const admin: SupabaseClient<Database> = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
let ownerId: string;
let workspaceId: string;
let formId: string;
let listId: string;
let scheduleId: string;

const batches: OutgoingEmail[][] = [];
let messageNo = 0;
const sendBatch: SendBatch = async (emails) => {
  batches.push(emails);
  return { ok: true, ids: emails.map(() => `msg-${runId}-${(messageNo += 1)}`) };
};
const ownerEmails: OutgoingEmail[] = [];
const send: Send = async (email) => {
  ownerEmails.push(email);
  return { ok: true };
};

const schema = {
  schemaVersion: 1,
  meta: { title: "Monthly NPS" },
  theme: {
    primaryColor: "#0f172a",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  hiddenFields: [{ name: "email" }, { name: "name" }],
  questions: [
    {
      id: "q_nps",
      type: "opinion_scale",
      order: 0,
      label: "How likely are you to recommend Lotus Fibre to a friend?",
      required: true,
      settings: { min: 0, max: 10, leftLabel: "Not likely", rightLabel: "Very likely" },
    },
  ],
} as unknown as FormSchemaV1;

/** A zone where it's now around noon, so the wave's window is open. */
function noonZone(): string {
  const utcHour = new Date().getUTCHours();
  let k = 12 - utcHour;
  if (k > 14) k -= 24;
  if (k < -12) k += 24;
  return k >= 0 ? `Etc/GMT-${k}` : `Etc/GMT+${-k}`;
}
const tz = noonZone();
// 9:00 AM: the wave sends from 9:00 to 7:00 PM, so it's open at noon.
const rule: ScheduleRule = { every: "week", weekday: 1, time: 540 };

const people = (n: number): ContactRow[] =>
  Array.from({ length: n }, (_, i) => ({
    email: `wave${i}-${runId}@example.com`,
    first_name: `W${i}`,
    fields: {},
  }));

const settings = (over: Partial<ScheduleSettings> = {}): ScheduleSettings => ({
  name: "Monthly NPS, business customers",
  listId,
  rule,
  startsOn: "2026-01-01",
  ends: { kind: "never" },
  skipRecentDays: 45,
  linkDays: null,
  trendQuestionId: "q_nps",
  email: defaultEmail("Lotus Fibre", `sched-owner-${runId}@example.com`),
  ...over,
});

/** Makes the schedule due now (the scheduler reads the database's clock). */
async function due(ago = 60_000) {
  await admin
    .from("survey_schedules")
    .update({
      status: "active",
      next_run_at: new Date(Date.now() - ago).toISOString(),
      locked_until: null,
    })
    .eq("id", scheduleId);
}

async function waveRecipients(sendId: string) {
  const { data } = await admin
    .from("survey_send_recipients")
    .select("id, status, skip_reason, contact_id, response_id")
    .eq("send_id", sendId)
    .order("contact_id");
  return data ?? [];
}

/** A recipient answers the trend question through their link. */
async function answer(recipientId: string, score: number) {
  const { responseId } = await startResponse(admin, formId);
  await linkResponse(admin, recipientId, responseId);
  const done = await completeResponse(
    admin,
    responseId,
    0,
    "q_nps",
    { q_nps: score } as never,
    crypto.randomUUID(),
  );
  expect(done.ok).toBe(true);
  return responseId;
}

beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({
    email: `sched-owner-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = data.user.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({
      name: "Lotus Fibre",
      slug: `sched-${runId}`,
      owner_id: ownerId,
      plan_id: "pro",
    })
    .select("id")
    .single();
  workspaceId = ws!.id;
  await admin.from("workspace_members").upsert({
    workspace_id: workspaceId,
    user_id: ownerId,
    role: "owner",
    permissions: {},
  });
  const { data: form, error: formError } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Monthly NPS",
      slug: `sched-${runId}`,
      created_by: ownerId,
    })
    .select("id")
    .single();
  if (formError) throw formError;
  formId = form.id;
  await admin.from("form_versions").insert({
    form_id: formId,
    status: "draft",
    version_number: 1,
    schema: schema as unknown as Json,
  });
  const { error: pubError } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: schema as unknown as Json,
  });
  if (pubError) throw pubError;
  listId = await createList(admin, {
    workspaceId,
    userId: ownerId,
    name: "Business customers",
    source: "csv",
    maxLists: null,
  });
  await addToList(admin, workspaceId, listId, people(5), null);
  scheduleId = await createSchedule(admin, {
    workspaceId,
    formId,
    userId: ownerId,
    name: "Monthly NPS, business customers",
    email: settings().email,
    timeZone: tz,
    trendQuestionId: "q_nps",
    startsOn: "2026-01-01",
    rule,
  });
}, 60_000);

afterAll(async () => {
  const { error } = await admin.from("workspaces").delete().eq("id", workspaceId);
  expect(error).toBeNull();
  await admin.auth.admin.deleteUser(ownerId);
});

describe("recurring surveys", () => {
  let wave1: string;
  let wave2: string;

  it("turns on at the next matching date", async () => {
    expect(await saveSchedule(admin, workspaceId, scheduleId, settings())).toBeNull();
    expect(
      await saveSchedule(
        admin,
        workspaceId,
        scheduleId,
        settings({ trendQuestionId: "nope" }),
      ),
    ).toBe("Pick an opinion scale, rating or single choice question.");
    const started = await startSchedule(admin, { workspaceId, scheduleId });
    expect(started.ok).toBe(true);
    const { data: sch } = await admin
      .from("survey_schedules")
      .select("status, next_run_at, trend_kind")
      .eq("id", scheduleId)
      .single();
    expect(sch).toMatchObject({ status: "active", trend_kind: "nps" });
    expect(Date.parse(sch!.next_run_at!)).toBeGreaterThan(Date.now() + 9 * 60_000);
  });

  it("makes one wave even when two workers run", async () => {
    await due();
    const [a, b] = await Promise.all([
      runSchedules(admin, { send }),
      runSchedules(admin, { send }),
    ]);
    expect(a.waves + b.waves).toBe(1);
    const { data: waves } = await admin
      .from("survey_sends")
      .select("id, wave_no, status, links_close_at, window_start")
      .eq("schedule_id", scheduleId);
    expect(waves).toHaveLength(1);
    expect(waves![0]).toMatchObject({ wave_no: 1, status: "sending", window_start: 540 });
    wave1 = waves![0]!.id;
    // Closes when the next wave is due (a week later).
    const { data: sch } = await admin
      .from("survey_schedules")
      .select("waves_sent, next_run_at")
      .eq("id", scheduleId)
      .single();
    expect(sch!.waves_sent).toBe(1);
    expect(waves![0]!.links_close_at).toBe(sch!.next_run_at);
    expect(
      (await waveRecipients(wave1)).filter((r) => r.status === "queued"),
    ).toHaveLength(5);

    const run = await runSurveySends(admin, { sendBatch, send, batches: 1 });
    expect(run.sent).toBe(5);
    expect(batches.flat().every((e) => e.to.length === 1)).toBe(true);
  });

  it("counts NPS by wave as answers arrive", async () => {
    const rs = await waveRecipients(wave1);
    await answer(rs[0]!.id, 10);
    await answer(rs[1]!.id, 9);
    await answer(rs[2]!.id, 3);
    const [w] = await listWaves(admin, scheduleId);
    expect(w).toMatchObject({
      waveNo: 1,
      sent: 5,
      responses: 3,
      promoters: 2,
      passives: 0,
      detractors: 1,
      trendValue: 33,
      trendN: 3,
      open: true,
    });
  });

  it("skips people who answered recently, and closes the last wave's links", async () => {
    await due();
    expect((await runSchedules(admin, { send })).waves).toBe(1);
    const { data: waves } = await admin
      .from("survey_sends")
      .select("id, wave_no, links_close_at, reminders_until")
      .eq("schedule_id", scheduleId)
      .order("wave_no");
    expect(waves).toHaveLength(2);
    wave2 = waves![1]!.id;
    expect(Date.parse(waves![0]!.links_close_at!)).toBeLessThanOrEqual(Date.now());
    expect(Date.parse(waves![0]!.reminders_until!)).toBeLessThanOrEqual(Date.now());

    const rs = await waveRecipients(wave2);
    const skipped = rs.filter((r) => r.status === "skipped");
    expect(skipped).toHaveLength(3);
    expect(
      skipped.every((r) => /^answered:\d{4}-\d{2}-\d{2}:1$/.test(r.skip_reason!)),
    ).toBe(true);
    expect(rs.filter((r) => r.status === "queued")).toHaveLength(2);
    const [, w2] = await listWaves(admin, scheduleId);
    expect(w2).toMatchObject({ waveNo: 2, skipped: 3, open: true });

    // A late tap on wave 1 shows "This survey has closed."
    const late = (await waveRecipients(wave1)).find((r) => r.status !== "completed")!;
    expect(await resolveInvite(admin, inviteToken(late.id))).toEqual({ kind: "closed" });
  });

  it("filters responses by wave", async () => {
    const r = (await waveRecipients(wave2)).find((x) => x.status === "queued")!;
    await runSurveySends(admin, { sendBatch, send, batches: 1 });
    await answer(r.id, 8);
    const one = await getResponseSummary(admin, formId, { wave: wave1 });
    const two = await getResponseSummary(admin, formId, { wave: wave2 });
    const all = await getResponseSummary(admin, formId, {});
    expect([one.total, two.total, all.total]).toEqual([3, 1, 4]);
    const [, w2] = await listWaves(admin, scheduleId);
    expect(w2).toMatchObject({ responses: 1, passives: 1, trendValue: 0 });
  });

  it("skips a date missed by more than a day, never sending it late", async () => {
    await due(2 * 86_400_000);
    const r = await runSchedules(admin, { send });
    expect(r).toMatchObject({ waves: 0, missed: 1 });
    const { data: sch } = await admin
      .from("survey_schedules")
      .select("missed_note, next_run_at, waves_sent")
      .eq("id", scheduleId)
      .single();
    expect(sch!.missed_note).toContain(MISSED_NOTE);
    expect(sch!.waves_sent).toBe(2);
    expect(Date.parse(sch!.next_run_at!)).toBeGreaterThan(Date.now());
  });

  it("pauses: no waves until resumed at the next date", async () => {
    expect(await pauseSchedule(admin, workspaceId, scheduleId)).toBe(true);
    expect((await runSchedules(admin, { send })).waves).toBe(0);
    const resumed = await startSchedule(admin, { workspaceId, scheduleId });
    expect(resumed.ok).toBe(true);
  });

  it("pauses itself on a downgrade, and tells the owner", async () => {
    await admin.from("workspaces").update({ plan_id: "starter" }).eq("id", workspaceId);
    await due();
    ownerEmails.length = 0;
    expect((await runSchedules(admin, { send })).paused).toBe(1);
    const { data: sch } = await admin
      .from("survey_schedules")
      .select("status, paused_reason")
      .eq("id", scheduleId)
      .single();
    expect(sch).toEqual({ status: "paused", paused_reason: DOWNGRADE_PAUSE });
    expect(ownerEmails[0]?.subject).toBe("Paused: Monthly NPS, business customers");
    expect((await startSchedule(admin, { workspaceId, scheduleId })).ok).toBe(false);
    await admin.from("workspaces").update({ plan_id: "pro" }).eq("id", workspaceId);
  });

  it("ends now, keeping past waves", async () => {
    expect(await endSchedule(admin, workspaceId, scheduleId)).toBe(true);
    const { data: sch } = await admin
      .from("survey_schedules")
      .select("status, next_run_at")
      .eq("id", scheduleId)
      .single();
    expect(sch).toEqual({ status: "ended", next_run_at: null });
    expect(await listWaves(admin, scheduleId)).toHaveLength(2);
  });
});
