import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  setPlan,
  createPublishedForm,
  deleteUser,
  loginViaUI,
} from "./helpers";

const schema: FormSchemaV1 = {
  schemaVersion: 1,
  meta: { title: "Settings test" },
  theme: {
    primaryColor: "#4f46e5",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks!", isDefault: true }],
  questions: [
    {
      id: "q_a",
      type: "short_text",
      order: 0,
      label: "First",
      required: true,
      settings: {},
    },
    {
      id: "q_b",
      type: "short_text",
      order: 1,
      label: "Second",
      required: true,
      settings: {},
    },
  ],
  logic: [],
};

test("turning off saving keeps unfinished answers off the server; the link can be renamed", async ({
  page,
  browser,
}) => {
  const user = await createConfirmedUser("e2e-settings");
  const admin = adminClient();
  try {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    // Unfinished responses are Starter and up (retest HF-10).
    await setPlan(user.userId, "starter");
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}/settings?section=unfinished`);
    await page.getByRole("switch", { name: "Save answers as people go" }).click();
    await expect(
      page.getByText(/nothing is stored until someone submits/i),
    ).toBeVisible();
    // Wait for the server to confirm, not just the optimistic switch.
    await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
    await expect
      .poll(
        async () =>
          (
            await admin
              .from("forms")
              .select("save_partial_responses")
              .eq("id", formId)
              .single()
          ).data?.save_partial_responses,
      )
      .toBe(false);

    // Respondent: no "saved as you go" notice, and typing stores nothing.
    const respondentContext = await browser.newContext();
    const r = await respondentContext.newPage();
    await r.goto(liveLink);
    await expect(r.getByText("Your answers are saved as you go.")).toHaveCount(0);
    await r.getByRole("textbox").fill("Private answer");
    await r.keyboard.press("Enter");
    await expect(r.getByText("Second")).toBeVisible();
    await r.waitForTimeout(2000);
    const { data: answers } = await admin
      .from("answers")
      .select("question_id, responses!inner(form_id)")
      .eq("responses.form_id", formId);
    expect(answers).toEqual([]);
    await respondentContext.close();

    // New link works, old one doesn't.
    const newSlug = `renamed-${crypto.randomUUID().slice(0, 8)}`;
    await page.goto(`/forms/${formId}/settings?section=link`);
    await page.getByLabel("Custom link ending").fill(newSlug);
    await page
      .getByRole("region", { name: "Unsaved changes" })
      .getByRole("button", { name: "Save changes" })
      .click();
    await expect(page.getByText(/old link no longer works/)).toBeVisible();
    const fresh = await browser.newContext();
    const check = await fresh.newPage();
    await check.goto(`/f/${newSlug}`);
    await expect(check.getByText("First")).toBeVisible();
    await check.goto(liveLink);
    await expect(check.getByText("This form isn't available")).toBeVisible();
    await fresh.close();
  } finally {
    await deleteUser(user.userId);
  }
});

test("closing now asks first, shows the closed screen with its button, and leaving unsaved asks", async ({
  page,
  browser,
}) => {
  const user = await createConfirmedUser("e2e-settings-close");
  try {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}/settings`);

    // The closed screen's words and button, saved with the save bar.
    await page.getByLabel("Title").fill("We're closed for now");
    await page.getByLabel("Message", { exact: true }).fill("Thanks for your interest.");
    await page.getByRole("switch", { name: "Show a button to your website" }).click();
    await page.getByLabel("Button text").fill("Visit our site");
    await page.getByLabel("Web address").fill("https://example.com");
    await expect(page.getByLabel("Preview of the closed form")).toContainText(
      "We're closed for now",
    );

    // Leaving with unsaved changes asks first.
    await page
      .getByRole("navigation", { name: "Settings" })
      .getByRole("link", { name: "Password" })
      .click();
    await expect(
      page.getByRole("alertdialog", { name: "Leave without saving?" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Stay" }).click();
    await expect(page).toHaveURL(/\/settings$/);

    await page
      .getByRole("region", { name: "Unsaved changes" })
      .getByRole("button", { name: "Save changes" })
      .click();
    await expect(page.getByText("Saved.").first()).toBeVisible();

    // "Accept responses" off: confirmed, then saved at once.
    await page.getByRole("switch", { name: "Accept responses" }).click();
    await page.getByRole("button", { name: "Close now" }).click();
    await expect(page.getByText("Form closed.")).toBeVisible();
    await expect(
      page.getByRole("switch", { name: "Accept responses" }),
    ).not.toBeChecked();

    const visitor = await browser.newContext();
    const v = await visitor.newPage();
    await v.goto(liveLink);
    await expect(v.getByTestId("form-closed")).toContainText("We're closed for now");
    await expect(v.getByRole("link", { name: "Visit our site" })).toHaveAttribute(
      "href",
      "https://example.com",
    );
    await visitor.close();

    // Back on: saved with the save bar.
    await page.getByRole("switch", { name: "Accept responses" }).click();
    await page
      .getByRole("region", { name: "Unsaved changes" })
      .getByRole("button", { name: "Save changes" })
      .click();
    await expect(page.getByRole("switch", { name: "Accept responses" })).toBeChecked();
    await expect(page.getByRole("region", { name: "Unsaved changes" })).toBeHidden();
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("forms")
          .select("closes_at, closed_title, closed_button_url")
          .eq("id", formId)
          .single();
        return data;
      })
      .toEqual({
        closes_at: null,
        closed_title: "We're closed for now",
        closed_button_url: "https://example.com",
      });
  } finally {
    await deleteUser(user.userId);
  }
});
