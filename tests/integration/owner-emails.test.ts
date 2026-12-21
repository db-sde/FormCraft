import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { completeResponse, startResponse } from "@/domains/responses";
import type { Send } from "@/domains/notifications/mailer";

vi.mock("server-only", () => ({}));
const { enqueueOwnerEmails, dispatchOwnerEmails, requeueOwnerEmails } =
  await import("@/domains/notifications/owner-queue");
const { formsWithEmailWarning } = await import("@/domains/notifications/health");

/**
 * P0-8 against the real database: one queued email per response and
 * recipient, retried while the provider is down, sent once when it's
 * back, and a form badge that follows the latest attempt only.
 */
const admin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
const ownerEmail = `owner-emails-${runId}@example.com`;
const schema = {
  schemaVersion: 1,
  meta: { title: "Owner emails" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [
    {
      id: "name",
      type: "short_text",
      order: 0,
      label: "Your name",
      required: true,
      settings: {},
    },
  ],
  logic: [],
} as unknown as Json;

let userId: string;
let workspaceId: string;
let formId: string;

async function completed() {
  const { responseId } = await startResponse(admin, formId);
  await completeResponse(
    admin,
    responseId,
    1,
    "end",
    { name: "Asha" },
    crypto.randomUUID(),
    {},
  );
  return responseId;
}

const log = async (responseId: string) =>
  (
    await admin
      .from("owner_email_log")
      .select("id, status, attempts, last_error, provider_message_id, next_attempt_at")
      .eq("response_id", responseId)
  ).data ?? [];

/** Makes a retry due now. */
const due = (responseId: string) =>
  admin
    .from("owner_email_log")
    .update({ next_attempt_at: new Date(Date.now() - 1000).toISOString() })
    .eq("response_id", responseId);

beforeAll(async () => {
  const { data: user } = await admin.auth.admin.createUser({
    email: ownerEmail,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  userId = user!.user!.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({ name: "Owner emails", slug: `owner-emails-${runId}`, owner_id: userId })
    .select("id")
    .single();
  workspaceId = ws!.id;
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Owner emails",
      slug: `owner-emails-${runId}`,
      created_by: userId,
    })
    .select("id")
    .single();
  formId = form!.id;
  await admin
    .from("form_versions")
    .insert({ form_id: formId, status: "draft", version_number: 1, schema });
  const { error } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: schema,
  });
  if (error) throw error;
});

afterAll(async () => {
  if (workspaceId) await admin.from("workspaces").delete().eq("id", workspaceId);
  if (userId) await admin.auth.admin.deleteUser(userId);
  await admin.from("email_suppressions").delete().eq("email", ownerEmail);
});

