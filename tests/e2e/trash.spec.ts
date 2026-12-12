import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { Json } from "@/lib/supabase/database.types";
import { createApiKey } from "@/domains/api/keys";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
} from "./helpers";

/**
 * Trash (P1 spec 11) through the running app: deleting a form takes its
 * link down and lists it with "30 days left"; restoring brings it back
 * as a draft; the API deletes to Trash, or for good with
 * ?permanent=true; a viewer has no Trash; on a phone a row opens a sheet.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Kiran Realty site visit" },
  theme: {},
  endings: [{ id: "end", title: "See you there", isDefault: true }],
  logic: [],
  questions: [
    { id: "q_name", type: "short_text", order: 0, label: "Your name", settings: {} },
  ],
} as unknown as FormSchemaV1;

async function seedResponse(formId: string, name: string) {
  const admin = adminClient();
  const { data: version } = await admin
    .from("form_versions")
    .select("id")
    .eq("form_id", formId)
    .eq("status", "published")
    .single();
  const { data } = await admin
    .from("responses")
    .insert({
      form_id: formId,
      form_version_id: version!.id,
      status: "completed",
      completed_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  await admin
    .from("answers")
    .insert({ response_id: data!.id, question_id: "q_name", value: name as Json });
  return data!.id;
}

async function workspaceOf(formId: string) {
  const { data } = await adminClient()
    .from("forms")
    .select("workspace_id")
    .eq("id", formId)
    .single();
  return data!.workspace_id;
}

test("a deleted form waits in Trash, its link down, and comes back as a draft", async ({
  page,
  browser,
}, testInfo) => {
  const user = await createConfirmedUser("e2e-trash");
  try {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    await seedResponse(formId, "Anita");
    await loginViaUI(page, user.email, user.password);

    await page
      .getByRole("button", { name: "Actions for “Kiran Realty site visit”" })
      .first()
      .click();
    await page.getByRole("menuitem", { name: /Delete/ }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("go to Trash for 30 days");
    await dialog.getByRole("button", { name: "Delete form" }).click();
    await expect(page.getByText("Form moved to Trash.")).toBeVisible();
    // After the 5-second Undo, it's in Trash.
    await expect
      .poll(
        async () =>
          (
            await adminClient()
              .from("forms")
              .select("deleted_at")
              .eq("id", formId)
              .single()
          ).data?.deleted_at ?? null,
        { timeout: 15_000 },
      )
      .not.toBeNull();

    // Its link says it isn't available.
    const visitor = await browser.newContext();
    const visit = await visitor.newPage();
    await visit.goto(liveLink);
    await expect(visit.getByRole("heading", { name: /isn.t available/ })).toBeVisible();
    await visitor.close();

    // Trash lists it, with its count in the sidebar.
    await page.goto("/trash");
    await expect(page.getByRole("link", { name: /Trash\s*1/ })).toBeVisible();
    const row = page.getByTestId("trash-table").getByRole("row", {
      name: /Kiran Realty site visit/,
    });
    await expect(row).toContainText("Form · 1 response");
    await expect(row).toContainText("30 days left");
    await page.screenshot({ path: testInfo.outputPath("1-trash.png") });

    await row.getByRole("button", { name: "Restore" }).click();
    await expect(
      page.getByText(
        "Kiran Realty site visit restored as a draft. Publish it to open it again.",
      ),
    ).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("2-restored.png") });
    await expect(page.getByText("Trash is empty.")).toBeVisible();
    const { data: back } = await adminClient()
      .from("forms")
      .select("deleted_at")
      .eq("id", formId)
      .single();
    expect(back!.deleted_at).toBeNull();
    const { count } = await adminClient()
      .from("form_versions")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .eq("status", "published");
    expect(count).toBe(0);
  } finally {
    await deleteUser(user.userId);
  }
});

test("the API deletes to Trash, or for good with ?permanent=true", async ({
  request,
}) => {
  const user = await createConfirmedUser("e2e-trash-api");
  try {
    const { formId } = await createPublishedForm(user, schema);
    const responseId = await seedResponse(formId, "Rahul");
    const workspaceId = await workspaceOf(formId);
    const admin = adminClient();
    await admin.from("workspaces").update({ plan_id: "business" }).eq("id", workspaceId);
    const { key } = await createApiKey(admin, {
      workspaceId,
      name: "Zapier",
      createdBy: user.userId,
      scopes: ["forms:read", "forms:write", "responses:read", "responses:write"],
    });
    const { key: readOnly } = await createApiKey(admin, {
      workspaceId,
      name: "Read only",
      createdBy: user.userId,
    });
    const auth = { Authorization: `Bearer ${key}` };

    // Deleting needs its own permission.
    const refused = await request.delete(`/api/v1/responses/${responseId}`, {
      headers: { Authorization: `Bearer ${readOnly}` },
    });
    expect(refused.status()).toBe(403);

    const gone = await request.delete(`/api/v1/responses/${responseId}`, {
      headers: auth,
    });
    expect(gone.status()).toBe(200);
    expect(await gone.json()).toMatchObject({ id: responseId, permanent: false });
    // Trashed items aren't returned.
    expect(
      (await request.get(`/api/v1/responses/${responseId}`, { headers: auth })).status(),
    ).toBe(404);
    const { data: item } = await admin
      .from("trash_items")
      .select("deleted_by_name, item_count")
      .eq("form_id", formId)
      .eq("kind", "responses")
      .single();
    expect(item).toMatchObject({ deleted_by_name: "API key “Zapier”", item_count: 1 });

    const trashed = await request.delete(`/api/v1/forms/${formId}`, { headers: auth });
    expect(trashed.status()).toBe(200);
    expect(
      (await request.get(`/api/v1/forms/${formId}`, { headers: auth })).status(),
    ).toBe(404);
    const list = (await (
      await request.get("/api/v1/forms", { headers: auth })
    ).json()) as {
      forms?: { id: string }[];
    };
    expect((list.forms ?? []).some((f) => f.id === formId)).toBe(false);

    // A second plain delete finds nothing; ?permanent=true deletes it.
    expect(
      (await request.delete(`/api/v1/forms/${formId}`, { headers: auth })).status(),
    ).toBe(404);
    const forever = await request.delete(`/api/v1/forms/${formId}?permanent=true`, {
      headers: auth,
    });
    expect(forever.status()).toBe(200);
    expect(await forever.json()).toMatchObject({ permanent: true });
    const { data: row } = await admin.from("forms").select("id").eq("id", formId);
    expect(row).toEqual([]);
  } finally {
    await deleteUser(user.userId);
  }
});

test("a viewer has no Trash", async ({ page, context, baseURL }) => {
  const owner = await createConfirmedUser("e2e-trash-owner");
  const viewer = await createConfirmedUser("e2e-trash-viewer");
  try {
    const { formId } = await createPublishedForm(owner, schema);
    const workspaceId = await workspaceOf(formId);
    await adminClient()
      .from("workspace_members")
      .insert({ workspace_id: workspaceId, user_id: viewer.userId, role: "viewer" });
    await loginViaUI(page, viewer.email, viewer.password);
    await context.addCookies([
      { name: "fc_workspace", value: workspaceId, url: baseURL! },
    ]);
    await page.goto("/dashboard");
    await expect(
      page.getByRole("link", { name: "Kiran Realty site visit" }),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /Trash/ }),
    ).toHaveCount(0);
    await page.goto("/trash");
    await page.waitForURL("**/dashboard");
  } finally {
    await deleteUser(viewer.userId);
    await deleteUser(owner.userId);
  }
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a row opens a sheet to restore or delete forever", async ({ page }, testInfo) => {
    const user = await createConfirmedUser("e2e-trash-phone");
    try {
      const { formId } = await createPublishedForm(user, schema);
      await seedResponse(formId, "Sneha");
      await seedResponse(formId, "Kiran");
      const workspaceId = await workspaceOf(formId);
      const admin = adminClient();
      await admin
        .from("forms")
        .update({ deleted_at: new Date().toISOString(), deleted_by: user.userId })
        .eq("id", formId);
      await admin
        .from("form_versions")
        .update({ status: "archived" })
        .eq("form_id", formId)
        .eq("status", "published");
      await admin.from("trash_items").insert({
        workspace_id: workspaceId,
        kind: "form",
        form_id: formId,
        name: "Old brochure request",
        item_count: 2,
        deleted_by: user.userId,
        deleted_by_name: "Rahul M.",
        deleted_at: new Date(Date.now() - 8 * 86_400_000).toISOString(),
      });

      await loginViaUI(page, user.email, user.password);
      await page.goto("/trash");
      const list = page.getByTestId("trash-list");
      await expect(list).toContainText("Form · 22 days left");
      await list.getByRole("button", { name: /Old brochure request/ }).click();
      const sheet = page.getByRole("dialog");
      await expect(sheet).toContainText("Deleted by Rahul M.");
      await expect(sheet).toContainText("2 responses");
      await expect(
        sheet.getByRole("button", { name: "Restore as a draft" }),
      ).toBeVisible();
      await expect(sheet).toContainText(
        "Delete forever removes the form, its 2 responses and its files. This can't be undone.",
      );
      await page.screenshot({ path: testInfo.outputPath("3-phone-sheet.png") });

      await sheet.getByRole("button", { name: "Delete forever" }).click();
      const confirm = page.getByRole("alertdialog");
      await expect(confirm).toContainText("Delete Old brochure request forever?");
      await confirm.getByRole("button", { name: "Delete forever" }).click();
      await expect(page.getByText("Old brochure request deleted forever.")).toBeVisible();
      await expect
        .poll(async () => (await admin.from("forms").select("id").eq("id", formId)).data)
        .toEqual([]);
    } finally {
      await deleteUser(user.userId);
    }
  });
});
