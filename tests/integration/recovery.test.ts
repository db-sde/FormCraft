import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { OutgoingEmail, Send } from "@/domains/notifications/mailer";
import { getPublicFormBySlug } from "@/domains/forms";
import {
  completeResponse,
  saveResponseAnswers,
  startResponse,
} from "@/domains/responses";
import { resolveResumeToken } from "@/domains/responses/resume";
import { localParts } from "@/domains/surveys/model";
import {
  DEFAULT_TICKBOX,
  defaultNotice,
  RECOVERY_DEFAULTS,
  shortDay,
  type RecoverySettingsInput,
} from "@/domains/recovery/model";
import {
  applyRecoveryBounce,
  deleteUnfinished,
  emailHash,
  optOut,
  optOutTarget,
  readOptOutToken,
  readRecoverySettings,
  recordConsent,
  recoveryRuntime,
  recoveryStats,
  runRecovery,
  saveRecoverySettings,
  sendRecoveryTest,
  unfinishedList,
  unsavedQuestionIds,
  withdrawConsent,
} from "@/domains/recovery/server";

vi.mock("server-only", () => ({}));

/**
 * Abandoned-form recovery emails (P3 spec 62) against the real database
 * (migration 155), with a fake `send`: one email after the delay with a
 * resume link (and a second when on), nothing when they submit first,
 * the tickbox for Germany and for no country, opt-out, already emailed,
 * test responses, the daily cap, turning it off, answers never saved,
 * recovered responses and the funnel, and a workspace's own SMTP server.
 */
const admin: SupabaseClient<Database> = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
const addr = (name: string) => `${name}-${runId}@example.com`;

let ownerId: string;
let workspaceId: string;
let smtpWorkspaceId: string;
let timeZone = "UTC";
let formA: string;
let formB: string;
let formS: string;
const slugA = `recover-a-${runId}`;
const slugB = `recover-b-${runId}`;
const slugS = `recover-s-${runId}`;

const sent: OutgoingEmail[] = [];
let messageNo = 0;
const send: Send = async (email) => {
  sent.push(email);
  return { ok: true, id: `msg-${runId}-${(messageNo += 1)}` };
};
const sentTo = (to: string) => sent.filter((e) => e.to.includes(to));

const schema = (title: string) =>
  ({
    schemaVersion: 1,
    meta: { title },
    theme: {
      primaryColor: "#0f172a",
      backgroundColor: "#ffffff",
      fontFamily: "inter",
      buttonStyle: "rounded",
    },
    endings: [{ id: "end", title: "Thanks", isDefault: true }],
    logic: [],
    questions: [
      {
        id: "q_name",
        type: "short_text",
        order: 0,
        label: "First name",
        required: false,
        settings: {},
      },
      {
        id: "q_email",
        type: "email",
        order: 1,
        label: "Email",
        required: false,
        settings: {},
      },
      {
        id: "q_code",
        type: "short_text",
        order: 2,
        label: "Access code",
        required: false,
        settings: {},
      },
      {
        id: "q_items",
        type: "products",
        order: 3,
        label: "Your order",
        required: false,
        settings: {
          currency: "USD",
          items: [{ id: "tee", label: "T-shirt", price: 1999, maxQuantity: 5 }],
        },
      },
      {
        id: "q_sign",
        type: "signature",
        order: 4,
        label: "Sign here",
        required: false,
        settings: {},
      },
      {
        id: "q_more",
        type: "long_text",
        order: 5,
        label: "Anything else",
        required: false,
        settings: {},
      },
    ],
  }) as unknown as FormSchemaV1;

const TITLE_A = "Lotus Fibre signup";

function settings(over: Partial<RecoverySettingsInput> = {}): RecoverySettingsInput {
  return {
    ...RECOVERY_DEFAULTS,
    enabled: true,
    emailQuestionId: "q_email",
    secondAfterHours: 24,
    excludedQuestionIds: ["q_code"],
    ...over,
  };
}

