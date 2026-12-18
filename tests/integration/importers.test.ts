import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import {
  importPublicLink,
  resumeImport,
  startApiImport,
  stopSync,
  undoImport,
  UNDO_MOVED_MESSAGE,
} from "@/domains/importers/manage";
import {
  runImports,
  runSyncStep,
  SYNC_MOVED_MESSAGE,
  SYNC_PLAN_MESSAGE,
} from "@/domains/importers/jobs";
import { enqueueWebhookDeliveries } from "@/domains/webhooks";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { Fetcher } from "@/domains/importers/http";

/**
 * Importers for more tools (P3 spec 60) against the real database, with
 * every outside API mocked: a Typeform import with logic and 1,248 past
 * responses, the token wiped after, imported responses kept away from
 * integrations and the monthly count while sync responses reach them, a
 * Jotform import paused at its daily limit and resumed without
 * duplicates, undo, and a Google Form from its forms.gle link.
 */

const admin: SupabaseClient<Database> = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const runId = crypto.randomUUID().slice(0, 8);
const TOKEN = `tfp_${runId}SecretTokenValue123`;
let userId: string;
let workspaceId: string;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
const noSleep = async () => {};

// ---------------------------------------------------------------------
// A typeform: 12 questions, 3 jumps, a hidden field, 1,248 responses.
// ---------------------------------------------------------------------
const choice = (ref: string, label: string) => ({ id: ref, ref, label });
const typeformDefinition = {
  id: "tf1",
  title: "Product feedback 2026",
  hidden: ["utm_source"],
  welcome_screens: [],
  thankyou_screens: [{ ref: "default_tys", title: "Thanks!" }],
  fields: [
    { ref: "f1", type: "short_text", title: "Your name" },
    { ref: "f2", type: "email", title: "Email", validations: { required: true } },
    {
      ref: "f3",
      type: "multiple_choice",
      title: "Plan",
      properties: {
        choices: [
          choice("c_free", "Free"),
          choice("c_pro", "Pro"),
          choice("c_team", "Team"),
        ],
      },
    },
    { ref: "f4", type: "number", title: "Team size" },
    { ref: "f5", type: "long_text", title: "What do you like?" },
    {
      ref: "f6",
      type: "dropdown",
      title: "Country",
      properties: { choices: [choice("c_in", "India"), choice("c_uk", "UK")] },
    },
    { ref: "f7", type: "rating", title: "Rate us", properties: { steps: 5 } },
    { ref: "f8", type: "opinion_scale", title: "Ease", properties: { steps: 11 } },
    { ref: "f9", type: "date", title: "Started on" },
    { ref: "f10", type: "yes_no", title: "Recommend?" },
    { ref: "f11", type: "short_text", title: "Company" },
    { ref: "f12", type: "long_text", title: "Anything else?" },
  ],
  logic: [
    {
      type: "field",
      ref: "f3",
      actions: [
        {
          action: "jump",
          details: { to: { type: "field", value: "f6" } },
          condition: {
            op: "is",
            vars: [
              { type: "field", value: "f3" },
              { type: "choice", value: "c_free" },
            ],
          },
        },
        {
          action: "jump",
          details: { to: { type: "field", value: "f9" } },
          condition: {
            op: "is",
            vars: [
              { type: "field", value: "f3" },
              { type: "choice", value: "c_pro" },
            ],
          },
        },
      ],
    },
    {
      type: "field",
      ref: "f10",
      actions: [
        {
          action: "jump",
          details: { to: { type: "field", value: "f12" } },
          condition: { op: "always", vars: [] },
        },
      ],
    },
  ],
};

const FIRST = Date.parse("2025-06-01T00:00:00Z");
/** Response i, newest first like Typeform's API. */
const tfResponse = (i: number) => ({
  token: `resp${i}`,
  response_id: `resp${i}`,
  landed_at: new Date(FIRST + i * 3_600_000 - 60_000).toISOString(),
  submitted_at: new Date(FIRST + i * 3_600_000).toISOString(),
  hidden: { utm_source: i % 2 ? "ads" : "mail" },
  answers: [
    { field: { ref: "f1", type: "short_text" }, type: "text", text: `Person ${i}` },
    {
      field: { ref: "f3", type: "multiple_choice" },
      type: "choice",
      choice: { label: i % 3 ? "Pro" : "Free" },
    },
    { field: { ref: "f4", type: "number" }, type: "number", number: i % 50 },
    { field: { ref: "f10", type: "yes_no" }, type: "boolean", boolean: i % 2 === 0 },
    {
      field: { ref: "gone", type: "payment" },
      type: "payment",
      payment: { amount: "10" },
    },
  ],
});

