import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { OutgoingEmail, Send, SendBatch } from "@/domains/notifications/mailer";
import { completeResponse } from "@/domains/responses";
import { addToList, createList } from "@/domains/surveys/contacts";
import { confirmSend, createDraft, saveDraft } from "@/domains/surveys/sends";
import { runSurveySends } from "@/domains/surveys/worker";
import { recordInmailAnswer } from "@/domains/surveys/inmail-answer";
import { inviteToken } from "@/domains/surveys/tokens";
import { defaultEmail, type ContactRow } from "@/domains/surveys/model";
import { defaultInmail, type InmailSettings } from "@/domains/surveys/inmail";

vi.mock("server-only", () => ({}));

/**
 * The first question inside a survey email (P3 spec 41) against the real
 * database (migrations 152 and 153): the email carries the 0 to 10
 * links, a tap saves one partial response per recipient and moves them
 * to Started, a second tap replaces the answer, a completed survey
 * refuses with 409, an unknown option asks again, and "Count answers
 * given only in the email" off keeps the response from counting.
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

const batches: OutgoingEmail[][] = [];
let messageNo = 0;
const sendBatch: SendBatch = async (emails) => {
  batches.push(emails);
  return { ok: true, ids: emails.map(() => `msg-${runId}-${(messageNo += 1)}`) };
};
const send: Send = async () => ({ ok: true });

const schema = {
  schemaVersion: 1,
  meta: { title: "Lotus Fibre feedback" },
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
    {
      id: "q_why",
      type: "long_text",
      order: 1,
      label: "What's the main reason for your score?",
      required: false,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

/** A time zone where it's now around noon, so the 9-to-7 window is open. */
function noonZone(): string {
  const utcHour = new Date().getUTCHours();
  let k = 12 - utcHour;
  if (k > 14) k -= 24;
  if (k < -12) k += 24;
  return k >= 0 ? `Etc/GMT-${k}` : `Etc/GMT+${-k}`;
}

async function sendTo(
  people: ContactRow[],
  inmail: Partial<InmailSettings> = {},
): Promise<{ sendId: string; ids: Map<string, string> }> {
  const listId = await createList(admin, {
    workspaceId,
    userId: ownerId,
    name: `List ${people[0]!.email}`,
    source: "csv",
    maxLists: null,
  });
  await addToList(admin, workspaceId, listId, people, null);
  const email = {
    ...defaultEmail("Lotus Fibre", `inmail-owner-${runId}@example.com`),
    inmail: { ...defaultInmail(), on: true, ...inmail },
  };
  const tz = noonZone();
  const sendId = await createDraft(admin, {
    workspaceId,
    formId,
    userId: ownerId,
    name: "December NPS",
    email,
    timeZone: tz,
  });
  expect(
    await saveDraft(admin, workspaceId, sendId, {
      name: "December NPS",
      listId,
      email,
      timeZone: tz,
      windowStart: 9 * 60,
      windowEnd: 19 * 60,
    }),
  ).toBeNull();
  expect(await confirmSend(admin, { workspaceId, sendId, when: "now" })).toMatchObject({
    ok: true,
  });
  await runSurveySends(admin, { sendBatch, send, batches: 5 });
  const { data } = await admin
    .from("survey_send_recipients")
    .select("id, contacts(email)")
    .eq("send_id", sendId);
  return {
    sendId,
    ids: new Map((data ?? []).map((r) => [r.contacts!.email, r.id])),
  };
}

async function recipient(id: string) {
  const { data } = await admin
    .from("survey_send_recipients")
    .select("status, inmail_answer, response_id")
    .eq("id", id)
    .single();
  return data!;
}

async function response(id: string) {
  const { data } = await admin
    .from("responses")
    .select("status, started_in_email, client_revision, answers(question_id, value)")
    .eq("id", id)
    .single();
  return data!;
}

beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({
    email: `inmail-owner-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = data.user.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({
      name: "Lotus Fibre",
      slug: `inmail-${runId}`,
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
      title: "Lotus Fibre feedback",
      slug: `lotus-${runId}`,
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
}, 60_000);

afterAll(async () => {
  const { error } = await admin.from("workspaces").delete().eq("id", workspaceId);
  expect(error).toBeNull();
  await admin.auth.admin.deleteUser(ownerId);
});

describe("the first question inside the email", () => {
  it("a tap saves one partial response, Started; a second tap replaces it", async () => {
    const ananya = `ananya-${runId}@example.com`;
    const { ids } = await sendTo([{ email: ananya, first_name: "Ananya", fields: {} }]);
    const id = ids.get(ananya)!;
    const token = inviteToken(id);

    // The email: boxes 0 to 10, each its own link.
    const email = batches.flat().find((e) => e.to[0] === ananya)!;
    for (let i = 0; i <= 10; i++) expect(email.html).toContain(`/i/${token}?a=${i}"`);
    expect(email.html).toContain(
      "How likely are you to recommend Lotus Fibre to a friend?",
    );
    expect(email.text).toContain(`9: `);
    // Sending saved nothing.
    expect(await recipient(id)).toMatchObject({ response_id: null, inmail_answer: null });

    const first = await recordInmailAnswer(admin, { token, value: 9 });
    expect(first).toMatchObject({ ok: true, created: true, nextQuestionId: "q_why" });
    if (!first.ok) return;
    expect(await recipient(id)).toMatchObject({
      status: "started",
      response_id: first.responseId,
      inmail_answer: { questionId: "q_nps", index: 9, answer: 9 },
    });
    expect(await response(first.responseId)).toMatchObject({
      status: "partial",
      started_in_email: true,
      answers: [{ question_id: "q_nps", value: 9 }],
    });

    // Then 7 from the same email: the same response, the new answer.
    const second = await recordInmailAnswer(admin, { token, value: 7 });
    expect(second).toMatchObject({
      ok: true,
      created: false,
      responseId: first.responseId,
      answers: { q_nps: 7 },
    });
    expect((await response(first.responseId)).answers).toEqual([
      { question_id: "q_nps", value: 7 },
    ]);
    const { count } = await admin
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId);
    expect(count).toBe(1);

    // An option that isn't there asks again.
    expect(await recordInmailAnswer(admin, { token, value: 10 + 1 })).toMatchObject({
      ok: false,
      status: 422,
      code: "choose_again",
    });

    // Submitted in the form (which changed the first answer): the form's
    // answer wins, and the email can't change it any more.
    const done = await completeResponse(
      admin,
      first.responseId,
      (second.ok ? second.revision : 0) + 1,
      "q_why",
      { q_nps: 8, q_why: "Fast support" } as never,
      crypto.randomUUID(),
    );
    expect(done.ok).toBe(true);
    expect((await recipient(id)).status).toBe("completed");
    expect(await recordInmailAnswer(admin, { token, value: 3 })).toMatchObject({
      ok: false,
      status: 409,
      code: "already_complete",
      message: "This survey is already complete.",
    });
    const { data: kept } = await admin
      .from("answers")
      .select("value")
      .eq("response_id", first.responseId)
      .eq("question_id", "q_nps")
      .single();
    expect(kept?.value).toBe(8);
  });

  it("with answers given only in the email not counted, the response stays in progress", async () => {
    const rahul = `rahul-${runId}@example.com`;
    const { ids } = await sendTo([{ email: rahul, first_name: "Rahul", fields: {} }], {
      countEmailOnly: false,
    });
    const id = ids.get(rahul)!;
    const tap = await recordInmailAnswer(admin, { token: inviteToken(id), value: 4 });
    expect(tap).toMatchObject({ ok: true, answers: { q_nps: 4 } });
    if (!tap.ok) return;
    expect(await response(tap.responseId)).toMatchObject({
      status: "in_progress",
      started_in_email: true,
    });
    expect((await recipient(id)).status).toBe("started");
  });

  it("a send without the option, or a link that isn't one, has closed", async () => {
    const farah = `farah-${runId}@example.com`;
    const { ids } = await sendTo([{ email: farah, first_name: "Farah", fields: {} }], {
      on: false,
    });
    const email = batches.flat().find((e) => e.to[0] === farah)!;
    expect(email.html).not.toContain("?a=");
    expect(
      await recordInmailAnswer(admin, { token: inviteToken(ids.get(farah)!), value: 9 }),
    ).toMatchObject({ ok: false, status: 410, code: "form_closed" });
    expect(
      await recordInmailAnswer(admin, { token: "x".repeat(43), value: 9 }),
    ).toMatchObject({ ok: false, status: 410 });
  });
});
