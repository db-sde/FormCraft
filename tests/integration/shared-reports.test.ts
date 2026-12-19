import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { defaultConfig, newReportSlug } from "@/domains/reports/config";
import { loadPublicReport, reportData, type ReportRow } from "@/domains/reports/load";
import {
  checkReportCode,
  sendReportCode,
  tryPassword,
  WRONG_PASSWORDS_PER_HOUR,
} from "@/domains/reports/access";
import { hashPassword } from "@/domains/forms/access";
import type { Send } from "@/domains/notifications/mailer";

vi.mock("server-only", () => ({}));

/**
 * Shareable results reports (P2 spec 9) against the real database:
 * report_source keeps to the report's questions, range and allowed
 * filters and leaves out preview and spam; revoked, ended and paused
 * reports open for nobody; members read reports but never the password
 * hash and can't write them; wrong passwords lock after 10; a form can
 * have 10 reports; a moved form's reports are turned off.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin: SupabaseClient<Database> = createClient<Database>(
  url,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);

const schema = {
  schemaVersion: 1,
  meta: { title: "Patient feedback" },
  theme: {
    primaryColor: "#2f6f62",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_branch",
      type: "single_select",
      order: 0,
      label: "Which branch?",
      settings: {
        options: [
          { id: "kothrud", label: "Kothrud" },
          { id: "baner", label: "Baner" },
        ],
      },
    },
    { id: "q_ok", type: "yes_no", order: 1, label: "Was it on time?", settings: {} },
    { id: "q_email", type: "email", order: 2, label: "Email", settings: {} },
    {
      id: "q_better",
      type: "long_text",
      order: 3,
      label: "What could be better?",
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

let ownerId: string;
let viewerEmail: string;
const viewerPassword = `Pw-${crypto.randomUUID()}`;
let workspaceId: string;
let otherWorkspaceId: string;
let formId: string;
let versionId: string;

async function report(
  extra: Partial<Database["public"]["Tables"]["reports"]["Insert"]> = {},
) {
  const { data, error } = await admin
    .from("reports")
    .insert({
      workspace_id: workspaceId,
      form_id: formId,
      slug: newReportSlug(),
      title: "Results: Patient feedback",
      config: {
        ...defaultConfig(schema),
        questions: [
          { questionId: "q_branch" },
          { questionId: "q_ok" },
          { questionId: "q_email" },
          { questionId: "q_better", showText: true },
        ],
        viewerFilters: ["q_branch"],
      } as unknown as Json,
      created_by: ownerId,
      ...extra,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as unknown as ReportRow;
}

async function respond(
  answers: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) {
  const { data, error } = await admin
    .from("responses")
    .insert({
      form_id: formId,
      form_version_id: versionId,
      status: "completed",
      started_at: new Date(Date.now() - 120_000).toISOString(),
      completed_at: new Date().toISOString(),
      ...extra,
    } as never)
    .select("id")
    .single();
  if (error) throw error;
  const rows = Object.entries(answers).map(([question_id, value]) => ({
    response_id: data.id,
    question_id,
    value: value as Json,
  }));
  const { error: answerError } = await admin.from("answers").insert(rows);
  if (answerError) throw answerError;
  return data.id;
}

beforeAll(async () => {
  const { data: user, error } = await admin.auth.admin.createUser({
    email: `reports-${runId}@example.com`,
    password: `Pw-${crypto.randomUUID()}`,
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = user.user.id;
  viewerEmail = `reports-viewer-${runId}@example.com`;
  const { data: viewer, error: viewerError } = await admin.auth.admin.createUser({
    email: viewerEmail,
    password: viewerPassword,
    email_confirm: true,
  });
  if (viewerError) throw viewerError;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({
      name: "Lotus Dental",
      slug: `reports-${runId}`,
      owner_id: ownerId,
      plan_id: "pro",
    })
    .select("id")
    .single();
  workspaceId = ws!.id;
  const { data: other } = await admin
    .from("workspaces")
    .insert({
      name: "Other",
      slug: `reports2-${runId}`,
      owner_id: ownerId,
      plan_id: "pro",
    })
    .select("id")
    .single();
  otherWorkspaceId = other!.id;
  await admin.from("workspace_members").insert([
    { workspace_id: workspaceId, user_id: ownerId, role: "owner" },
    { workspace_id: workspaceId, user_id: viewer.user.id, role: "viewer" },
    { workspace_id: otherWorkspaceId, user_id: ownerId, role: "owner" },
  ]);
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Patient feedback",
      slug: `reports-${runId}`,
      created_by: ownerId,
    })
    .select("id")
    .single();
  formId = form!.id;
  const s = schema as unknown as Json;
  await admin
    .from("form_versions")
    .insert({ form_id: formId, status: "draft", version_number: 1, schema: s });
  const { error: pub } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: s,
  });
  if (pub) throw pub;
  const { data: version } = await admin
    .from("form_versions")
    .select("id")
    .eq("form_id", formId)
    .eq("status", "published")
    .single();
  versionId = version!.id;

  for (let i = 0; i < 5; i += 1)
    await respond({ q_branch: "kothrud", q_ok: true, q_email: `p${i}@example.com` });
  await respond({ q_branch: "baner", q_ok: false, q_better: "Evening slots please" });
  await respond({ q_branch: "baner", q_ok: true });
  // Left out: a preview, a spam-suspected one and an unfinished one.
  await respond({ q_branch: "baner" }, { is_preview: true });
  await respond({ q_branch: "baner" }, { spam_suspected: true });
  await respond({ q_branch: "baner" }, { status: "in_progress", completed_at: null });
});

// Each test makes its own reports (a form holds at most 10).
afterEach(async () => {
  await admin.from("reports").delete().eq("form_id", formId);
});

afterAll(async () => {
  await admin.from("workspaces").delete().in("id", [workspaceId, otherWorkspaceId]);
  await admin.auth.admin.deleteUser(ownerId);
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const viewer = data.users.find((u) => u.email === viewerEmail);
  if (viewer) await admin.auth.admin.deleteUser(viewer.id);
});

describe("reading a report", () => {
  it("counts only finished, real responses, and only the report's questions", async () => {
    const r = await report();
    const { data, error } = await admin.rpc("report_source", { p_report_id: r.id });
    expect(error).toBeNull();
    const page = data as unknown as {
      rows: { answers: Record<string, unknown> }[];
      stats: { completed: number; started: number };
    };
    expect(page.stats.completed).toBe(7);
    // The unfinished one counts as started; preview and spam don't.
    expect(page.stats.started).toBe(8);
    expect(page.rows).toHaveLength(7);
    const keys = new Set(page.rows.flatMap((row) => Object.keys(row.answers)));
    // q_email is in this report's config (written past the server's
    // checks): the rows carry it, but the cards never show it.
    expect(keys.has("q_branch")).toBe(true);

    const { data: built } = await reportData(admin, r, {});
    expect(built.total).toBe(7);
    const text = JSON.stringify(built);
    expect(text).not.toContain("@example.com");
    expect(built.cards.map((c) => c.questionId)).toEqual([
      "q_branch",
      "q_ok",
      "q_better",
    ]);
    expect(text).toContain("Evening slots please");
    // No response ids in what a viewer gets.
    expect(text).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/,
    );
  });

  it("applies only the filters the owner allowed", async () => {
    const r = await report();
    const baner = await reportData(admin, r, { q_branch: "baner" });
    expect(baner.data.total).toBe(2);
    // Two left: not enough for this filter.
    expect(baner.data.notEnough).toBe(true);
    expect(baner.data.cards).toEqual([]);
    const kothrud = await reportData(admin, r, { q_branch: "kothrud" });
    expect(kothrud.data.total).toBe(5);
    // q_ok isn't a viewer filter: ignored.
    const { data } = await admin.rpc("report_source", {
      p_report_id: r.id,
      p_filters: { q_ok: "false" } as unknown as Json,
    });
    expect((data as { stats: { completed: number } }).stats.completed).toBe(7);
  });

  it("a yes/no filter matches booleans", async () => {
    const r = await report({
      config: { ...defaultConfig(schema), viewerFilters: ["q_ok"] } as unknown as Json,
    });
    const yes = await reportData(admin, r, { q_ok: "true" });
    expect(yes.data.total).toBe(6);
  });

  it("caches for five minutes per filter set", async () => {
    const r = await report();
    const first = await reportData(admin, r, {});
    const second = await reportData(admin, r, {});
    expect(Date.parse(second.computedAt)).toBe(Date.parse(first.computedAt));
    const { count } = await admin
      .from("report_cache")
      .select("cache_key", { count: "exact", head: true })
      .eq("report_id", r.id);
    expect(count).toBe(1);
  });

  it("revoked, ended and paused reports open for nobody", async () => {
    const revoked = await report({ revoked_at: new Date().toISOString() });
    expect((await loadPublicReport(admin, revoked.slug)).state).toBe("revoked");
    const { error } = await admin.rpc("report_source", { p_report_id: revoked.id });
    expect(error?.message).toContain("report_unavailable");

    const ended = await report({ expires_at: new Date(Date.now() - 1000).toISOString() });
    expect((await loadPublicReport(admin, ended.slug)).state).toBe("ended");
    const { error: endedError } = await admin.rpc("report_source", {
      p_report_id: ended.id,
    });
    expect(endedError?.message).toContain("report_ended");

    // Their owner's page still reads them (bug list HF-40).
    for (const r of [revoked, ended]) {
      const { data: own, error: ownError } = await admin.rpc("report_source", {
        p_report_id: r.id,
        p_owner: true,
      });
      expect(ownError).toBeNull();
      expect(own).toHaveProperty("rows");
    }

    const open = await report();
    expect((await loadPublicReport(admin, open.slug)).state).toBe("open");
    await admin.from("workspaces").update({ plan_id: "starter" }).eq("id", workspaceId);
    expect((await loadPublicReport(admin, open.slug)).state).toBe("paused");
    await admin.from("workspaces").update({ plan_id: "pro" }).eq("id", workspaceId);
    expect((await loadPublicReport(admin, "x".repeat(22))).state).toBe("missing");
  });

  it("nobody but the server calls report_source", async () => {
    const anon = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false },
    });
    const r = await report();
    const { error } = await anon.rpc("report_source", { p_report_id: r.id });
    expect(error).not.toBeNull();
  });
});

describe("members", () => {
  it("read reports without the password hash, and can't change them", async () => {
    const r = await report({
      access: "password",
      password_hash: await hashPassword("open-sesame"),
    });
    const client = createClient<Database>(
      url,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: { persistSession: false },
      },
    );
    await client.auth.signInWithPassword({
      email: viewerEmail,
      password: viewerPassword,
    });
    const { data: visible } = await client
      .from("reports")
      .select("id, title")
      .eq("id", r.id);
    expect(visible).toHaveLength(1);
    const { error: hashError } = await client
      .from("reports")
      .select("password_hash")
      .eq("id", r.id);
    expect(hashError).not.toBeNull();
    const { data: changed } = await client
      .from("reports")
      .update({ title: "Hacked" })
      .eq("id", r.id)
      .select("id");
    expect(changed ?? []).toHaveLength(0);
    const { error: rpcError } = await client.rpc("report_source", { p_report_id: r.id });
    expect(rpcError).not.toBeNull();
  });
});

describe("access", () => {
  it("wrong passwords lock after 10 in an hour", async () => {
    const r = await report({
      access: "password",
      password_hash: await hashPassword("open-sesame"),
    });
    const ip = `198.51.100.${Math.floor(Math.random() * 200)}`;
    expect(await tryPassword(admin, r, "open-sesame", ip)).toEqual({ ok: true });
    // Nine wrong ones say so; the 10th locks it (bug list HF-42).
    for (let i = 1; i <= WRONG_PASSWORDS_PER_HOUR; i += 1) {
      const result = await tryPassword(admin, r, `wrong-${i}`, ip);
      expect(result).toEqual({
        ok: false,
        message:
          i < WRONG_PASSWORDS_PER_HOUR
            ? "That password isn't right."
            : "Too many wrong passwords. Try again in an hour.",
      });
    }
    // Locked now, even with the right one.
    expect(await tryPassword(admin, r, "open-sesame", ip)).toEqual({
      ok: false,
      message: "Too many wrong passwords. Try again in an hour.",
    });
    // Another address isn't.
    expect(await tryPassword(admin, r, "open-sesame", "203.0.113.9")).toEqual({
      ok: true,
    });
  });

  it("emails on a list get a code; others get the same answer and no email", async () => {
    const r = await report({ access: "emails", allowed_emails: ["sponsor@example.com"] });
    const sent: string[] = [];
    const send: Send = async (email) => {
      sent.push(`${email.to[0]} ${email.subject}`);
      return { ok: true };
    };
    expect(
      await sendReportCode(admin, r, "stranger@example.com", "192.0.2.1", { send }),
    ).toEqual({ ok: true });
    expect(sent).toHaveLength(0);
    expect(
      await sendReportCode(admin, r, "Sponsor@Example.com", "192.0.2.1", { send }),
    ).toEqual({ ok: true });
    expect(sent).toHaveLength(1);
    const code = sent[0]!.split(" ")[1]!;
    expect(code).toMatch(/^\d{6}$/);
    expect((await checkReportCode(admin, r, "sponsor@example.com", "000000")).ok).toBe(
      code === "000000",
    );
    expect(await checkReportCode(admin, r, "sponsor@example.com", code)).toEqual({
      ok: true,
      email: "sponsor@example.com",
    });
    // Used once.
    expect((await checkReportCode(admin, r, "sponsor@example.com", code)).ok).toBe(false);
  });
});

describe("limits and moves", () => {
  it("a form has at most 10 reports", async () => {
    const { count } = await admin
      .from("reports")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId);
    for (let i = count ?? 0; i < 10; i += 1) await report();
    await expect(report()).rejects.toMatchObject({
      message: "A form can have up to 10 reports.",
    });
  });

  it("a form moved to another workspace takes its reports, turned off", async () => {
    await report();
    await admin.from("forms").update({ workspace_id: otherWorkspaceId }).eq("id", formId);
    const { data } = await admin
      .from("reports")
      .select("workspace_id, revoked_at")
      .eq("form_id", formId);
    expect(data!.length).toBeGreaterThan(0);
    for (const row of data!) {
      expect(row.workspace_id).toBe(otherWorkspaceId);
      expect(row.revoked_at).not.toBeNull();
    }
  });
});
