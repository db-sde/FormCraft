import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import {
  completeResponse,
  saveResponseAnswers,
  startResponse,
} from "@/domains/responses";
import { parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  claimAttempt,
  dueAttempts,
  enterQuestion,
  hashExtraTimeToken,
  newExtraTimeToken,
  QuizMovedError,
  QuizTimeOverError,
  startAttempt,
  extraLinkState,
} from "@/domains/quiz/attempts";
import { timerOf } from "@/domains/quiz/timer";
import {
  createExtraTimeLink,
  EXTRA_LINKS_FULL,
  revokeExtraTimeLink,
} from "@/domains/quiz/links";
import { checkRepeatAtStart } from "@/domains/responses/queries";
import {
  buildResponsesTable,
  getResponseDetail,
  listResponses,
} from "@/domains/responses/dashboard";

/** Quiz timer (P3 spec 49): the database's clock, on the real save and
 * submit paths. Time passing is simulated by moving an attempt's times
 * into the past. */
const admin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
const TAB = "tab-aaaaaaaa";
const OTHER_TAB = "tab-bbbbbbbb";

const choice = (id: string, label: string, right: string) => ({
  id,
  type: "single_select",
  order: Number(id.slice(1)),
  label,
  required: true,
  settings: {
    options: [
      { id: `${id}a`, label: "A", correct: right === "a" },
      { id: `${id}b`, label: "B", correct: right === "b" },
    ],
  },
});

function quiz(timer: Record<string, unknown>): FormSchemaV1 {
  return parseFormSchema({
    schemaVersion: 1,
    meta: { title: "Cell biology", quizTimer: timer },
    theme: {},
    endings: [{ id: "end", title: "Done", isDefault: true }],
    questions: [
      { id: "w", type: "welcome_screen", order: 0, label: "Quiz", settings: {} },
      choice("q1", "Powerhouse of the cell?", "a"),
      choice("q2", "Where is DNA kept?", "b"),
      choice("q3", "What makes proteins?", "a"),
    ],
    logic: [],
  });
}

let userId: string;
let workspaceId: string;
let formId: string;
let schema: FormSchemaV1;

async function publish(next: FormSchemaV1) {
  schema = next;
  const { error } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: next as unknown as Json,
  });
  if (error) throw error;
}

async function begin(options: { extra?: boolean; link?: string; tab?: string } = {}) {
  const { responseId } = await startResponse(admin, formId);
  const state = await startAttempt(admin, {
    responseId,
    schema,
    timer: timerOf(schema)!,
    workspaceId,
    tab: options.tab ?? TAB,
    askedExtra: options.extra,
    linkToken: options.link,
  });
  return { responseId, state };
}

/** Moves an attempt's clock back, as if `seconds` had passed. */
async function passTime(responseId: string, seconds: number) {
  const { data } = await admin
    .from("quiz_attempts")
    .select("started_at, deadline_at, question_started")
    .eq("response_id", responseId)
    .single();
  const back = (iso: string) => new Date(Date.parse(iso) - seconds * 1000).toISOString();
  const started = Object.fromEntries(
    Object.entries((data!.question_started ?? {}) as Record<string, string>).map(
      ([id, at]) => [id, back(at)],
    ),
  );
  const { error } = await admin
    .from("quiz_attempts")
    .update({
      started_at: back(data!.started_at),
      deadline_at: data!.deadline_at ? back(data!.deadline_at) : null,
      question_started: started as unknown as Json,
    })
    .eq("response_id", responseId);
  if (error) throw error;
}

async function attempt(responseId: string) {
  const { data } = await admin
    .from("quiz_attempts")
    .select("*")
    .eq("response_id", responseId)
    .single();
  return data!;
}

async function responseRow(responseId: string) {
  const { data } = await admin
    .from("responses")
    .select("status, time_taken_ms, timed_out")
    .eq("id", responseId)
    .single();
  return data!;
}

const submit = (
  responseId: string,
  answers: Record<string, unknown>,
  options: Parameters<typeof completeResponse>[6] = {},
) =>
  completeResponse(admin, responseId, 100, "q3", answers, crypto.randomUUID(), options);

