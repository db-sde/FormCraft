import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { OutgoingEmail, Send } from "@/domains/notifications/mailer";
import { completeResponse, startResponse } from "@/domains/responses";
import { resolveEntitlements } from "@/domains/billing/entitlements";
import { saveFlow } from "@/domains/approvals/manage";
import { decide, startApproval } from "@/domains/approvals/engine";
import { issuePortalEditLink, resolveEditLink } from "@/domains/responses/edits";
import {
  checkCode,
  loadPortal,
  requestCode,
  sessionFor,
  type Portal,
} from "@/domains/portal/portal";
import {
  listSubmissions,
  ownDocument,
  submissionDetail,
} from "@/domains/portal/submissions";
import { runPortalCron, savePortal, signEveryoneOut } from "@/domains/portal/manage";
import { newSessionToken } from "@/domains/portal/tokens";
import { _resetRateLimitStateForTests } from "@/domains/abuse/rate-limit";

vi.mock("server-only", () => ({}));
process.env.APP_SECRET ??= "integration-app-secret-for-portal-0123456789";

/**
 * Respondent portals (P3 spec 31) against the real database (migration
 * 150): signing in with a code, the same answer for strangers, wrong
 * and expired codes, the list across two forms, approval status,
 * documents, Edit, someone else's response, hidden answers, sessions
 * and the plan dropping.
 */
const admin: SupabaseClient<Database> = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
let ownerId: string;
let workspaceId: string;
let slug: string;
const priya = `priya.shah-${runId}@gmail.com`;
const rohan = `rohan-${runId}@example.com`;
const principal = `principal-${runId}@example.com`;
const finance = `finance-${runId}@example.com`;

const sent: OutgoingEmail[] = [];
const send: Send = async (email) => {
  sent.push(email);
  return { ok: true, id: `msg-${sent.length}` };
};
const deps = { send, padMs: 0 };