function typeformApi(
  total: number,
  extra: () => ReturnType<typeof tfResponse>[] = () => [],
) {
  const all = Array.from({ length: total }, (_, i) => tfResponse(total - 1 - i));
  const calls: string[] = [];
  const fetcher = async (url: string, init: RequestInit) => {
    calls.push(url);
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${TOKEN}`,
    );
    const u = new URL(url);
    if (u.pathname === "/forms/tf1") return json(typeformDefinition);
    if (u.pathname === "/forms/tf1/responses") {
      if (u.searchParams.get("since")) return json({ items: extra() });
      const before = u.searchParams.get("before");
      const start = before ? all.findIndex((r) => r.token === before) + 1 : 0;
      return json({ total_items: total, items: all.slice(start, start + 1000) });
    }
    return json({}, 404);
  };
  return { fetcher, calls };
}

async function runUntilSettled(ids: string[], fetcher: Fetcher) {
  for (let i = 0; i < 10; i++) {
    await runImports(admin, { ids, fetcher, sleep: noSleep, budgetMs: 120_000 });
    const { data } = await admin.from("imports").select("status").in("id", ids);
    if ((data ?? []).every((r) => r.status !== "running" && r.status !== "queued"))
      return;
  }
}

async function usage() {
  const { data } = await admin
    .from("usage_counters")
    .select("value")
    .eq("workspace_id", workspaceId)
    .eq("metric", "completed_responses");
  return (data ?? []).reduce((s, r) => s + Number(r.value), 0);
}

beforeAll(async () => {
  const { data: user, error } = await admin.auth.admin.createUser({
    email: `importers-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  userId = user.user.id;
  const { data: workspace, error: wsError } = await admin
    .from("workspaces")
    .insert({
      name: "Lumen Labs",
      slug: `importers-${runId}`,
      owner_id: userId,
      plan_id: "pro",
    })
    .select("id")
    .single();
  if (wsError) throw wsError;
  workspaceId = workspace.id;
  await admin
    .from("workspace_members")
    .insert({ workspace_id: workspaceId, user_id: userId, role: "owner" });
});

afterAll(async () => {
  await admin.from("workspaces").delete().eq("id", workspaceId);
  await admin.auth.admin.deleteUser(userId);
});

