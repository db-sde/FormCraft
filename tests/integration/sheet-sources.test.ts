import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { completeResponse, startResponse } from "@/domains/responses";
import { saveConnection } from "@/domains/connectors/framework";
import { getPublicFormBySlug } from "@/domains/forms/queries";
import { getResponseDetail } from "@/domains/responses/dashboard";
import { refreshChoiceSource, type ChoiceSourceRow } from "@/domains/sources/refresh";
import { runPrefill } from "@/domains/sources/prefill-run";
import { resetSourceCaches } from "@/domains/sources/read";
import {
  enforceLocked,
  linkSecretContext,
  signPrefillKey,
} from "@/domains/sources/prefill";
import { encryptJson } from "@/lib/crypto/encryption";
import type { Send } from "@/domains/notifications/mailer";

vi.mock("server-only", () => ({}));

/**
 * Choices and prefill from a sheet (P2 spec 11) against the real database,
 * with Google Sheets and Airtable played by a stand-in fetch (never the
 * real services): the snapshot serves the live form and is checked at
 * submit, old answers keep their labels, a 429 only waits, lost access
 * keeps the last good list and emails once; a signed link fills personal
 * answers and locks some, a plain one never fills personal ones, a slow
 * sheet opens the form empty, and a moved form's sources pause.
 */
const admin: SupabaseClient<Database> = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
const SECRET = "prefill-link-secret-for-tests";

const schema = {
  schemaVersion: 1,
  meta: { title: "Care plan renewal" },
  theme: {
    primaryColor: "#0f172a",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    { id: "q_name", type: "short_text", order: 0, label: "Full name", settings: {} },
    { id: "q_email", type: "email", order: 1, label: "Email", settings: {} },
    { id: "q_city", type: "short_text", order: 2, label: "City", settings: {} },
    {
      id: "q_plan",
      type: "dropdown",
      order: 3,
      label: "Care plan",
      settings: {
        options: [
          { id: "family", label: "Family" },
          { id: "solo", label: "Solo" },
        ],
      },
    },
    {
      id: "q_point",
      type: "dropdown",
      order: 4,
      label: "Pick-up point",
      // The draft's copy: one option only. The sheet has more.
      settings: { fromSheet: true, options: [{ id: "PU-001", label: "Dadar East" }] },
    },
  ],
} as unknown as FormSchemaV1;

// ---- the stand-in for Google Sheets ---------------------------------------
let points: string[][] = [
  ["Point name", "Point ID", "Active"],
  ["Dadar East", "PU-001", "Yes"],
  ["Thane station", "PU-002", "Yes"],
  ["Old depot", "PU-009", "No"],
];
const customers: string[][] = [
  ["Email", "Name", "City", "Plan"],
  ["priya.shah@example.com", "Priya Shah", "Pune", "Family"],
  ["rahul@example.com", "Rahul Mehta", "Nashik", "Solo"],
];
let mode: "ok" | "429" | "403" | "hang" = "ok";
const calls: string[] = [];

const sheets: typeof fetch = async (input, init) => {
  const url = decodeURIComponent(String(input));
  calls.push(url);
  if (mode === "429") return new Response("{}", { status: 429 });
  if (mode === "403") return new Response("{}", { status: 403 });
  if (mode === "hang")
    return new Promise<Response>((_, reject) =>
      init?.signal?.addEventListener("abort", () =>
        reject(Object.assign(new Error("aborted"), { name: "TimeoutError" })),
      ),
    );
  const table = url.includes("/sheetPoints0123456789abcdef/") ? points : customers;
  const range = url.split("/values/")[1]?.split("?")[0] ?? "";
  const cells = range.split("!")[1] ?? "";
  let values = table;
  if (/^1:1$/.test(cells)) values = table.slice(0, 1);
  else if (/^[A-Z]+:[A-Z]+$/.test(cells)) {
    const col = cells.split(":")[0].charCodeAt(0) - 65;
    values = table.map((r) => [r[col] ?? ""]);
  } else if (/^A\d+:[A-Z]+\d+$/.test(cells)) {
    const row = Number(cells.match(/^A(\d+)/)![1]);
    values = [table[row - 1] ?? []];
  }
  return Response.json({ values });
};

let ownerId: string;
let workspaceId: string;
let otherWorkspaceId: string;
let formId: string;
let slug: string;
let connectionId: string;
let sourceId: string;
const sent: string[] = [];
const send: Send = async (email) => {
  sent.push(email.subject);
  return { ok: true };
};