async function makeForm(ws: string, title: string, slug: string): Promise<string> {
  const { data: form, error } = await admin
    .from("forms")
    .insert({ workspace_id: ws, title, slug, created_by: ownerId })
    .select("id")
    .single();
  if (error) throw error;
  const s = schema(title) as unknown as Json;
  await admin
    .from("form_versions")
    .insert({ form_id: form.id, status: "draft", version_number: 1, schema: s });
  const { error: pubError } = await admin.rpc("publish_form_version", {
    target_form_id: form.id,
    compiled_schema: s,
  });
  if (pubError) throw pubError;
  return form.id;
}

async function turnOn(ws: string, formId: string, over: Partial<RecoverySettingsInput>) {
  const error = await saveRecoverySettings(admin, {
    workspaceId: ws,
    formId,
    settings: settings(over),
    schema: schema("x"),
  });
  expect(error).toBeNull();
}

/** A test link (P3 spec 55): responses through it are tests. */
async function testLink(formId: string): Promise<string> {
  const { data: form } = await admin
    .from("forms")
    .select("workspace_id")
    .eq("id", formId)
    .single();
  const { data, error } = await admin
    .from("form_test_links")
    .insert({
      workspace_id: form!.workspace_id,
      form_id: formId,
      name: "QA",
      token_hash: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex"),
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

/** Someone types their email, answers a little and agrees. */
async function unfinished(
  formId: string,
  email: string,
  opts: { country?: string | null; kind?: "notice" | "tickbox"; test?: boolean } = {},
) {
  const { responseId } = await startResponse(
    admin,
    formId,
    opts.test ? { test: { linkId: await testLink(formId), target: "live" } } : {},
  );
  await saveResponseAnswers(admin, responseId, 1, "q_code", {
    q_name: "Meera",
    q_email: email,
  });
  const consent = await recordConsent(
    admin,
    responseId,
    { email, kind: opts.kind ?? "notice" },
    opts.country === undefined ? "IN" : opts.country,
  );
  expect(consent).toBe("ok");
  return responseId;
}

/** Their last activity was this many minutes ago. */
async function quiet(responseId: string, minutes: number) {
  const at = new Date(Date.now() - minutes * 60_000).toISOString();
  await admin.from("responses").update({ last_active_at: at }).eq("id", responseId);
  await admin
    .from("recovery_contacts")
    .update({ last_active_at: at })
    .eq("response_id", responseId);
}

async function contactOf(responseId: string) {
  const { data } = await admin
    .from("recovery_contacts")
    .select("*")
    .eq("response_id", responseId)
    .maybeSingle();
  return data;
}

async function emailsOf(responseId: string) {
  const contact = await contactOf(responseId);
  if (!contact) return [];
  const { data } = await admin
    .from("recovery_emails")
    .select("*")
    .eq("contact_id", contact.id)
    .order("seq");
  return data ?? [];
}

const tokenIn = (email: OutgoingEmail, slug: string) => {
  const m = email.text.match(
    new RegExp(`/f/${slug}\\?resume=([A-Za-z0-9_-]{43})(?:\\s|$)`),
  );
  return m?.[1] ?? null;
};

async function usage(ws: string): Promise<number> {
  const { data } = await admin
    .from("send_daily_usage")
    .select("sent")
    .eq("workspace_id", ws)
    .eq("day", localParts(Date.now(), timeZone).date)
    .maybeSingle();
  return data?.sent ?? 0;
}

/** The worker. Its clock is set 2 seconds back: the queue's due times
 * come from it but are compared with the database's clock (see the
 * report on recovery_schedule). */
const run = () => runRecovery(admin, { send, now: new Date(Date.now() - 2000) });

beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({
    email: addr("recover-owner"),
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = data.user.id;
  const workspace = async (name: string, slug: string) => {
    const { data: ws, error: wsError } = await admin
      .from("workspaces")
      .insert({ name, slug, owner_id: ownerId, plan_id: "pro" })
      .select("id, time_zone")
      .single();
    if (wsError) throw wsError;
    await admin.from("workspace_members").upsert({
      workspace_id: ws.id,
      user_id: ownerId,
      role: "owner",
      permissions: {},
    });
    return ws;
  };
  const ws = await workspace("Lotus Fibre", `recover-${runId}`);
  workspaceId = ws.id;
  timeZone = ws.time_zone ?? "UTC";
  smtpWorkspaceId = (await workspace("Lotus Fibre Mail", `recover-smtp-${runId}`)).id;
  formA = await makeForm(workspaceId, TITLE_A, slugA);
  formB = await makeForm(workspaceId, "Lotus Fibre survey", slugB);
  formS = await makeForm(smtpWorkspaceId, "Lotus Fibre via SMTP", slugS);
}, 60_000);

afterAll(async () => {
  try {
    // The suppression list is Haikuform-wide: remove what this file added.
    await admin
      .from("survey_suppressions")
      .delete()
      .in("email_hash", [emailHash(addr("bounce"))]);
  } finally {
    for (const id of [workspaceId, smtpWorkspaceId]) {
      if (id) await admin.from("workspaces").delete().eq("id", id);
    }
    if (ownerId) await admin.auth.admin.deleteUser(ownerId);
  }
});

describe("recovery settings and saved answers", () => {
  it("needs an email question, and turning it on turns on partial saving", async () => {
    const noEmail = {
      ...schema("x"),
      questions: schema("x").questions.filter((q) => q.type !== "email"),
    } as FormSchemaV1;
    expect(
      await saveRecoverySettings(admin, {
        workspaceId,
        formId: formA,
        settings: settings(),
        schema: noEmail,
      }),
    ).toBe("Add an email question so we know where to send the reminder.");
    expect(
      await saveRecoverySettings(admin, {
        workspaceId,
        formId: formA,
        settings: settings({ emailQuestionId: "q_name" }),
        schema: schema("x"),
      }),
    ).toBe("Pick the email question to send the reminder to.");
    expect(await readRecoverySettings(admin, formA)).toMatchObject({ enabled: false });
  });

  it("stores payment, signature and excluded answers only while recovery is off", async () => {
    const answers = {
      q_name: "Meera",
      q_email: addr("saving"),
      q_code: "4242",
      q_items: { tee: 1 },
      q_sign: crypto.randomUUID(),
    };
    const storedIds = async (responseId: string) => {
      const { data } = await admin
        .from("answers")
        .select("question_id")
        .eq("response_id", responseId);
      return (data ?? []).map((a) => a.question_id).sort();
    };
    // Off: the form keeps what it always kept.
    const before = (await startResponse(admin, formA)).responseId;
    await saveResponseAnswers(admin, before, 1, "q_sign", answers);
    expect(await storedIds(before)).toEqual(
      ["q_code", "q_email", "q_items", "q_name", "q_sign"].sort(),
    );
    expect(await unsavedQuestionIds(admin, formA, schema("x"))).toBeNull();

    await saveRecoverySettings(admin, {
      workspaceId,
      formId: formA,
      settings: settings({ excludedQuestionIds: ["q_code", "q_ghost"] }),
      schema: schema("x"),
    });
    const saved = await readRecoverySettings(admin, formA);
    expect(saved).toMatchObject({
      enabled: true,
      emailQuestionId: "q_email",
      secondAfterHours: 24,
      delayMinutes: 60,
      // Unknown questions are dropped.
      excludedQuestionIds: ["q_code"],
    });
    const { data: form } = await admin
      .from("forms")
      .select("save_partial_responses, partial_retention_days")
      .eq("id", formA)
      .single();
    expect(form).toEqual({ save_partial_responses: true, partial_retention_days: 30 });
    expect([...(await unsavedQuestionIds(admin, formA, schema("x")))!].sort()).toEqual(
      ["q_code", "q_items", "q_sign"].sort(),
    );

    // On: payments, signatures and the owner's excluded questions aren't kept.
    const after = (await startResponse(admin, formA)).responseId;
    await saveResponseAnswers(admin, after, 1, "q_sign", answers);
    expect(await storedIds(after)).toEqual(["q_email", "q_name"]);
    await admin.from("responses").delete().in("id", [before, after]);
  });
});

describe("Meera's unfinished signup (form A, 1 hour, second reminder on)", () => {
  it("sends nothing when they submit before the delay, and counts no recovery", async () => {
    const email = addr("early");
    const r = await unfinished(formA, email);
    await quiet(r, 50);
    await run();
    expect(sentTo(email)).toHaveLength(0);
    expect(await emailsOf(r)).toHaveLength(0);

    const done = await completeResponse(
      admin,
      r,
      2,
      "q_more",
      { q_name: "Meera", q_email: email },
      crypto.randomUUID(),
    );
    expect(done.ok).toBe(true);
    expect(await contactOf(r)).toMatchObject({ status: "submitted", recovered_at: null });
    const { data: resp } = await admin
      .from("responses")
      .select("recovered_by_email")
      .eq("id", r)
      .single();
    expect(resp!.recovered_by_email).toBe(false);

    await quiet(r, 120);
    await run();
    expect(sentTo(email)).toHaveLength(0);
    expect(await emailsOf(r)).toHaveLength(0);

    const day = 86_400_000;
    const stats = await recoveryStats(admin, formA, {
      from: new Date(Date.now() - day),
      to: new Date(Date.now() + day),
      timeZone,
    });
    expect(stats).toMatchObject({ started: 1, left: 0, emailed: 0, recovered: 0 });
  });

  let meera: string;
  let firstToken: string;

  it("emails once, an hour after they go quiet, with a link back to where they were", async () => {
    const email = addr("meera");
    meera = await unfinished(formA, email);
    expect(await contactOf(meera)).toMatchObject({
      consent_mode: "notice",
      consent_text: defaultNotice(true),
      country: "IN",
      status: "open",
    });
    const used = await usage(workspaceId);
    await quiet(meera, 61);
    await run();

    expect(sentTo(email)).toHaveLength(1);
    const [mail] = sentTo(email);
    expect(mail!.subject).toBe(`You didn't finish ${TITLE_A}`);
    expect(mail!.text).toContain(
      `Hi Meera, you started ${TITLE_A} on ${shortDay(new Date().toISOString(), timeZone)} but didn't get to the end.`,
    );
    expect(mail!.text).toContain("You're 3 of 6 questions in");
    expect(mail!.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(mail!.headers?.["List-Unsubscribe"]).toMatch(
      /^<https?:\/\/[^>]+\/api\/recovery\/unsubscribe\?t=[^>]+>, <mailto:/,
    );
    // Never the saved answers or the address itself.
    expect(mail!.html).not.toContain(email);
    firstToken = tokenIn(mail!, slugA)!;
    expect(firstToken).toBeTruthy();

    const rows = await emailsOf(meera);
    expect(rows.map((e) => [e.seq, e.status, e.via])).toEqual([
      [1, "sent", "provider"],
      [2, "queued", null],
    ]);
    expect(rows[0]!.provider_message_id).toMatch(new RegExp(`^msg-${runId}-`));
    expect(
      Math.abs(Date.parse(rows[0]!.link_expires_at!) - (Date.now() + 7 * 86_400_000)),
    ).toBeLessThan(5 * 60_000);
    // The second reminder 24 hours after the first.
    expect(
      Math.abs(Date.parse(rows[1]!.scheduled_for) - (Date.now() + 24 * 3600_000)),
    ).toBeLessThan(5 * 60_000);
    expect((await contactOf(meera))!.status).toBe("emailed");
    // Counted towards the daily cap (spec 40).
    expect(await usage(workspaceId)).toBe(used + 1);

    // Exactly one: the next run sends nothing more.
    await run();
    expect(sentTo(email)).toHaveLength(1);
  });

  it("opens the saved answers at the question they reached, counting one click", async () => {
    const form = (await getPublicFormBySlug(admin, slugA))!;
    const result = await resolveResumeToken(admin, firstToken, form);
    expect(result).toMatchObject({
      ok: true,
      response: {
        responseId: meera,
        answers: { q_name: "Meera", q_email: addr("meera") },
        lastQuestionId: "q_code",
      },
    });
    const [first] = await emailsOf(meera);
    expect(first!.clicked_at).not.toBeNull();
    await new Promise((r) => setTimeout(r, 20));
    await resolveResumeToken(admin, firstToken, form);
    const [again] = await emailsOf(meera);
    expect(again!.clicked_at).toBe(first!.clicked_at);
  });

  it("sends the second reminder when it's due, and never a third", async () => {
    const rows = await emailsOf(meera);
    const past = new Date(Date.now() - 60_000).toISOString();
    await admin
      .from("recovery_emails")
      .update({ scheduled_for: past, next_attempt_at: past })
      .eq("id", rows[1]!.id);
    await run();
    expect(sentTo(addr("meera"))).toHaveLength(2);
    expect((await emailsOf(meera)).map((e) => [e.seq, e.status])).toEqual([
      [1, "sent"],
      [2, "sent"],
    ]);
    await quiet(meera, 3 * 24 * 60);
    await run();
    expect(sentTo(addr("meera"))).toHaveLength(2);
    expect(await emailsOf(meera)).toHaveLength(2);

    const list = await unfinishedList(admin, formA);
    expect(list.find((u) => u.responseId === meera)).toMatchObject({
      email: addr("meera"),
      emailsSent: 2,
      reached: "Question 3 of 6",
    });
  });

  it("tags a response submitted through the link as recovered, and the funnel shows 1", async () => {
    const form = (await getPublicFormBySlug(admin, slugA))!;
    const token = tokenIn(sentTo(addr("meera"))[1]!, slugA)!;
    const resumed = await resolveResumeToken(admin, token, form);
    expect(resumed.ok).toBe(true);
    if (!resumed.ok) return;
    const done = await completeResponse(
      admin,
      meera,
      resumed.response.revision + 1,
      "q_more",
      { q_name: "Meera", q_email: addr("meera") },
      crypto.randomUUID(),
    );
    expect(done.ok).toBe(true);
    const { data: resp } = await admin
      .from("responses")
      .select("recovered_by_email")
      .eq("id", meera)
      .single();
    expect(resp!.recovered_by_email).toBe(true);
    const contact = await contactOf(meera);
    expect(contact).toMatchObject({ status: "recovered", recovered_response_id: meera });
    expect(contact!.recovered_at).not.toBeNull();

    // An old link now says it was sent.
    expect(await resolveResumeToken(admin, firstToken, form)).toEqual({
      ok: false,
      reason: "submitted",
      recovery: true,
    });
    expect((await unfinishedList(admin, formA)).map((u) => u.responseId)).not.toContain(
      meera,
    );

    const day = 86_400_000;
    const stats = await recoveryStats(admin, formA, {
      from: new Date(Date.now() - day),
      to: new Date(Date.now() + day),
      timeZone,
    });
    expect(stats).toMatchObject({
      started: 2,
      left: 1,
      emailed: 1,
      opened: 1,
      recovered: 1,
      firstReminder: 0,
      secondReminder: 1,
    });
    expect(stats.recent).toEqual([
      expect.objectContaining({ email: addr("meera"), after: "Second reminder" }),
    ]);
    const today = localParts(Date.now(), timeZone).date;
    expect(stats.daily.find((d) => d.day === today)).toEqual({
      day: today,
      sent: 2,
      recovered: 1,
    });
  });

  it("sends the member a test with made-up answers, not counted towards the cap", async () => {
    const used = await usage(workspaceId);
    const to = addr("member");
    expect(await sendRecoveryTest(admin, { formId: formA, to, send })).toBeNull();
    const [mail] = sentTo(to);
    expect(mail!.subject).toBe(`[Test] You didn't finish ${TITLE_A}`);
    expect(mail!.text).toContain(`Hi Meera, you started ${TITLE_A}`);
    expect(await usage(workspaceId)).toBe(used);
    expect(await sendRecoveryTest(admin, { formId: formA, to, send: null })).toBe(
      "Email isn't set up.",
    );
  });

  it("deletes an unfinished response at once, but never a submitted one", async () => {
    const r = await unfinished(formA, addr("delete-me"));
    expect(await deleteUnfinished(admin, formA, r)).toBe(true);
    expect(await contactOf(r)).toBeNull();
    const { data } = await admin.from("responses").select("id").eq("id", r);
    expect(data).toEqual([]);
    expect(await deleteUnfinished(admin, formA, meera)).toBe(false);
  });
});

describe("stop rules (form B, 30 minutes)", () => {
  beforeAll(async () => {
    await turnOn(workspaceId, formB, { delayMinutes: 30, excludedQuestionIds: [] });
  });

  it("shows Germany and visitors with no country the tickbox; a notice can't be recorded for them", async () => {
    const s = schema("x");
    const ctx = { formId: formB, workspaceId };
    expect(await recoveryRuntime(admin, ctx, s, "DE")).toEqual({
      questionId: "q_email",
      kind: "tickbox",
      text: DEFAULT_TICKBOX,
    });
    expect((await recoveryRuntime(admin, ctx, s, null))!.kind).toBe("tickbox");
    expect(await recoveryRuntime(admin, ctx, s, "US")).toEqual({
      questionId: "q_email",
      kind: "notice",
      text: defaultNotice(true),
    });

    const email = addr("berlin");
    const { responseId } = await startResponse(admin, formB);
    await saveResponseAnswers(admin, responseId, 1, "q_code", { q_email: email });
    expect(await recordConsent(admin, responseId, { email, kind: "notice" }, "DE")).toBe(
      "invalid",
    );
    expect(await recordConsent(admin, responseId, { email, kind: "notice" }, null)).toBe(
      "invalid",
    );
    expect(
      await recordConsent(
        admin,
        responseId,
        { email: "not an email", kind: "tickbox" },
        "DE",
      ),
    ).toBe("invalid");
    expect(await contactOf(responseId)).toBeNull();

    // Ticked: the text shown and the country are kept as proof.
    expect(await recordConsent(admin, responseId, { email, kind: "tickbox" }, "DE")).toBe(
      "ok",
    );
    expect(await contactOf(responseId)).toMatchObject({
      consent_mode: "tickbox",
      consent_text: DEFAULT_TICKBOX,
      country: "DE",
      email,
    });
    // Unticked again: no email.
    await withdrawConsent(admin, responseId);
    expect(await contactOf(responseId)).toBeNull();
    await quiet(responseId, 120);
    await run();
    expect(sentTo(email)).toHaveLength(0);
  });

  it("is off on plans without recovery emails", async () => {
    await admin.from("workspaces").update({ plan_id: "starter" }).eq("id", workspaceId);
    try {
      expect(
        await recoveryRuntime(admin, { formId: formB, workspaceId }, schema("x"), "US"),
      ).toBeNull();
      const { responseId } = await startResponse(admin, formB);
      expect(
        await recordConsent(
          admin,
          responseId,
          { email: addr("starter"), kind: "notice" },
          "US",
        ),
      ).toBe("off");
    } finally {
      await admin.from("workspaces").update({ plan_id: "pro" }).eq("id", workspaceId);
    }
  });

  it("stops later emails for that form after a one-click unsubscribe", async () => {
    const email = addr("optout");
    const first = await unfinished(formB, email);
    await quiet(first, 31);
    await run();
    expect(sentTo(email)).toHaveLength(1);
    const header = sentTo(email)[0]!.headers!["List-Unsubscribe"]!;
    const t = decodeURIComponent(header.match(/[?&]t=([^>&]+)>/)![1]!);
    const [seq1, seq2] = await emailsOf(first);
    expect(readOptOutToken(t)).toBe(seq1!.id);

    expect(await optOut(admin, seq1!.id, "form")).toBe(true);
    expect(await optOutTarget(admin, seq1!.id)).toEqual({
      workspaceName: "Lotus Fibre",
      formTitle: "Lotus Fibre survey",
      formDone: true,
      allDone: false,
    });
    expect((await contactOf(first))!.status).toBe("opted_out");
    const { data: second } = await admin
      .from("recovery_emails")
      .select("status, skip_reason")
      .eq("id", seq2!.id)
      .single();
    expect(second).toEqual({ status: "skipped", skip_reason: "opted_out" });

    // They start again later: still no email about this form.
    const again = await unfinished(formB, email);
    await quiet(again, 31);
    await run();
    expect(sentTo(email)).toHaveLength(1);
    expect((await emailsOf(again)).map((e) => [e.status, e.skip_reason])).toEqual([
      ["skipped", "opted_out"],
    ]);
  });

  it("skips a second contact with the same address within 7 days as already emailed", async () => {
    const email = addr("twice");
    const first = await unfinished(formB, email);
    await quiet(first, 31);
    await run();
    expect(sentTo(email)).toHaveLength(1);

    const second = await unfinished(formB, email);
    await quiet(second, 31);
    await run();
    expect(sentTo(email)).toHaveLength(1);
    expect((await emailsOf(second)).map((e) => [e.status, e.skip_reason])).toEqual([
      ["skipped", "already_emailed"],
    ]);
  });

  it("counts a submission from another device with the same address as recovered", async () => {
    const email = addr("twice");
    const { data: contacts } = await admin
      .from("recovery_contacts")
      .select("id, response_id, status")
      .eq("form_id", formB)
      .eq("email_hash", emailHash(email))
      .order("created_at");
    const [emailed, skipped] = contacts!;
    const { responseId } = await startResponse(admin, formB);
    const done = await completeResponse(
      admin,
      responseId,
      1,
      "q_more",
      { q_name: "Meera", q_email: email.toUpperCase() },
      crypto.randomUUID(),
    );
    expect(done.ok).toBe(true);
    expect(await contactOf(emailed!.response_id)).toMatchObject({
      status: "recovered",
      recovered_response_id: responseId,
    });
    expect((await contactOf(skipped!.response_id))!.status).toBe("submitted");
    const { data: resp } = await admin
      .from("responses")
      .select("recovered_by_email")
      .eq("id", responseId)
      .single();
    expect(resp!.recovered_by_email).toBe(true);
    // Its queued second reminder is skipped.
    const rows = await emailsOf(emailed!.response_id);
    expect(rows.find((e) => e.seq === 2)).toMatchObject({
      status: "skipped",
      skip_reason: "submitted",
    });
  });

  it("skips test responses", async () => {
    const email = addr("tester");
    const r = await unfinished(formB, email, { test: true });
    expect((await contactOf(r))!.is_test).toBe(true);
    await quiet(r, 31);
    await run();
    expect(sentTo(email)).toHaveLength(0);
    expect((await emailsOf(r)).map((e) => [e.status, e.skip_reason])).toEqual([
      ["skipped", "test"],
    ]);
  });

  it("puts a hard bounce on the suppression list, and skips that address after", async () => {
    const email = addr("bounce");
    const r = await unfinished(formB, email);
    await quiet(r, 31);
    await run();
    expect(sentTo(email)).toHaveLength(1);
    const [first] = await emailsOf(r);
    expect(
      await applyRecoveryBounce(admin, first!.provider_message_id!, "hard_bounce"),
    ).toBe(true);
    expect(await applyRecoveryBounce(admin, `nope-${runId}`, "hard_bounce")).toBe(false);
    expect((await emailsOf(r))[0]!.status).toBe("bounced");
    const { data: sup } = await admin
      .from("survey_suppressions")
      .select("reason")
      .eq("email_hash", emailHash(email))
      .single();
    expect(sup!.reason).toBe("bounced");

    const again = await unfinished(formB, email);
    await quiet(again, 31);
    await run();
    expect(sentTo(email)).toHaveLength(1);
    expect((await emailsOf(again)).map((e) => [e.status, e.skip_reason])).toEqual([
      ["skipped", "suppressed"],
    ]);
  });

  let waiting: string;

  it("waits for the next day when the daily cap is used up, and skips it if over a day late", async () => {
    const day = localParts(Date.now(), timeZone).date;
    await admin
      .from("send_daily_usage")
      .upsert({ workspace_id: workspaceId, day, sent: 1_000_000 });
    try {
      waiting = await unfinished(formB, addr("capped"));
      await quiet(waiting, 31);
      const late = await unfinished(formB, addr("late"));
      await quiet(late, 26 * 60);
      await run();
      expect(sentTo(addr("capped"))).toHaveLength(0);
      expect(sentTo(addr("late"))).toHaveLength(0);

      const [w] = await emailsOf(waiting);
      expect(w).toMatchObject({ status: "queued", attempts: 0, locked_until: null });
      const next = Date.parse(w!.next_attempt_at);
      expect(next).toBeGreaterThan(Date.now());
      expect(next).toBeLessThanOrEqual(Date.now() + 24 * 3600_000);
      // The next local midnight.
      expect(localParts(next, timeZone)).toMatchObject({ minutes: 0 });
      expect(localParts(next, timeZone).date > day).toBe(true);

      expect((await emailsOf(late)).map((e) => [e.status, e.skip_reason])).toEqual([
        ["skipped", "daily_cap"],
      ]);
    } finally {
      await admin
        .from("send_daily_usage")
        .update({ sent: 0 })
        .eq("workspace_id", workspaceId)
        .eq("day", day);
    }
  });

  it("skips every queued email at once when turned off", async () => {
    const twice = await admin
      .from("recovery_contacts")
      .select("id")
      .eq("form_id", formB)
      .eq("email_hash", emailHash(addr("bounce")))
      .order("created_at")
      .limit(1)
      .single();
    // The bounced contact's second reminder is still queued.
    const { data: before } = await admin
      .from("recovery_emails")
      .select("status")
      .eq("contact_id", twice.data!.id)
      .eq("seq", 2)
      .single();
    expect(before!.status).toBe("queued");

    await turnOn(workspaceId, formB, { enabled: false });
    expect((await emailsOf(waiting)).map((e) => [e.status, e.skip_reason])).toEqual([
      ["skipped", "turned_off"],
    ]);
    const { data: after } = await admin
      .from("recovery_emails")
      .select("status, skip_reason")
      .eq("contact_id", twice.data!.id)
      .eq("seq", 2)
      .single();
    expect(after).toEqual({ status: "skipped", skip_reason: "turned_off" });
    const { count } = await admin
      .from("recovery_emails")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formB)
      .eq("status", "queued");
    expect(count).toBe(0);

    const { responseId } = await startResponse(admin, formB);
    expect(
      await recordConsent(
        admin,
        responseId,
        { email: addr("off"), kind: "notice" },
        "US",
      ),
    ).toBe("off");
  });

  it("counts skips by reason in the analytics", async () => {
    const day = 86_400_000;
    const stats = await recoveryStats(admin, formB, {
      from: new Date(Date.now() - day),
      to: new Date(Date.now() + day),
      timeZone,
    });
    const by = Object.fromEntries(stats.skipped.map((s) => [s.reason, s.count]));
    expect(by).toMatchObject({
      opted_out: 2,
      already_emailed: 1,
      suppressed: 1,
      daily_cap: 1,
      submitted: 1,
    });
    expect(by.turned_off).toBeGreaterThanOrEqual(2);
    // Test responses are left out of the analytics.
    expect(by.test).toBeUndefined();
  });
});

describe("a workspace with its own SMTP server", () => {
  it("sends through it and doesn't count towards the daily cap", async () => {
    const { error } = await admin.from("smtp_settings").insert({
      workspace_id: smtpWorkspaceId,
      enabled: true,
      host: "smtp.lotusfibre.test",
      port: 587,
      username: "forms",
      from_address: "forms@lotusfibre.test",
      // Never Haikuform's email if a worker elsewhere picks it up.
      fallback: "hold",
    });
    if (error) throw error;
    await turnOn(smtpWorkspaceId, formS, {});
    try {
      const email = addr("smtp");
      const r = await unfinished(formS, email);
      await quiet(r, 61);
      await run();

      // Queued for the workspace's server, not sent by Haikuform's email.
      expect(sentTo(email)).toHaveLength(0);
      const [first] = await emailsOf(r);
      expect(first).toMatchObject({ seq: 1, status: "sent", via: "smtp" });
      expect(first!.provider_message_id).toBeNull();
      const { data: queued } = await admin
        .from("outgoing_emails")
        .select("label, payload")
        .eq("workspace_id", smtpWorkspaceId);
      expect(queued).toHaveLength(1);
      expect(queued![0]!.label).toBe("Recovery email");
      expect((queued![0]!.payload as { to: string[] }).to).toEqual([email]);
      expect(await usage(smtpWorkspaceId)).toBe(0);
    } finally {
      await admin.from("outgoing_emails").delete().eq("workspace_id", smtpWorkspaceId);
      await admin.from("smtp_settings").delete().eq("workspace_id", smtpWorkspaceId);
    }
  });
});
