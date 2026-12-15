import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { completeResponse, startResponse } from "@/domains/responses";
import "@/domains/connectors/registry";
import {
  dispatchConnectorJobs,
  releaseHeldJobs,
  saveConnection,
} from "@/domains/connectors/framework";
import { enqueueConnectorSyncs } from "@/domains/connectors/links";
import { purgeOldDeliveries, resumePlanPaused } from "@/domains/connectors/upkeep";
import { ADAPTERS } from "@/domains/connectors/providers";
import { draftConnection } from "@/domains/connectors/providers/keyed";

vi.mock("server-only", () => ({}));

/**
 * The integration hub (P2 spec 1) against the real database, each app
 * faked at the fetch level: the 7 key-connected apps send what their APIs
 * take; deliveries wait for a reconnect, a resume or the plan and then go
 * out; 20 failures in a row pause a link; edits update the same record;
 * the log keeps field names and sizes, never answers.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const admin: SupabaseClient<Database> = createClient<Database>(
  url,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
const password = `Pw-${crypto.randomUUID()}`;

const schema = {
  schemaVersion: 1,
  meta: { title: "Site visit" },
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
      id: "q_city",
      type: "short_text",
      order: 2,
      label: "City",
      required: false,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

const NAME = "Priya Shah";
const EMAIL = "priya.shah@example.com";
const CITY = "Pune";

let ownerId: string;
let workspaceId: string;
let otherWorkspaceId: string;
let formId: string;

beforeAll(async () => {
  const { data: user, error } = await admin.auth.admin.createUser({
    email: `hub-${runId}@example.com`,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = user.user.id;
  const ws = async (slug: string) => {
    const { data } = await admin
      .from("workspaces")
      .insert({ name: "Hub", slug, owner_id: ownerId, plan_id: "business" })
      .select("id")
      .single();
    await admin.from("workspace_members").insert({
      workspace_id: data!.id,
      user_id: ownerId,
      role: "owner",
      permissions: {},
    });
    return data!.id;
  };
  workspaceId = await ws(`hub-${runId}`);
  otherWorkspaceId = await ws(`hub2-${runId}`);
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Site visit",
      slug: `hub-${runId}`,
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
}, 60_000);

afterAll(async () => {
  await admin.from("workspaces").delete().in("id", [workspaceId, otherWorkspaceId]);
  await admin.auth.admin.deleteUser(ownerId);
});

async function submitted(): Promise<string> {
  const { responseId } = await startResponse(admin, formId);
  const done = await completeResponse(
    admin,
    responseId,
    1,
    "q_city",
    { q_name: NAME, q_email: EMAIL, q_city: CITY } as never,
    crypto.randomUUID(),
  );
  expect(done.ok).toBe(true);
  return responseId;
}

async function connect(
  provider: string,
  settings: Record<string, string>,
  secrets: Record<string, string>,
) {
  await saveConnection(admin, {
    workspaceId,
    userId: null,
    provider,
    tokens: { accessToken: Object.values(secrets)[0], extra: secrets },
    label: provider,
    settings,
    createdBy: ownerId,
  });
}

async function link(
  provider: string,
  settings: Record<string, unknown>,
  mapping: { field: string; source: string }[],
  extra: Partial<Database["public"]["Tables"]["connector_links"]["Insert"]> = {},
): Promise<string> {
  await admin.from("connector_links").delete().eq("form_id", formId);
  const { data, error } = await admin
    .from("connector_links")
    .insert({
      form_id: formId,
      provider,
      settings: settings as Json,
      mapping: mapping as Json,
      ...extra,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function jobsFor(responseId: string) {
  const { data } = await admin
    .from("connector_jobs")
    .select("*")
    .eq("response_id", responseId)
    .order("created_at");
  return data ?? [];
}

type Call = {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
};
function recorder(handle: (call: Call) => [number, unknown]) {
  const calls: Call[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof init?.body === "string" ? init.body : null;
    let body: unknown = raw;
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch {
      /* not JSON */
    }
    const call: Call = {
      method: init?.method ?? "GET",
      url: String(input),
      headers: (init?.headers ?? {}) as Record<string, string>,
      body,
    };
    calls.push(call);
    const [status, data] = handle(call);
    return new Response(JSON.stringify(data), { status });
  }) as typeof fetch;
  return { fetcher, calls };
}

