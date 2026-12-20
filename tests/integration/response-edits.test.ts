import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createServer } from "node:http";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { completeResponse, startResponse } from "@/domains/responses";
import {
  holdOptionPlaces,
  settleOptionPlaces,
  syncOptionLimits,
} from "@/domains/limits/server";
import {
  hashEditToken,
  issueEditLink,
  resolveEditLink,
  stopEdits,
  updateFromEditLink,
} from "@/domains/responses/edits";
import {
  dispatchDueSheetsSyncs,
  enqueueSheetsSync,
  enqueueSheetsUpdate,
  saveConnection,
  setSpreadsheetId,
} from "@/domains/sheets/queries";

vi.mock("server-only", () => ({}));

/**
 * Respondents edit after submitting (P2 spec 6) against the real
 * database (migration 127): the version kept, two windows (409), locked
 * answers (422), the edits allowed, expiry, "Stop edits", the plan and
 * quiz gates, and limited places swapped all or nothing.
 */
const admin: SupabaseClient<Database> = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
let ownerId: string;
let workspaceId: string;

const base = (questions: unknown[], extra: Record<string, unknown> = {}) =>
  ({
    schemaVersion: 1,
    meta: { title: "Event sign-up" },
    theme: {
      primaryColor: "#0f172a",
      backgroundColor: "#ffffff",
      fontFamily: "inter",
      buttonStyle: "rounded",
    },
    endings: [{ id: "end", title: "Thanks", isDefault: true }],
    logic: [],
    questions,
    ...extra,
  }) as unknown as FormSchemaV1;

const signup = base([
  {
    id: "q_name",
    type: "short_text",
    order: 0,
    label: "Name",
    required: true,
    settings: {},
  },
  {
    id: "q_email",
    type: "email",
    order: 1,
    label: "Email",
    required: true,
    settings: {},
  },
  {
    id: "q_diet",
    type: "single_select",
    order: 2,
    label: "Diet",
    required: false,
    settings: {
      options: [
        { id: "veg", label: "Vegetarian" },
        { id: "any", label: "Anything" },
      ],
    },
  },
]);

const sessions = base([
  {
    id: "q_name",
    type: "short_text",
    order: 0,
    label: "Name",
    required: true,
    settings: {},
  },
  {
    id: "q_slot",
    type: "single_select",
    order: 1,
    label: "Session",
    required: true,
    settings: {
      options: [
        { id: "am", label: "Morning" },
        { id: "pm", label: "Evening" },
        { id: "late", label: "Late" },
      ],
      limits: { enabled: true, max: { am: 1, pm: 1, late: 1 } },
    },
  },
]);

const ON = {
  enabled: true,
  viaEnding: true,
  viaEmail: false,
  window: "7d",
  locked: [] as string[],
  notify: false,
  integrations: false,
};

async function newForm(s: FormSchemaV1, settings: Record<string, unknown> | null = ON) {
  const { data: form, error } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Event sign-up",
      slug: `edit-${runId}-${crypto.randomUUID().slice(0, 6)}`,
      created_by: ownerId,
      response_edits: settings as Json,
    })
    .select("id")
    .single();
  if (error) throw error;
  await admin.from("form_versions").insert({
    form_id: form.id,
    status: "draft",
    version_number: 1,
    schema: s as unknown as Json,
  });
  const { error: pubError } = await admin.rpc("publish_form_version", {
    target_form_id: form.id,
    compiled_schema: s as unknown as Json,
  });
  if (pubError) throw pubError;
  await syncOptionLimits(admin, form.id, s);
  return form.id;
}

async function submit(formId: string, answers: Record<string, unknown>) {
  const { responseId } = await startResponse(admin, formId);
  const held = await holdOptionPlaces(admin, responseId, answers, {
    takesPayment: false,
  });
  expect(held.ok).toBe(true);
  const done = await completeResponse(
    admin,
    responseId,
    0,
    Object.keys(answers).at(-1)!,
    answers as never,
    crypto.randomUUID(),
  );
  expect(done.ok).toBe(true);
  await settleOptionPlaces(admin, responseId, "completed");
  return responseId;
}

