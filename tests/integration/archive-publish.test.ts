import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Json } from "@/lib/supabase/database.types";
import { archiveForm, restoreForm } from "@/domains/forms/queries";
import { publishedVersionNumber } from "@/domains/forms/versions/history";
import { admin, canRunLocally, person, type Person } from "./staff-helpers";

vi.mock("server-only", () => ({}));

/**
 * QA run 17: an archived form can't be published (FC17-01), restoring it
 * always brings it back unpublished, and published versions are numbered
 * from 1 in publish order everywhere (FC15-24).
 */
const runId = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
const describeLocal = canRunLocally ? describe : describe.skip;

const schema = {
  schemaVersion: 1,
  meta: { title: "Archive" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [
    {
      id: "q1",
      type: "short_text",
      order: 0,
      label: "Name",
      required: false,
      settings: {},
    },
  ],
  logic: [],
} as unknown as Json;

describeLocal("archive, publish and version numbers", () => {
  let owner: Person;
  let workspaceId: string;
  let formId: string;
  const publish = () =>
    admin.rpc("publish_form_version", {
      target_form_id: formId,
      compiled_schema: schema,
    });
  const liveVersion = async () =>
    (
      await admin
        .from("form_versions")
        .select("id")
        .eq("form_id", formId)
        .eq("status", "published")
        .maybeSingle()
    ).data;

  beforeAll(async () => {
    owner = await person("archive-owner", runId, { mfa: false });
    const { data: ws, error } = await owner.client.rpc("create_workspace_with_owner", {
      workspace_name: `Archive ${runId}`,
      workspace_slug: `archive-${runId}`,
    });
    if (error) throw error;
    workspaceId = ws.id;
    const { data: form } = await admin
      .from("forms")
      .insert({
        workspace_id: workspaceId,
        title: "A",
        slug: `a-${runId}`,
        created_by: owner.id,
      })
      .select("id")
      .single();
    formId = form!.id;
    await admin
      .from("form_versions")
      .insert({ form_id: formId, status: "draft", version_number: 1, schema });
  }, 60_000);

  afterAll(async () => {
    if (workspaceId) await admin.from("workspaces").delete().eq("id", workspaceId);
    if (owner) await admin.auth.admin.deleteUser(owner.id);
  });

  it("numbers published versions from 1, in publish order", async () => {
    expect((await publish()).error).toBeNull();
    const first = await liveVersion();
    expect(await publishedVersionNumber(admin, formId, first!.id)).toBe(1);
    expect((await publish()).error).toBeNull();
    const second = await liveVersion();
    expect(await publishedVersionNumber(admin, formId, second!.id)).toBe(2);
    // The earlier one keeps its number.
    expect(await publishedVersionNumber(admin, formId, first!.id)).toBe(1);
  });

  it("refuses to publish an archived form, and restores it unpublished", async () => {
    expect(await archiveForm(owner.client, formId)).toMatchObject({ ok: true });
    expect(await liveVersion()).toBeNull();
    const refused = await publish();
    expect(refused.error?.message).toMatch(/archived/);
    expect(await liveVersion()).toBeNull();

    expect(await restoreForm(owner.client, formId)).toMatchObject({ ok: true });
    expect(await liveVersion()).toBeNull();
    // Published again once restored.
    expect((await publish()).error).toBeNull();
    expect(await liveVersion()).not.toBeNull();
  });
});