/** Nothing a respondent typed is kept with a delivery. */
function expectNoAnswers(job: Record<string, unknown>) {
  const kept = JSON.stringify({
    payload: job.payload,
    last_error: job.last_error,
    result: job.result,
    request_summary: job.request_summary,
  });
  for (const answer of [NAME, EMAIL, CITY]) expect(kept).not.toContain(answer);
}

const MAP = [
  { field: "name_field", source: "answer:q_name" },
  { field: "city_field", source: "answer:q_city" },
];

describe("the 7 key-connected apps send what their APIs take", () => {
  it("Freshsales upserts the contact on its email", async () => {
    await connect(
      "freshsales",
      { domain: "acme.myfreshworks.com" },
      { apiKey: "fs_key" },
    );
    await link("freshsales", { emailSource: "answer:q_email" }, [
      { field: "first_name", source: "answer:q_name" },
      { field: "cf_city", source: "answer:q_city" },
    ]);
    const app = recorder(() => [201, { contact: { id: 42 } }]);
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    const [job] = await jobsFor(id);
    expect(job).toMatchObject({
      status: "succeeded",
      event: "response.created",
      last_code: 201,
      result: { contactId: 42, created: true },
    });
    expect(app.calls[0]).toMatchObject({
      method: "POST",
      url: "https://acme.myfreshworks.com/crm/sales/api/contacts/upsert",
      headers: { authorization: "Token token=fs_key" },
      body: {
        unique_identifier: { emails: EMAIL },
        contact: { first_name: NAME, custom_field: { cf_city: CITY } },
      },
    });
    expect(job.request_summary).toEqual(
      expect.arrayContaining([
        { field: "first_name", size: NAME.length },
        { field: "cf_city", size: CITY.length },
      ]),
    );
    expectNoAnswers(job);
  });

  it("LeadSquared captures the lead, searched by email", async () => {
    await connect(
      "leadsquared",
      { host: "api-in21.leadsquared.com" },
      { accessKey: "u$r1", secretKey: "s3cr3t" },
    );
    await link("leadsquared", { emailSource: "answer:q_email" }, [
      { field: "FirstName", source: "answer:q_name" },
    ]);
    const app = recorder(() => [
      200,
      { Status: "Success", Message: { Id: "L1", IsCreated: true } },
    ]);
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    expect((await jobsFor(id))[0]).toMatchObject({ status: "succeeded" });
    expect(app.calls[0]).toMatchObject({
      method: "POST",
      url: "https://api-in21.leadsquared.com/v2/LeadManagement.svc/Lead.Capture",
      headers: { "x-LSQ-AccessKey": "u$r1", "x-LSQ-SecretKey": "s3cr3t" },
      body: [
        { Attribute: "EmailAddress", Value: EMAIL },
        { Attribute: "FirstName", Value: NAME },
        { Attribute: "SearchBy", Value: "EmailAddress" },
      ],
    });

    // A refusal in a 200 is a failure, not a delivery.
    const refused = recorder(() => [
      200,
      { Status: "Error", ExceptionMessage: "Bad field" },
    ]);
    const id2 = await submitted();
    await enqueueConnectorSyncs(admin, id2, { fetch: refused.fetcher });
    expect((await jobsFor(id2))[0]).toMatchObject({
      status: "exhausted",
      last_error: "LeadSquared said: Bad field",
    });
  });

  it("Close finds the lead by email and updates it, else creates it", async () => {
    await connect("close", {}, { apiKey: "api_close" });
    await link("close", { emailSource: "answer:q_email" }, [
      { field: "contact_name", source: "answer:q_name" },
    ]);
    let found: string | null = null;
    const app = recorder((c) => {
      if (c.method === "GET") return [200, { data: found ? [{ id: found }] : [] }];
      if (c.method === "POST") return [200, { id: "lead_1" }];
      return [200, { id: found }];
    });
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    expect((await jobsFor(id))[0]).toMatchObject({
      status: "succeeded",
      result: { leadId: "lead_1", created: true },
    });
    expect(app.calls[0].url).toContain("https://api.close.com/api/v1/lead/?query=");
    expect(app.calls[0].headers.authorization).toBe(
      `Basic ${Buffer.from("api_close:").toString("base64")}`,
    );
    expect(app.calls[1].body).toMatchObject({
      name: NAME,
      contacts: [{ name: NAME, emails: [{ email: EMAIL, type: "office" }] }],
    });
    found = "lead_1";
    const id2 = await submitted();
    await enqueueConnectorSyncs(admin, id2, { fetch: app.fetcher });
    expect(app.calls.at(-1)).toMatchObject({
      method: "PUT",
      url: "https://api.close.com/api/v1/lead/lead_1/",
    });
  });

  it("Supabase upserts on the response ID column", async () => {
    await connect(
      "supabase",
      { url: "https://abcdefghijklmnopqrst.supabase.co" },
      { apiKey: "sb_secret_x" },
    );
    await link("supabase", { table: "leads", matchField: "response_id" }, MAP);
    const app = recorder(() => [201, null]);
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    expect((await jobsFor(id))[0]).toMatchObject({ status: "succeeded" });
    expect(app.calls[0]).toMatchObject({
      method: "POST",
      url: "https://abcdefghijklmnopqrst.supabase.co/rest/v1/leads?on_conflict=response_id",
      headers: {
        apikey: "sb_secret_x",
        prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: { name_field: NAME, city_field: CITY, response_id: id },
    });
    expect(app.calls[0].headers.authorization).toBeUndefined();
  });

  it("Coda upserts the row with the response ID as key column", async () => {
    await connect("coda", {}, { apiKey: "coda_tok" });
    await link("coda", { docId: "doc1", tableId: "grid-1", matchField: "c-rid" }, [
      { field: "c-name", source: "answer:q_name" },
    ]);
    const app = recorder(() => [202, { requestId: "req-1" }]);
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    expect((await jobsFor(id))[0]).toMatchObject({
      status: "succeeded",
      result: { requestId: "req-1" },
    });
    expect(app.calls[0]).toMatchObject({
      url: "https://coda.io/apis/v1/docs/doc1/tables/grid-1/rows",
      headers: { authorization: "Bearer coda_tok" },
      body: {
        rows: [
          {
            cells: [
              { column: "c-rid", value: id },
              { column: "c-name", value: NAME },
            ],
          },
        ],
        keyColumns: ["c-rid"],
      },
    });
  });

  it("Segment tracks the event, with a message ID that dedupes retries", async () => {
    await connect("segment", { region: "us" }, { writeKey: "wk_1" });
    await link(
      "segment",
      { eventName: "Visit booked", userSource: "answer:q_email", identify: true },
      [{ field: "city", source: "answer:q_city" }],
    );
    const app = recorder(() => [200, { success: true }]);
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    const [job] = await jobsFor(id);
    expect(job.status).toBe("succeeded");
    expect(app.calls.map((c) => c.url)).toEqual([
      "https://api.segment.io/v1/track",
      "https://api.segment.io/v1/identify",
    ]);
    expect(app.calls[0].body).toMatchObject({
      userId: EMAIL,
      event: "Visit booked",
      messageId: `hk-${job.id}`,
      properties: {
        city: CITY,
        response_id: id,
        form_id: formId,
        form_title: "Site visit",
      },
    });
    expect(app.calls[1].body).toMatchObject({ userId: EMAIL, traits: { city: CITY } });
  });

  it("Mixpanel imports the event to the project's region", async () => {
    await connect("mixpanel", { region: "in" }, { token: "abcdef0123456789" });
    await link("mixpanel", { eventName: "Form submitted" }, [
      { field: "City", source: "answer:q_city" },
    ]);
    const app = recorder(() => [200, { code: 200, num_records_imported: 1 }]);
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    const [job] = await jobsFor(id);
    expect(job).toMatchObject({ status: "succeeded", result: { imported: 1 } });
    expect(app.calls[0].url).toBe("https://api-in.mixpanel.com/import?strict=1");
    expect(app.calls[0].body).toMatchObject([
      {
        event: "Form submitted",
        properties: { City: CITY, distinct_id: id, $insert_id: job.id, response_id: id },
      },
    ]);
  });
});

describe("connecting with a key checks it first", () => {
  const ctx = (
    provider: string,
    settings: Record<string, string>,
    secrets: Record<string, string>,
    fetcher: typeof fetch,
  ) => ({
    admin,
    connection: draftConnection(provider, workspaceId, settings, secrets),
    fetch: fetcher,
  });

  it("tidies what was pasted and refuses what can't be right", () => {
    const fs = ADAPTERS.freshsales.keys!;
    expect(
      fs.prepare({ domain: "https://Acme.myfreshworks.com/crm/sales", apiKey: " k " }),
    ).toEqual({
      ok: true,
      settings: { domain: "acme.myfreshworks.com" },
      secrets: { apiKey: "k" },
    });
    expect(fs.prepare({ domain: "evil.example.com", apiKey: "k" }).ok).toBe(false);
    expect(
      ADAPTERS.leadsquared.keys!.prepare({
        host: "attacker.com",
        accessKey: "a",
        secretKey: "b",
      }).ok,
    ).toBe(false);
    expect(
      ADAPTERS.supabase.keys!.prepare({ url: "http://127.0.0.1:54321", apiKey: "x" }).ok,
    ).toBe(false);
    expect(ADAPTERS.mixpanel.keys!.prepare({ token: "short", region: "us" }).ok).toBe(
      false,
    );
    expect(ADAPTERS.close.keys!.prepare({ apiKey: "" })).toEqual({
      ok: false,
      message: "Fill in every box.",
    });
  });

  it("says in plain words when the app refuses the key", async () => {
    const refuse = recorder(() => [401, { message: "nope" }]).fetcher;
    expect(
      await ADAPTERS.close.keys!.test(ctx("close", {}, { apiKey: "bad" }, refuse)),
    ).toEqual({ ok: false, reason: "Close didn't accept the API key." });
    expect(
      await ADAPTERS.mixpanel.keys!.test(
        ctx("mixpanel", { region: "us" }, { token: "abcdef0123456789" }, refuse),
      ),
    ).toEqual({ ok: false, reason: "Mixpanel didn't accept the project token." });
    const wrongRegion = recorder(() => [403, {}]).fetcher;
    expect(
      await ADAPTERS.mixpanel.keys!.test(
        ctx("mixpanel", { region: "us" }, { token: "abcdef0123456789" }, wrongRegion),
      ),
    ).toMatchObject({ ok: false, reason: expect.stringContaining("another region") });
    const ok = recorder(() => [200, { name: "Asha", loginId: "asha@acme.in" }]).fetcher;
    expect(
      await ADAPTERS.coda.keys!.test(ctx("coda", {}, { apiKey: "t" }, ok)),
    ).toMatchObject({
      ok: true,
    });
  });
});

describe("deliveries that fail", () => {
  it("retry after a minute, keep the code, and never keep the answer an app echoes", async () => {
    await connect("coda", {}, { apiKey: "coda_tok" });
    await link("coda", { docId: "doc1", tableId: "grid-1", matchField: "c-rid" }, [
      { field: "c-name", source: "answer:q_name" },
    ]);
    const app = recorder(() => [500, { message: `Couldn't store ${NAME}` }]);
    const id = await submitted();
    const before = Date.now();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    const [job] = await jobsFor(id);
    expect(job).toMatchObject({ status: "failed", attempt_count: 1, last_code: 500 });
    expect(job.last_error).toContain("[answer]");
    const wait = Date.parse(job.next_attempt_at!) - before;
    expect(wait).toBeGreaterThan(50_000);
    expect(wait).toBeLessThan(70_000);
    expectNoAnswers(job);
  });

  it("wait for a reconnect when the key stops working, then go out", async () => {
    await connect("coda", {}, { apiKey: "coda_tok" });
    await link("coda", { docId: "doc1", tableId: "grid-1", matchField: "c-rid" }, [
      { field: "c-name", source: "answer:q_name" },
    ]);
    const expired = recorder(() => [401, { message: "Unauthorized" }]);
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: expired.fetcher });
    const [held] = await jobsFor(id);
    expect(held).toMatchObject({ status: "held", held_reason: "reconnect" });
    const { data: conn } = await admin
      .from("connector_connections")
      .select("status, broken_at")
      .eq("workspace_id", workspaceId)
      .eq("provider", "coda")
      .is("user_id", null)
      .single();
    expect(conn).toMatchObject({ status: "invalid" });
    expect(conn!.broken_at).not.toBeNull();

    // A response while it's broken waits too, without calling Coda.
    const calls = expired.calls.length;
    const id2 = await submitted();
    await enqueueConnectorSyncs(admin, id2, { fetch: expired.fetcher });
    expect((await jobsFor(id2))[0]).toMatchObject({
      status: "held",
      held_reason: "reconnect",
    });
    expect(expired.calls.length).toBe(calls);

    // One older than 7 days isn't sent after the reconnect.
    await admin
      .from("connector_jobs")
      .update({ created_at: new Date(Date.now() - 8 * 86_400_000).toISOString() })
      .eq("id", held.id);
    await connect("coda", {}, { apiKey: "coda_new" });
    expect((await jobsFor(id))[0].status).toBe("exhausted");
    expect((await jobsFor(id2))[0].status).toBe("pending");
    const ok = recorder(() => [202, { requestId: "r" }]);
    await dispatchConnectorJobs(admin, { responseId: id2, fetch: ok.fetcher });
    expect((await jobsFor(id2))[0].status).toBe("succeeded");
    expect(ok.calls[0].headers.authorization).toBe("Bearer coda_new");
  });

  it("pause the link after 20 in a row; new ones wait and go out on resume", async () => {
    await connect(
      "supabase",
      { url: "https://abcdefghijklmnopqrst.supabase.co" },
      { apiKey: "k" },
    );
    const linkId = await link(
      "supabase",
      { table: "leads", matchField: "response_id" },
      MAP,
      {
        consecutive_failures: 19,
      },
    );
    const bad = recorder(() => [400, { message: "column missing" }]);
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: bad.fetcher });
    expect((await jobsFor(id))[0].status).toBe("exhausted");
    const { data: paused } = await admin
      .from("connector_links")
      .select("paused_reason, consecutive_failures")
      .eq("id", linkId)
      .single();
    expect(paused).toMatchObject({
      paused_reason: "auto_paused_failures",
      consecutive_failures: 20,
    });

    const id2 = await submitted();
    await enqueueConnectorSyncs(admin, id2, { fetch: bad.fetcher });
    expect((await jobsFor(id2))[0]).toMatchObject({
      status: "held",
      held_reason: "paused",
    });

    await admin
      .from("connector_links")
      .update({ paused_reason: null, paused_at: null, consecutive_failures: 0 })
      .eq("id", linkId);
    expect(await releaseHeldJobs(admin, { linkId, reason: "paused" })).toBe(1);
    const ok = recorder(() => [201, null]);
    await dispatchConnectorJobs(admin, { responseId: id2, fetch: ok.fetcher });
    expect((await jobsFor(id2))[0].status).toBe("succeeded");
  });

  it("wait while the plan doesn't include the app, and go out on upgrade", async () => {
    await connect("close", {}, { apiKey: "api_close" });
    const linkId = await link("close", { emailSource: "answer:q_email" }, []);
    await admin.from("workspaces").update({ plan_id: "free" }).eq("id", workspaceId);
    try {
      const app = recorder(() => [200, { data: [] }]);
      const id = await submitted();
      await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
      expect((await jobsFor(id))[0]).toMatchObject({
        status: "held",
        held_reason: "plan",
      });
      expect(app.calls).toHaveLength(0);
      const { data: l } = await admin
        .from("connector_links")
        .select("paused_reason")
        .eq("id", linkId)
        .single();
      expect(l!.paused_reason).toBe("plan");

      // Still on Free: nothing moves.
      await resumePlanPaused(admin);
      expect((await jobsFor(id))[0].status).toBe("held");

      await admin
        .from("workspaces")
        .update({ plan_id: "business" })
        .eq("id", workspaceId);
      expect(await resumePlanPaused(admin)).toBeGreaterThanOrEqual(1);
      expect((await jobsFor(id))[0].status).toBe("pending");
      const { data: l2 } = await admin
        .from("connector_links")
        .select("paused_reason")
        .eq("id", linkId)
        .single();
      expect(l2!.paused_reason).toBeNull();
    } finally {
      await admin
        .from("workspaces")
        .update({ plan_id: "business" })
        .eq("id", workspaceId);
    }
  });
});

