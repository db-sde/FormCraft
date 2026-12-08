import { expect, test } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
} from "./helpers";

/** QA run 24 (7-8 Dec 2026): the creator-side fixes a browser can show. */

const schema = (title: string) =>
  ({
    schemaVersion: 1,
    meta: { title },
    theme: {},
    endings: [{ id: "end", title: "Thanks", isDefault: true }],
    logic: [],
    questions: [
      {
        id: "name",
        type: "short_text",
        order: 0,
        label: "Your name",
        required: false,
        settings: {},
      },
    ],
  }) as unknown as FormSchemaV1;

test.describe("QA run 24", () => {
  test.use({ viewport: { width: 1280, height: 860 } });
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;

  test.beforeAll(async () => {
    user = await createConfirmedUser("e2e-qa24");
  });
  test.afterAll(async () => {
    if (user) await deleteUser(user.userId);
  });

  test("a delete still in its Undo window goes through when the page reloads (FC24-01)", async ({
    page,
  }) => {
    const { formId } = await createPublishedForm(user, schema("Reload me away"));
    await createPublishedForm(user, schema("Keep me"));
    await loginViaUI(page, user.email, user.password);
    await page.goto("/dashboard");
    await page
      .getByRole("button", { name: "Actions for “Reload me away”" })
      .filter({ visible: true })
      .click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page
      .getByRole("alertdialog", { name: /Delete/ })
      .getByRole("button", { name: "Delete form" })
      .click();
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
    // Away before the 5 seconds are up: the delete is sent as the page goes.
    await page.reload();
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("forms")
          .select("deleted_at")
          .eq("id", formId)
          .maybeSingle();
        return data === null || data.deleted_at !== null;
      })
      .toBe(true);
    await expect(
      page.getByRole("link", { name: "Reload me away" }).filter({ visible: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Keep me" }).filter({ visible: true }),
    ).toBeVisible();
  });

  test("the delete route refuses another site and a stranger's form", async ({
    request,
  }) => {
    const { formId } = await createPublishedForm(user, schema("Not yours"));
    const cross = await request.post(`/api/forms/${formId}/delete`, {
      headers: { origin: "https://evil.example", "content-type": "application/json" },
      data: "{}",
    });
    expect(cross.status()).toBe(403);
    // Same origin but signed out: nothing is deleted.
    await request.post(`/api/forms/${formId}/delete`, {
      headers: { "content-type": "application/json" },
      data: "{}",
    });
    const { data } = await adminClient()
      .from("forms")
      .select("deleted_at")
      .eq("id", formId)
      .single();
    expect(data!.deleted_at).toBeNull();
  });

  test("the new form name is a placeholder, not text to type after (FC24-P06)", async ({
    page,
  }) => {
    await loginViaUI(page, user.email, user.password);
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "New form" }).first().click();
    const name = page
      .getByRole("dialog", { name: "Start a new form" })
      .getByLabel("Form name");
    await expect(name).toHaveValue("");
    await expect(name).toHaveAttribute("placeholder", "Untitled form");
  });

  test("the New form dialog offers an import, as the phone sheet does (IMP-02)", async ({
    page,
  }) => {
    await loginViaUI(page, user.email, user.password);
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "New form" }).first().click();
    await page
      .getByRole("dialog", { name: "Start a new form" })
      .getByRole("link", { name: "Import from a link" })
      .click();
    await expect(page).toHaveURL(/\/templates#import$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("Import from a link").first()).toBeInViewport();
  });

  test("Enter on an empty required answer announces what's missing (FC24-08)", async ({
    page,
  }) => {
    const required = schema("Required one");
    (required.questions[0] as { required: boolean }).required = true;
    const { liveLink } = await createPublishedForm(user, required);
    await page.goto(liveLink);
    const field = page.getByRole("textbox").first();
    await field.focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("alert").filter({ hasText: "This question requires an answer" }),
    ).toBeVisible();
    await expect(field).toBeFocused();
  });
});