async function storedAnswers(responseId: string) {
  const { data } = await admin
    .from("answers")
    .select("question_id, value")
    .eq("response_id", responseId);
  return Object.fromEntries((data ?? []).map((a) => [a.question_id, a.value]));
}

beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({
    email: `edit-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = data.user.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({
      name: "Edits",
      slug: `edit-${runId}`,
      owner_id: ownerId,
      plan_id: "starter",
    })
    .select("id")
    .single();
  workspaceId = ws!.id;
  await admin.from("workspace_members").insert({
    workspace_id: workspaceId,
    user_id: ownerId,
    role: "owner",
    permissions: {},
  });
}, 60_000);

afterAll(async () => {
  await admin.from("workspaces").delete().eq("id", workspaceId);
  await admin.auth.admin.deleteUser(ownerId);
});

describe("respondent edits", () => {
  it("changes the answers and keeps the version they replaced", async () => {
    const formId = await newForm(signup);
    const id = await submit(formId, {
      q_name: "Asha",
      q_email: "a@example.com",
      q_diet: "veg",
    });
    const link = await issueEditLink(admin, id);
    expect(link?.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // Only the hash is stored.
    const { data: row } = await admin
      .from("responses")
      .select("edit_token_hash, version, edit_expires_at")
      .eq("id", id)
      .single();
    expect(row!.edit_token_hash).toBe(hashEditToken(link!.token));
    expect(row!.edit_token_hash).not.toContain(link!.token);
    expect(new Date(row!.edit_expires_at!).getTime()).toBeGreaterThan(
      Date.now() + 6.9 * 86_400_000,
    );

    const opened = await resolveEditLink(admin, link!.token);
    expect(opened.ok && opened.response.answers.q_diet).toBe("veg");

    const out = await updateFromEditLink(admin, link!.token, {
      version: 1,
      answers: { q_name: "Asha", q_email: "a@example.com", q_diet: "any" },
    });
    expect(out.ok && out.version).toBe(2);
    expect(out.ok && out.changed).toEqual(["q_diet"]);
    expect((await storedAnswers(id)).q_diet).toBe("any");

    const { data: versions } = await admin
      .from("response_versions")
      .select("version, answers, changed_by")
      .eq("response_id", id);
    expect(versions).toHaveLength(1);
    expect(versions![0].version).toBe(1);
    expect((versions![0].answers as Record<string, unknown>).q_diet).toBe("veg");
    expect(versions![0].changed_by).toBe("respondent");
    const { data: after } = await admin
      .from("responses")
      .select("version, edit_count, last_edited_at, status")
      .eq("id", id)
      .single();
    expect(after).toMatchObject({ version: 2, edit_count: 1, status: "completed" });
    expect(after!.last_edited_at).not.toBeNull();
  });

  it("refuses an edit from a page that loaded an older version (409)", async () => {
    const formId = await newForm(signup);
    const id = await submit(formId, { q_name: "Ravi", q_email: "r@example.com" });
    const link = (await issueEditLink(admin, id))!;
    const first = await updateFromEditLink(admin, link.token, {
      version: 1,
      answers: { q_name: "Ravi K", q_email: "r@example.com" },
    });
    expect(first.ok).toBe(true);
    // The second window still has version 1.
    const second = await updateFromEditLink(admin, link.token, {
      version: 1,
      answers: { q_name: "Ravi S", q_email: "r@example.com" },
    });
    expect(second.ok).toBe(false);
    if (!second.ok) expect([second.status, second.code]).toEqual([409, "conflict"]);
    expect((await storedAnswers(id)).q_name).toBe("Ravi K");
  });

  it("two edits at once: one wins, the other gets 409", async () => {
    const formId = await newForm(signup);
    const id = await submit(formId, { q_name: "Meera", q_email: "m@example.com" });
    const link = (await issueEditLink(admin, id))!;
    const results = await Promise.all(
      ["One", "Two", "Three"].map((n) =>
        updateFromEditLink(admin, link.token, {
          version: 1,
          answers: { q_name: n, q_email: "m@example.com" },
        }),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.status === 409)).toHaveLength(2);
  });

  it("keeps locked answers: a change is refused with 422", async () => {
    const formId = await newForm(signup, { ...ON, locked: ["q_email"] });
    const id = await submit(formId, { q_name: "Iqbal", q_email: "i@example.com" });
    const link = (await issueEditLink(admin, id))!;
    const changed = await updateFromEditLink(admin, link.token, {
      version: 1,
      answers: { q_name: "Iqbal", q_email: "other@example.com" },
    });
    expect(changed.ok).toBe(false);
    if (!changed.ok) {
      expect([changed.status, changed.code]).toEqual([422, "locked_changed"]);
      expect(changed.errors?.[0].questionId).toBe("q_email");
    }
    // Left out: kept as it was.
    const ok = await updateFromEditLink(admin, link.token, {
      version: 1,
      answers: { q_name: "Iqbal H" },
    });
    expect(ok.ok).toBe(true);
    expect(await storedAnswers(id)).toMatchObject({
      q_name: "Iqbal H",
      q_email: "i@example.com",
    });
  });

  it("edits other answers on a form with a consent step (retest HF-85)", async () => {
    const withConsent = base([
      {
        id: "q_notice",
        type: "consent",
        order: 0,
        label: "Before you start",
        required: true,
        settings: {
          content: "We keep your answers for a year.",
          acknowledgeLabel: "I accept",
        },
      },
      {
        id: "q_name",
        type: "short_text",
        order: 1,
        label: "Name",
        required: true,
        settings: {},
      },
    ]);
    const formId = await newForm(withConsent);
    const id = await submit(formId, {
      q_notice: { acknowledged: true },
      q_name: "Meera",
    });
    const stored = (await storedAnswers(id)) as Record<string, unknown>;
    const link = (await issueEditLink(admin, id))!;
    // The page sends the consent back as the person chose it, without
    // what the server added when it was sent.
    const ok = await updateFromEditLink(admin, link.token, {
      version: 1,
      answers: { q_notice: { acknowledged: true }, q_name: "Meera Rao" },
    });
    expect(ok.ok).toBe(true);
    const after = (await storedAnswers(id)) as Record<string, unknown>;
    expect(after.q_name).toBe("Meera Rao");
    // The consent is the stored one, untouched.
    expect(after.q_notice).toEqual(stored.q_notice);
    // Unticking it is still refused.
    const refused = await updateFromEditLink(admin, link.token, {
      version: 2,
      answers: { q_notice: { acknowledged: false }, q_name: "Meera Rao" },
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.code).toBe("locked_changed");
  });

  it("checks answers like a new submission", async () => {
    const formId = await newForm(signup);
    const id = await submit(formId, { q_name: "Tara", q_email: "t@example.com" });
    const link = (await issueEditLink(admin, id))!;
    const out = await updateFromEditLink(admin, link.token, {
      version: 1,
      answers: { q_name: "", q_email: "not an email" },
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.status).toBe(422);
    expect((await storedAnswers(id)).q_name).toBe("Tara");
  });

  it("stops after the edits allowed", async () => {
    const formId = await newForm(signup, { ...ON, maxEdits: 1 });
    const id = await submit(formId, { q_name: "Lee", q_email: "l@example.com" });
    const link = (await issueEditLink(admin, id))!;
    expect(
      (
        await updateFromEditLink(admin, link.token, {
          version: 1,
          answers: { q_name: "Lee A", q_email: "l@example.com" },
        })
      ).ok,
    ).toBe(true);
    const again = await updateFromEditLink(admin, link.token, {
      version: 2,
      answers: { q_name: "Lee B", q_email: "l@example.com" },
    });
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.code).toBe("used_up");
    expect((await resolveEditLink(admin, link.token)).ok).toBe(false);
  });

  it("expires on day 8 of a 7-day window", async () => {
    const formId = await newForm(signup);
    const id = await submit(formId, { q_name: "Noor", q_email: "n@example.com" });
    const sent = new Date(Date.now() - 8 * 86_400_000);
    const link = (await issueEditLink(admin, id, { now: sent }))!;
    const day7 = new Date(sent.getTime() + 6.9 * 86_400_000);
    expect((await resolveEditLink(admin, link.token, day7)).ok).toBe(true);
    const now = await resolveEditLink(admin, link.token);
    expect(now).toMatchObject({ ok: false, reason: "expired", workspaceName: "Edits" });
    const out = await updateFromEditLink(admin, link.token, {
      version: 1,
      answers: { q_name: "Noor B", q_email: "n@example.com" },
    });
    expect(out.ok === false && out.status).toBe(410);
  });

  it("stops when the owner stops edits or turns the setting off", async () => {
    const formId = await newForm(signup);
    const a = await submit(formId, { q_name: "Sam", q_email: "s@example.com" });
    const b = await submit(formId, { q_name: "Kim", q_email: "k@example.com" });
    const la = (await issueEditLink(admin, a))!;
    const lb = (await issueEditLink(admin, b))!;
    await stopEdits(admin, a);
    expect((await resolveEditLink(admin, la.token)).ok).toBe(false);
    expect((await resolveEditLink(admin, lb.token)).ok).toBe(true);
    await admin
      .from("forms")
      .update({ response_edits: { ...ON, enabled: false } })
      .eq("id", formId);
    expect((await resolveEditLink(admin, lb.token)).ok).toBe(false);
  });

  it("an owner's new link replaces the old one", async () => {
    const formId = await newForm(signup);
    const id = await submit(formId, { q_name: "Ana", q_email: "ana@example.com" });
    const first = (await issueEditLink(admin, id))!;
    await stopEdits(admin, id);
    const second = (await issueEditLink(admin, id, { force: true }))!;
    expect((await resolveEditLink(admin, first.token)).ok).toBe(false);
    expect((await resolveEditLink(admin, second.token)).ok).toBe(true);
  });

  it("isn't offered on Free, on quiz forms or to a bad token", async () => {
    const quiz = await newForm(
      base([
        {
          id: "q1",
          type: "single_select",
          order: 0,
          label: "2 + 2?",
          required: true,
          settings: {
            options: [
              { id: "a", label: "4", correct: true },
              { id: "b", label: "5" },
            ],
          },
        },
      ]),
    );
    const qid = await submit(quiz, { q1: "a" });
    expect(await issueEditLink(admin, qid)).toBeNull();

    const formId = await newForm(signup);
    const id = await submit(formId, { q_name: "Jo", q_email: "jo@example.com" });
    await admin.from("workspaces").update({ plan_id: "free" }).eq("id", workspaceId);
    try {
      expect(await issueEditLink(admin, id)).toBeNull();
    } finally {
      await admin.from("workspaces").update({ plan_id: "starter" }).eq("id", workspaceId);
    }
    expect(await resolveEditLink(admin, "x".repeat(43))).toMatchObject({ ok: false });
    expect(await resolveEditLink(admin, "short")).toMatchObject({ ok: false });
  });

  it("moves a limited place: a full option is refused, a free one swaps", async () => {
    const formId = await newForm(sessions);
    const a = await submit(formId, { q_name: "A", q_slot: "am" });
    await submit(formId, { q_name: "B", q_slot: "pm" });
    const link = (await issueEditLink(admin, a))!;
    const counts = async () => {
      const { data } = await admin
        .from("option_limits")
        .select("option_id, taken")
        .eq("form_id", formId);
      return Object.fromEntries((data ?? []).map((r) => [r.option_id, r.taken]));
    };
    expect(await counts()).toEqual({ am: 1, pm: 1, late: 0 });

    const full = await updateFromEditLink(admin, link.token, {
      version: 1,
      answers: { q_name: "A", q_slot: "pm" },
    });
    expect(full.ok).toBe(false);
    if (!full.ok) expect([full.status, full.code]).toEqual([409, "option_full"]);
    expect(await counts()).toEqual({ am: 1, pm: 1, late: 0 });

    // Keeping your own place isn't "full".
    const same = await updateFromEditLink(admin, link.token, {
      version: 1,
      answers: { q_name: "A again", q_slot: "am" },
    });
    expect(same.ok).toBe(true);
    expect(await counts()).toEqual({ am: 1, pm: 1, late: 0 });

    const moved = await updateFromEditLink(admin, link.token, {
      version: 2,
      answers: { q_name: "A again", q_slot: "late" },
    });
    expect(moved.ok).toBe(true);
    expect(await counts()).toEqual({ am: 0, pm: 1, late: 1 });
    // The freed place can be taken again.
    await submit(formId, { q_name: "C", q_slot: "am" });
    expect(await counts()).toEqual({ am: 1, pm: 1, late: 1 });
  });

  it("a teammate's correction makes an open edit page out of date", async () => {
    const formId = await newForm(signup);
    const id = await submit(formId, { q_name: "Uma", q_email: "u@example.com" });
    const link = (await issueEditLink(admin, id))!;
    await admin.from("answer_revisions").insert({
      response_id: id,
      question_id: "q_name",
      previous_value: "Uma",
      new_value: "Uma R",
      reason: "typo",
      edited_by: ownerId,
    });
    const out = await updateFromEditLink(admin, link.token, {
      version: 1,
      answers: { q_name: "Uma P", q_email: "u@example.com" },
    });
    expect(out.ok === false && out.status).toBe(409);
  });

  it("writes over the response's Sheets row instead of adding one", async () => {
    process.env.APP_SECRET = process.env.APP_SECRET || "test-secret-do-not-use-in-prod";
    const calls: { method: string; path: string; values?: string[] }[] = [];
    let rows = 0;
    const fake = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const path = decodeURIComponent((req.url ?? "").split("?")[0]);
        res.setHeader("content-type", "application/json");
        if (req.method === "GET")
          return res.end(JSON.stringify(rows ? { values: [["x"]] } : {}));
        const values = (JSON.parse(body || "{}").values?.[0] ?? []) as string[];
        calls.push({ method: req.method!, path, values });
        if (path.endsWith(":append")) {
          rows += 1;
          return res.end(
            JSON.stringify({ updates: { updatedRange: `Sheet1!A${rows}:E${rows}` } }),
          );
        }
        res.end("{}");
      });
    });
    await new Promise<void>((r) => fake.listen(0, "127.0.0.1", r));
    const port = (fake.address() as { port: number }).port;
    const sheetsApiBase = `http://127.0.0.1:${port}`;
    try {
      const formId = await newForm(signup, { ...ON, integrations: true });
      await saveConnection(admin, workspaceId, formId, {
        accessToken: "fake-at",
        refreshToken: "fake-rt",
        expiresAt: Date.now() + 3_600_000,
      });
      await setSpreadsheetId(admin, formId, "sheet-1");
      const id = await submit(formId, {
        q_name: "Zoya",
        q_email: "z@example.com",
        q_diet: "veg",
      });
      await enqueueSheetsSync(admin, formId, id);
      await dispatchDueSheetsSyncs(admin, { responseId: id, sheetsApiBase });
      const appends = calls.filter((c) => c.path.endsWith(":append"));
      // The header, then the row.
      expect(appends).toHaveLength(2);
      expect(appends[1].values).toContain("Vegetarian");

      const link = (await issueEditLink(admin, id))!;
      const out = await updateFromEditLink(admin, link.token, {
        version: 1,
        answers: { q_name: "Zoya", q_email: "z@example.com", q_diet: "any" },
      });
      expect(out.ok).toBe(true);
      await enqueueSheetsUpdate(admin, formId, id);
      await dispatchDueSheetsSyncs(admin, { responseId: id, sheetsApiBase });

      const puts = calls.filter((c) => c.method === "PUT");
      expect(puts).toHaveLength(1);
      expect(puts[0].path).toBe("/v4/spreadsheets/sheet-1/values/Sheet1!A2:E2");
      expect(puts[0].values).toContain("Anything");
      expect(puts[0].values).not.toContain("Vegetarian");
      expect(calls.filter((c) => c.path.endsWith(":append"))).toHaveLength(2);
    } finally {
      fake.close();
    }
  });
});