beforeAll(async () => {
  const { data: user } = await admin.auth.admin.createUser({
    email: `quiz-timer-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  userId = user!.user!.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({ name: "Quiz", slug: `quiz-${runId}`, owner_id: userId, plan_id: "pro" })
    .select("id")
    .single();
  workspaceId = ws!.id;
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Quiz",
      slug: `quiz-${runId}`,
      created_by: userId,
    })
    .select("id")
    .single();
  formId = form!.id;
  const first = quiz({ mode: "quiz", quizMinutes: 20 });
  await admin.from("form_versions").insert({
    form_id: formId,
    status: "draft",
    version_number: 1,
    schema: first as unknown as Json,
  });
  await publish(first);
});

beforeEach(async () => {
  await admin.from("workspaces").update({ plan_id: "pro" }).eq("id", workspaceId);
  await admin.from("forms").update({ closes_at: null }).eq("id", formId);
});

afterAll(async () => {
  if (workspaceId) await admin.from("workspaces").delete().eq("id", workspaceId);
  if (userId) await admin.auth.admin.deleteUser(userId);
});

describe("starting", () => {
  it("keeps the same deadline on a refresh, by the server's clock", async () => {
    await publish(quiz({ mode: "quiz", quizMinutes: 20 }));
    const { responseId, state } = await begin();
    expect(state.outcome).toBe("started");
    expect(state.deadline! - state.started_at!).toBe(20 * 60_000);
    expect(Math.abs(state.server_now! - Date.now())).toBeLessThan(5_000);
    await passTime(responseId, 7.5 * 60);
    const again = await startAttempt(admin, {
      responseId,
      schema,
      timer: timerOf(schema)!,
      workspaceId,
      tab: TAB,
    });
    expect(again.outcome).toBe("running");
    expect(again.elsewhere).toBe(false);
    // About 12:30 left.
    const left = again.deadline! - again.server_now!;
    expect(left).toBeGreaterThan(12.4 * 60_000);
    expect(left).toBeLessThanOrEqual(12.5 * 60_000);
  });

  it("gives extra time only when the form offers it, and says so", async () => {
    await publish(
      quiz({ mode: "quiz", quizMinutes: 20, extra: { ask: true, factor: 1.5 } }),
    );
    const asked = await begin({ extra: true });
    expect(asked.state.deadline! - asked.state.started_at!).toBe(30 * 60_000);
    expect(asked.state).toMatchObject({ factor: 1.5, extra: "checkbox" });

    await publish(quiz({ mode: "quiz", quizMinutes: 20 }));
    const notOffered = await begin({ extra: true });
    expect(notOffered.state.deadline! - notOffered.state.started_at!).toBe(20 * 60_000);
    expect(notOffered.state.extra).toBeNull();
  });

  it("an extra-time link gives its factor once (Pro)", async () => {
    await publish(
      quiz({ mode: "quiz", quizMinutes: 20, extra: { links: true, factor: 1.5 } }),
    );
    const token = newExtraTimeToken();
    const { data: link } = await admin
      .from("quiz_extra_time_links")
      .insert({
        workspace_id: workspaceId,
        form_id: formId,
        label: "Farah Qureshi",
        factor: 2,
        token_hash: hashExtraTimeToken(token),
      })
      .select("id")
      .single();
    const farah = await begin({ link: token });
    expect(farah.state).toMatchObject({ outcome: "started", factor: 2, extra: "link" });
    expect(farah.state.deadline! - farah.state.started_at!).toBe(40 * 60_000);
    const { data: used } = await admin
      .from("quiz_extra_time_links")
      .select("used_at, response_id")
      .eq("id", link!.id)
      .single();
    expect(used).toMatchObject({ response_id: farah.responseId });
    expect(used!.used_at).not.toBeNull();

    const again = await begin({ link: token });
    expect(again.state.outcome).toBe("link_used");
    // HF-116: the start screen knows before Start; a code that never
    // existed isn't "already used".
    expect(await extraLinkState(admin, { formId, workspaceId, token })).toEqual({
      state: "used",
    });
    const madeUp = newExtraTimeToken();
    expect(await extraLinkState(admin, { formId, workspaceId, token: madeUp })).toEqual({
      state: "invalid",
    });
    expect((await begin({ link: madeUp })).state.outcome).toBe("link_invalid");

    // Below Pro the link doesn't work.
    await admin.from("workspaces").update({ plan_id: "starter" }).eq("id", workspaceId);
    const fresh = newExtraTimeToken();
    await admin.from("quiz_extra_time_links").insert({
      workspace_id: workspaceId,
      form_id: formId,
      label: "Ravi",
      factor: 2,
      token_hash: hashExtraTimeToken(fresh),
    });
    expect((await begin({ link: fresh })).state.outcome).toBe("link_used");
  });

  it("isn't timed below Starter: answers save as on any form", async () => {
    await publish(quiz({ mode: "quiz", quizMinutes: 1 }));
    await admin.from("workspaces").update({ plan_id: "free" }).eq("id", workspaceId);
    const { responseId } = await startResponse(admin, formId);
    await saveResponseAnswers(admin, responseId, 1, "q1", { q1: "q1a" });
    expect(
      (
        await admin
          .from("quiz_attempts")
          .select("response_id")
          .eq("response_id", responseId)
      ).data,
    ).toEqual([]);
  });
});

describe("answers and the clock", () => {
  it("refuses answers after the quiz's time and grace, not within the grace", async () => {
    await publish(quiz({ mode: "quiz", quizMinutes: 20, graceSeconds: 10 }));
    const { responseId } = await begin();
    await saveResponseAnswers(admin, responseId, 1, "q1", { q1: "q1a" }, { tab: TAB });
    await passTime(responseId, 20 * 60 + 5);
    // 5 seconds after zero: still counts.
    await saveResponseAnswers(
      admin,
      responseId,
      2,
      "q2",
      { q1: "q1a", q2: "q2b" },
      { tab: TAB },
    );
    await passTime(responseId, 35);
    // 40 seconds after zero.
    await expect(
      saveResponseAnswers(
        admin,
        responseId,
        3,
        "q3",
        { q1: "q1a", q2: "q2b", q3: "q3a" },
        { tab: TAB },
      ),
    ).rejects.toMatchObject(new QuizTimeOverError("quiz"));
  });

  it("refuses a changed answer once its question's time is over; unchanged ones pass", async () => {
    await publish(quiz({ mode: "question", questionSeconds: 30, graceSeconds: 10 }));
    const { responseId } = await begin();
    const entered = await enterQuestion(admin, responseId, "q1", TAB);
    expect(entered.question!.id).toBe("q1");
    expect(entered.question!.deadline - entered.server_now!).toBeGreaterThan(29_000);
    await saveResponseAnswers(admin, responseId, 1, "q1", { q1: "q1a" }, { tab: TAB });
    await passTime(responseId, 45);
    const next = await enterQuestion(admin, responseId, "q2", TAB, "q1");
    expect(next.timed_out).toEqual(["q1"]);
    // The same answer again (the whole map is sent each time) is fine.
    await saveResponseAnswers(
      admin,
      responseId,
      2,
      "q2",
      { q1: "q1a", q2: "q2b" },
      { tab: TAB },
    );
    const changed = saveResponseAnswers(
      admin,
      responseId,
      3,
      "q2",
      { q1: "q1b", q2: "q2b" },
      { tab: TAB },
    );
    await expect(changed).rejects.toBeInstanceOf(QuizTimeOverError);
    await expect(changed).rejects.toMatchObject({ scope: "question", questionId: "q1" });
  });

  it("a refresh returns the same question with the time it has left", async () => {
    await publish(quiz({ mode: "question", questionSeconds: 60 }));
    const { responseId } = await begin();
    await enterQuestion(admin, responseId, "q1", TAB);
    await passTime(responseId, 20);
    const again = await enterQuestion(admin, responseId, "q1", TAB);
    const left = again.question!.deadline - again.server_now!;
    expect(left).toBeGreaterThan(38_000);
    expect(left).toBeLessThanOrEqual(40_000);
  });

  it("only one window holds the attempt: Continue here moves it", async () => {
    await publish(quiz({ mode: "quiz", quizMinutes: 20 }));
    const { responseId } = await begin();
    const second = await startAttempt(admin, {
      responseId,
      schema,
      timer: timerOf(schema)!,
      workspaceId,
      tab: OTHER_TAB,
    });
    expect(second.elsewhere).toBe(true);
    expect((await enterQuestion(admin, responseId, "q1", OTHER_TAB)).outcome).toBe(
      "elsewhere",
    );
    const claimed = await claimAttempt(admin, responseId, OTHER_TAB);
    expect(claimed.elsewhere).toBe(false);
    await saveResponseAnswers(
      admin,
      responseId,
      1,
      "q1",
      { q1: "q1a" },
      { tab: OTHER_TAB },
    );
    await expect(
      saveResponseAnswers(admin, responseId, 2, "q1", { q1: "q1b" }, { tab: TAB }),
    ).rejects.toBeInstanceOf(QuizMovedError);
  });

  it("saves even on a form that keeps no unfinished answers", async () => {
    await publish(quiz({ mode: "quiz", quizMinutes: 20 }));
    await admin.from("forms").update({ save_partial_responses: false }).eq("id", formId);
    try {
      const { responseId } = await begin();
      await saveResponseAnswers(admin, responseId, 1, "q1", { q1: "q1a" }, { tab: TAB });
      const { data } = await admin
        .from("answers")
        .select("question_id")
        .eq("response_id", responseId);
      expect(data).toEqual([{ question_id: "q1" }]);
    } finally {
      await admin.from("forms").update({ save_partial_responses: true }).eq("id", formId);
    }
  });

  it("a running quiz still finishes after the form closes", async () => {
    await publish(quiz({ mode: "quiz", quizMinutes: 20 }));
    const { responseId } = await begin();
    await new Promise((resolve) => setTimeout(resolve, 50));
    await admin
      .from("forms")
      .update({ closes_at: new Date(Date.now() - 10).toISOString() })
      .eq("id", formId);
    await saveResponseAnswers(admin, responseId, 1, "q1", { q1: "q1a" }, { tab: TAB });
    const result = await submit(responseId, { q1: "q1a", q2: "q2b", q3: "q3a" });
    expect(result).toMatchObject({ ok: true });
  });
});

describe("submitting", () => {
  it("a submit in time needs every required answer and records the time taken", async () => {
    await publish(quiz({ mode: "quiz", quizMinutes: 20 }));
    const { responseId } = await begin();
    await passTime(responseId, 90);
    expect(await submit(responseId, { q1: "q1a" })).toMatchObject({
      ok: false,
      code: "missing_required",
    });
    expect(await submit(responseId, { q1: "q1a", q2: "q2b", q3: "q3a" })).toMatchObject({
      ok: true,
    });
    const row = await responseRow(responseId);
    expect(row.timed_out).toBe(false);
    expect(row.time_taken_ms).toBeGreaterThanOrEqual(90_000);
    expect(row.time_taken_ms).toBeLessThan(100_000);
    expect(await attempt(responseId)).toMatchObject({
      status: "submitted",
      finalized_by: "respondent",
    });
  });

  it("at zero the browser submits what they have; the server's answers count after the grace", async () => {
    await publish(quiz({ mode: "quiz", quizMinutes: 20, graceSeconds: 10 }));
    const { responseId } = await begin();
    await saveResponseAnswers(admin, responseId, 1, "q1", { q1: "q1a" }, { tab: TAB });
    await passTime(responseId, 20 * 60 + 30);
    // Sent late, with an answer the server never had: not counted.
    const result = await submit(responseId, { q1: "q1a", q2: "q2b" }, { auto: true });
    expect(result).toMatchObject({ ok: true });
    const { data: answers } = await admin
      .from("answers")
      .select("question_id")
      .eq("response_id", responseId);
    expect(answers).toEqual([{ question_id: "q1" }]);
    const row = await responseRow(responseId);
    expect(row).toMatchObject({
      status: "completed",
      timed_out: true,
      time_taken_ms: 20 * 60_000,
    });
    expect(await attempt(responseId)).toMatchObject({ finalized_by: "auto_browser" });
  });

  it("a browser that says time is up early is a normal submit", async () => {
    await publish(quiz({ mode: "quiz", quizMinutes: 20 }));
    const { responseId } = await begin();
    expect(await submit(responseId, { q1: "q1a" }, { auto: true })).toMatchObject({
      ok: false,
      code: "missing_required",
    });
  });

  it("a question that ran out may be left blank; Submit the quiz now submits at its zero", async () => {
    await publish(
      quiz({
        mode: "question",
        questionSeconds: 30,
        onQuestionEnd: "submit",
        graceSeconds: 0,
      }),
    );
    const { responseId } = await begin();
    await enterQuestion(admin, responseId, "q1", TAB);
    await saveResponseAnswers(admin, responseId, 1, "q1", { q1: "q1a" }, { tab: TAB });
    await enterQuestion(admin, responseId, "q2", TAB);
    await passTime(responseId, 31);
    const result = await submit(responseId, { q1: "q1a" }, { auto: true });
    expect(result).toMatchObject({ ok: true });
    expect(await responseRow(responseId)).toMatchObject({ timed_out: true });
    expect((await attempt(responseId)).timed_out_questions).toEqual(["q2"]);
  });

  it("an API caller that never pressed Start quiz is timed from its first answer", async () => {
    await publish(quiz({ mode: "quiz", quizMinutes: 20 }));
    const { responseId } = await startResponse(admin, formId);
    await saveResponseAnswers(admin, responseId, 1, "q1", { q1: "q1a" });
    expect(await attempt(responseId)).toMatchObject({ status: "running", tab_id: null });
    expect(await submit(responseId, { q1: "q1a", q2: "q2b", q3: "q3a" })).toMatchObject({
      ok: true,
    });
  });
});

describe("the once-a-minute job", () => {
  it("submits an attempt whose browser went away, once", async () => {
    await publish(quiz({ mode: "quiz", quizMinutes: 20, graceSeconds: 10 }));
    const { responseId } = await begin();
    await saveResponseAnswers(admin, responseId, 1, "q1", { q1: "q1a" }, { tab: TAB });
    await passTime(responseId, 17 * 60);
    expect(await dueAttempts(admin)).not.toContain(responseId);
    // 3 minutes later, plus the grace.
    await passTime(responseId, 3 * 60 + 11);
    const due = await dueAttempts(admin);
    expect(due).toContain(responseId);
    // Taken: another run doesn't get it.
    expect(await dueAttempts(admin)).not.toContain(responseId);
    const result = await submit(responseId, {}, { finalizedBy: "auto_server" });
    expect(result).toMatchObject({ ok: true });
    expect(await responseRow(responseId)).toMatchObject({
      status: "completed",
      timed_out: true,
    });
    expect(await attempt(responseId)).toMatchObject({
      status: "submitted",
      finalized_by: "auto_server",
    });
  });
});

describe("around the attempt", () => {
  it("duplicate blocking stops a second Start quiz from the same browser", async () => {
    await publish(quiz({ mode: "quiz", quizMinutes: 20 }));
    await admin
      .from("forms")
      .update({
        duplicate_blocking: { method: "browser", window: "all" } as unknown as Json,
      })
      .eq("id", formId);
    try {
      // Two tabs opened before either was sent.
      const visitorId = crypto.randomUUID();
      const first = await startResponse(admin, formId, { visitorId });
      const second = await startResponse(admin, formId, { visitorId });
      expect((await checkRepeatAtStart(admin, first.responseId, null)).duplicate).toBe(
        false,
      );
      await startAttempt(admin, {
        responseId: first.responseId,
        schema,
        timer: timerOf(schema)!,
        workspaceId,
        tab: TAB,
      });
      expect(
        await submit(first.responseId, { q1: "q1a", q2: "q2b", q3: "q3a" }),
      ).toMatchObject({ ok: true });

      // The other tab's Start quiz: refused before its clock starts.
      const repeat = await checkRepeatAtStart(admin, second.responseId, null);
      expect(repeat.duplicate).toBe(true);
      const { data } = await admin
        .from("responses")
        .select("id")
        .eq("id", second.responseId);
      expect(data).toEqual([]);
    } finally {
      await admin.from("forms").update({ duplicate_blocking: null }).eq("id", formId);
    }
  });

  it("a revoked link gives no extra time; a form keeps at most 200", async () => {
    await publish(quiz({ mode: "quiz", extra: { links: true } }));
    const made = await createExtraTimeLink(admin, {
      workspaceId,
      formId,
      label: "Ravi Menon",
      factor: 2,
      createdBy: userId,
    });
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(await revokeExtraTimeLink(admin, workspaceId, formId, made.id)).toBe(true);
    expect((await begin({ link: made.token })).state.outcome).toBe("link_used");

    const { count } = await admin
      .from("quiz_extra_time_links")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId);
    const rows = Array.from({ length: 200 - (count ?? 0) }, (_, i) => ({
      workspace_id: workspaceId,
      form_id: formId,
      label: `Student ${i}`,
      factor: 1.5,
      token_hash: hashExtraTimeToken(newExtraTimeToken()),
    }));
    const { error } = await admin.from("quiz_extra_time_links").insert(rows);
    expect(error).toBeNull();
    expect(
      await createExtraTimeLink(admin, {
        workspaceId,
        formId,
        label: "One too many",
        factor: 2,
        createdBy: userId,
      }),
    ).toEqual({ ok: false, message: EXTRA_LINKS_FULL });
    await admin.from("quiz_extra_time_links").delete().eq("form_id", formId);
  });

  it("a question left in time for a statement didn't run out", async () => {
    await publish(quiz({ mode: "question", questionSeconds: 30, graceSeconds: 0 }));
    const { responseId } = await begin();
    await enterQuestion(admin, responseId, "q1", TAB);
    await saveResponseAnswers(admin, responseId, 1, "q1", { q1: "q1a" }, { tab: TAB });
    await passTime(responseId, 10);
    // An untimed step: its showing is kept too.
    await enterQuestion(admin, responseId, "s", TAB);
    await passTime(responseId, 40);
    await enterQuestion(admin, responseId, "q2", TAB);
    const { question_started } = await attempt(responseId);
    expect(Object.keys(question_started as object).sort()).toEqual(["q1", "q2", "s"]);
    expect(await submit(responseId, { q1: "q1a", q2: "q2b", q3: "q3a" })).toMatchObject({
      ok: true,
    });
    expect((await attempt(responseId)).timed_out_questions).toEqual([]);
  });

  it("shows the time taken, Timed out and extra time in the table, CSV and detail", async () => {
    await publish(
      quiz({
        mode: "quiz",
        quizMinutes: 20,
        graceSeconds: 10,
        extra: { ask: true, factor: 1.5 },
      }),
    );
    const { responseId } = await begin({ extra: true });
    await saveResponseAnswers(admin, responseId, 1, "q1", { q1: "q1a" }, { tab: TAB });
    await passTime(responseId, 30 * 60 + 30);
    expect(await submit(responseId, { q1: "q1a" }, { auto: true })).toMatchObject({
      ok: true,
    });

    const list = await listResponses(admin, formId, { view: "completed" });
    expect(list.items.find((i) => i.id === responseId)?.quiz).toMatchObject({
      timeTakenMs: 30 * 60_000,
      timedOut: true,
      extraTime: "Extra time: 1.5x (asked by respondent)",
    });
    const table = await buildResponsesTable(admin, formId, "completed");
    expect(table.columns).toEqual(
      expect.arrayContaining([
        "time_taken_seconds",
        "timed_out",
        "timed_out_questions",
        "extra_time",
      ]),
    );
    const row = table.rows.find((r) => r.time_taken_seconds === 1800);
    expect(row).toMatchObject({
      timed_out: "yes",
      extra_time: "1.5x (asked by respondent)",
    });
    const detail = await getResponseDetail(admin, responseId);
    expect(detail?.quiz?.timedOut).toBe(true);
  });
});