describe("Typeform import", () => {
  let importId: string;
  let formId: string;

  it("brings the questions, 3 Go to rules and 1,248 responses with their dates", async () => {
    const before = await usage();
    const started = await startApiImport(admin, {
      workspaceId,
      userId,
      tool: "typeform",
      credentials: { token: TOKEN },
      forms: [{ id: "tf1", name: "Product feedback 2026" }],
      includeResponses: true,
      sync: false,
    });
    if (!started.ok) throw new Error(started.message);
    importId = started.value.ids[0];
    const { data: queued } = await admin
      .from("imports")
      .select("token_ciphertext")
      .eq("id", importId)
      .single();
    expect(queued!.token_ciphertext).not.toBeNull();
    expect(JSON.stringify(queued)).not.toContain(TOKEN);

    const api = typeformApi(1248);
    await runUntilSettled([importId], api.fetcher);
    const { data: row } = await admin
      .from("imports")
      .select("*")
      .eq("id", importId)
      .single();
    expect({ status: row!.status, error: row!.error }).toEqual({
      status: "done",
      error: null,
    });
    // The token column is null once the import finishes.
    expect(row!.token_ciphertext).toBeNull();
    expect(row!.token_deleted_at).not.toBeNull();
    expect(JSON.stringify(row)).not.toContain(TOKEN);
    formId = row!.form_id!;

    const { data: draft } = await admin
      .from("form_versions")
      .select("schema, status")
      .eq("form_id", formId)
      .eq("status", "draft")
      .single();
    const schema = draft!.schema as unknown as FormSchemaV1;
    const asked = schema.questions.filter((q) => q.type !== "welcome_screen");
    expect(asked.map((q) => q.label)).toEqual(
      typeformDefinition.fields.map((f) => f.title),
    );
    expect(schema.rules ?? []).toHaveLength(3);
    expect(schema.hiddenFields?.map((h) => h.name)).toEqual([
      "utm_source",
      "imported_extras",
    ]);
    // The new form starts unpublished.
    const { count: published } = await admin
      .from("form_versions")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .eq("status", "published");
    expect(published).toBe(0);

    const { count } = await admin
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .eq("import_id", importId)
      .eq("status", "completed");
    expect(count).toBe(1248);
    const { data: oldest } = await admin
      .from("responses")
      .select("id, completed_at, started_at, hidden_fields, source_response_id")
      .eq("form_id", formId)
      .order("completed_at")
      .limit(1)
      .single();
    expect(oldest!.source_response_id).toBe("resp0");
    expect(new Date(oldest!.completed_at!).toISOString()).toBe(
      new Date(FIRST).toISOString(),
    );
    expect(oldest!.hidden_fields).toMatchObject({
      utm_source: "mail",
      imported_extras: expect.stringContaining("10"),
    });
    const { data: answers } = await admin
      .from("answers")
      .select("question_id, value")
      .eq("response_id", oldest!.id);
    const plan = asked.find((q) => q.label === "Plan")!;
    const free = (
      plan.settings as { options: { id: string; label: string }[] }
    ).options.find((o) => o.label === "Free")!;
    expect(answers!.find((a) => a.question_id === plan.id)?.value).toBe(free.id);

    // Past responses don't count toward the monthly responses.
    expect(await usage()).toBe(before);
    // Paging went back with `before`, never with the token in the URL.
    expect(api.calls.some((c) => c.includes("before=resp248"))).toBe(true);
    expect(api.calls.every((c) => !c.includes(TOKEN))).toBe(true);
    // The review lists the payment answer's fallback.
    const { data: items } = await admin
      .from("import_items")
      .select("kind, result, source_ref")
      .eq("import_id", importId);
    expect(items!.some((i) => i.kind === "logic" && i.result === "imported")).toBe(true);
    expect(items!.some((i) => i.source_ref === "extras")).toBe(true);
  });

  it("never writes the same source response twice", async () => {
    const { data } = await admin.rpc("import_write_responses", {
      p_import_id: importId,
      p_rows: [
        {
          source_id: "resp5",
          submitted_at: new Date().toISOString(),
          ending_id: "ending_1",
          hidden: {},
          answers: {},
        },
      ],
      p_past: true,
    });
    expect(data).toEqual([]);
  });

  it("imported responses don't reach a HubSpot connection added later", async () => {
    await admin.from("webhook_endpoints").insert({
      form_id: formId,
      kind: "hubspot",
      url: "https://api.hubapi.com/crm/v3/objects/contacts",
      signing_secret: crypto.randomUUID(),
      config: {},
    });
    // A past response submitted after the connection was added (an
    // import resumed the next day) is still a past response.
    const { data: late } = await admin.rpc("import_write_responses", {
      p_import_id: importId,
      p_rows: [
        {
          source_id: "late1",
          submitted_at: new Date(Date.now() + 1_000).toISOString(),
          ending_id: "ending_1",
          hidden: {},
          answers: {},
        },
      ],
      p_past: true,
    });
    expect(late).toHaveLength(1);
    const { data: missing } = await admin.rpc("responses_missing_webhook_delivery", {
      p_limit: 5000,
    });
    const { data: missingConnector } = await admin.rpc(
      "responses_missing_connector_sync",
      { p_limit: 5000 },
    );
    // This form holds over 1,000 responses (more than one API read
    // returns), so look up only the ones that matter.
    const candidates = [
      late![0].response_id,
      ...(missing ?? []).map((m) => m.response_id),
      ...(missingConnector ?? []).map((m) => m.response_id),
    ];
    const ids = new Set<string>();
    for (let i = 0; i < candidates.length; i += 200) {
      const { data: ours } = await admin
        .from("responses")
        .select("id")
        .eq("form_id", formId)
        .in("id", candidates.slice(i, i + 200));
      for (const r of ours ?? []) ids.add(r.id);
    }
    expect(ids.has(late![0].response_id)).toBe(true);
    expect((missing ?? []).filter((m) => ids.has(m.response_id))).toEqual([]);
    expect((missingConnector ?? []).filter((m) => ids.has(m.response_id))).toEqual([]);
  });

  it("only whoever ran it, or an admin, may undo it", async () => {
    const result = await undoImport(admin, {
      workspaceId,
      importId,
      userId: crypto.randomUUID(),
      role: "editor",
    });
    expect(result.ok).toBe(false);
    const { data: form } = await admin
      .from("forms")
      .select("id")
      .eq("id", formId)
      .maybeSingle();
    expect(form).not.toBeNull();
  });

  it("undo deletes the form and its responses within the 7 days", async () => {
    const result = await undoImport(admin, {
      workspaceId,
      importId,
      userId,
      role: "owner",
    });
    expect(result.ok).toBe(true);
    const { count } = await admin
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId);
    expect(count).toBe(0);
    const { data: form } = await admin
      .from("forms")
      .select("id")
      .eq("id", formId)
      .maybeSingle();
    expect(form).toBeNull();
    const { data: row } = await admin
      .from("imports")
      .select("status")
      .eq("id", importId)
      .single();
    expect(row!.status).toBe("undone");
    // Not twice.
    expect(
      (await undoImport(admin, { workspaceId, importId, userId, role: "owner" })).ok,
    ).toBe(false);
  });
});

