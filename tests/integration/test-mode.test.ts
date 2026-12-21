import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { completeResponse, startResponse } from "@/domains/responses";
import { countAcceptedResponses } from "@/domains/forms/availability";
import {
  builderDraftLink,
  createTestLink,
  DEFAULT_TEST_SETTINGS,
  resolveTestToken,
  revokeTestLink,
  TEST_LINKS_FULL,
} from "@/domains/testing/links";
import { clearTestResponses } from "@/domains/testing/responses";
import { enqueueWebhookDeliveries, SKIPPED_TEST } from "@/domains/webhooks/queries";
import { getResponseCounts, listResponses } from "@/domains/responses/dashboard";
import { listFormsForWorkspace } from "@/domains/forms/queries";

/**
 * Test or staging mode (P3 spec 55) against the real database: test
 * responses run the form for real but never count, never fill a cap and
 * reach no app unless the link says so.
 */
const admin: SupabaseClient<Database> = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const runId = crypto.randomUUID().slice(0, 8);
const question = (id: string, label: string, order: number) => ({
  id,
  type: "short_text",
  order,
  label,
  required: false,
  settings: {},
});
const schema = (questions: unknown[]) =>
  ({
    schemaVersion: 1,
    meta: { title: "Test mode" },
    theme: {},
    endings: [{ id: "end", title: "Thanks", isDefault: true }],
    questions,
    logic: [],
  }) as unknown as Json;

let userId: string;
let workspaceId: string;
let formId: string;

