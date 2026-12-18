import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { completeResponse, startResponse } from "@/domains/responses";
import { buildResponsesTable } from "@/domains/responses/dashboard";
import {
  answerChatQuestion,
  chatAvailability,
  readChat,
  resumeChat,
  sendChatMessage,
  startChat,
  startTestChat,
  switchChatToClassic,
  type ModelCall,
} from "@/domains/chat-forms/service";
import { chatColumnsFor, loadTranscript } from "@/domains/chat-forms/records";
import type { ModelOutput } from "@/domains/chat-forms/engine";
import { DEFAULT_CHAT_AGENT } from "@/domains/chat-forms/settings";
import { chatForm, chatFormRaw } from "../fixtures/chat-form";

vi.mock("server-only", () => ({}));

/**
 * AI chat-agent forms (P3 spec 51) against the real database (migration
 * 160), with the model replaced by scripted replies: a whole chat that
 * ends as one normal response with the "Chat" columns, a tapped chip
 * costing nothing, one turn at a time, switching to the classic form and
 * back with every answer kept, a failed model charging nothing, the
 * workspace's credits running low, and "Don't keep transcripts".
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
const savedKey = process.env.ANTHROPIC_API_KEY;

/** A scripted model: each call returns the next reply. */
function script(replies: (Partial<ModelOutput> | "fail")[]) {
  let calls = 0;
  const fn: ModelCall = async () => {
    const next = replies[calls] ?? "fail";
    calls += 1;
    if (next === "fail") return { ok: false, code: "failed" };
    return {
      ok: true,
      output: {
        ack: "",
        question: "",
        asks: "",
        values: [],
        status: "answered",
        ...next,
      },
    };
  };
  return fn;
}

const v = (field: string, value: string, evidence = value) => ({
  field,
  value,
  evidence,
});

async function setChatAgent(over: Record<string, unknown> = {}) {
  await admin
    .from("forms")
    .update({ chat_agent: { ...DEFAULT_CHAT_AGENT, ...over } as unknown as Json })
    .eq("id", formId);
}

async function newChat() {
  const { responseId } = await startResponse(admin, formId);
  const started = await startChat(admin, { responseId });
  if (!started.ok) throw new Error(`chat didn't start: ${started.code}`);
  return {
    responseId,
    s: { sessionId: started.sessionId, token: started.token },
    started,
  };
}

async function answersOf(responseId: string) {
  const { data } = await admin
    .from("answers")
    .select("question_id, value")
    .eq("response_id", responseId);
  return Object.fromEntries((data ?? []).map((a) => [a.question_id, a.value]));
}

async function session(sessionId: string) {
  const { data } = await admin
    .from("chat_sessions")
    .select("status, replies, credits_used, switched_to_classic, classic_reason")
    .eq("id", sessionId)
    .single();
  return data!;
}