describe("new-response emails to the owner (P0-8)", () => {
  it("queues one email per recipient, once", async () => {
    const id = await completed();
    expect((await enqueueOwnerEmails(admin, id)).queued).toBe(1);
    expect((await enqueueOwnerEmails(admin, id)).queued).toBe(0);
    const rows = await log(id);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("queued");
  });

  it("retries while the provider is down, then fails with a reason and badges the form", async () => {
    const id = await completed();
    await enqueueOwnerEmails(admin, id);
    const down: Send = async () => ({ ok: false, error: "Service unavailable" });
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      await due(id);
      const r = await dispatchOwnerEmails(admin, { responseId: id, send: down });
      expect(attempt < 4 ? r.retrying : r.failed).toBe(1);
      expect((await log(id))[0].status).toBe(attempt < 4 ? "retrying" : "failed");
    }
    const [row] = await log(id);
    expect(row.attempts).toBe(4);
    expect(row.last_error).toContain("Service unavailable");
    expect((await formsWithEmailWarning(admin, [formId])).has(formId)).toBe(true);
  });

  it("sends a waiting email exactly once when the provider is back, and clears the badge", async () => {
    const id = await completed();
    await enqueueOwnerEmails(admin, id);
    await dispatchOwnerEmails(admin, {
      responseId: id,
      send: async () => ({ ok: false, error: "down" }),
    });
    expect((await log(id))[0].status).toBe("retrying");

    const sent: { to: string[]; subject: string; key?: string }[] = [];
    const up: Send = async (email) => {
      sent.push({ to: email.to, subject: email.subject, key: email.idempotencyKey });
      return { ok: true, id: `msg-${runId}-${sent.length}` };
    };
    // Not due yet: nothing goes early.
    expect((await dispatchOwnerEmails(admin, { responseId: id, send: up })).sent).toBe(0);
    await due(id);
    expect((await dispatchOwnerEmails(admin, { responseId: id, send: up })).sent).toBe(1);
    await due(id);
    expect((await dispatchOwnerEmails(admin, { responseId: id, send: up })).sent).toBe(0);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toEqual([ownerEmail]);
    expect(sent[0].subject).toBe("New response to Owner emails");
    const [row] = await log(id);
    expect(row.status).toBe("sent");
    expect(row.provider_message_id).toBe(`msg-${runId}-1`);
    expect((await formsWithEmailWarning(admin, [formId])).has(formId)).toBe(false);
    const { data: status } = await admin
      .from("form_email_status")
      .select("consecutive_failures, last_success_at")
      .eq("form_id", formId)
      .single();
    expect(status!.consecutive_failures).toBe(0);
    expect(status!.last_success_at).toBeTruthy();
  });

  it("sends a failed one again on request, and a sent one only when asked again", async () => {
    const id = await completed();
    await enqueueOwnerEmails(admin, id);
    for (let i = 0; i < 4; i += 1) {
      await due(id);
      await dispatchOwnerEmails(admin, {
        responseId: id,
        send: async () => ({ ok: false }),
      });
    }
    expect((await log(id))[0].status).toBe("failed");
    await requeueOwnerEmails(admin, [id]);
    let calls = 0;
    const up: Send = async () => ({ ok: true, id: `again-${runId}-${++calls}` });
    expect((await dispatchOwnerEmails(admin, { responseId: id, send: up })).sent).toBe(1);
    // Asked again after it went out: one fresh email, however many clicks
    // land before it sends (QA FC24-02, run 24).
    await requeueOwnerEmails(admin, [id]);
    await requeueOwnerEmails(admin, [id]);
    expect((await dispatchOwnerEmails(admin, { responseId: id, send: up })).sent).toBe(1);
    expect(calls).toBe(2);
    // Nothing waits after that.
    expect((await dispatchOwnerEmails(admin, { responseId: id, send: up })).sent).toBe(0);
  });

  it("stops sending to an address that hard-bounced", async () => {
    await admin
      .from("email_suppressions")
      .insert({ email: ownerEmail, reason: "hard_bounce" });
    const id = await completed();
    await enqueueOwnerEmails(admin, id);
    let calls = 0;
    const r = await dispatchOwnerEmails(admin, {
      responseId: id,
      send: async () => ({ ok: true, id: `x-${++calls}` }),
    });
    expect(r.suppressed).toBe(1);
    expect(calls).toBe(0);
    expect((await log(id))[0].last_error).toBe(
      `We couldn't deliver to ${ownerEmail}. Check it in Integrations > Email.`,
    );
    await admin.from("email_suppressions").delete().eq("email", ownerEmail);
  });

  it("queues nothing while the form's emails are off", async () => {
    await admin
      .from("notification_settings")
      .upsert({ form_id: formId, enabled: false }, { onConflict: "form_id" });
    const id = await completed();
    expect((await enqueueOwnerEmails(admin, id)).queued).toBe(0);
    expect((await formsWithEmailWarning(admin, [formId])).has(formId)).toBe(false);
    await admin
      .from("notification_settings")
      .upsert({ form_id: formId, enabled: true }, { onConflict: "form_id" });
  });

  it("a test response's email leaves the form's status alone (round two)", async () => {
    const status = async () =>
      (
        await admin
          .from("form_email_status")
          .select("last_success_at, consecutive_failures")
          .eq("form_id", formId)
          .maybeSingle()
      ).data;
    const before = await status();
    const { createTestLink, DEFAULT_TEST_SETTINGS } =
      await import("@/domains/testing/links");
    const link = await createTestLink(admin, {
      workspaceId,
      formId,
      name: "Email check",
      target: "live",
      expiry: "24h",
      settings: DEFAULT_TEST_SETTINGS,
      createdBy: userId,
    });
    if (!link.ok) throw new Error(link.message);
    const { responseId } = await startResponse(admin, formId, {
      test: { linkId: link.id, target: "live" },
    });
    const { data: row, error } = await admin
      .from("owner_email_log")
      .insert({
        response_id: responseId,
        form_id: formId,
        workspace_id: workspaceId,
        recipient: ownerEmail,
        idempotency_key: `test-${runId}`,
      })
      .select("id")
      .single();
    if (error) throw error;
    await admin
      .from("owner_email_log")
      .update({ status: "failed", last_error: "test" })
      .eq("id", row!.id);
    await admin.from("owner_email_log").update({ status: "sent" }).eq("id", row!.id);
    expect(await status()).toEqual(before);
  });

  it("keeps the log away from other workspaces and the public", async () => {
    const anon = createClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false } },
    );
    const { data: rows } = await anon.from("owner_email_log").select("id").limit(1);
    expect(rows ?? []).toHaveLength(0);
    const { error } = await anon.from("email_suppressions").select("email").limit(1);
    expect(error).toBeTruthy();
    const { error: claim } = await anon.rpc("claim_owner_emails", { p_limit: 1 });
    expect(claim).toBeTruthy();
  });
});
