import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  setPlan,
  waitForSaved,
} from "./helpers";

/**
 * Builder, sharing and dashboard, bug list group 8: a new question goes
 * at the end (HF-71), a rename shows on the live page at once (HF-74),
 * saved share settings reach the live page (HF-75), ?panel=theme opens
 * Design (HF-76) and forms can be deleted together (HF-78).
 */
const schema = (title: string) =>
  ({
    schemaVersion: 1,
    meta: { title },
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
        id: "q1",
        type: "short_text",
        order: 0,
        label: "First?",
        required: false,
        settings: {},
      },
      {
        id: "q2",
        type: "short_text",
        order: 1,
        label: "Second?",
        required: false,
        settings: {},
      },
      {
        id: "q3",
        type: "short_text",
        order: 2,
        label: "Third?",
        required: false,
        settings: {},
      },
    ],
  }) as unknown as FormSchemaV1;

async function draftQuestions(formId: string): Promise<{ id: string; type: string }[]> {
  const { data } = await adminClient()
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .eq("status", "draft")
    .single();
  return (data!.schema as unknown as FormSchemaV1).questions;
}

test("a question added from the list goes at the end, whatever is selected (HF-71)", async ({
  page,
}) => {
  const user = await createConfirmedUser("e2e-add-end");
  try {
    const { formId } = await createPublishedForm(user, schema("Order test"));
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page.getByRole("list", { name: "Questions" }).getByText("First?").click();
    await page.getByRole("button", { name: "Add question" }).click();
    await page.getByRole("button", { name: /^Email/ }).click();
    await waitForSaved(page);
    const questions = await draftQuestions(formId);
    expect(questions.map((q) => q.type)).toEqual([
      "short_text",
      "short_text",
      "short_text",
      "email",
    ]);
  } finally {
    await deleteUser(user.userId);
  }
});

test("?panel=theme opens Design (HF-76)", async ({ page }) => {
  const user = await createConfirmedUser("e2e-panel");
  try {
    const { formId } = await createPublishedForm(user, schema("Panel test"));
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}?panel=theme`);
    await expect(page.getByText("Type & shape")).toBeVisible();
  } finally {
    await deleteUser(user.userId);
  }
});

test("share settings and a rename reach the live page without publishing (HF-74, HF-75)", async ({
  page,
  request,
}) => {
  // Saving remakes the share card, which takes a few seconds.
  test.setTimeout(90_000);
  const user = await createConfirmedUser("e2e-seo-live");
  try {
    const { formId, liveLink } = await createPublishedForm(user, schema("Old name"));
    await setPlan(user.userId, "starter");
    await loginViaUI(page, user.email, user.password);

    // HF-75: saved share title and description are on the live page.
    await page.goto(`/forms/${formId}/settings?section=seo`);
    await page.getByLabel("Share title").fill("Book a tasting");
    await page.getByLabel("Share description").fill("Two minutes to pick a date.");
    await page.getByRole("button", { name: "Save sharing settings" }).click();
    await expect(page.getByText("It's on the live page now.")).toBeVisible({
      timeout: 30_000,
    });
    const html = await (await request.get(liveLink)).text();
    expect(html).toMatch(/<meta property="og:title" content="Book a tasting"/);
    expect(html).toMatch(
      /<meta property="og:description" content="Two minutes to pick a date."/,
    );
    // The share card is made again (the page shows it only from an https
    // address, so not on a local server).
    const { data: form } = await adminClient()
      .from("forms")
      .select("seo_live")
      .eq("id", formId)
      .single();
    expect(form!.seo_live).toMatchObject({
      title: "Book a tasting",
      cardUrl: expect.stringContaining("/cards/"),
    });

    // HF-74: renamed from the dashboard, the live tab title follows.
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Actions for “Old name”" }).first().click();
    await page.getByRole("menuitem", { name: "Rename" }).click();
    await page.getByLabel("Form name").fill("New name");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.goto(liveLink);
    await expect(page).toHaveTitle("New name");
    // The draft has it too, so the builder and its theme preview agree.
    const { data } = await adminClient()
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .eq("status", "draft")
      .single();
    expect((data!.schema as unknown as FormSchemaV1).meta.title).toBe("New name");
  } finally {
    await deleteUser(user.userId);
  }
});

test("several forms go to Trash together (HF-78)", async ({ page }) => {
  const user = await createConfirmedUser("e2e-bulk-delete");
  try {
    const a = await createPublishedForm(user, schema("Bulk one"));
    const b = await createPublishedForm(user, schema("Bulk two"));
    await createPublishedForm(user, schema("Bulk keep"));
    await loginViaUI(page, user.email, user.password);
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await page.getByRole("checkbox", { name: "Select Bulk one" }).first().check();
    await page.getByRole("checkbox", { name: "Select Bulk two" }).first().check();
    await page
      .getByRole("toolbar", { name: "Selected forms" })
      .getByRole("button", { name: "Delete" })
      .click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("Moved 2 forms to Trash.")).toBeVisible();
    const { data } = await adminClient()
      .from("forms")
      .select("id, deleted_at")
      .in("id", [a.formId, b.formId]);
    expect(data!.every((f) => f.deleted_at !== null)).toBe(true);
    await expect(
      page.getByRole("link", { name: "Bulk keep" }).filter({ visible: true }),
    ).toHaveCount(1);
    await expect(
      page.getByRole("link", { name: "Bulk one" }).filter({ visible: true }),
    ).toHaveCount(0);
  } finally {
    await deleteUser(user.userId);
  }
});