beforeAll(async () => {
  process.env.ANTHROPIC_API_KEY = "test-key-not-used";
  const { data, error } = await admin.auth.admin.createUser({
    email: `chat-owner-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = data.user.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({
      name: "Pune Coaching",
      slug: `chat-${runId}`,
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
      title: "Admissions enquiry",
      slug: `chat-${runId}`,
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
    schema: chatFormRaw as unknown as Json,
  });
  const { error: pubError } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: chatForm as unknown as Json,
  });
  if (pubError) throw pubError;
  await setChatAgent();
}, 60_000);

afterAll(async () => {
  process.env.ANTHROPIC_API_KEY = savedKey;
  const { error } = await admin.from("workspaces").delete().eq("id", workspaceId);
  expect(error).toBeNull();
  await admin.auth.admin.deleteUser(ownerId);
});

describe("AI chat-agent forms", () => {
  it("Priya's chat ends as one normal response with the Chat columns", async () => {
    const { responseId, s, started } = await newChat();
    expect(started.view.messages[0].body).toContain("I'm an AI assistant");
    expect(started.view.current).toBe("q_name");

    // Name and email from one message: both kept, both skipped.
    const model = script([
      {
        ack: "Thanks Priya!",
        question: "Which exam are you preparing for?",
        asks: "q_exam",
        values: [v("q_name", "Priya Shah"), v("q_email", "priya@mail.com")],
      },
    ]);
    const one = await sendChatMessage(admin, {
      ...s,
      text: "I'm Priya Shah, priya@mail.com",
      model,
    });
    expect(one.ok && one.view.current).toBe("q_exam");
    expect(await answersOf(responseId)).toMatchObject({
      q_name: "Priya Shah",
      q_email: "priya@mail.com",
    });
    expect(await session(s.sessionId)).toMatchObject({ replies: 1, credits_used: 1 });

    // A tapped chip: no model call, no credit.
    const tap = await answerChatQuestion(admin, {
      ...s,
      questionId: "q_exam",
      value: "o_neet",
    });
    expect(tap.ok && tap.view.current).toBe("q_batch");
    expect(await session(s.sessionId)).toMatchObject({ replies: 1, credits_used: 1 });

    // The rest in free sentences; an invented value is dropped.
    const rest = script([
      { values: [v("q_batch", "Weekend", "weekend")] },
      {
        values: [
          v("q_city", "Pune", "Pune"),
          // Never said: the evidence check drops it.
          v("q_phone", "+919999999999", "+91 99999 99999"),
        ],
      },
      {
        values: [
          v("q_class", "Class 12", "class 12"),
          v("q_school", "Fergusson", "Fergusson"),
        ],
      },
      { values: [v("q_phone", "+919876543210", "+919876543210")] },
      { values: [v("q_marks", "88", "88")] },
      { values: [v("q_ok", "yes", "yes")] },
    ]);
    for (const text of [
      "the weekend one",
      "I live in Pune",
      "I'm in class 12 at Fergusson",
      "+919876543210",
      "88 percent",
      "yes",
    ]) {
      const r = await sendChatMessage(admin, { ...s, text, model: rest });
      expect(r.ok).toBe(true);
    }
    const view = await readChat(admin, s);
    if (!view.ok) throw new Error(view.code);
    expect(view.view.phase).toBe("review");
    expect(view.view.summary).toHaveLength(10);
    expect(view.view.answers.q_phone).toBe("+919876543210");

    // Submit: the same 10 values a classic response has.
    const { data: row } = await admin
      .from("responses")
      .select("client_revision")
      .eq("id", responseId)
      .single();
    const done = await completeResponse(
      admin,
      responseId,
      Number(row!.client_revision) + 1,
      "q_ok",
      view.view.answers,
      crypto.randomUUID(),
    );
    expect(done.ok).toBe(true);
    expect(Object.keys(await answersOf(responseId)).sort()).toEqual(
      Object.keys(chatForm.questions.reduce((m, q) => ({ ...m, [q.id]: 1 }), {})).sort(),
    );
    expect((await session(s.sessionId)).status).toBe("submitted");
    // Nothing more once submitted.
    const late = await answerChatQuestion(admin, {
      ...s,
      questionId: "q_city",
      value: "X",
    });
    expect(late.ok).toBe(false);

    const cols = await chatColumnsFor(admin, [responseId]);
    expect(cols.get(responseId)).toEqual({
      form_style: "chat",
      chat_credits: 7,
      chat_switched_to_classic: false,
    });
    const table = await buildResponsesTable(admin, formId, "completed");
    expect(table.columns).toEqual(
      expect.arrayContaining(["form_style", "chat_credits", "chat_switched_to_classic"]),
    );
    expect(table.rows.find((r) => r.form_style === "chat")?.chat_credits).toBe(7);

    // The transcript links each value to its message.
    const transcript = await loadTranscript(admin, responseId);
    expect(transcript?.sources.q_name).toBe(2);
    expect(transcript?.sources.q_exam).toBe(4);
    const second = transcript?.messages.find((m) => m.seq === 2);
    expect(second?.body).toContain("priya@mail.com");
  });

  it("takes one turn at a time", async () => {
    const { s } = await newChat();
    let release!: () => void;
    const slow: ModelCall = () =>
      new Promise((resolve) => {
        release = () =>
          resolve({
            ok: true,
            output: {
              ack: "",
              question: "",
              asks: "",
              values: [],
              status: "needs_followup",
            },
          });
      });
    const first = sendChatMessage(admin, { ...s, text: "hmm", model: slow });
    await new Promise((r) => setTimeout(r, 300));
    const second = await sendChatMessage(admin, { ...s, text: "again", model: slow });
    expect(second.ok === false && second.code).toBe("busy");
    release();
    expect((await first).ok).toBe(true);
  });

  it("switching to the classic form keeps every answer, and the chat can resume", async () => {
    const { responseId, s } = await newChat();
    await sendChatMessage(admin, {
      ...s,
      text: "Priya Shah",
      model: script([{ values: [v("q_name", "Priya Shah")] }]),
    });
    const switched = await switchChatToClassic(admin, s);
    expect(switched.ok && switched.view.status).toBe("classic");
    expect(switched.ok && switched.view.answers.q_name).toBe("Priya Shah");
    expect(switched.ok && switched.view.current).toBe("q_email");
    expect(await session(s.sessionId)).toMatchObject({
      switched_to_classic: true,
      classic_reason: "asked",
    });
    expect((await answersOf(responseId)).q_name).toBe("Priya Shah");
    // A message to a chat that moved to the classic form is refused.
    const refused = await sendChatMessage(admin, { ...s, text: "hi", model: script([]) });
    expect(refused.ok === false && refused.code).toBe("classic");
    // Back from the classic form with what they answered there.
    const back = await resumeChat(admin, {
      ...s,
      answers: { q_name: "Priya Shah", q_email: "priya@mail.com" },
    });
    expect(back.ok && back.view.status).toBe("open");
    expect(back.ok && back.view.current).toBe("q_exam");
    // The column stays: it began as a chat and went classic once.
    expect((await chatColumnsFor(admin, [responseId])).get(responseId)).toMatchObject({
      chat_switched_to_classic: true,
    });
  });

  it("a failed model call charges nothing; two in a row open the classic form", async () => {
    const { s } = await newChat();
    const failing = script(["fail", "fail"]);
    const first = await sendChatMessage(admin, { ...s, text: "Priya", model: failing });
    expect(first.ok && first.view.status).toBe("open");
    const second = await sendChatMessage(admin, { ...s, text: "Priya!", model: failing });
    expect(second.ok && second.view.status).toBe("classic");
    expect(await session(s.sessionId)).toMatchObject({
      credits_used: 0,
      replies: 0,
      classic_reason: "model",
    });
  });

  it("stops at the per-chat credit limit", async () => {
    await setChatAgent({ creditsPerChat: 5 });
    const { s } = await newChat();
    await admin.from("chat_sessions").update({ credits_used: 5 }).eq("id", s.sessionId);
    const r = await sendChatMessage(admin, { ...s, text: "Priya", model: script([{}]) });
    expect(r.ok && r.view.status).toBe("classic");
    expect(r.ok && r.view.classicReason).toBe("credits");
    await setChatAgent();
  });

  it("with 3 credits left in the workspace, a new visitor gets the classic form", async () => {
    const month = new Date().toISOString().slice(0, 7) + "-01";
    await admin.from("usage_counters").upsert({
      workspace_id: workspaceId,
      metric: "ai_credits",
      period_start: month,
      value: 997,
    });
    const available = await chatAvailability(admin, {
      formId,
      workspaceId,
      chatAgent: DEFAULT_CHAT_AGENT,
      schema: chatForm,
    });
    expect(available).toEqual({ ok: false, reason: "workspace_credits" });
    const { responseId } = await startResponse(admin, formId);
    const refused = await startChat(admin, { responseId });
    expect(refused.ok === false && refused.code).toBe("unavailable");
    await admin.from("usage_counters").delete().eq("workspace_id", workspaceId);
  });

  it("the form's monthly credits and a plain form can't start a chat", async () => {
    expect(
      (
        await chatAvailability(admin, {
          formId,
          workspaceId,
          chatAgent: null,
          schema: chatForm,
        })
      ).ok,
    ).toBe(false);
    const capped = await chatAvailability(admin, {
      formId,
      workspaceId,
      chatAgent: { ...DEFAULT_CHAT_AGENT, monthlyCap: 1 },
      schema: chatForm,
    });
    // Earlier chats this month used more than 1 credit.
    expect(capped).toEqual({ ok: false, reason: "form_cap" });
  });

  it("Don't keep transcripts saves only the values", async () => {
    await setChatAgent({ keepTranscripts: false });
    const { responseId, s } = await newChat();
    const r = await sendChatMessage(admin, {
      ...s,
      text: "Priya Shah",
      model: script([{ values: [v("q_name", "Priya Shah")] }]),
    });
    expect(r.ok).toBe(true);
    const done = await completeResponse(
      admin,
      responseId,
      99,
      "q_ok",
      {
        q_name: "Priya Shah",
        q_email: "priya@mail.com",
        q_exam: "o_neet",
        q_batch: "o_weekend",
        q_city: "Pune",
        q_class: "12",
        q_school: "Fergusson",
        q_phone: "+919876543210",
        q_marks: 88,
        q_ok: true,
      },
      crypto.randomUUID(),
    );
    expect(done.ok).toBe(true);
    const { count } = await admin
      .from("chat_messages")
      .select("seq", { count: "exact", head: true })
      .eq("session_id", s.sessionId);
    expect(count).toBe(0);
    expect((await chatColumnsFor(admin, [responseId])).get(responseId)?.form_style).toBe(
      "chat",
    );
    await setChatAgent();
  });

  it("the settings' test chat uses the draft and saves no response", async () => {
    const test = await startTestChat(admin, {
      formId,
      workspaceId,
      userId: ownerId,
      settings: { ...DEFAULT_CHAT_AGENT, agentName: "Ravi" },
    });
    if (!test.ok) throw new Error(test.code);
    expect(test.view.messages[0].body).toContain("I'm Ravi");
    const r = await sendChatMessage(admin, {
      sessionId: test.sessionId,
      token: test.token,
      text: "Priya Shah",
      model: script([{ values: [v("q_name", "Priya Shah")] }]),
    });
    expect(r.ok && r.view.current).toBe("q_email");
    const { data } = await admin
      .from("chat_sessions")
      .select("is_test, response_id, credits_used")
      .eq("id", test.sessionId)
      .single();
    expect(data).toEqual({ is_test: true, response_id: null, credits_used: 1 });
    // Test chats don't count towards the form's monthly credits.
    const { data: used } = await admin.rpc("chat_form_credits_this_month", {
      p_form_id: formId,
    });
    const { data: live } = await admin
      .from("chat_sessions")
      .select("credits_used")
      .eq("form_id", formId)
      .eq("is_test", false);
    expect(Number(used)).toBe((live ?? []).reduce((n, row) => n + row.credits_used, 0));
  });

  it("is closed to members' own clients except for reading", async () => {
    const { data } = await admin.rpc("chat_form_encrypted", { p_form_id: formId });
    expect(data).toBe(false);
    const anon = createClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false } },
    );
    const { data: rows } = await anon
      .from("chat_sessions")
      .select("id")
      .eq("form_id", formId);
    expect(rows ?? []).toEqual([]);
    const { error } = await anon.rpc("chat_claim_turn", {
      p_session_id: crypto.randomUUID(),
      p_token_hash: "0".repeat(64),
    });
    expect(error).not.toBeNull();
  });
});