beforeAll(async () => {
  const { data: user, error } = await admin.auth.admin.createUser({
    email: `sheets-${runId}@example.com`,
    password: `Pw-${crypto.randomUUID()}`,
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = user.user.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({ name: "Asha", slug: `sheets-${runId}`, owner_id: ownerId, plan_id: "pro" })
    .select("id")
    .single();
  workspaceId = ws!.id;
  await admin
    .from("workspace_members")
    .insert({ workspace_id: workspaceId, user_id: ownerId, role: "owner" });
  const { data: other } = await admin
    .from("workspaces")
    .insert({
      name: "Asha 2",
      slug: `sheets2-${runId}`,
      owner_id: ownerId,
      plan_id: "pro",
    })
    .select("id")
    .single();
  otherWorkspaceId = other!.id;
  slug = `sheets-${runId}`;
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Care plan renewal",
      slug,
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
  connectionId = await saveConnection(admin, {
    workspaceId,
    userId: null,
    provider: "google_sheets",
    tokens: { accessToken: "stand-in-token" },
    label: "ops@example.com",
    createdBy: ownerId,
  });
  const { data: source } = await admin
    .from("choice_sources")
    .insert({
      workspace_id: workspaceId,
      form_id: formId,
      question_id: "q_point",
      connection_id: connectionId,
      provider: "google_sheets",
      locator: { spreadsheetId: "sheetPoints0123456789abcdef", sheetTitle: "Points" },
      mapping: {
        labelColumn: "Point name",
        valueColumn: "Point ID",
        where: { column: "Active", op: "equals", value: "yes" },
        sort: "sheet",
        limit: 1000,
      },
    })
    .select("id")
    .single();
  sourceId = source!.id;
}, 60_000);

afterAll(async () => {
  await admin.from("workspaces").delete().in("id", [workspaceId, otherWorkspaceId]);
  await admin.auth.admin.deleteUser(ownerId);
});

beforeEach(() => {
  mode = "ok";
  calls.length = 0;
  resetSourceCaches();
});

async function source(): Promise<ChoiceSourceRow> {
  const { data } = await admin
    .from("choice_sources")
    .select("*")
    .eq("id", sourceId)
    .single();
  return data!;
}

async function submit(answers: Record<string, unknown>) {
  const { responseId } = await startResponse(admin, formId);
  return completeResponse(
    admin,
    responseId,
    1,
    "q_point",
    answers as never,
    crypto.randomUUID(),
  );
}

describe("choices from a sheet", () => {
  it("serve the sheet's rows to the live form and accept them at submit", async () => {
    const out = await refreshChoiceSource(admin, await source(), {
      fetcher: sheets,
      send,
    });
    expect(out.ok).toBe(true);
    const row = await source();
    expect(row.option_count).toBe(2);
    expect(row.last_error).toBeNull();
    expect(Date.parse(row.next_refresh_at)).toBeGreaterThan(Date.now() + 10 * 60_000);

    const live = await getPublicFormBySlug(admin, slug);
    const q = live!.compiled.schema.questions.find((x) => x.id === "q_point") as {
      settings: { options: { id: string; label: string }[] };
    };
    expect(q.settings.options.map((o) => o.label)).toEqual([
      "Dadar East",
      "Thane station",
    ]);

    // Thane isn't in the published version's copy, but it's in the sheet.
    expect((await submit({ q_point: "PU-002" })).ok).toBe(true);
    // A row the filter leaves out isn't an answer.
    expect((await submit({ q_point: "PU-009" })).ok).toBe(false);
  });

  it("keep the label of an answer whose row was removed later", async () => {
    const done = await submit({ q_point: "PU-002" });
    expect(done.ok).toBe(true);
    points = points.filter((r) => r[1] !== "PU-002");
    await refreshChoiceSource(admin, await source(), { fetcher: sheets, send });
    expect((await source()).option_count).toBe(1);

    const { data: response } = await admin
      .from("responses")
      .select("id")
      .eq("form_id", formId)
      .eq("status", "completed")
      .order("completed_at", { ascending: false })
      .limit(1)
      .single();
    const detail = await getResponseDetail(admin, response!.id);
    expect(JSON.stringify(detail)).toContain("Thane station");
  });

  it("only wait when the sheet asks us to slow down", async () => {
    const before = await source();
    mode = "429";
    const out = await refreshChoiceSource(admin, before, { fetcher: sheets, send });
    expect(out.ok).toBe(false);
    const after = await source();
    expect(after.last_error).toBeNull();
    expect(after.snapshot).toEqual(before.snapshot);
    const wait = Date.parse(after.next_refresh_at) - Date.now();
    expect(wait).toBeGreaterThan(20_000);
    expect(wait).toBeLessThan(5 * 60_000);
  });

  it("keep the last good list and email once when access is lost", async () => {
    const before = await source();
    mode = "403";
    sent.length = 0;
    await refreshChoiceSource(admin, before, { fetcher: sheets, send });
    await refreshChoiceSource(admin, await source(), { fetcher: sheets, send });
    const after = await source();
    expect(after.last_error).toMatch(/Google refused access/);
    expect(after.failing_since).not.toBeNull();
    expect(after.snapshot).toEqual(before.snapshot);
    expect(sent).toEqual(["Choices on Care plan renewal couldn't refresh"]);
    // The form still works from the snapshot.
    expect((await submit({ q_point: "PU-001" })).ok).toBe(true);

    mode = "ok";
    await refreshChoiceSource(admin, after, { fetcher: sheets, send });
    expect((await source()).last_error).toBeNull();
  });
});

describe("prefill from a sheet", () => {
  async function prefill(
    key: Record<string, string>,
    extra: Record<string, unknown> = {},
  ) {
    await admin.from("prefill_sources").delete().eq("form_id", formId);
    const { error } = await admin.from("prefill_sources").insert({
      workspace_id: workspaceId,
      form_id: formId,
      connection_id: connectionId,
      provider: "google_sheets",
      locator: {
        spreadsheetId: "sheetCustomers0123456789abcdef",
        sheetTitle: "Customers",
      },
      key: { ...key, column: "Email" },
      fields: [
        { column: "Name", questionId: "q_name", locked: false },
        { column: "Email", questionId: "q_email", locked: false },
        { column: "City", questionId: "q_city", locked: false },
        { column: "Plan", questionId: "q_plan", locked: true },
      ],
      link_secret: encryptJson(SECRET, linkSecretContext(formId)) as unknown as Json,
      ...extra,
    });
    if (error) throw error;
  }

  it("fills personal answers from a signed link and locks the plan", async () => {
    await prefill({ from: "signed", name: "pf" });
    const pf = signPrefillKey(SECRET, formId, "Priya.Shah@example.com ");
    const out = await runPrefill(admin, formId, { pf }, { fetcher: sheets, send });
    expect(out.status).toBe("filled");
    expect(out.answers).toEqual({
      q_name: "Priya Shah",
      q_email: "priya.shah@example.com",
      q_city: "Pune",
      q_plan: "family",
    });
    expect(out.locked).toEqual(["q_plan"]);

    // Whatever the browser sends, the locked answer is the sheet's.
    expect(
      enforceLocked({ q_plan: "solo", q_city: "Mumbai" }, out.token, formId),
    ).toEqual({
      q_plan: "family",
      q_city: "Mumbai",
    });

    // A changed key or a made-up signature fills nothing.
    const forged = `${Buffer.from("rahul@example.com").toString("base64url")}.${pf.split(".")[1]}`;
    expect(
      (await runPrefill(admin, formId, { pf: forged }, { fetcher: sheets })).status,
    ).toBe("off");
  });

  it("never fills personal answers from a plain link", async () => {
    await prefill({ from: "param", name: "email" });
    const out = await runPrefill(
      admin,
      formId,
      { params: { email: "rahul@example.com" } },
      { fetcher: sheets, send },
    );
    expect(out.status).toBe("filled");
    expect(out.answers).toEqual({ q_city: "Nashik", q_plan: "solo" });
  });

  it("stops with the owner's message when no row matches", async () => {
    await prefill(
      { from: "param", name: "email" },
      { on_no_match: "stop", stop_message: "Use the link from your renewal email." },
    );
    const out = await runPrefill(
      admin,
      formId,
      { params: { email: "nobody@example.com" } },
      { fetcher: sheets, send },
    );
    expect(out).toMatchObject({
      status: "no_match",
      stop: "Use the link from your renewal email.",
    });
  });

  it("opens the form empty when the sheet is slow, and counts it", async () => {
    await prefill({ from: "param", name: "email" });
    mode = "hang";
    const started = Date.now();
    const out = await runPrefill(
      admin,
      formId,
      { params: { email: "rahul@example.com" } },
      { fetcher: sheets, send, timeoutMs: 300 },
    );
    expect(out.status).toBe("unavailable");
    expect(out.answers).toEqual({});
    expect(Date.now() - started).toBeLessThan(2000);
    const { data: days } = await admin
      .from("prefill_lookup_days")
      .select("lookups, no_match, timeouts")
      .eq("form_id", formId);
    expect(days![0].timeouts).toBe(1);
    expect(days![0].no_match).toBe(1);
    expect(days![0].lookups).toBeGreaterThanOrEqual(4);
  });

  it("does nothing on a plan without data lookups", async () => {
    await prefill({ from: "param", name: "email" });
    await admin.from("workspaces").update({ plan_id: "starter" }).eq("id", workspaceId);
    const out = await runPrefill(
      admin,
      formId,
      { params: { email: "rahul@example.com" } },
      { fetcher: sheets },
    );
    await admin.from("workspaces").update({ plan_id: "pro" }).eq("id", workspaceId);
    expect(out.status).toBe("off");
    expect(calls).toEqual([]);
  });
});

describe("a form moved to another workspace", () => {
  it("keeps its sources, paused and without the old connection", async () => {
    const { error } = await admin
      .from("forms")
      .update({ workspace_id: otherWorkspaceId })
      .eq("id", formId);
    expect(error).toBeNull();
    const { data: choices } = await admin
      .from("choice_sources")
      .select("workspace_id, connection_id, paused, snapshot")
      .eq("form_id", formId)
      .single();
    expect(choices).toMatchObject({
      workspace_id: otherWorkspaceId,
      connection_id: null,
      paused: true,
    });
    expect(choices!.snapshot).not.toBeNull();
    const { data: prefill } = await admin
      .from("prefill_sources")
      .select("connection_id, paused")
      .eq("form_id", formId)
      .single();
    expect(prefill).toEqual({ connection_id: null, paused: true });
    expect((await runPrefill(admin, formId, { params: { email: "x@y.z" } })).status).toBe(
      "off",
    );
  });
});