beforeAll(async () => {
  const { data: user, error } = await admin.auth.admin.createUser({
    email: `test-mode-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  userId = user.user.id;
  const { data: workspace } = await admin
    .from("workspaces")
    .insert({ name: "Test mode", slug: `test-mode-${runId}`, owner_id: userId })
    .select("id")
    .single();
  workspaceId = workspace!.id;
  await admin
    .from("workspace_members")
    .insert({ workspace_id: workspaceId, user_id: userId, role: "owner" });
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Test mode",
      slug: `test-mode-form-${runId}`,
      created_by: userId,
    })
    .select("id")
    .single();
  formId = form!.id;
  const live = schema([question("q1", "Name", 0)]);
  await admin
    .from("form_versions")
    .insert({ form_id: formId, status: "draft", version_number: 1, schema: live });
  const { error: publishError } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: live,
  });
  if (publishError) throw publishError;
}, 60_000);

afterAll(async () => {
  if (workspaceId) await admin.from("workspaces").delete().eq("id", workspaceId);
  if (userId) await admin.auth.admin.deleteUser(userId);
});

beforeEach(async () => {
  await admin.from("responses").delete().eq("form_id", formId);
  await admin.from("form_test_links").delete().eq("form_id", formId);
  await admin.from("forms").update({ response_cap: null }).eq("id", formId);
});

async function link(target: "live" | "draft" = "live", settings = DEFAULT_TEST_SETTINGS) {
  const made = await createTestLink(admin, {
    workspaceId,
    formId,
    name: `Checks ${target}`,
    target,
    expiry: "24h",
    settings,
    createdBy: userId,
  });
  if (!made.ok) throw new Error(made.message);
  return made;
}

const submit = (responseId: string, answers: Record<string, unknown> = { q1: "Ada" }) =>
  completeResponse(admin, responseId, 1, "q1", answers, crypto.randomUUID());

async function usage(): Promise<number> {
  const { data } = await admin
    .from("usage_counters")
    .select("value")
    .eq("workspace_id", workspaceId)
    .eq("metric", "completed_responses");
  return (data ?? []).reduce((n, r) => n + Number(r.value), 0);
}

describe("test links", () => {
  it("resolves a working link's token, and nothing once revoked", async () => {
    const made = await link();
    expect((await resolveTestToken(admin, made.token))?.id).toBe(made.id);
    expect(await resolveTestToken(admin, "x".repeat(43))).toBeNull();
    expect(await revokeTestLink(admin, workspaceId, made.id)).toBe(true);
    expect(await resolveTestToken(admin, made.token)).toBeNull();
    // Only the hash is stored.
    const { data } = await admin
      .from("form_test_links")
      .select("token_hash")
      .eq("id", made.id)
      .single();
    expect(data?.token_hash).not.toContain(made.token);
  });

  it("allows five working links per form", async () => {
    for (let i = 0; i < 5; i++) await link();
    const sixth = await createTestLink(admin, {
      workspaceId,
      formId,
      name: "Sixth",
      target: "live",
      expiry: "24h",
      settings: DEFAULT_TEST_SETTINGS,
      createdBy: userId,
    });
    expect(sixth).toEqual({ ok: false, message: TEST_LINKS_FULL });
  });

  it('"Test the draft" replaces the member\'s earlier builder link', async () => {
    const first = await builderDraftLink(admin, { workspaceId, formId, userId });
    const second = await builderDraftLink(admin, { workspaceId, formId, userId });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(await resolveTestToken(admin, first.token)).toBeNull();
    expect((await resolveTestToken(admin, second.token))?.target).toBe("draft");
  });
});

describe("test responses", () => {
  it("are marked, never count toward usage, and can't be unmarked", async () => {
    const made = await link();
    const before = await usage();
    const { responseId } = await startResponse(admin, formId, {
      test: { linkId: made.id, target: "live" },
    });
    expect((await submit(responseId)).ok).toBe(true);
    const { data: row } = await admin
      .from("responses")
      .select("is_test, is_preview, test_link_id, form_revision, status")
      .eq("id", responseId)
      .single();
    expect(row).toEqual({
      is_test: true,
      is_preview: true,
      test_link_id: made.id,
      form_revision: "v1",
      status: "completed",
    });
    expect(await usage()).toBe(before);
    const { error } = await admin
      .from("responses")
      .update({ is_test: false, is_preview: false })
      .eq("id", responseId);
    expect(error).not.toBeNull();
  });

  it("go through a full form and never take a place under its cap", async () => {
    await admin.from("forms").update({ response_cap: 1 }).eq("id", formId);
    const real = await startResponse(admin, formId);
    expect((await submit(real.responseId)).ok).toBe(true);
    const made = await link();
    for (let i = 0; i < 3; i++) {
      const { responseId } = await startResponse(admin, formId, {
        test: { linkId: made.id, target: "live" },
      });
      expect((await submit(responseId)).ok).toBe(true);
    }
    expect(await countAcceptedResponses(admin, formId)).toBe(1);
    // A real respondent is still refused.
    await expect(startResponse(admin, formId)).rejects.toMatchObject({ reason: "full" });
  });

  it("test the draft, recording its revision", async () => {
    await admin
      .from("form_versions")
      .update({ schema: schema([question("q1", "Name", 0), question("q2", "New", 1)]) })
      .eq("form_id", formId)
      .eq("status", "draft");
    const { data: draft } = await admin
      .from("form_versions")
      .select("id, revision")
      .eq("form_id", formId)
      .eq("status", "draft")
      .single();
    const made = await link("draft");
    const { responseId, formVersionId } = await startResponse(admin, formId, {
      test: { linkId: made.id, target: "draft" },
    });
    expect(formVersionId).toBe(draft!.id);
    expect((await submit(responseId, { q1: "Ada", q2: "Only in the draft" })).ok).toBe(
      true,
    );
    const { data } = await admin
      .from("responses")
      .select("form_revision")
      .eq("id", responseId)
      .single();
    expect(data?.form_revision).toBe(`draft:${draft!.revision}`);
  });

  it("are kept apart on Responses and cleared on their own", async () => {
    const real = await startResponse(admin, formId);
    await submit(real.responseId);
    const made = await link();
    const test = await startResponse(admin, formId, {
      test: { linkId: made.id, target: "live" },
    });
    await submit(test.responseId);

    const counts = await getResponseCounts(admin, formId);
    expect(counts.completed).toBe(1);
    expect(counts.test).toBe(1);
    // The dashboard's form card counts live responses only (round-two retest).
    const card = (await listFormsForWorkspace(admin, workspaceId)).find(
      (f) => f.id === formId,
    );
    expect(card?.responseCount).toBe(counts.completed);
    // Numbers (retest HF-45): the live response has one (an earlier test
    // here deleted one, so it may not be 1), a test gets none.
    const { data: numbered } = await admin
      .from("responses")
      .select("id, number")
      .in("id", [real.responseId, test.responseId]);
    const numberOf = new Map((numbered ?? []).map((r) => [r.id, r.number]));
    expect(numberOf.get(real.responseId)).toBeGreaterThanOrEqual(1);
    expect(numberOf.get(test.responseId)).toBeNull();
    const ids = async (kind?: "test" | "all") =>
      (
        await listResponses(admin, formId, { page: 1, view: "completed", kind })
      ).items.map((i) => i.id);
    expect(await ids()).toEqual([real.responseId]);
    expect(await ids("test")).toEqual([test.responseId]);
    expect((await ids("all")).sort()).toEqual([real.responseId, test.responseId].sort());

    // HF-123: how many, and how many were finished (what the dialog counted).
    expect(await clearTestResponses(admin, formId)).toEqual({ deleted: 1, finished: 1 });
    expect(await ids("all")).toEqual([real.responseId]);
  });

  it("reach webhooks only when the link sends them", async () => {
    const { data: endpoint, error } = await admin
      .from("webhook_endpoints")
      .insert({
        form_id: formId,
        url: "https://example.com/hook",
        signing_secret: "whsec_test",
        enabled: true,
      })
      .select("id")
      .single();
    if (error) throw error;
    try {
      const quiet = await link();
      const a = await startResponse(admin, formId, {
        test: { linkId: quiet.id, target: "live" },
      });
      await submit(a.responseId);
      await enqueueWebhookDeliveries(admin, a.responseId);
      const { data: skipped } = await admin
        .from("webhook_deliveries")
        .select("status, last_error")
        .eq("response_id", a.responseId)
        .single();
      expect(skipped).toEqual({ status: "skipped", last_error: SKIPPED_TEST });

      const loud = await link("live", { ...DEFAULT_TEST_SETTINGS, webhooks: true });
      const b = await startResponse(admin, formId, {
        test: { linkId: loud.id, target: "live" },
      });
      await submit(b.responseId);
      await enqueueWebhookDeliveries(admin, b.responseId);
      const { data: sent } = await admin
        .from("webhook_deliveries")
        .select("status, payload")
        .eq("response_id", b.responseId)
        .single();
      expect(sent?.status).toBe("pending");
      expect((sent?.payload as { test?: boolean }).test).toBe(true);
    } finally {
      await admin.from("webhook_endpoints").delete().eq("id", endpoint.id);
    }
  });
});
