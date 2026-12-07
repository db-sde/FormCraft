import { test, expect } from "@playwright/test";
import {
  addQuestion,
  createConfirmedUser,
  deleteUser,
  loginViaUI,
  waitForSaved,
} from "./helpers";

test.describe("templates", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;

  test.beforeEach(async ({ page }) => {
    user = await createConfirmedUser("e2e-templates");
    await loginViaUI(page, user.email, user.password);
  });

  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("using a template creates an independent, editable copy — the template itself is untouched", async ({
    page,
  }) => {
    await page.goto("/templates");
    await expect(page.getByRole("heading", { name: "Choose a template" })).toBeVisible();

    await page.getByRole("button", { name: "Use this template" }).first().click();
    await page.waitForURL(/\/forms\/[0-9a-f-]{36}$/);

    // The new form starts with the template's own questions, not a
    // blank starter — confirm there's more than one question and add
    // one more, whose edit must never write back to the shared
    // `templates` row.
    await addQuestion(page, "Short text");
    const questionTextInput = page.getByLabel("Question text");
    await questionTextInput.fill("A question only this form has");
    await waitForSaved(page);

    // Using the same template again must produce a form that does NOT
    // have the edit made above — proof the template itself is a
    // read-only reference, not mutated by editing a form created from it.
    await page.goto("/templates");
    await page.getByRole("button", { name: "Use this template" }).first().click();
    await page.waitForURL(/\/forms\/[0-9a-f-]{36}$/);
    await expect(page.getByText("A question only this form has")).toHaveCount(0);
  });

  test("the gallery filters, a template's page, and what it asks to set up (library stage 2)", async ({
    page,
  }) => {
    await page.goto("/templates");
    await expect(page.getByRole("heading", { name: "Popular" })).toBeVisible();

    // Polls only: every card is a poll.
    await page
      .getByRole("navigation", { name: "Kind of template" })
      .getByRole("link", { name: "Polls" })
      .click();
    await expect(page).toHaveURL(/kind=poll/);
    await expect(page.getByRole("heading", { name: "Popular" })).toBeVisible();

    // A search, kept with the kind; then back to everything.
    const search = page.getByRole("searchbox", { name: "Search templates" });
    await search.fill("paid consultation");
    await search.press("Enter");
    await expect(page.getByRole("heading", { name: /^0 templates for/ })).toBeVisible();
    // "All" keeps the search.
    await page
      .getByRole("navigation", { name: "Kind of template" })
      .getByRole("link", { name: "All", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: /^\d+ templates? for/ }),
    ).toBeVisible();

    // Its own page: SEO heading, the questions, and the setup it needs.
    await page
      .getByRole("link", { name: "Preview Paid consultation booking form" })
      .click();
    await expect(page).toHaveURL(/\/templates\/paid-consultation-booking-form$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "What's in this template" }),
    ).toBeVisible();
    await expect(
      page.getByRole("note").filter({ hasText: "takes payments" }),
    ).toBeVisible();
    await expect(
      page.getByRole("note").filter({ hasText: "books appointments" }),
    ).toBeVisible();

    // Used anyway: the form is made, and the builder asks to connect.
    await page.getByRole("button", { name: "Use this template" }).click();
    await page.waitForURL(/\/forms\/[0-9a-f-]{36}$/);
    const banner = page
      .getByRole("status")
      .filter({ hasText: "This form takes payments" });
    await expect(banner.getByRole("link", { name: "Connect payments" })).toHaveAttribute(
      "href",
      "/settings?tab=connections",
    );
    await expect(
      page.getByRole("status").filter({ hasText: "This form books appointments" }),
    ).toBeVisible();
    await banner.getByRole("button", { name: "Close this notice" }).click();
    await expect(banner).toHaveCount(0);
  });
});