describe("Keep bringing in new responses", () => {
  it("brings new responses as normal ones that reach integrations, then stops", async () => {
    const started = await startApiImport(admin, {
      workspaceId,
      userId,
      tool: "typeform",
      credentials: { token: TOKEN },
      forms: [{ id: "tf1", name: "Product feedback 2026" }],
      includeResponses: true,
      sync: true,
    });
    if (!started.ok) throw new Error(started.message);
    const id = started.value.ids[0];
    let fresh: ReturnType<typeof tfResponse>[] = [];
    const api = typeformApi(3, () => fresh);
    await runUntilSettled([id], api.fetcher);
    const { data: row } = await admin.from("imports").select("*").eq("id", id).single();
    expect(row!.status).toBe("done");
    // Kept, encrypted, while sync runs.
    expect(row!.token_ciphertext).not.toBeNull();
    await admin.from("webhook_endpoints").insert({
      form_id: row!.form_id!,
      kind: "hubspot",
      url: "https://api.hubapi.com/crm/v3/objects/contacts",
      signing_secret: crypto.randomUUID(),
      config: {},
    });

    const before = await usage();
    fresh = [tfResponse(2), { ...tfResponse(900), token: "new1", response_id: "new1" }];
    const effects = vi.fn(async (responseId: string) => {
      await enqueueWebhookDeliveries(admin, responseId);
    });
    const added = await runSyncStep(admin, id, {
      fetcher: api.fetcher,
      sleep: noSleep,
      effects,
    });
    // resp2 was already imported; only the new one comes in.
    expect(added).toBe(1);
    expect(effects).toHaveBeenCalledTimes(1);
    const { data: synced } = await admin
      .from("responses")
      .select("id, import_id")
      .eq("form_id", row!.form_id!)
      .eq("source_response_id", "new1")
      .single();
    expect(synced!.import_id).toBeNull();
    const { count: deliveries } = await admin
      .from("webhook_deliveries")
      .select("id", { count: "exact", head: true })
      .eq("response_id", synced!.id);
    expect(deliveries).toBe(1);
    const { data: past } = await admin
      .from("responses")
      .select("id")
      .eq("form_id", row!.form_id!)
      .not("import_id", "is", null);
    const { count: pastDeliveries } = await admin
      .from("webhook_deliveries")
      .select("id", { count: "exact", head: true })
      .in(
        "response_id",
        (past ?? []).map((r) => r.id),
      );
    expect(pastDeliveries).toBe(0);
    expect(await usage()).toBe(before + 1);

    expect((await stopSync(admin, { workspaceId, importId: id })).ok).toBe(true);
    const { data: stopped } = await admin
      .from("imports")
      .select("token_ciphertext")
      .eq("id", id)
      .single();
    expect(stopped!.token_ciphertext).toBeNull();
  });

  it("stops by itself when the workspace moves below Pro", async () => {
    const started = await startApiImport(admin, {
      workspaceId,
      userId,
      tool: "typeform",
      credentials: { token: TOKEN },
      forms: [{ id: "tf1", name: "Product feedback 2026" }],
      includeResponses: false,
      sync: true,
    });
    if (!started.ok) throw new Error(started.message);
    const id = started.value.ids[0];
    const api = typeformApi(0, () => [
      { ...tfResponse(901), token: "down1", response_id: "down1" },
    ]);
    await runUntilSettled([id], api.fetcher);
    await admin.from("workspaces").update({ plan_id: "starter" }).eq("id", workspaceId);
    try {
      const added = await runSyncStep(admin, id, {
        fetcher: api.fetcher,
        sleep: noSleep,
      });
      expect(added).toBe(0);
      const { data: row } = await admin
        .from("imports")
        .select("sync_until, token_ciphertext, error")
        .eq("id", id)
        .single();
      expect(row!.token_ciphertext).toBeNull();
      expect(Date.parse(row!.sync_until!)).toBeLessThanOrEqual(Date.now());
      expect(row!.error).toBe(SYNC_PLAN_MESSAGE);
    } finally {
      await admin.from("workspaces").update({ plan_id: "pro" }).eq("id", workspaceId);
    }
  });

  it("stops, and can't be undone from here, once the form moves to another workspace", async () => {
    const started = await startApiImport(admin, {
      workspaceId,
      userId,
      tool: "typeform",
      credentials: { token: TOKEN },
      forms: [{ id: "tf1", name: "Product feedback 2026" }],
      includeResponses: false,
      sync: true,
    });
    if (!started.ok) throw new Error(started.message);
    const id = started.value.ids[0];
    const api = typeformApi(0, () => [
      { ...tfResponse(902), token: "moved1", response_id: "moved1" },
    ]);
    await runUntilSettled([id], api.fetcher);
    const { data: done } = await admin
      .from("imports")
      .select("form_id")
      .eq("id", id)
      .single();
    const { data: other } = await admin
      .from("workspaces")
      .insert({ name: "Client", slug: `importers-b-${runId}`, owner_id: userId })
      .select("id")
      .single();
    try {
      const { error: moveError } = await admin
        .from("forms")
        .update({ workspace_id: other!.id })
        .eq("id", done!.form_id!);
      expect(moveError).toBeNull();
      expect(await runSyncStep(admin, id, { fetcher: api.fetcher, sleep: noSleep })).toBe(
        0,
      );
      const { data: stopped } = await admin
        .from("imports")
        .select("token_ciphertext, error")
        .eq("id", id)
        .single();
      expect(stopped).toEqual({ token_ciphertext: null, error: SYNC_MOVED_MESSAGE });
      const undo = await undoImport(admin, {
        workspaceId,
        importId: id,
        userId,
        role: "owner",
      });
      expect(undo).toEqual({ ok: false, message: UNDO_MOVED_MESSAGE });
      const { data: form } = await admin
        .from("forms")
        .select("workspace_id")
        .eq("id", done!.form_id!)
        .single();
      expect(form!.workspace_id).toBe(other!.id);
    } finally {
      await admin.from("workspaces").delete().eq("id", other!.id);
    }
  });

  it("isn't allowed below Pro", async () => {
    await admin.from("workspaces").update({ plan_id: "starter" }).eq("id", workspaceId);
    const result = await startApiImport(admin, {
      workspaceId,
      userId,
      tool: "typeform",
      credentials: { token: TOKEN },
      forms: [{ id: "tf1", name: "x" }],
      includeResponses: true,
      sync: true,
    });
    expect(result).toEqual({
      ok: false,
      message: "Bringing in new responses is available on Pro and up.",
    });
    await admin.from("workspaces").update({ plan_id: "pro" }).eq("id", workspaceId);
  });
});