describe("edits, moves and clean-up", () => {
  it("send an edit only where the link asks for edits, as response.updated", async () => {
    await connect("mixpanel", { region: "us" }, { token: "abcdef0123456789" });
    const linkId = await link("mixpanel", { eventName: "Form submitted" }, []);
    const app = recorder(() => [200, { num_records_imported: 1 }]);
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    expect(
      await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher, edit: "2" }),
    ).toBe(0);

    await admin
      .from("connector_links")
      .update({ events: ["response.created", "response.updated"] })
      .eq("id", linkId);
    expect(
      await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher, edit: "2" }),
    ).toBe(1);
    const jobs = await jobsFor(id);
    expect(jobs.map((j) => j.event)).toEqual(["response.created", "response.updated"]);
    expect((app.calls.at(-1)!.body as { event: string }[])[0].event).toBe(
      "Form submitted (edited)",
    );
    // The same edit again isn't sent twice.
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher, edit: "2" });
    expect(await jobsFor(id)).toHaveLength(2);
  });

  it("pause a moved form's links", async () => {
    await connect("coda", {}, { apiKey: "coda_tok" });
    const linkId = await link("coda", { docId: "d", tableId: "t", matchField: "c" }, []);
    await admin.from("forms").update({ workspace_id: otherWorkspaceId }).eq("id", formId);
    try {
      const { data } = await admin
        .from("connector_links")
        .select("paused_reason")
        .eq("id", linkId)
        .single();
      expect(data!.paused_reason).toBe("moved_form");
    } finally {
      await admin.from("forms").update({ workspace_id: workspaceId }).eq("id", formId);
      await admin
        .from("connector_links")
        .update({ paused_reason: null })
        .eq("id", linkId);
    }
  });

  it("delete deliveries over 90 days old", async () => {
    await connect("coda", {}, { apiKey: "coda_tok" });
    await link("coda", { docId: "d", tableId: "t", matchField: "c" }, []);
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, {
      fetch: recorder(() => [202, {}]).fetcher,
    });
    const [job] = await jobsFor(id);
    await admin
      .from("connector_jobs")
      .update({ created_at: new Date(Date.now() - 91 * 86_400_000).toISOString() })
      .eq("id", job.id);
    expect(await purgeOldDeliveries(admin)).toBeGreaterThanOrEqual(1);
    expect(await jobsFor(id)).toHaveLength(0);
  });
});

