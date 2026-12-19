import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  setPlan,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
} from "./helpers";

/**
 * The point of lead capture: contact details entered before the last
 * question are kept even when the respondent never submits — and they
 * show up for the creator under Leads and Responses → unfinished sessions.
 */
const schema: FormSchemaV1 = {
  schemaVersion: 1,
  meta: { title: "Quote request" },
  theme: {
    primaryColor: "#4f46e5",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks!", isDefault: true }],
  questions: [
    {
      id: "q_contact",
      type: "contact_info",
      order: 0,
      label: "Where can we reach you?",
      required: true,
      settings: { fields: ["name", "email", "phone"], requiredFields: ["name", "email"] },
    },
    {
      id: "q_last",
      type: "long_text",
      order: 1,
      label: "What do you need?",
      required: true,
      settings: {},
    },
  ],
  logic: [],
};

test("a respondent who leaves before the last question is still a lead", async ({
  page,
  browser,
  isMobile,
}) => {
  const user = await createConfirmedUser("e2e-leads");
  try {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    await setPlan(user.userId, "business");

    const respondentContext = await browser.newContext();
    const r = await respondentContext.newPage();
    await r.goto(liveLink);
    // One detail per screen: only the name is asked first.
    await expect(r.getByLabel("Email")).toHaveCount(0);
    await expect(r.getByLabel("Phone")).toHaveCount(0);
    // A required detail can't be skipped.
    await r.getByRole("button", { name: "OK" }).click();
    await expect(r.getByText("Enter your name.")).toBeVisible();
    await r.getByLabel("Name").fill("Grace Hopper");
    // Enter moves on to the next detail rather than skipping the question.
    await r.keyboard.press("Enter");
    await expect(r.getByLabel("Email")).toBeFocused();
    await expect(r.getByLabel("Name")).toHaveCount(0);
    // Back returns to the previous detail, as it was left.
    await r.getByRole("button", { name: "Back" }).click();
    await expect(r.getByLabel("Name")).toHaveValue("Grace Hopper");
    // Back is a tap, so on a phone nothing takes focus (HF-61): tap the
    // field, then Next moves on with the keyboard still up (HF-62).
    await r.getByLabel("Name").click();
    await r.keyboard.press("Enter");
    await r.keyboard.type("grace@example.com");
    await r.keyboard.press("Enter");
    await expect(r.getByLabel("Phone")).toBeFocused();
    await r.keyboard.type("+1 555 010 2030");
    await r.keyboard.press("Enter");

    await expect(r.getByText("What do you need?")).toBeVisible();
    await r.waitForTimeout(2000); // autosave settles, then they leave
    await respondentContext.close();

    await loginViaUI(page, user.email, user.password);
    await page.goto("/leads");
    const row = page.getByRole("row", { name: /Grace Hopper/ });
    await expect(row).toBeVisible({ timeout: 10000 });
    await expect(row).toContainText("grace@example.com");
    await expect(row).toContainText("+1 555 010 2030");
    // Left seconds ago: still "In progress" until the 30-minute threshold.
    await expect(row).toContainText("In progress");

    await page.goto(`/forms/${formId}/responses?view=incomplete`);
    // The count and where they stopped: a heading and a table column on
    // desktop; the selected "Unfinished" chip and the card on phones (the
    // heading is hidden there).
    if (isMobile) {
      await expect(page.getByRole("link", { name: /^Unfinished\s*1$/ })).toHaveAttribute(
        "aria-current",
        "page",
      );
      await expect(
        page.getByRole("link", { name: /Grace Hopper/ }).filter({ visible: true }),
      ).toContainText("Stopped at question 2 of 2");
    } else {
      await expect(page.getByText("1 unfinished session", { exact: true })).toBeVisible();
      await expect(
        page
          .getByText(/What do you need\?/)
          .filter({ visible: true })
          .first(),
      ).toBeVisible();
    }
  } finally {
    await deleteUser(user.userId);
  }
});

test("the builder shows lead details one screen at a time", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the builder is a desktop tool; mobile covers respondents");
  const user = await createConfirmedUser("e2e-lead-builder");
  try {
    const { formId } = await createPublishedForm(user, schema);
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page
      .getByRole("button", { name: /Where can we reach you/ })
      .first()
      .click();

    const screens = page.getByRole("tablist", { name: "Screens of this question" });
    await expect(screens.getByRole("tab", { name: "1. Name" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // The card draws just the first detail, not all three together.
    await expect(page.getByPlaceholder("Jane Smith")).toBeVisible();
    await expect(page.getByPlaceholder("jane@company.com")).toHaveCount(0);
    await expect(page.getByPlaceholder("+1 555 000 0000")).toHaveCount(0);

    await screens.getByRole("tab", { name: "2. Email" }).click();
    await expect(page.getByPlaceholder("jane@company.com")).toBeVisible();
    await expect(page.getByPlaceholder("Jane Smith")).toHaveCount(0);
  } finally {
    await deleteUser(user.userId);
  }
});