const admission = {
  schemaVersion: 1,
  meta: { title: "Admission application 2027" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_child",
      type: "short_text",
      order: 0,
      label: "Child's full name",
      required: true,
      settings: {},
    },
    {
      id: "q_parent",
      type: "email",
      order: 1,
      label: "Parent email",
      required: true,
      settings: {},
    },
    {
      id: "q_notes",
      type: "short_text",
      order: 2,
      label: "Internal notes",
      required: false,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;
const transport = {
  ...admission,
  meta: { title: "Transport request" },
  questions: [
    {
      id: "q_route",
      type: "short_text",
      order: 0,
      label: "Route",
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
  ],
} as unknown as FormSchemaV1;
const staff = {
  ...admission,
  meta: { title: "Staff leave request" },
  questions: [
    {
      id: "q_reason",
      type: "short_text",
      order: 0,
      label: "Reason",
      required: true,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

async function plan(id: string) {
  const { data } = await admin.from("plans").select("entitlements").eq("id", id).single();
  return resolveEntitlements(data!.entitlements, null);
}

async function newForm(schema: FormSchemaV1, title: string) {
  const { data: form, error } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title,
      slug: `portal-${runId}-${crypto.randomUUID().slice(0, 6)}`,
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

async function submit(formId: string, answers: Record<string, unknown>, last: string) {
  const { responseId } = await startResponse(admin, formId);
  const done = await completeResponse(
    admin,
    responseId,
    0,
    last,
    answers as never,
    crypto.randomUUID(),
  );
  expect(done.ok).toBe(true);
  return responseId;
}

const codeIn = (email: OutgoingEmail) => /\b(\d{6})\b/.exec(email.text)?.[1] ?? "";

async function portal(): Promise<Portal> {
  return (await loadPortal(admin, { slug }))!;
}

/** Each sign-in here is a fresh hour: clears the code limits and the minute between codes. */
async function freshLimits() {
  _resetRateLimitStateForTests();
  await admin.from("rate_limits").delete().like("key", "portal-%");
  await admin
    .from("portal_codes")
    .update({ created_at: new Date(Date.now() - 120_000).toISOString() })
    .eq("workspace_id", workspaceId);
}

async function signIn(email: string) {
  await freshLimits();
  sent.length = 0;
  const p = await portal();
  expect(await requestCode(admin, p, email, "49.36.0.1", deps)).toEqual({ ok: true });
  const mail = sent.find((m) => m.to.includes(email.toLowerCase()));
  expect(mail).toBeDefined();
  const token = newSessionToken();
  const result = await checkCode(admin, p, {
    email,
    code: codeIn(mail!),
    keep: true,
    token,
    ip: "49.36.0.1",
    userAgent: "vitest",
  });
  expect(result.ok).toBe(true);
  const session = await sessionFor(admin, p, token.token);
  expect(session?.email).toBe(email.toLowerCase());
  return { p, session: session!, token: token.token };
}

let admissionId: string;
let transportId: string;
let staffId: string;
const ids: Record<string, string> = {};

beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({
    email: `portal-owner-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = data.user.id;
  slug = `greenfield-${runId}`;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({ name: "Greenfield School", slug, owner_id: ownerId, plan_id: "business" })
    .select("id")
    .single();
  workspaceId = ws!.id;
  await admin
    .from("workspace_members")
    .upsert([
      { workspace_id: workspaceId, user_id: ownerId, role: "owner", permissions: {} },
    ]);
  admissionId = await newForm(admission, "Admission application 2027");
  transportId = await newForm(transport, "Transport request");
  staffId = await newForm(staff, "Staff leave request");
  // Admissions has a 3-step approval flow.
  const saved = await saveFlow(
    admin,
    {
      workspaceId,
      formId: admissionId,
      userId: ownerId,
      entitlements: await plan("business"),
      questionIds: new Set(admission.questions.map((q) => q.id)),
      memberIds: new Set([ownerId]),
    },
    {
      enabled: true,
      steps: [
        { name: "Admissions office", approvers: [{ kind: "email", email: principal }] },
        { name: "Principal", approvers: [{ kind: "email", email: principal }] },
        { name: "Finance", approvers: [{ kind: "email", email: finance }] },
      ],
    },
  );
  expect(saved).toMatchObject({ ok: true });
  // Responses that exist before the forms join (filled in by the backfill).
  ids.first = await submit(
    admissionId,
    { q_child: "Aarav Shah", q_parent: priya, q_notes: "Sibling discount" },
    "q_notes",
  );
  ids.transport = await submit(
    transportId,
    { q_route: "Aundh route", q_email: ` ${priya.toUpperCase()} ` },
    "q_email",
  );
  ids.rohan = await submit(
    admissionId,
    { q_child: "Kabir Mehta", q_parent: rohan },
    "q_notes",
  );
}, 60_000);

afterAll(async () => {
  await admin.from("workspaces").delete().eq("id", workspaceId);
  await admin.auth.admin.deleteUser(ownerId);
});

describe("respondent portals", () => {
  it("can't turn on without a form, then joins two forms and fills in whose responses they are", async () => {
    const settings = {
      enabled: true,
      name: "Greenfield School",
      welcome: null,
      helpEmail: "admissions@greenfieldschool.in",
      sessionDays: 7,
      sharedComputers: false,
    };
    expect(await savePortal(admin, workspaceId, { settings, forms: [] }, true)).toEqual({
      ok: false,
      message: "Add at least one form to the portal.",
    });
    const noEmail = await savePortal(
      admin,
      workspaceId,
      {
        settings,
        forms: [
          {
            formId: staffId,
            identityQuestionId: "q_reason",
            showAnswers: true,
            hiddenQuestionIds: [],
            showStatus: true,
            showDocuments: true,
          },
        ],
      },
      true,
    );
    expect(noEmail).toEqual({
      ok: false,
      message:
        "Staff leave request: Add an email question so we know whose response it is.",
    });
    expect(
      await savePortal(
        admin,
        workspaceId,
        { settings: { ...settings }, forms: [] },
        false,
      ),
    ).toMatchObject({
      ok: false,
      message: "The respondent portal is available on Business and up.",
    });
    const saved = await savePortal(
      admin,
      workspaceId,
      {
        settings,
        forms: [
          {
            formId: admissionId,
            identityQuestionId: "q_parent",
            showAnswers: true,
            hiddenQuestionIds: ["q_notes"],
            showStatus: true,
            showDocuments: true,
          },
          {
            formId: transportId,
            identityQuestionId: "q_email",
            showAnswers: true,
            hiddenQuestionIds: [],
            showStatus: true,
            showDocuments: false,
          },
        ],
      },
      true,
    );
    expect(saved).toMatchObject({ ok: true, turnedOn: true, formsChanged: true });
    const { data } = await admin
      .from("responses")
      .select("id, identity_email")
      .in("id", [ids.first, ids.transport, ids.rohan]);
    const byId = new Map((data ?? []).map((r) => [r.id, r.identity_email]));
    expect(byId.get(ids.first)).toBe(priya);
    // Trimmed and lowercased; nothing else.
    expect(byId.get(ids.transport)).toBe(priya);
    expect(byId.get(ids.rohan)).toBe(rohan);
  });

  it("a stranger gets the same answer and no email; a code signs Priya in", async () => {
    // New responses get their email from the trigger.
    ids.third = await submit(
      admissionId,
      { q_child: "Anaya Shah", q_parent: priya },
      "q_notes",
    );
    sent.length = 0;
    const p = await portal();
    expect(
      await requestCode(admin, p, `nobody-${runId}@example.com`, "49.36.0.2", deps),
    ).toEqual({ ok: true });
    expect(sent).toHaveLength(0);
    const { session } = await signIn(priya);
    expect(sent[0].subject).toBe("Your sign-in code for Greenfield School");
    const list = await listSubmissions(admin, p, session);
    expect(list.total).toBe(3);
    const rows = [...list.attention, ...list.rest];
    expect(rows.map((r) => r.id)).toEqual([ids.third, ids.transport, ids.first]);
    expect(rows.map((r) => r.statusLabel)).toEqual(["Received", "Received", "Received"]);
    expect(rows.some((r) => r.id === ids.rohan)).toBe(false);
  });

  it("refuses the 6th try even with the right code, and a code after 10 minutes", async () => {
    sent.length = 0;
    const p = await portal();
    await freshLimits();
    await requestCode(admin, p, priya, "49.36.0.3", deps);
    const code = codeIn(sent[0]);
    const wrong = code === "000000" ? "111111" : "000000";
    const attempt = (c: string) =>
      checkCode(admin, p, {
        email: priya,
        code: c,
        keep: true,
        token: newSessionToken(),
        ip: null,
        userAgent: null,
      });
    expect(await attempt(wrong)).toMatchObject({
      ok: false,
      message: "That code isn't right. 4 tries left.",
    });
    for (let i = 0; i < 3; i++) await attempt(wrong);
    expect(await attempt(wrong)).toMatchObject({
      ok: false,
      message: "Too many wrong codes. Ask for a new one.",
    });
    expect(await attempt(code)).toMatchObject({
      ok: false,
      message: "Too many wrong codes. Ask for a new one.",
    });

    sent.length = 0;
    await freshLimits();
    await requestCode(admin, p, priya, "49.36.0.3", deps);
    const late = codeIn(sent[0]);
    await admin
      .from("portal_codes")
      .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
      .eq("workspace_id", workspaceId)
      .is("used_at", null)
      .is("cancelled_at", null);
    expect(await attempt(late)).toMatchObject({
      ok: false,
      message: "That code has expired. We can send you a new one.",
    });
  });

  it("shows In review with the step, then Approved after the decision", async () => {
    const { p, session } = await signIn(priya);
    await startApproval(admin, ids.first, { send });
    const pending = async (email: string) =>
      (
        await admin
          .from("approval_decisions")
          .select("id")
          .eq("response_id", ids.first)
          .eq("approver_email", email)
          .eq("status", "pending")
          .maybeSingle()
      ).data;
    await decide(
      admin,
      {
        decisionId: (await pending(principal))!.id,
        decision: "approved",
        comment: "",
        shareComment: false,
        actorId: null,
      },
      { send },
    );
    let detail = (await submissionDetail(admin, p, session, ids.first))!;
    expect(detail.statusLabel).toBe("In review");
    expect(detail.where).toBe("Step 2 of 3: Principal");
    expect(detail.steps!.map((s) => s.state)).toEqual(["done", "current", "waiting"]);
    for (const who of [principal, finance]) {
      await decide(
        admin,
        {
          decisionId: (await pending(who))!.id,
          decision: "approved",
          comment: "",
          shareComment: false,
          actorId: null,
        },
        { send },
      );
    }
    detail = (await submissionDetail(admin, p, session, ids.first))!;
    expect(detail.statusLabel).toBe("Approved");
    expect(detail.edit).toEqual({
      ok: false,
      why: "This was decided, so it can't be changed.",
    });
  });

  it("never sends a hidden answer, and someone else's response is not found", async () => {
    const { p, session } = await signIn(priya);
    const detail = (await submissionDetail(admin, p, session, ids.first))!;
    expect(detail.answers.map((a) => a.label)).toEqual([
      "Child's full name",
      "Parent email",
    ]);
    expect(JSON.stringify(detail)).not.toContain("Sibling discount");
    expect(await submissionDetail(admin, p, session, ids.rohan)).toBeNull();
  });

  it("lists documents marked for respondents only, and only for their own response", async () => {
    const { p, session } = await signIn(priya);
    const template = async (name: string, respondentDownload: boolean) =>
      (
        await admin
          .from("document_templates")
          .insert({
            workspace_id: workspaceId,
            form_id: admissionId,
            name,
            kind: "html",
            html: "<p>{{answer.parent_email}}</p>",
            settings: { respondentDownload } as Json,
          })
          .select("id")
          .single()
      ).data!.id;
    const shown = await template("Interview slot letter", true);
    const internal = await template("Internal scorecard", false);
    const doc = async (templateId: string, responseId: string, file: string) => {
      const { data, error } = await admin
        .from("generated_documents")
        .insert({
          workspace_id: workspaceId,
          form_id: admissionId,
          response_id: responseId,
          document_template_id: templateId,
          template_name: file,
          template_version: 1,
          format: "pdf",
          file_name: `${file}.pdf`,
          status: "ready",
          storage_path: `${workspaceId}/${crypto.randomUUID()}.pdf`,
          size_bytes: 52_000,
          made_by: "manual",
        })
        .select("id")
        .single();
      if (error) throw error;
      return data.id;
    };
    const letter = await doc(shown, ids.third, "Interview slot letter");
    await doc(internal, ids.third, "Internal scorecard");
    const rohans = await doc(shown, ids.rohan, "Interview slot letter");
    const detail = (await submissionDetail(admin, p, session, ids.third))!;
    expect(detail.documentFiles.map((d) => d.name)).toEqual([
      "Interview slot letter.pdf",
    ]);
    expect(await ownDocument(admin, p, session, letter)).not.toBeNull();
    expect(await ownDocument(admin, p, session, rohans)).toBeNull();
  });

  it("Edit mints a 15-minute link beside the emailed one", async () => {
    await admin
      .from("forms")
      .update({
        response_edits: {
          enabled: true,
          viaEnding: true,
          viaEmail: false,
          window: "7d",
        } as Json,
      })
      .eq("id", admissionId);
    const { p, session } = await signIn(priya);
    const row = (await submissionDetail(admin, p, session, ids.third))!;
    expect(row.edit).toMatchObject({ ok: true });
    const token = await issuePortalEditLink(admin, ids.third);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await resolveEditLink(admin, token!)).toMatchObject({ ok: true });
    await admin
      .from("responses")
      .update({ portal_edit_expires_at: new Date(Date.now() - 1000).toISOString() })
      .eq("id", ids.third);
    expect(await resolveEditLink(admin, token!)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("signing everyone out, turning it off and a deleted form end what's open", async () => {
    const { p, token } = await signIn(priya);
    expect(await signEveryoneOut(admin, workspaceId)).toBeGreaterThanOrEqual(1);
    expect(await sessionFor(admin, p, token)).toBeNull();

    const again = await signIn(priya);
    await admin
      .from("forms")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", transportId);
    const list = await listSubmissions(admin, again.p, again.session);
    expect([...list.attention, ...list.rest].some((r) => r.id === ids.transport)).toBe(
      false,
    );
    await admin.from("forms").update({ deleted_at: null }).eq("id", transportId);

    // The plan drops: a warning, and the portal closes 14 days later.
    await admin.from("workspaces").update({ plan_id: "pro" }).eq("id", workspaceId);
    sent.length = 0;
    const cron = await runPortalCron(admin, { send });
    expect(cron.warned).toBeGreaterThanOrEqual(1);
    expect(sent.some((m) => /^Your respondent portal closes on /.test(m.subject))).toBe(
      true,
    );
    expect((await portal()).open).toBe(true);
    const later = new Date(Date.now() + 15 * 86_400_000);
    expect((await loadPortal(admin, { slug }, later))!.open).toBe(false);
    await admin.from("workspaces").update({ plan_id: "business" }).eq("id", workspaceId);
    await runPortalCron(admin, { send });
    expect((await loadPortal(admin, { slug }, later))!.open).toBe(true);
  });

  it("HF-114: a portal never set up is closed, the same as one turned off", async () => {
    const other = `agency-${runId}`;
    const { data: ws } = await admin
      .from("workspaces")
      .insert({
        name: "Agency client",
        slug: other,
        owner_id: ownerId,
        plan_id: "business",
      })
      .select("id")
      .single();
    try {
      const found = await loadPortal(admin, { slug: other });
      expect(found).not.toBeNull();
      expect(found!.open).toBe(false);
      expect(found!.name).toBe("Agency client");
    } finally {
      await admin.from("workspaces").delete().eq("id", ws!.id);
    }
  });
});