describe("what members can read", () => {
  it("7-day stats for the link, and no access to integration requests", async () => {
    await connect("coda", {}, { apiKey: "coda_tok" });
    const linkId = await link("coda", { docId: "d", tableId: "t", matchField: "c" }, []);
    const ok = recorder(() => [202, {}]).fetcher;
    await enqueueConnectorSyncs(admin, await submitted(), { fetch: ok });
    await enqueueConnectorSyncs(admin, await submitted(), {
      fetch: recorder(() => [400, { message: "bad" }]).fetcher,
    });

    const member = createClient<Database>(url, anonKey, {
      auth: { persistSession: false },
    });
    const { error } = await member.auth.signInWithPassword({
      email: `hub-${runId}@example.com`,
      password,
    });
    expect(error).toBeNull();
    const { data: stats } = await member.rpc("connector_link_stats", {
      p_link_id: linkId,
      p_since: new Date(Date.now() - 7 * 86_400_000).toISOString(),
    });
    expect(stats).toMatchObject({ delivered: 1, failed: 1, retried: 0 });

    await admin.from("integration_requests").insert({
      workspace_id: workspaceId,
      user_id: ownerId,
      service: "Kit",
    });
    const read = await member.from("integration_requests").select("id");
    expect(read.data ?? []).toHaveLength(0);
    const write = await member
      .from("integration_requests")
      .insert({ workspace_id: workspaceId, user_id: ownerId, service: "Klaviyo" });
    expect(write.error).not.toBeNull();
    const staffOnly = await member.rpc("admin_integration_requests", { p_days: 30 });
    expect((staffOnly.data as { ok?: boolean } | null)?.ok).not.toBe(true);
  });
});
