import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { OutgoingEmail, Send } from "@/domains/notifications/mailer";
import { completeResponse, startResponse } from "@/domains/responses";
import { encryptJson } from "@/lib/crypto/encryption";
import { sheetsContext } from "@/domains/sheets/queries";
import { saveCredential } from "@/domains/integrations/credentials";
import {
  applyPlanPauses,
  fireAutomations,
  processAutomationRuns,
  releaseOverLimit,
  retryAllFailed,
  retryFromStep,
  stopRunsForResponses,
  testRun,
} from "@/domains/automations/engine";
import { onApprovalDecided } from "@/domains/automations/events";
import {
  saveAutomation,
  checkContext,
  createAutomation,
  previewProblems,
  runLog,
} from "@/domains/automations/manage";
import { PLAN_ENTITLEMENTS } from "@/domains/billing/catalog";
import type { Step } from "@/domains/automations/definition";
import type { StepRecord } from "@/domains/automations/steps";

vi.mock("server-only", () => ({}));
process.env.APP_SECRET ??= "integration-app-secret-for-automations-0123456789";
process.env.HUBSPOT_API_BASE = "http://hubspot.test";

/**
 * Automations (P3 spec 27) against the real database (migration 149):
 * a chain of steps after a response, retries on network errors, a 401
 * that fails at once, "Retry from this step" without sending earlier
 * steps again, a wait for an approval, test runs, loops, the same event
 * twice, the monthly limit and a deleted response.
 */
const admin: SupabaseClient<Database> = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
let ownerId: string;
let ownerEmail: string;
let workspaceId: string;
const priya = `priya-${runId}@example.com`;

const sent: OutgoingEmail[] = [];
const send: Send = async (email) => {
  sent.push(email);
  return { ok: true, id: `msg-${sent.length}` };
};

// HubSpot and Google Sheets, faked. `hubspotDown` makes it unreachable.
let hubspotMode: "ok" | "down" | "expired" = "ok";
const calls: { method: string; url: string; body?: string }[] = [];
const fakeFetch: typeof fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  const method = init?.method ?? "GET";
  calls.push({
    method,
    url,
    body: typeof init?.body === "string" ? init.body : undefined,
  });
  if (url.startsWith("http://hubspot.test")) {
    if (hubspotMode === "down") throw new TypeError("fetch failed");
    if (hubspotMode === "expired") return new Response("{}", { status: 401 });
    if (url.includes("/deals")) return Response.json({ id: "deal-77" }, { status: 201 });
    return Response.json({ id: "contact-42" });
  }
  if (url.startsWith("http://sheets.test")) {
    if (method === "GET" && url.includes("/values/A1:ZZ")) {
      return Response.json({
        values: [
          ["Submitted at", "Name", "Email", "Course"],
          ["2026-12-01", "Old Person", "old@example.com", "BBA"],
          ["2026-12-02", "Priya Shah", priya, "MBA"],
        ],
      });
    }
    if (method === "PUT") return Response.json({ updatedRange: "Sheet1!A3:D3" });
    return Response.json({ updates: { updatedRange: "Sheet1!A4:D4" } });
  }
  return realFetch(input, init);
};
const realFetch = globalThis.fetch;
const deps = { send, fetch: fakeFetch, sheetsApiBase: "http://sheets.test" };

let hookServer: Server;
let hookUrl = "";
const hookBodies: { headers: Record<string, unknown>; body: string }[] = [];

const schema = {
  schemaVersion: 1,
  meta: { title: "Admission application", timezone: "Asia/Kolkata" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_name",
      type: "short_text",
      order: 0,
      label: "Full name",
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
      id: "q_course",
      type: "short_text",
      order: 2,
      label: "Programme",
      required: true,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

async function newForm() {
  const { data: form, error } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Admission application",
      slug: `auto-${runId}-${crypto.randomUUID().slice(0, 6)}`,
      created_by: ownerId,
    })
    .select("id")
    .single();
  if (error) throw error;
  await admin.from("form_versions").insert({
    form_id: form.id,
    status: "draft",
    version_number: 1,
    schema: schema as unknown as Json,
  });
  const { error: pubError } = await admin.rpc("publish_form_version", {
    target_form_id: form.id,
    compiled_schema: schema as unknown as Json,
  });
  if (pubError) throw pubError;
  return form.id;
}

