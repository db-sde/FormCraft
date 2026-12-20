import { test, expect, type Page } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
} from "./helpers";

/**
 * Flywheel, badge and /make, bug list group 9: the badge's landing page
 * (HF-81), the card under the creator's own button (D-1) and "Hide this"
 * for one form only (D-2).
 */
const schema = (title: string, ending: Record<string, unknown> = {}) =>
  ({
    schemaVersion: 1,
    meta: { title },
    theme: {
      primaryColor: "#0f6b5c",
      backgroundColor: "#ffffff",
      fontFamily: "inter",
      buttonStyle: "rounded",
    },
    endings: [{ id: "end", title: "You're in!", isDefault: true, ...ending }],
    logic: [],
    questions: [
      { id: "q_name", type: "short_text", order: 0, label: "Your name", settings: {} },
    ],
  }) as unknown as FormSchemaV1;

async function submit(page: Page) {
  await page.getByRole("textbox").first().fill("Riya");
  await page.getByRole("button", { name: /Submit/ }).click();
  await expect(page.getByRole("heading", { name: "You're in!" })).toBeVisible();
}

test("the badge lands on a Made with Haikuform page of the form's kind (HF-81)", async ({
  page,
}) => {
  const owner = await createConfirmedUser("fly-welcome");
  try {
    const { formId } = await createPublishedForm(owner, schema("Pune 10K: sign up"));
    await page.goto(`/made-with?form=${formId}&t=events&src=badge`);
    await expect(page).toHaveURL(/\/made-with\/welcome\?/);
    expect(new URL(page.url()).searchParams.get("form")).toBe(formId);
    expect(new URL(page.url()).searchParams.get("utm_medium")).toBe("badge");
    await expect(
      page.getByRole("heading", { name: "Running your own event?" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Make a form like this" }),
    ).toHaveAttribute(
      "href",
      new RegExp(`^/make/[a-z0-9-]+\\?from=${formId}&src=badge$`),
    );
    // Start free keeps where they came from (retest HF-81).
    await expect(page.getByRole("link", { name: "Start free" })).toHaveAttribute(
      "href",
      `/signup?form=${formId}&t=events&src=badge&utm_source=haikuform&utm_medium=badge&utm_campaign=made-with`,
    );
  } finally {
    await deleteUser(owner.userId);
  }
});

test("the card shows under the creator's own button, and hides for one form only (D-1, D-2)", async ({
  page,
}) => {
  const owner = await createConfirmedUser("fly-button");
  try {
    const withButton = await createPublishedForm(
      owner,
      schema("Club sign-up", {
        redirectUrl: "https://example.com/next",
        buttonLabel: "Back to the club",
        autoRedirect: false,
      }),
    );
    const other = await createPublishedForm(owner, schema("Second sign-up"));
    for (const id of [withButton.formId, other.formId]) {
      await adminClient().from("forms").update({ category: "events" }).eq("id", id);
    }

    // D-1: the creator's button first, the card under it.
    await page.goto(withButton.liveLink);
    await submit(page);
    const button = page.getByRole("button", { name: "Back to the club" });
    const card = page.getByTestId("make-one-card");
    await expect(button).toBeVisible();
    await expect(card).toBeVisible();
    const [b, c] = [(await button.boundingBox())!, (await card.boundingBox())!];
    expect(c.y).toBeGreaterThan(b.y);

    // D-2: hidden on this form...
    await card.getByRole("button", { name: "Hide this" }).click();
    await expect(card).toHaveCount(0);
    await page.goto(withButton.liveLink);
    await submit(page);
    await page.waitForTimeout(900);
    await expect(page.getByTestId("make-one-card")).toHaveCount(0);
    // ...but not on another.
    await page.goto(other.liveLink);
    await submit(page);
    await expect(page.getByTestId("make-one-card")).toBeVisible();
  } finally {
    await deleteUser(owner.userId);
  }
});