describe("Jotform daily limit", () => {
  it("pauses at the limit and resumes from the same page without duplicates", async () => {
    const submissions = Array.from({ length: 1300 }, (_, i) => ({
      id: `js${i}`,
      created_at: `2026-01-01 ${String(Math.floor(i / 60) % 24).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}:00`,
      answers: { "1": { type: "control_textbox", answer: `Answer ${i}` } },
    }));
    let limited = true;
    const offsets: number[] = [];
    const fetcher = async (url: string) => {
      const u = new URL(url);
      if (u.pathname === "/form/jf1/questions") {
        return json({
          content: {
            "1": { qid: "1", type: "control_textbox", text: "Answer", order: "1" },
          },
        });
      }
      if (u.pathname === "/form/jf1/properties")
        return json({ content: { title: "Jot form" } });
      if (u.pathname === "/form/jf1/submissions") {
        const offset = Number(u.searchParams.get("offset"));
        offsets.push(offset);
        if (offset >= 1000 && limited)
          return json({ responseCode: 429, message: "daily limit" }, 429);
        return json({ content: submissions.slice(offset, offset + 1000) });
      }
      return json({}, 404);
    };
    const started = await startApiImport(admin, {
      workspaceId,
      userId,
      tool: "jotform",
      credentials: { token: "jotform-key-1" },
      forms: [{ id: "jf1", name: "Jot form" }],
      includeResponses: true,
      sync: false,
    });
    if (!started.ok) throw new Error(started.message);
    const id = started.value.ids[0];
    await runUntilSettled([id], fetcher);
    const { data: paused } = await admin
      .from("imports")
      .select("*")
      .eq("id", id)
      .single();
    expect(paused!.status).toBe("paused_limit");
    expect(paused!.error).toBe(
      "Jotform's daily API limit was reached. Paste your key again tomorrow to continue.",
    );
    expect(paused!.token_ciphertext).toBeNull();
    const count = async () =>
      (
        await admin
          .from("responses")
          .select("id", { count: "exact", head: true })
          .eq("form_id", paused!.form_id!)
      ).count;
    expect(await count()).toBe(1000);

    limited = false;
    offsets.length = 0;
    const resumed = await resumeImport(admin, {
      workspaceId,
      importId: id,
      credentials: { token: "jotform-key-2" },
    });
    expect(resumed.ok).toBe(true);
    await runUntilSettled([id], fetcher);
    const { data: done } = await admin
      .from("imports")
      .select("status, token_ciphertext")
      .eq("id", id)
      .single();
    expect(done!.status).toBe("done");
    expect(done!.token_ciphertext).toBeNull();
    expect(offsets[0]).toBe(1000);
    expect(await count()).toBe(1300);
  });
});