async function submit(formId: string, course = "MBA") {
  const { responseId } = await startResponse(admin, formId);
  const done = await completeResponse(
    admin,
    responseId,
    0,
    "q_course",
    { q_name: "Priya Shah", q_email: priya, q_course: course } as never,
    crypto.randomUUID(),
  );
  expect(done.ok).toBe(true);
  return responseId;
}

const email = (
  id: string,
  subject = "We have your application, {{answer.full_name}}",
): Step => ({
  id,
  kind: "send_email",
  config: {
    to: "respondent",
    address: "",
    subject,
    body: "Programme: {{answer.programme}}",
    attach: [],
  },
  onFail: "stop",
});
const hubspot = (id: string, deal = false): Step => ({
  id,
  kind: "hubspot",
  config: {
    deal: deal
      ? { pipeline: "default", stage: "applied", name: "{{answer.full_name}}" }
      : null,
  },
  onFail: "stop",
});

async function automation(
  formId: string,
  steps: Step[],
  extra: { trigger?: object; condition?: object | null; name?: string } = {},
) {
  const { data, error } = await admin
    .from("automations")
    .insert({
      workspace_id: workspaceId,
      form_id: formId,
      name: extra.name ?? "New application to offer letter",
      enabled: true,
      trigger: (extra.trigger ?? { kind: "new_response", includePartial: false }) as Json,
      definition: { condition: extra.condition ?? null, steps } as unknown as Json,
      created_by: ownerId,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

async function run(id: string) {
  const { data } = await admin.from("automation_runs").select("*").eq("id", id).single();
  return { ...data!, records: (data!.steps as unknown as StepRecord[]) ?? [] };
}

async function fire(responseId: string, eventId = "completed", extra: object = {}) {
  const ids = await fireAutomations(
    admin,
    { kind: "new_response", responseId, eventId, ...extra },
    deps,
  );
  if (ids.length) await processAutomationRuns(admin, { runIds: ids }, deps);
  return ids;
}

/** Brings a parked run's time forward and runs it again. */
async function resume(id: string) {
  await admin
    .from("automation_runs")
    .update({ resume_at: new Date(Date.now() - 1000).toISOString() })
    .eq("id", id);
  await processAutomationRuns(admin, { runIds: [id] }, deps);
}

beforeAll(async () => {
  // The Sheets helpers call fetch themselves.
  vi.stubGlobal("fetch", fakeFetch);
  ownerEmail = `auto-owner-${runId}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({
    email: ownerEmail,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = data.user.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({
      name: "Northbridge Business School",
      slug: `auto-${runId}`,
      owner_id: ownerId,
      plan_id: "pro",
    })
    .select("id")
    .single();
  workspaceId = ws!.id;
  await admin
    .from("workspace_members")
    .upsert([
      { workspace_id: workspaceId, user_id: ownerId, role: "owner", permissions: {} },
    ]);
  await saveCredential(
    admin,
    workspaceId,
    "hubspot",
    { token: "pat-na1-fake" },
    "HubSpot",
  );
  hookServer = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      hookBodies.push({ headers: req.headers, body });
      res.writeHead(200).end("ok");
    });
  });
  await new Promise<void>((r) => hookServer.listen(0, "127.0.0.1", r));
  const address = hookServer.address();
  hookUrl = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}/hook`;
}, 60_000);

afterAll(async () => {
  vi.unstubAllGlobals();
  hookServer?.close();
  await admin.from("workspaces").delete().eq("id", workspaceId);
  await admin.auth.admin.deleteUser(ownerId);
});

async function connectFormApps(formId: string) {
  await admin.from("sheets_connections").insert({
    workspace_id: workspaceId,
    form_id: formId,
    spreadsheet_id: "sheet-1",
    enabled: true,
    encrypted_tokens: encryptJson(
      {
        accessToken: "ya29.fake",
        refreshToken: "1//fake",
        expiresAt: Date.now() + 3600_000,
      },
      sheetsContext(formId),
    ) as unknown as Json,
  });
  await admin.from("webhook_endpoints").insert({
    form_id: formId,
    kind: "hubspot",
    url: "https://api.hubapi.com",
    signing_secret: "unused",
    config: { mapping: { email: "q_email", firstname: "q_name", programme: "q_course" } },
  });
}

describe("automations", () => {
  it("runs Send email, Sheets, HubSpot and a webhook in order: 4 of 4 done", async () => {
    const formId = await newForm();
    await connectFormApps(formId);
    const { data: hook } = await admin
      .from("webhook_endpoints")
      .insert({
        form_id: formId,
        kind: "webhook",
        url: hookUrl,
        signing_secret: "whsec_test",
      })
      .select("id")
      .single();
    await automation(formId, [
      email("step1"),
      {
        id: "step2",
        kind: "sheets_row",
        config: {
          matchColumn: "Email",
          matchValue: "{{answer.email}}",
          addWhenMissing: true,
        },
        onFail: "stop",
      },
      hubspot("step3", true),
      { id: "step4", kind: "webhook", config: { endpointId: hook!.id }, onFail: "stop" },
    ]);
    const responseId = await submit(formId);
    const [id] = await fire(responseId);
    const r = await run(id);
    expect(r.status).toBe("done");
    expect(r.records.map((s) => [s.id, s.status])).toEqual([
      ["step1", "done"],
      ["step2", "done"],
      ["step3", "done"],
      ["step4", "done"],
    ]);
    // The email has the respondent's name filled in.
    const mail = sent.find((m) => m.to.includes(priya));
    expect(mail?.subject).toBe("We have your application, Priya Shah");
    expect(mail?.text).toContain("Programme: MBA");
    // Sheets: Priya's row (row 3) was written over, not a new one added.
    expect(r.records[1].detail).toBe("row 3 updated");
    expect(calls.some((c) => c.method === "PUT" && c.url.includes("A3%3A"))).toBe(true);
    // HubSpot: contact and deal; the log keeps names and sizes, not values.
    expect(r.records[2].output).toEqual({ contact_id: "contact-42", deal_id: "deal-77" });
    expect(r.records[2].input).toMatch(
      /^Sent: email \(\d+ chars\), firstname \(10\), programme \(3\)$/,
    );
    expect(JSON.stringify(r.records)).not.toContain(priya);
    // The webhook was signed.
    expect(hookBodies.at(-1)?.headers["x-haikuform-signature"]).toMatch(
      /^t=\d+,v1=[0-9a-f]{64}$/,
    );
    expect(JSON.parse(hookBodies.at(-1)!.body).automation.step).toBe("step4");
    const log = await runLog(admin, r.automation_id, {}, 4);
    expect(log.runs[0]).toMatchObject({ status: "done", stepsDone: 4, stepsTotal: 4 });
  });

  it("retries a network error at 1, 5 and 30 minutes, then finishes with one contact", async () => {
    const formId = await newForm();
    await connectFormApps(formId);
    await automation(formId, [email("step1"), hubspot("step2")]);
    hubspotMode = "down";
    const responseId = await submit(formId);
    const [id] = await fire(responseId);
    let r = await run(id);
    expect(r.status).toBe("retrying");
    const gap = (x: typeof r) => new Date(x.resume_at!).getTime() - Date.now();
    expect(gap(r)).toBeGreaterThan(50_000);
    expect(gap(r)).toBeLessThan(70_000);
    await resume(id);
    r = await run(id);
    expect(r.records[1].attempts).toBe(2);
    expect(gap(r)).toBeGreaterThan(4 * 60_000);
    await resume(id);
    r = await run(id);
    expect(gap(r)).toBeGreaterThan(29 * 60_000);
    hubspotMode = "ok";
    const before = calls.filter(
      (c) => c.url.startsWith("http://hubspot.test") && c.method === "PATCH",
    ).length;
    const mails = sent.length;
    await resume(id);
    r = await run(id);
    expect(r.status).toBe("done");
    expect(r.records[1].attempts).toBe(4);
    expect(
      calls.filter((c) => c.url.startsWith("http://hubspot.test") && c.method === "PATCH")
        .length,
    ).toBe(before + 1);
    // The email in step 1 went once.
    expect(sent.length).toBe(mails);
  });

  it("fails a 401 at once; Retry from this step reruns only HubSpot and later steps", async () => {
    const formId = await newForm();
    await connectFormApps(formId);
    const a = await automation(formId, [
      email("step1"),
      hubspot("step2"),
      email("step3", "Next steps"),
    ]);
    hubspotMode = "expired";
    const responseId = await submit(formId);
    const [id] = await fire(responseId);
    let r = await run(id);
    expect(r.status).toBe("failed");
    expect(r.records[1]).toMatchObject({ status: "failed", attempts: 1 });
    expect(r.records[1].error).toBe(
      "401: HubSpot sign-in expired. Reconnect HubSpot, then retry.",
    );
    expect(r.records.length).toBe(2);
    // The owner was emailed about the first failure.
    expect(
      sent.some(
        (m) => m.to.includes(ownerEmail) && m.subject.includes("Automation failed"),
      ),
    ).toBe(true);
    // Reconnected: retry from step 2.
    await saveCredential(
      admin,
      workspaceId,
      "hubspot",
      { token: "pat-na1-fake" },
      "HubSpot",
    );
    hubspotMode = "ok";
    const firstEmails = sent.filter(
      (m) => m.subject === "We have your application, Priya Shah",
    ).length;
    expect((await retryFromStep(admin, id, "step2")).ok).toBe(true);
    await processAutomationRuns(admin, { runIds: [id] }, deps);
    r = await run(id);
    expect(r.status).toBe("done");
    expect(r.attempt_group).toBe(1);
    expect(
      sent.filter((m) => m.subject === "We have your application, Priya Shah").length,
    ).toBe(firstEmails);
    expect(sent.some((m) => m.subject === "Next steps")).toBe(true);
    // Retry all failed has nothing left to do.
    expect(await retryAllFailed(admin, a.id)).toBe(0);
  });

  it("holds the run as Waiting for the approval, then takes the Approved path", async () => {
    const formId = await newForm();
    await automation(formId, [
      { id: "step1", kind: "start_approval", config: { wait: true }, onFail: "stop" },
      {
        id: "if1",
        kind: "if_else",
        config: { when: { kind: "approval", status: "approved" } },
        onFail: "stop",
        branches: {
          yes: [email("step2", "Welcome aboard")],
          no: [email("step3", "About your application")],
        },
      },
    ]);
    const responseId = await submit(formId);
    // The approval is already under review (started by the form's flow).
    await admin
      .from("responses")
      .update({ approval_status: "in_review" })
      .eq("id", responseId);
    const [id] = await fire(responseId);
    let r = await run(id);
    expect(r.status).toBe("waiting");
    expect(r.waiting_on).toEqual({ approval: responseId });
    await admin
      .from("responses")
      .update({ approval_status: "approved" })
      .eq("id", responseId);
    await onApprovalDecided(admin, responseId, "approved", deps);
    r = await run(id);
    expect(r.status).toBe("done");
    expect(r.records.map((s) => s.id)).toEqual(["step1", "if1", "step2"]);
    expect(r.records[1].detail).toBe("Took the Yes path");
    expect(sent.some((m) => m.subject === "Welcome aboard" && m.to.includes(priya))).toBe(
      true,
    );
  });

  it("a test run emails only the tester and shows Would send for HubSpot", async () => {
    const formId = await newForm();
    await connectFormApps(formId);
    const a = await automation(formId, [email("step1"), hubspot("step2")]);
    const responseId = await submit(formId);
    const before = calls.length;
    const mails = sent.length;
    const result = await testRun(
      admin,
      { automationId: a.id, responseId, testerId: ownerId, callApps: false },
      deps,
    );
    expect(result?.run.status).toBe("done");
    const records = result!.run.steps as unknown as StepRecord[];
    expect(records.map((s) => s.status)).toEqual(["done", "would_send"]);
    expect(records[1].detail).toBe("Would create or update the contact");
    expect(result!.payloads.step2).toEqual({
      contact: { email: priya, firstname: "Priya Shah", programme: "MBA" },
    });
    expect(calls.slice(before).some((c) => c.url.startsWith("http://hubspot.test"))).toBe(
      false,
    );
    const testMails = sent.slice(mails);
    expect(testMails).toHaveLength(1);
    expect(testMails[0].to).toEqual([ownerEmail]);
    expect(testMails[0].subject).toMatch(/^\[Test\] /);
    // Tests aren't in the log and don't count toward the month.
    const log = await runLog(admin, a.id, {}, 2);
    expect(log.runs).toHaveLength(0);
  });

  it("checks conditions, fires once per event and stops loops past 3 levels", async () => {
    const formId = await newForm();
    const a = await automation(formId, [email("step1")], {
      condition: {
        type: "compare",
        left: { type: "answer", questionId: "q_course" },
        op: "eq",
        right: { type: "literal", value: "Online MBA" },
      },
    });
    const other = await submit(formId, "MBA");
    expect(await fire(other)).toEqual([]);
    const online = await submit(formId, "Online MBA");
    expect(await fire(online)).toHaveLength(1);
    expect(await fire(online)).toHaveLength(0);
    const { count } = await admin
      .from("automation_runs")
      .select("id", { count: "exact", head: true })
      .eq("automation_id", a.id);
    expect(count).toBe(1);
    expect(await fire(online, "loop", { depth: 4 })).toEqual([]);
    const { data: stopped } = await admin
      .from("automation_runs")
      .select("status, error")
      .eq("automation_id", a.id)
      .eq("event_id", "loop")
      .single();
    expect(stopped).toEqual({ status: "stopped", error: "Stopped to prevent a loop" });
  });

  it("queues runs over the monthly limit, then runs them once there's room", async () => {
    const formId = await newForm();
    await automation(formId, [email("step1")]);
    const period = new Date().toISOString().slice(0, 8) + "01";
    await admin.from("usage_counters").upsert({
      workspace_id: workspaceId,
      metric: "automation_runs",
      period_start: period,
      value: 10_000,
    });
    const responseId = await submit(formId);
    expect(await fire(responseId)).toEqual([]);
    const { data: queued } = await admin
      .from("automation_runs")
      .select("id, status")
      .eq("response_id", responseId)
      .single();
    expect(queued!.status).toBe("over_limit");
    // The owner heard about it once.
    expect(
      sent.filter((m) => m.to.includes(ownerEmail) && /used up/.test(m.subject)),
    ).toHaveLength(1);
    await admin
      .from("usage_counters")
      .update({ value: 5 })
      .eq("workspace_id", workspaceId)
      .eq("metric", "automation_runs");
    expect(await releaseOverLimit(admin, deps)).toBeGreaterThanOrEqual(1);
    await processAutomationRuns(admin, { runIds: [queued!.id] }, deps);
    expect((await run(queued!.id)).status).toBe("done");
  });

  it("stops a waiting run when its response is deleted, and pauses after 20 failures", async () => {
    const formId = await newForm();
    const a = await automation(formId, [
      {
        id: "step1",
        kind: "wait",
        config: { mode: "delay", minutes: 60 },
        onFail: "stop",
      },
      email("step2"),
    ]);
    const responseId = await submit(formId);
    const [id] = await fire(responseId);
    expect((await run(id)).status).toBe("waiting");
    await stopRunsForResponses(admin, [responseId]);
    expect(await run(id)).toMatchObject({
      status: "stopped",
      error: "Response was deleted",
    });

    hubspotMode = "expired";
    const failing = await automation(formId, [hubspot("step1")], { name: "Failing" });
    await admin
      .from("automations")
      .update({ consecutive_failures: 19 })
      .eq("id", failing.id);
    await connectFormApps(formId);
    const fired = await fire(await submit(formId));
    const { data: failed } = await admin
      .from("automation_runs")
      .select("id")
      .eq("automation_id", failing.id)
      .in("id", fired)
      .single();
    expect((await run(failed!.id)).status).toBe("failed");
    const { data: paused } = await admin
      .from("automations")
      .select("paused_reason")
      .eq("id", failing.id)
      .single();
    expect(paused!.paused_reason).toBe(
      "Paused after 20 failures. Fix the step and resume.",
    );
    hubspotMode = "ok";
    void a;
  });

  it("pauses automations past a downgraded plan's limits, newest first", async () => {
    const formId = await newForm();
    const made = [];
    for (let i = 0; i < 4; i++)
      made.push(await automation(formId, [email("step1")], { name: `A${i}` }));
    const waits = await automation(
      formId,
      [
        {
          id: "step1",
          kind: "wait",
          config: { mode: "delay", minutes: 10 },
          onFail: "stop",
        },
      ],
      { name: "With a wait" },
    );
    await applyPlanPauses(admin, formId, PLAN_ENTITLEMENTS.starter);
    const { data } = await admin
      .from("automations")
      .select("name, paused_reason")
      .eq("form_id", formId)
      .order("created_at");
    expect(data!.map((r) => [r.name, r.paused_reason])).toEqual([
      ["A0", null],
      ["A1", null],
      ["A2", null],
      ["A3", "Paused: your plan allows 3 automations per form."],
      ["With a wait", "Paused: Wait steps and schedules are available on Pro and up."],
    ]);
    void waits;
  });

  it("saving checks the chain and keeps earlier versions for running runs", async () => {
    const formId = await newForm();
    const a = await automation(formId, [], { name: "Draft" });
    await admin.from("automations").update({ enabled: false }).eq("id", a.id);
    const check = await checkContext(admin, {
      formId,
      workspaceId,
      schema,
      entitlements: PLAN_ENTITLEMENTS.pro,
    });
    const { data: fresh } = await admin
      .from("automations")
      .select("*")
      .eq("id", a.id)
      .single();
    const bad = await saveAutomation(
      admin,
      fresh!,
      {
        enabled: true,
        definition: {
          condition: null,
          steps: [
            email("step1", "Your letter: {{step2.document_link}}"),
            hubspot("step2"),
          ],
        },
      },
      check,
    );
    expect(bad.ok).toBe(false);
    expect(bad.ok ? [] : bad.problems).toContain(
      "Step 1 uses {{step2.document_link}} but step 2 doesn't come before it.",
    );
    const saved = await saveAutomation(
      admin,
      fresh!,
      {
        enabled: false,
        definition: {
          condition: null,
          steps: [hubspot("step1"), email("step2", "Letter: {{step1.document_link}}")],
        },
      },
      check,
    );
    expect(saved).toMatchObject({ ok: true, version: 2 });
    expect(saved.ok && saved.problems).toContain(
      "Step 2 uses {{step1.document_link}} but step 1 doesn't create a document.",
    );
    const { data: after } = await admin
      .from("automations")
      .select("versions, version")
      .eq("id", a.id)
      .single();
    expect(after!.version).toBe(2);
    expect((after!.versions as { version: number }[])[0].version).toBe(1);
  });

  it("HF-111: refuses a bad address and a short wait; a refused first save leaves nothing", async () => {
    const formId = await newForm();
    const check = await checkContext(admin, {
      formId,
      workspaceId,
      schema,
      entitlements: PLAN_ENTITLEMENTS.pro,
    });
    const base = {
      workspaceId,
      formId,
      userId: ownerId,
      entitlements: PLAN_ENTITLEMENTS.pro,
      check,
    };
    const to = (address: string): Step => ({
      ...email("step1"),
      config: { ...email("step1").config, to: "address", address },
    });
    const count = async () =>
      (
        await admin
          .from("automations")
          .select("id", { count: "exact", head: true })
          .eq("form_id", formId)
      ).count;

    const badAddress = await createAutomation(admin, {
      ...base,
      body: {
        name: "Notify",
        enabled: true,
        definition: {
          condition: null,
          steps: [to("not-an-email, {{answer.full_name}}")],
        },
      },
    });
    expect(badAddress.ok).toBe(false);
    expect(badAddress.ok ? [] : badAddress.problems).toEqual(
      expect.arrayContaining([
        "Step 1: “not-an-email” isn't an email address.",
        "Step 1: {{answer.full_name}} isn't an email answer.",
      ]),
    );
    const shortWait = await createAutomation(admin, {
      ...base,
      body: {
        definition: {
          condition: null,
          steps: [
            {
              id: "step1",
              kind: "wait",
              config: { mode: "delay", minutes: -7200 },
              onFail: "stop",
            },
          ],
        },
      },
    });
    expect(shortWait).toMatchObject({ ok: false });
    expect(shortWait.ok ? "" : shortWait.message).toContain(
      "Wait must be at least 5 minutes.",
    );
    expect(await count()).toBe(0);

    // Fixed: the list clears, and the first Save makes version 1, on.
    const good = { condition: null, steps: [to("team@example.com, {{answer.email}}")] };
    expect(previewProblems({ definition: good }, check)).toEqual([]);
    const made = await createAutomation(admin, {
      ...base,
      body: { name: "Notify", enabled: true, definition: good },
    });
    expect(made).toMatchObject({ ok: true, enabled: true });
    expect(await count()).toBe(1);
    const { data: row } = await admin
      .from("automations")
      .select("*")
      .eq("id", made.ok ? made.id : "")
      .single();
    expect(row!.version).toBe(1);

    // Duplicate: an off copy.
    const copy = await createAutomation(admin, {
      ...base,
      check: undefined,
      copyOf: row!,
    });
    const { data: copied } = await admin
      .from("automations")
      .select("name, enabled, definition")
      .eq("id", copy.ok ? copy.id : "")
      .single();
    expect(copied).toMatchObject({ name: "Copy of Notify", enabled: false });
    expect(copied!.definition).toEqual(row!.definition);
  });

  it("HF-112: on and off aren't new versions; a removed step's retries stop", async () => {
    const formId = await newForm();
    await connectFormApps(formId);
    const a = await automation(formId, [email("step1"), hubspot("step2")]);
    const check = await checkContext(admin, {
      formId,
      workspaceId,
      schema,
      entitlements: PLAN_ENTITLEMENTS.pro,
    });
    const current = async (id = a.id) =>
      (await admin.from("automations").select("*").eq("id", id).single()).data!;
    const plain = await automation(formId, [email("step1")], { name: "Email only" });
    expect(
      await saveAutomation(admin, await current(plain.id), { enabled: false }, check),
    ).toMatchObject({ ok: true, version: 1 });
    expect(
      await saveAutomation(admin, await current(plain.id), { enabled: true }, check),
    ).toMatchObject({ ok: true, version: 1 });
    await admin.from("automations").delete().eq("id", plain.id);

    hubspotMode = "down";
    try {
      const [id] = await fire(await submit(formId));
      expect((await run(id)).status).toBe("retrying");
      const saved = await saveAutomation(
        admin,
        await current(),
        { definition: { condition: null, steps: [email("step1")] } },
        check,
      );
      expect(saved).toMatchObject({ ok: true, version: 2 });
      const r = await run(id);
      expect(r.status).toBe("stopped");
      expect(r.error).toBe("Step removed");
    } finally {
      hubspotMode = "ok";
    }
  });

  it("HF-112: a test on a response that doesn't meet the condition says so", async () => {
    const formId = await newForm();
    const a = await automation(formId, [email("step1")], {
      condition: {
        type: "compare",
        left: { type: "answer", questionId: "q_course" },
        op: "eq",
        right: { type: "literal", value: "Online MBA" },
      },
    });
    const other = await submit(formId, "MBA");
    const result = await testRun(
      admin,
      { automationId: a.id, responseId: other, testerId: ownerId, callApps: false },
      deps,
    );
    expect(result?.conditionMet).toBe(false);
    const match = await submit(formId, "Online MBA");
    const ok = await testRun(
      admin,
      { automationId: a.id, responseId: match, testerId: ownerId, callApps: false },
      deps,
    );
    expect(ok?.conditionMet).toBe(true);
  });
});
