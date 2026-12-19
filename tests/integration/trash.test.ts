import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import {
  deleteResponseForever,
  deleteTrashItemForever,
  listTrash,
  purgeExpiredTrash,
  restoreTrashItem,
  trashFolder,
  trashForm,
  trashResponses,
} from "@/domains/trash";

// Trash cancels signing requests (P3 spec 28), whose module is server-only.
vi.mock("server-only", () => ({}));

/**
 * Trash (P1 spec 11) against the real database: forms, folders and
 * responses go to Trash and come back as they were; members see what
 * their role allows; nothing in Trash is visible through a member's
 * session; the daily job deletes what has waited 30 days.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin: SupabaseClient<Database> = createClient<Database>(
  url,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
const rawSchema = {
  schemaVersion: 1,
  meta: { title: "Site visit" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [
    {
      id: "email",
      type: "email",
      order: 0,
      label: "Email",
      required: true,
      settings: {},
    },
  ],
  logic: [],
};

type Person = { id: string; client: SupabaseClient<Database> };
let owner: Person;
let editor: Person;
let otherEditor: Person;
let viewer: Person;
let workspaceId: string;

async function person(prefix: string): Promise<Person> {
  const email = `${prefix}-${runId}@example.com`;
  const password = `Pw-${crypto.randomUUID()}`;
  const { data } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  const client = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  await client.auth.signInWithPassword({ email, password });
  return { id: data.user!.id, client };
}

let formCounter = 0;
async function form(title: string, folderId: string | null = null) {
  formCounter += 1;
  const { data } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title,
      slug: `trash-${runId}-${formCounter}`,
      created_by: owner.id,
      folder_id: folderId,
    })
    .select("id, slug")
    .single();
  await admin.rpc("publish_form_version", {
    target_form_id: data!.id,
    compiled_schema: rawSchema as unknown as Json,
  });
  const { data: version } = await admin
    .from("form_versions")
    .select("id")
    .eq("form_id", data!.id)
    .eq("status", "published")
    .single();
  return { id: data!.id, slug: data!.slug, versionId: version!.id };
}

/** A completed response with an answer, a fingerprint, an upload row
 * and a timeline event. */
