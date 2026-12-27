import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { OutgoingEmail, Send } from "@/domains/notifications/mailer";
import { completeResponse, startResponse } from "@/domains/responses";
import { updateFromEditLink, resolveEditLink } from "@/domains/responses/edits";
import { afterRespondentEdit } from "@/domains/responses/edit-effects";
import { EditSettings } from "@/domains/responses/edit-settings";
import {
  advance,
  afterApprovalEdit,
  approveForEveryone,
  decide,
  pendingFor,
  runApprovalJobs,
  startApproval,
} from "@/domains/approvals/engine";
import { saveFlow, editorFlow } from "@/domains/approvals/manage";
import {
  responseApprovalPanel,
  reviewPage,
  statusPage,
  statusPageEditLink,
  timeline as approvalTimeline,
} from "@/domains/approvals/pages";
import { decisionToken, statusToken } from "@/domains/approvals/tokens";
import { trashResponses } from "@/domains/trash";
import { buildResponsesTable } from "@/domains/responses/dashboard";
import { resolveEntitlements } from "@/domains/billing/entitlements";
import { createTestLink } from "@/domains/testing/links";
import { DEFAULT_TEST_SETTINGS } from "@/domains/testing/settings";

vi.mock("server-only", () => ({}));

/**
 * Approvals (P3 spec 26) against the real database (migration 147): the
 * spec's acceptance checks — conditional steps, one decision from two
 * presses, comments, changes and a new round, reminders and timeouts,
 * self-approval skipped, the status page, the plan limit, and
 * approval.decided once per decision.
 */
const admin: SupabaseClient<Database> = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
let ownerId: string;
let kabirId: string;
let workspaceId: string;
const kabir = `kabir-${runId}@example.com`;
const finance = [`meera-${runId}@example.com`, `fatima-${runId}@example.com`];
const director = `director-${runId}@example.com`;

const sent: OutgoingEmail[] = [];
const send: Send = async (email) => {
  sent.push(email);
  return { ok: true };
};
const deps = { send };

const schema = {
  schemaVersion: 1,
  meta: { title: "Purchase request" },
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
      id: "q_dept",
      type: "single_select",
      order: 2,
      label: "Department",
      required: true,
      settings: {
        options: [
          { id: "sales", label: "Sales" },
          { id: "legal", label: "Legal" },
        ],
      },
    },
    {
      id: "q_amount",
      type: "number",
      order: 3,
      label: "Amount",
      required: true,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

const over50k = {
  type: "compare",
  left: { type: "answer", questionId: "q_amount" },
  op: "gt",
  right: { type: "literal", value: 50000 },
};

const flowInput = (extra: Record<string, unknown> = {}) => ({
  enabled: true,
  steps: [
    {
      name: "Department head",
      approvers: [{ kind: "from_answer", questionId: "q_dept", map: { Sales: kabir } }],
    },
    {
      name: "Finance",
      mode: "all",
      approvers: finance.map((email) => ({ kind: "email", email })),
      runWhen: over50k,
    },
    {
      name: "Director",
      approvers: [{ kind: "email", email: director }],
      runWhen: over50k,
    },
  ],
  ...extra,
});

async function plan(id: string) {
  const { data } = await admin.from("plans").select("entitlements").eq("id", id).single();
  return resolveEntitlements(data!.entitlements, null);
}

async function newForm(input = flowInput()) {
  const { data: form, error } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Purchase request",
      slug: `appr-${runId}-${crypto.randomUUID().slice(0, 6)}`,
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
  const saved = await saveFlow(
    admin,
    {
      workspaceId,
      formId: form.id,
      userId: ownerId,
      entitlements: await plan("pro"),
      questionIds: new Set(schema.questions.map((q) => q.id)),
      memberIds: new Set([ownerId, kabirId]),
    },
    input,
  );
  expect(saved).toMatchObject({ ok: true });
  return form.id;
}

async function submit(
  formId: string,
  answers: Record<string, unknown>,
  test?: { linkId: string; target: "live" },
) {
  const { responseId } = await startResponse(admin, formId, test ? { test } : {});
  const done = await completeResponse(
    admin,
    responseId,
    0,
    "q_amount",
    answers as never,
    crypto.randomUUID(),
  );
  expect(done.ok).toBe(true);
  return responseId;
}

const answers = (amount: number, extra: Record<string, unknown> = {}) => ({
  q_name: "Arjun Nair",
  q_email: `arjun-${runId}@example.com`,
  q_dept: "sales",
  q_amount: amount,
  ...extra,
});

async function rows(responseId: string) {
  const { data } = await admin
    .from("approval_decisions")
    .select("*")
    .eq("response_id", responseId)
    .order("created_at");
  return data ?? [];
}

async function state(responseId: string) {
  const { data } = await admin
    .from("responses")
    .select("approval_status, approval_step, approval_round")
    .eq("id", responseId)
    .single();
  return data!;
}

const pendingOf = async (responseId: string, email: string) =>
  (await rows(responseId)).find(
    (r) => r.status === "pending" && r.approver_email === email,
  );

beforeAll(async () => {
  const make = async (email: string) => {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: crypto.randomUUID(),
      email_confirm: true,
    });
    if (error) throw error;
    return data.user.id;
  };
  ownerId = await make(`appr-owner-${runId}@example.com`);
  kabirId = await make(kabir);
  const { data: ws } = await admin
    .from("workspaces")
    .insert({
      name: "Acme Digital",
      slug: `appr-${runId}`,
      owner_id: ownerId,
      plan_id: "pro",
    })
    .select("id")
    .single();
  workspaceId = ws!.id;
  await admin.from("workspace_members").upsert([
    { workspace_id: workspaceId, user_id: ownerId, role: "owner", permissions: {} },
    { workspace_id: workspaceId, user_id: kabirId, role: "editor", permissions: {} },
  ]);
}, 60_000);