describe("Google Forms from a link", () => {
  const html = readFileSync(
    path.join(__dirname, "../fixtures/import/google-form.html"),
    "utf8",
  );

  it("imports a forms.gle link with sections as pages, unpublished", async () => {
    const result = await importPublicLink(
      admin,
      { workspaceId, userId, tool: "google_forms", url: "https://forms.gle/a8KxT2pQ" },
      async (url) =>
        url.startsWith("https://forms.gle/")
          ? new Response("", {
              status: 302,
              headers: {
                location: "https://docs.google.com/forms/d/e/1FAIpQLSf/viewform",
              },
            })
          : new Response(html, { status: 200 }),
    );
    if (!result.ok) throw new Error(result.message);
    const { data: draft } = await admin
      .from("form_versions")
      .select("schema")
      .eq("form_id", result.value.formId)
      .eq("status", "draft")
      .single();
    const schema = draft!.schema as unknown as FormSchemaV1;
    expect(schema.questions.some((q) => q.type === "page_break")).toBe(true);
    const { data: row } = await admin
      .from("imports")
      .select("status, token_ciphertext, error, locked_until")
      .eq("id", result.value.importId)
      .single();
    expect(row).toEqual({
      status: "done",
      token_ciphertext: null,
      error: null,
      locked_until: null,
    });
  });

  it("is never claimed by the cron while its request builds it", async () => {
    const { data: link } = await admin
      .from("imports")
      .insert({
        workspace_id: workspaceId,
        tool: "microsoft_forms",
        source_form_id: "ms1",
        status: "running",
        phase: "form",
        created_by: userId,
      })
      .select("id")
      .single();
    const { data: claimed } = await admin.rpc("import_claim", {
      p_id: link!.id,
      p_limit: 1,
      p_sync: false,
    });
    expect(claimed ?? []).toEqual([]);
  });

  it("refuses a link to any other host", async () => {
    const fetcher = vi.fn();
    const result = await importPublicLink(
      admin,
      {
        workspaceId,
        userId,
        tool: "google_forms",
        url: "https://example.com/forms/d/e/x/viewform",
      },
      fetcher,
    );
    expect(result.ok).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
