import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { completeResponse, FormNotOpenError, startResponse } from "@/domains/responses";
import { checkAvailability } from "@/domains/forms/availability";
import { sendOpeningEmails } from "@/domains/notifications/opening";
import type { OutgoingEmail, Send } from "@/domains/notifications/mailer";

vi.mock("server-only", () => ({}));

/**
 * Open on a set date (P1 spec 5) against the real database: nothing is
 * accepted before the opening (the app and the trigger of migration
 * 114), test responses still are, opening before closing is a
 * constraint, and the owner's "now open" email goes once.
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
  meta: { title: "Workshop registration" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [
    {
      id: "q1",
      type: "short_text",
      order: 0,
      label: "Name",
      required: true,
      settings: {},
    },
  ],
  logic: [],
} as unknown as Json;

let userId: string;
let email: string;
let workspaceId: string;
let formId: string;
let versionId: string;

const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

beforeAll(async () => {
  email = `opening-${runId}@example.com`;
  const { data: user, error } = await admin.auth.admin.createUser({
    email,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  userId = user.user.id;
  const { data: workspace } = await admin
    .from("workspaces")
    .insert({ name: "Opening", slug: `opening-${runId}`, owner_id: userId })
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
      title: "Workshop registration",
      slug: `opening-form-${runId}`,
      created_by: userId,
    })
    .select("id")
    .single();
  formId = form!.id;
  await admin
    .from("form_versions")
    .insert({ form_id: formId, status: "draft", version_number: 1, schema });
  const { error: publishError } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: schema,
  });
  if (publishError) throw publishError;
  const { data: live } = await admin
    .from("form_versions")
    .select("id")
    .eq("form_id", formId)
    .eq("status", "published")
    .single();
  versionId = live!.id;
}, 60_000);

afterAll(async () => {
  await admin.from("workspaces").delete().eq("id", workspaceId);
  await admin.auth.admin.deleteUser(userId);
});

beforeEach(async () => {
  await admin.from("responses").delete().eq("form_id", formId);
  await admin
    .from("forms")
    .update({ opens_at: null, closes_at: null, opened_notified_at: null })
    .eq("id", formId);
});

function recorder() {
  const sent: OutgoingEmail[] = [];
  const send: Send = async (mail) => {
    sent.push(mail);
    return { ok: true, id: "test" };
  };
  return { sent, send };
}

describe("open on a set date", () => {
  it("refuses responses before the opening, in the app and in the database", async () => {
    const opensAt = inHours(2);
    await admin.from("forms").update({ opens_at: opensAt }).eq("id", formId);

    const availability = await checkAvailability(admin, formId);
    expect(availability).toMatchObject({ open: false, reason: "scheduled" });
    await expect(startResponse(admin, formId)).rejects.toBeInstanceOf(FormNotOpenError);

    // Straight into the table, as a stale page or a bug would.
    const direct = await admin
      .from("responses")
      .insert({ form_id: formId, form_version_id: versionId });
    expect(direct.error?.message).toMatch(/form_not_open/);

    // Test responses from the builder still work.
    const preview = await admin
      .from("responses")
      .insert({ form_id: formId, form_version_id: versionId, is_preview: true })
      .select("id")
      .single();
    expect(preview.error).toBeNull();
  });

  it("refuses to complete a response started before a schedule was added", async () => {
    const { responseId } = await startResponse(admin, formId);
    await admin
      .from("forms")
      .update({ opens_at: inHours(1) })
      .eq("id", formId);
    const done = await completeResponse(
      admin,
      responseId,
      1,
      "q1",
      { q1: "Ada" },
      crypto.randomUUID(),
    );
    expect(done).toMatchObject({ ok: false, code: "form_not_open" });
  });

  it("takes responses from the opening instant", async () => {
    await admin
      .from("forms")
      .update({ opens_at: inHours(-0.01) })
      .eq("id", formId);
    const { responseId } = await startResponse(admin, formId);
    expect(responseId).toBeTruthy();
  });

  it("won't open after it closes", async () => {
    const { error } = await admin
      .from("forms")
      .update({ opens_at: inHours(5), closes_at: inHours(4) })
      .eq("id", formId);
    expect(error?.code).toBe("23514");
  });

  it("emails the owner once when it opens, and again only if the opening moves", async () => {
    const opensAt = inHours(-0.1);
    await admin.from("forms").update({ opens_at: opensAt }).eq("id", formId);
    const { sent, send } = recorder();
    await sendOpeningEmails(admin, { send });
    await sendOpeningEmails(admin, { send });
    const mine = sent.filter((m) => m.subject.includes("Workshop registration"));
    expect(mine).toHaveLength(1);
    expect(mine[0].to).toEqual([email.toLowerCase()]);
    expect(mine[0].subject).toBe("Your form “Workshop registration” is now open");

    // Moved and reached again: one more.
    await admin
      .from("forms")
      .update({ opens_at: inHours(-0.05) })
      .eq("id", formId);
    await sendOpeningEmails(admin, { send });
    expect(sent.filter((m) => m.subject.includes("Workshop registration"))).toHaveLength(
      2,
    );
  });

  it("sends nothing when the owner turned it off, or for an old opening", async () => {
    await admin
      .from("notification_settings")
      .upsert({ form_id: formId, opening_email: false }, { onConflict: "form_id" });
    await admin
      .from("forms")
      .update({ opens_at: inHours(-0.1) })
      .eq("id", formId);
    const { sent, send } = recorder();
    await sendOpeningEmails(admin, { send });
    await admin
      .from("notification_settings")
      .upsert({ form_id: formId, opening_email: true }, { onConflict: "form_id" });
    await admin
      .from("forms")
      .update({ opens_at: inHours(-48), opened_notified_at: null })
      .eq("id", formId);
    await sendOpeningEmails(admin, { send });
    expect(sent.filter((m) => m.subject.includes("Workshop registration"))).toHaveLength(
      0,
    );
  });
});