afterAll(async () => {
  await admin.from("workspaces").delete().eq("id", workspaceId);
  await admin.auth.admin.deleteUser(ownerId);
  await admin.auth.admin.deleteUser(kabirId);
});

describe("approvals", () => {
  it("sends a small request to Kabir only and a large one through every step", async () => {
    const formId = await newForm();
    const small = await submit(formId, answers(38000));
    sent.length = 0;
    const started = await startApproval(admin, small, deps);
    expect(started?.statusUrl).toContain(`/a/${statusToken(small)}`);
    expect((await rows(small)).map((r) => r.approver_email)).toEqual([kabir]);
    expect(sent.map((e) => e.to[0])).toEqual([kabir]);
    expect(sent[0].html).toContain("/review/");

    const row = (await pendingOf(small, kabir))!;
    expect(
      await decide(
        admin,
        {
          decisionId: row.id,
          decision: "approved",
          comment: "",
          shareComment: false,
          actorId: null,
        },
        deps,
      ),
    ).toMatchObject({ ok: true, responseStatus: "approved" });
    // Steps 2 and 3 don't run under ₹50,000: logged skipped.
    const skipped = (await rows(small)).filter((r) => r.status === "skipped");
    expect(skipped.map((r) => r.step_position)).toEqual([2, 3]);
    expect(sent.some((e) => e.subject.startsWith("Approved"))).toBe(true);

    const big = await submit(formId, answers(240000));
    await startApproval(admin, big, deps);
    const k = (await pendingOf(big, kabir))!;
    await decide(
      admin,
      {
        decisionId: k.id,
        decision: "approved",
        comment: "",
        shareComment: false,
        actorId: null,
      },
      deps,
    );
    expect(await state(big)).toMatchObject({
      approval_status: "in_review",
      approval_step: 2,
    });
    // "Everyone approves": one approval waits for the other.
    const m = (await pendingOf(big, finance[0]))!;
    await decide(
      admin,
      {
        decisionId: m.id,
        decision: "approved",
        comment: "",
        shareComment: false,
        actorId: null,
      },
      deps,
    );
    expect((await state(big)).approval_step).toBe(2);
    const f = (await pendingOf(big, finance[1]))!;
    await decide(
      admin,
      {
        decisionId: f.id,
        decision: "approved",
        comment: "",
        shareComment: false,
        actorId: null,
      },
      deps,
    );
    expect((await state(big)).approval_step).toBe(3);
    const page = await statusPage(admin, statusToken(big));
    expect(page.state === "ok" && page.where).toBe("Step 3 of 3: Director");
    // Never an email on the respondent's page.
    expect(JSON.stringify(page)).not.toContain("@example.com");
    const d = (await pendingOf(big, director))!;
    await decide(
      admin,
      {
        decisionId: d.id,
        decision: "approved",
        comment: "",
        shareComment: false,
        actorId: null,
      },
      deps,
    );
    expect((await state(big)).approval_status).toBe("approved");

    // The export: the status, when, and each step's decision.
    const csv = await buildResponsesTable(admin, formId, "completed", {});
    expect(csv.columns).toEqual(
      expect.arrayContaining([
        "Approval",
        "Approval decided at (UTC)",
        "Step 1 decision",
        "Step 2 decision",
        "Step 3 decision",
      ]),
    );
    const bigRow = csv.rows.find(
      (r) => r["Step 3 decision"] === `Approved by ${director}`,
    )!;
    expect(bigRow.Approval).toBe("Approved");
    expect(bigRow["Step 2 decision"]).toBe(
      `Approved by ${finance[0]}; Approved by ${finance[1]}`,
    );
    const smallRow = csv.rows.find((r) => r["Step 2 decision"] === "Skipped")!;
    expect(smallRow["Step 1 decision"]).toBe(`Approved by ${kabir}`);
  });

  it("decides nothing on opening a link, and once for two presses", async () => {
    const formId = await newForm(
      flowInput({
        steps: [
          {
            name: "Finance",
            mode: "any",
            approvers: finance.map((email) => ({ kind: "email", email })),
          },
        ],
      }),
    );
    const id = await submit(formId, answers(1000));
    await startApproval(admin, id, deps);
    const [a, b] = await rows(id);
    // A mail scanner opening the link: a page, nothing decided.
    const opened = await reviewPage(admin, decisionToken(a.id));
    expect(opened.state).toBe("decide");
    expect((await rows(id)).every((r) => r.status === "pending")).toBe(true);

    const results = await Promise.all([
      decide(
        admin,
        {
          decisionId: a.id,
          decision: "approved",
          comment: "",
          shareComment: false,
          actorId: null,
        },
        deps,
      ),
      decide(
        admin,
        {
          decisionId: b.id,
          decision: "approved",
          comment: "",
          shareComment: false,
          actorId: null,
        },
        deps,
      ),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const late = results.find((r) => !r.ok);
    expect(late).toMatchObject({ status: 409 });
    expect(!late!.ok && late!.message).toMatch(
      /already approved this step at \d\d:\d\d\. No decision is needed from you\./,
    );
    expect((await rows(id)).filter((r) => r.status === "approved")).toHaveLength(1);
    // The other link now says so.
    const after = await reviewPage(admin, decisionToken(b.id));
    expect(after.state).toBe("done");
  });

  it("needs a comment to reject, and fires approval.decided once per decision", async () => {
    const formId = await newForm();
    const { data: endpoint } = await admin
      .from("webhook_endpoints")
      .insert({
        form_id: formId,
        kind: "webhook",
        url: "http://127.0.0.1:9/hook",
        enabled: true,
        config: { events: ["approval.decided"] } as Json,
        signing_secret: "s".repeat(32),
      })
      .select("id")
      .single();
    const id = await submit(formId, answers(1000));
    await startApproval(admin, id, deps);
    const row = (await pendingOf(id, kabir))!;
    expect(
      await decide(
        admin,
        {
          decisionId: row.id,
          decision: "rejected",
          comment: "no",
          shareComment: true,
          actorId: null,
        },
        deps,
      ),
    ).toEqual({
      ok: false,
      status: 400,
      message: "Add a comment of at least 5 characters",
    });
    sent.length = 0;
    await decide(
      admin,
      {
        decisionId: row.id,
        decision: "rejected",
        comment: "Over budget this quarter",
        shareComment: true,
        actorId: null,
      },
      deps,
    );
    await decide(
      admin,
      {
        decisionId: row.id,
        decision: "rejected",
        comment: "Over budget this quarter",
        shareComment: true,
        actorId: null,
      },
      deps,
    );
    expect((await state(id)).approval_status).toBe("rejected");
    const { data: deliveries } = await admin
      .from("webhook_deliveries")
      .select("event_type, payload")
      .eq("endpoint_id", endpoint!.id);
    expect(deliveries).toHaveLength(1);
    expect(deliveries![0].event_type).toBe("approval.decided");
    expect(
      (deliveries![0].payload as { approval: { status: string; step: number } }).approval,
    ).toMatchObject({
      status: "rejected",
      step: 1,
    });
    // The respondent hears, with the shared comment.
    const mail = sent.find((e) => e.to[0] === `arjun-${runId}@example.com`)!;
    expect(mail.subject).toContain("Not approved");
    expect(mail.text).toContain("Over budget this quarter");
  });

  it("asks for changes, sends an edit link, and starts round 2 at the same step", async () => {
    const formId = await newForm();
    const id = await submit(formId, answers(240000));
    await startApproval(admin, id, deps);
    const k = (await pendingOf(id, kabir))!;
    await decide(
      admin,
      {
        decisionId: k.id,
        decision: "approved",
        comment: "",
        shareComment: false,
        actorId: null,
      },
      deps,
    );
    const m = (await pendingOf(id, finance[0]))!;
    sent.length = 0;
    await decide(
      admin,
      {
        decisionId: m.id,
        decision: "changes_requested",
        comment: "Attach the quote please",
        shareComment: true,
        actorId: null,
      },
      deps,
    );
    expect(await state(id)).toMatchObject({
      approval_status: "changes_requested",
      approval_step: 2,
    });
    const mail = sent.find((e) => e.to[0] === `arjun-${runId}@example.com`)!;
    expect(mail.text).toContain("Change your answers");
    const token = /\/e\/([A-Za-z0-9_-]{43})/.exec(mail.text)![1];
    // Works although the form doesn't offer edits.
    const opened = await resolveEditLink(admin, token);
    expect(opened.ok).toBe(true);
    const out = await updateFromEditLink(admin, token, {
      version: 1,
      answers: answers(230000),
    });
    expect(out.ok).toBe(true);
    sent.length = 0;
    if (out.ok) {
      await afterRespondentEdit(
        admin,
        {
          responseId: id,
          formId,
          version: out.version,
          changed: out.changed,
          before: out.before,
          after: out.after,
          settings: EditSettings.parse({
            enabled: true,
            notify: false,
            integrations: false,
          }),
        },
        { send },
      );
    }
    expect(await state(id)).toMatchObject({
      approval_status: "in_review",
      approval_round: 2,
      approval_step: 2,
    });
    const round2 = (await rows(id)).filter((r) => r.round === 2);
    expect(round2.map((r) => r.approver_email).sort()).toEqual([...finance].sort());
    expect(sent[0].subject).toContain("Updated after your comment");
    // Round 1 stays in the history.
    expect(
      (await rows(id)).some((r) => r.round === 1 && r.status === "changes_requested"),
    ).toBe(true);
    // An edit nobody asked for during review runs the step again.
    await afterApprovalEdit(admin, id, deps);
    const { data: events } = await admin
      .from("approval_events")
      .select("kind")
      .eq("response_id", id);
    expect(events!.map((e) => e.kind)).toContain("edited");
  });

  it("reminds at 24, 72 and 120 hours and tells the owners once at 7 days", async () => {
    const formId = await newForm();
    const id = await submit(formId, answers(1000));
    await startApproval(admin, id, deps);
    const row = (await pendingOf(id, kabir))!;
    const t0 = new Date(row.created_at).getTime();
    const at = (h: number) => ({ send, now: new Date(t0 + h * 3_600_000 + 60_000) });
    const reminders = async () =>
      (
        await admin
          .from("approval_decisions")
          .select("reminders_sent")
          .eq("id", row.id)
          .single()
      ).data!.reminders_sent;
    await runApprovalJobs(admin, at(23));
    expect(await reminders()).toBe(0);
    await runApprovalJobs(admin, at(24));
    await runApprovalJobs(admin, at(24));
    expect(await reminders()).toBe(1);
    await runApprovalJobs(admin, at(72));
    expect(await reminders()).toBe(2);
    await runApprovalJobs(admin, at(120));
    expect(await reminders()).toBe(3);
    sent.length = 0;
    await runApprovalJobs(admin, at(168));
    await runApprovalJobs(admin, at(169));
    const owner = sent.filter(
      (e) => e.subject === "An approval is waiting" && e.text.includes(id),
    );
    expect(owner).toHaveLength(1);
  });

  it("skips a respondent who is also the approver, and says why", async () => {
    const formId = await newForm(
      flowInput({
        steps: [
          {
            name: "Team",
            approvers: [
              { kind: "email", email: kabir },
              { kind: "email", email: director },
            ],
          },
        ],
      }),
    );
    const id = await submit(formId, answers(1000, { q_email: kabir }));
    await startApproval(admin, id, deps);
    const all = await rows(id);
    expect(all.find((r) => r.approver_email === kabir)).toMatchObject({
      status: "skipped",
      note: "Skipped: they gave this response",
    });
    expect(all.find((r) => r.approver_email === director)?.status).toBe("pending");
  });

  it("lets a member decide on the response page and an admin override", async () => {
    const formId = await newForm(
      flowInput({
        steps: [{ name: "Head", approvers: [{ kind: "member", userId: kabirId }] }],
      }),
    );
    const id = await submit(formId, answers(1000));
    await startApproval(admin, id, deps);
    const mine = await pendingFor(admin, id, { userId: kabirId, email: kabir });
    expect(mine?.approver_user_id).toBe(kabirId);
    expect(
      await pendingFor(admin, id, { userId: ownerId, email: "x@example.com" }),
    ).toBeNull();
    expect(
      await approveForEveryone(
        admin,
        id,
        { actorId: ownerId, reason: "Urgent order" },
        deps,
      ),
    ).toBe(true);
    expect((await state(id)).approval_status).toBe("approved");
  });

  it("cancels when the response goes to Trash, and removes a member who leaves", async () => {
    const formId = await newForm(
      flowInput({
        steps: [
          {
            name: "Head",
            approvers: [{ kind: "member", userId: kabirId }],
            backupEmail: director,
          },
        ],
      }),
    );
    const a = await submit(formId, answers(1000));
    await startApproval(admin, a, deps);
    await trashResponses(admin, {
      workspaceId,
      formId,
      responseIds: [a],
      actor: { userId: ownerId, name: "Owner" },
    });
    const { data: trashed } = await admin
      .from("approval_events")
      .select("kind")
      .eq("response_id", a);
    // The response row is in Trash now; its events went with it.
    expect(trashed ?? []).toHaveLength(0);

    const b = await submit(formId, answers(1000));
    await startApproval(admin, b, deps);
    await admin
      .from("workspace_members")
      .delete()
      .eq("workspace_id", workspaceId)
      .eq("user_id", kabirId);
    expect((await rows(b)).find((r) => r.approver_user_id === kabirId)?.status).toBe(
      "removed",
    );
    sent.length = 0;
    await runApprovalJobs(admin, deps);
    expect((await rows(b)).find((r) => r.approver_email === director)?.status).toBe(
      "pending",
    );
    expect(sent.map((e) => e.to[0])).toContain(director);
    await admin.from("workspace_members").insert({
      workspace_id: workspaceId,
      user_id: kabirId,
      role: "editor",
      permissions: {},
    });
  });

  it("keeps Pro to 3 steps, and running responses on their version", async () => {
    const formId = await newForm();
    const id = await submit(formId, answers(1000));
    await startApproval(admin, id, deps);
    const four = flowInput();
    four.steps.push({
      name: "CEO",
      approvers: [{ kind: "email", email: director }],
    } as never);
    const refused = await saveFlow(
      admin,
      {
        workspaceId,
        formId,
        userId: ownerId,
        entitlements: await plan("pro"),
        questionIds: new Set(schema.questions.map((q) => q.id)),
        memberIds: new Set([ownerId, kabirId]),
      },
      four,
    );
    expect(refused).toEqual({
      ok: false,
      message: "Pro allows 3 steps. Business allows 10.",
    });
    const changed = flowInput();
    changed.steps[0].name = "Team lead";
    const saved = await saveFlow(
      admin,
      {
        workspaceId,
        formId,
        userId: ownerId,
        entitlements: await plan("pro"),
        questionIds: new Set(schema.questions.map((q) => q.id)),
        memberIds: new Set([ownerId, kabirId]),
      },
      changed,
    );
    expect(saved).toEqual({ ok: true, version: 2, newVersion: true });
    expect((await editorFlow(admin, formId)).onEarlierVersion).toBe(1);
    // The running response keeps its step names.
    const page = await reviewPage(admin, decisionToken((await pendingOf(id, kabir))!.id));
    expect(page.state === "decide" && page.stepName).toBe("Department head");
    await advance(admin, id, deps);
  });

  it("lets Starter turn a flow off, but not edit or turn it on (HF-110)", async () => {
    const formId = await newForm();
    const ctx = async (id: string) => ({
      workspaceId,
      formId,
      userId: ownerId,
      entitlements: await plan(id),
      questionIds: new Set(schema.questions.map((q) => q.id)),
      memberIds: new Set([ownerId, kabirId]),
    });
    const on = flowInput();
    const enabled = await saveFlow(admin, await ctx("starter"), on);
    expect(enabled).toEqual({
      ok: false,
      message: "Approvals aren't included in your plan. Available on Pro and up.",
    });
    // Saved on Pro, then the plan drops to Starter.
    expect(await saveFlow(admin, await ctx("pro"), on)).toMatchObject({ ok: true });
    const before = await editorFlow(admin, formId);
    const edited = flowInput({ enabled: false, timeoutDays: 30 });
    edited.steps[0].name = "Renamed on Starter";
    expect(await saveFlow(admin, await ctx("starter"), edited)).toMatchObject({
      ok: true,
      newVersion: false,
    });
    const after = await editorFlow(admin, formId);
    expect(after.flow.enabled).toBe(false);
    expect(after.flow.steps.map((st) => st.name)).toEqual(
      before.flow.steps.map((st) => st.name),
    );
    expect(after.flow.timeoutDays).toBe(before.flow.timeoutDays);
  });

  it("HF-112/113: tests start none; steps that don't apply are skipped; the status page offers the edit", async () => {
    const formId = await newForm();
    const made = await createTestLink(admin, {
      workspaceId,
      formId,
      name: "Checks",
      target: "live",
      expiry: "24h",
      settings: DEFAULT_TEST_SETTINGS,
      createdBy: ownerId,
    });
    if (!made.ok) throw new Error(made.message);
    const test = await submit(formId, answers(1000), { linkId: made.id, target: "live" });
    expect(await startApproval(admin, test, deps)).toBeNull();
    expect((await state(test)).approval_status).toBe("none");

    const small = await submit(formId, answers(1000));
    await startApproval(admin, small, deps);
    const k = (await pendingOf(small, kabir))!;
    const review = await reviewPage(admin, decisionToken(k.id));
    expect(review.state === "decide" && [review.step, review.steps]).toEqual([1, 1]);
    const status = await statusPage(admin, statusToken(small));
    expect(status.state === "ok" && status.where).toBe("Step 1 of 1: Department head");
    expect(status.state === "ok" && status.steps.map((s) => s.state)).toEqual([
      "current",
      "skipped",
      "skipped",
    ]);
    expect(status.state === "ok" && status.editUrl).toBeNull();
    // The owner's box counts the same way and lists the skipped steps
    // (round-two retest HF-113).
    const panel = await responseApprovalPanel(admin, small, {
      userId: ownerId,
      email: "owner-not-an-approver@example.com",
    });
    expect(panel?.where).toBe("Step 1 of 1: Department head");
    expect(panel?.skippedSteps).toHaveLength(2);

    // Once the flow got past them they're in the history, by name, and
    // not listed a second time (round-four retest).
    const done = await submit(formId, answers(1000));
    await startApproval(admin, done, deps);
    await decide(
      admin,
      {
        decisionId: (await pendingOf(done, kabir))!.id,
        decision: "approved",
        comment: "",
        shareComment: false,
        actorId: null,
      },
      deps,
    );
    const finished = await responseApprovalPanel(admin, done, {
      userId: ownerId,
      email: "owner-not-an-approver@example.com",
    });
    expect(finished?.status).toBe("approved");
    expect(finished?.skippedSteps).toEqual([]);
    expect(
      finished?.history
        .filter((h) => h.stepSkipped)
        .map((h) => h.text)
        .sort(),
    ).toEqual(
      panel!.skippedSteps
        .map((name) => `${name} · Skipped: its condition wasn't met`)
        .sort(),
    );

    await decide(
      admin,
      {
        decisionId: k.id,
        decision: "changes_requested",
        comment: "Add the quote please",
        shareComment: true,
        actorId: null,
      },
      deps,
    );
    const asked = await statusPage(admin, statusToken(small));
    expect(asked.state === "ok" && asked.editUrl).toBe(`/a/${statusToken(small)}/edit`);
    const link = await statusPageEditLink(admin, statusToken(small));
    expect(link).not.toBeNull();
    expect((await resolveEditLink(admin, link!.token)).ok).toBe(true);
    expect(await statusPageEditLink(admin, "x".repeat(43))).toBeNull();
    // The decision is in the history the response's timeline shows.
    const history = await approvalTimeline(admin, small, { names: true });
    expect(history.some((h) => /changes/i.test(h.text))).toBe(true);
  });
});