async function response(f: { id: string; versionId: string }, email: string) {
  const { data } = await admin
    .from("responses")
    .insert({
      form_id: f.id,
      form_version_id: f.versionId,
      status: "completed",
      completed_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  const id = data!.id;
  await admin
    .from("answers")
    .insert({ response_id: id, question_id: "email", value: email });
  await admin.from("response_fingerprints").insert({
    response_id: id,
    form_id: f.id,
    kind: "q:email",
    fingerprint: "a".repeat(63) + String(formCounter % 10),
  });
  await admin.from("uploads").insert({
    response_id: id,
    question_id: "email",
    storage_path: `trash-test/${runId}/${id}.txt`,
    original_filename: "proof.txt",
    mime_type: "text/plain",
    size_bytes: 4,
  });
  return id;
}

const actor = () => ({ userId: editor.id, name: "Rahul M." });

async function usage(): Promise<number> {
  const { data } = await admin
    .from("usage_counters")
    .select("value")
    .eq("workspace_id", workspaceId)
    .eq("metric", "completed_responses");
  return (data ?? []).reduce((sum, r) => sum + Number(r.value), 0);
}

beforeAll(async () => {
  owner = await person("trash-owner");
  editor = await person("trash-editor");
  otherEditor = await person("trash-editor2");
  viewer = await person("trash-viewer");
  const { data: ws } = await admin
    .from("workspaces")
    .insert({ name: "Kiran Realty", slug: `trash-${runId}`, owner_id: owner.id })
    .select("id")
    .single();
  workspaceId = ws!.id;
  await admin.from("workspace_members").insert([
    { workspace_id: workspaceId, user_id: owner.id, role: "owner" },
    { workspace_id: workspaceId, user_id: editor.id, role: "editor" },
    { workspace_id: workspaceId, user_id: otherEditor.id, role: "editor" },
    { workspace_id: workspaceId, user_id: viewer.id, role: "viewer" },
  ]);
}, 60_000);

afterAll(async () => {
  if (workspaceId) await admin.from("workspaces").delete().eq("id", workspaceId);
  for (const p of [owner, editor, otherEditor, viewer])
    if (p?.id) await admin.auth.admin.deleteUser(p.id);
});

describe("a form in Trash", () => {
  it("goes offline, holds its slug, hides from members, and shows to the right people", async () => {
    const f = await form("Kharadi launch: site visit RSVP");
    await response(f, "anita@example.com");
    // An unfinished one is counted apart, as the forms list does (HF-45).
    await admin.from("responses").insert({
      form_id: f.id,
      form_version_id: f.versionId,
      status: "partial",
    });
    const result = await trashForm(admin, {
      workspaceId,
      formId: f.id,
      actor: actor(),
    });
    expect(result.ok).toBe(true);

    const { data: row } = await admin
      .from("forms")
      .select("deleted_at, deleted_by")
      .eq("id", f.id)
      .single();
    expect(row!.deleted_at).not.toBeNull();
    expect(row!.deleted_by).toBe(editor.id);
    // Its link stops: nothing published.
    const { count: published } = await admin
      .from("form_versions")
      .select("id", { count: "exact", head: true })
      .eq("form_id", f.id)
      .eq("status", "published");
    expect(published).toBe(0);

    // No other form can take the slug while it waits.
    const { error: taken } = await admin.from("forms").insert({
      workspace_id: workspaceId,
      title: "Copycat",
      slug: f.slug,
      created_by: owner.id,
    });
    expect(taken?.code).toBe("23505");

    // Row-level security hides it, and its responses, from members.
    const { data: seenForm } = await owner.client
      .from("forms")
      .select("id")
      .eq("id", f.id);
    expect(seenForm).toEqual([]);
    const { data: seenResponses } = await owner.client
      .from("responses")
      .select("id")
      .eq("form_id", f.id);
    expect(seenResponses).toEqual([]);

    // Admins see the workspace's Trash; the editor who deleted it sees
    // it; another editor and a viewer don't.
    const forOwner = await listTrash(owner.client, workspaceId);
    expect(forOwner.find((i) => i.formId === f.id)).toMatchObject({
      kind: "form",
      responseCount: 1,
      unfinishedCount: 1,
      daysLeft: 30,
      deletedByName: "Rahul M.",
    });
    expect(
      (await listTrash(editor.client, workspaceId)).some((i) => i.formId === f.id),
    ).toBe(true);
    expect(
      (await listTrash(otherEditor.client, workspaceId)).some((i) => i.formId === f.id),
    ).toBe(false);
    expect(await listTrash(viewer.client, workspaceId)).toEqual([]);

    // Trashed responses are the service role's alone.
    const { data: direct } = await owner.client
      .from("trashed_responses")
      .select("response_id");
    expect(direct ?? []).toEqual([]);
  });

  it("goes all at once or not at all: a failure part way leaves it live and listed", async () => {
    // QA retest (16 Dec 2026): "Form moved to Trash", then "Couldn't
    // delete. Nothing was removed." with the form left offline. Force the
    // last step to fail: a leftover Trash item for the same form.
    const f = await form("Wakad open house");
    const { data: stale } = await admin
      .from("trash_items")
      .insert({ workspace_id: workspaceId, kind: "form", form_id: f.id, name: "stale" })
      .select("id")
      .single();
    await expect(
      trashForm(admin, { workspaceId, formId: f.id, actor: actor() }),
    ).rejects.toBeTruthy();
    const { data: still } = await admin
      .from("forms")
      .select("deleted_at")
      .eq("id", f.id)
      .single();
    expect(still?.deleted_at).toBeNull();
    const { data: version } = await admin
      .from("form_versions")
      .select("status")
      .eq("id", f.versionId)
      .single();
    expect(version?.status).toBe("published");

    // Without it, the same delete goes through; through the API there's
    // no person, only the key's name.
    await admin.from("trash_items").delete().eq("id", stale!.id);
    const result = await trashForm(admin, {
      workspaceId,
      formId: f.id,
      actor: { userId: null, name: "API key: Zapier" },
    });
    expect(result.ok).toBe(true);
    const { data: item } = await admin
      .from("trash_items")
      .select("deleted_by, deleted_by_name")
      .eq("form_id", f.id)
      .single();
    expect(item).toEqual({ deleted_by: null, deleted_by_name: "API key: Zapier" });
    // A second delete finds nothing to delete.
    expect(await trashForm(admin, { workspaceId, formId: f.id, actor: actor() })).toEqual(
      { ok: false, message: "Form not found." },
    );
  });

  it("comes back as an unpublished draft with its responses, integrations off with a note", async () => {
    const f = await form("Old brochure request");
    const responseId = await response(f, "rahul@example.com");
    await admin.from("webhook_endpoints").insert({
      form_id: f.id,
      url: "https://hooks.example.invalid/brochure",
      signing_secret: `whsec_${runId}`,
      kind: "webhook",
      config: { events: ["form.deleted"] } as Json,
    });
    const trashed = await trashForm(admin, { workspaceId, formId: f.id, actor: actor() });
    expect(trashed.ok).toBe(true);
    // form.deleted was queued for the endpoint that chose it.
    const { data: queued } = await admin
      .from("webhook_deliveries")
      .select("event_type, payload")
      .eq("event_type", "form.deleted")
      .contains("payload", { formId: f.id });
    expect(queued?.length).toBe(1);

    const item = (await listTrash(owner.client, workspaceId)).find(
      (i) => i.formId === f.id,
    )!;
    const restored = await restoreTrashItem(admin, item.id);
    expect(restored).toMatchObject({
      ok: true,
      kind: "form",
      reconnect: ["Webhook to hooks.example.invalid"],
    });

    const { data: back } = await admin
      .from("forms")
      .select("deleted_at, reconnect_after_restore")
      .eq("id", f.id)
      .single();
    expect(back!.deleted_at).toBeNull();
    expect(back!.reconnect_after_restore).toEqual(["Webhook to hooks.example.invalid"]);
    const { count: published } = await admin
      .from("form_versions")
      .select("id", { count: "exact", head: true })
      .eq("form_id", f.id)
      .eq("status", "published");
    expect(published).toBe(0);
    const { data: hook } = await admin
      .from("webhook_endpoints")
      .select("enabled")
      .eq("form_id", f.id)
      .single();
    expect(hook!.enabled).toBe(false);
    const { data: kept } = await owner.client
      .from("responses")
      .select("id")
      .eq("id", responseId);
    expect(kept).toHaveLength(1);
    expect(
      (await listTrash(owner.client, workspaceId)).some((i) => i.id === item.id),
    ).toBe(false);
  });
});

describe("responses in Trash", () => {
  it("leave every query, stop blocking repeats, and come back whole without counting again", async () => {
    const f = await form("Monsoon offer survey");
    const a = await response(f, "a@example.com");
    const b = await response(f, "b@example.com");
    const { error: eventError } = await admin.from("response_events").insert({
      response_id: a,
      kind: "status_changed",
      detail: { to: "contacted" } as Json,
    });
    expect(eventError).toBeNull();
    const before = await usage();

    const moved = await trashResponses(admin, {
      workspaceId,
      formId: f.id,
      responseIds: [a, b, crypto.randomUUID()],
      actor: actor(),
    });
    expect(moved).toMatchObject({ ok: true, count: 2 });
    for (const table of [
      "responses",
      "answers",
      "response_fingerprints",
      "uploads",
    ] as const) {
      const column = table === "responses" ? "id" : "response_id";
      const { count } = await admin
        .from(table)
        .select("*", { count: "exact", head: true })
        .in(column, [a, b]);
      expect(count, table).toBe(0);
    }

    const item = (await listTrash(owner.client, workspaceId)).find(
      (i) => i.kind === "responses" && i.formId === f.id,
    )!;
    expect(item.responseCount).toBe(2);
    const restored = await restoreTrashItem(admin, item.id);
    expect(restored).toMatchObject({ ok: true, kind: "responses", responseCount: 2 });

    const { data: answers } = await admin
      .from("answers")
      .select("response_id, value")
      .in("response_id", [a, b]);
    expect(answers).toHaveLength(2);
    const { count: prints } = await admin
      .from("response_fingerprints")
      .select("*", { count: "exact", head: true })
      .in("response_id", [a, b]);
    expect(prints).toBe(2);
    const { count: uploads } = await admin
      .from("uploads")
      .select("*", { count: "exact", head: true })
      .in("response_id", [a, b]);
    expect(uploads).toBe(2);
    const { data: events } = await admin
      .from("response_events")
      .select("kind")
      .eq("response_id", a)
      .eq("kind", "status_changed");
    expect(events).toHaveLength(1);
    // Counted in the month they were first sent, not again.
    expect(await usage()).toBe(before);
  });

  it("asks to bring the form back too when it's in Trash", async () => {
    const f = await form("Open house registration");
    const r = await response(f, "c@example.com");
    await trashResponses(admin, {
      workspaceId,
      formId: f.id,
      responseIds: [r],
      actor: actor(),
    });
    await trashForm(admin, { workspaceId, formId: f.id, actor: actor() });
    const item = (await listTrash(owner.client, workspaceId)).find(
      (i) => i.kind === "responses" && i.formId === f.id,
    )!;

    const asked = await restoreTrashItem(admin, item.id);
    expect(asked).toMatchObject({ ok: false, code: "form_in_trash" });
    const done = await restoreTrashItem(admin, item.id, { withForm: true });
    expect(done).toMatchObject({ ok: true, responseCount: 1 });
    const { data: back } = await admin
      .from("forms")
      .select("deleted_at")
      .eq("id", f.id)
      .single();
    expect(back!.deleted_at).toBeNull();
    expect(
      (await listTrash(owner.client, workspaceId)).some((i) => i.formId === f.id),
    ).toBe(false);
  });

  it("can be deleted for good one at a time (the API's permanent delete)", async () => {
    const f = await form("Permanent");
    const r = await response(f, "d@example.com");
    const s = await response(f, "e@example.com");
    await trashResponses(admin, {
      workspaceId,
      formId: f.id,
      responseIds: [r, s],
      actor: actor(),
    });
    expect(await deleteResponseForever(admin, workspaceId, r)).toBe(true);
    expect(await deleteResponseForever(admin, crypto.randomUUID(), s)).toBe(false);
    const item = (await listTrash(owner.client, workspaceId)).find(
      (i) => i.kind === "responses" && i.formId === f.id,
    )!;
    expect(item.responseCount).toBe(1);
  });
});

describe("a folder in Trash", () => {
  it("takes its forms with it and brings them back", async () => {
    const { data: folder } = await admin
      .from("folders")
      .insert({ workspace_id: workspaceId, name: "Kharadi" })
      .select("id")
      .single();
    const f1 = await form("Kharadi one", folder!.id);
    const f2 = await form("Kharadi two", folder!.id);
    const result = await trashFolder(admin, {
      workspaceId,
      folderId: folder!.id,
      actor: actor(),
    });
    expect(result.ok).toBe(true);
    const { data: hidden } = await owner.client
      .from("forms")
      .select("id")
      .in("id", [f1.id, f2.id]);
    expect(hidden).toEqual([]);
    const { data: noFolder } = await owner.client
      .from("folders")
      .select("id")
      .eq("id", folder!.id);
    expect(noFolder).toEqual([]);

    const item = (await listTrash(owner.client, workspaceId)).find(
      (i) => i.folderId === folder!.id,
    )!;
    expect(item).toMatchObject({ kind: "folder", formCount: 2 });
    const restored = await restoreTrashItem(admin, item.id);
    expect(restored).toMatchObject({ ok: true, kind: "folder" });
    const { data: back } = await owner.client
      .from("forms")
      .select("id, folder_id")
      .in("id", [f1.id, f2.id]);
    expect(back).toHaveLength(2);
    expect(back!.every((f) => f.folder_id === folder!.id)).toBe(true);
  });

  it("deleted forever sends a form restored on its own to the top level", async () => {
    const { data: folder } = await admin
      .from("folders")
      .insert({ workspace_id: workspaceId, name: "Baner" })
      .select("id")
      .single();
    const f = await form("Baner one", folder!.id);
    await trashForm(admin, { workspaceId, formId: f.id, actor: actor() });
    await trashFolder(admin, { workspaceId, folderId: folder!.id, actor: actor() });
    const items = await listTrash(owner.client, workspaceId);
    const folderItem = items.find((i) => i.folderId === folder!.id)!;
    const formItem = items.find((i) => i.kind === "form" && i.formId === f.id)!;
    await deleteTrashItemForever(admin, folderItem.id);
    const restored = await restoreTrashItem(admin, formItem.id);
    expect(restored.ok).toBe(true);
    const { data: back } = await admin
      .from("forms")
      .select("folder_id")
      .eq("id", f.id)
      .single();
    expect(back!.folder_id).toBeNull();
  });
});

describe("the daily job", () => {
  it("deletes what has waited 30 days, and keeps the rest", async () => {
    const old = await form("Thirty-one days");
    const young = await form("Twenty-nine days");
    await trashForm(admin, { workspaceId, formId: old.id, actor: actor() });
    await trashForm(admin, { workspaceId, formId: young.id, actor: actor() });
    const day = 86_400_000;
    await admin
      .from("trash_items")
      .update({ deleted_at: new Date(Date.now() - 31 * day).toISOString() })
      .eq("form_id", old.id);
    await admin
      .from("trash_items")
      .update({ deleted_at: new Date(Date.now() - 29 * day).toISOString() })
      .eq("form_id", young.id);

    const { purged } = await purgeExpiredTrash(admin);
    expect(purged).toBeGreaterThanOrEqual(1);
    const { data: gone } = await admin.from("forms").select("id").eq("id", old.id);
    expect(gone).toEqual([]);
    const { data: kept } = await admin.from("forms").select("id").eq("id", young.id);
    expect(kept).toHaveLength(1);
  });
});
