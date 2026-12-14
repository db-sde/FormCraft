import { test, expect, type Browser } from "@playwright/test";
import type { Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { limitRows } from "@/domains/forms/option-limits";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  skipWelcomeDialog,
} from "./helpers";

/**
 * Limits per option (P2 spec 12) through the running app: "N left" and
 * "Full" on the form, a place lost to someone else between loading and
 * sending (409, back to the question), the closed page once every
 * option is full, the counts endpoint, and the builder's live counts.
 */
const schema = (max: Record<string, number>, extra: Record<string, unknown> = {}) =>
  ({
    schemaVersion: 1,
    meta: { title: "Workshop sessions" },
    theme: {
      primaryColor: "#0f172a",
      backgroundColor: "#ffffff",
      fontFamily: "inter",
      buttonStyle: "rounded",
    },
    endings: [{ id: "end", title: "You're booked", isDefault: true }],
    logic: [],
    questions: [
      {
        id: "q_slot",
        type: "single_select",
        order: 0,
        label: "Pick a session",
        required: true,
        settings: {
          options: [
            { id: "opt_am", label: "Morning" },
            { id: "opt_pm", label: "Evening" },
          ],
          limits: { enabled: true, max, showLeft: "always", ...extra },
        },
      },
    ],
  }) as unknown as FormSchemaV1;

async function limitedForm(user: { userId: string }, s: FormSchemaV1) {
  const created = await createPublishedForm(user, s);
  // What publishing from the builder does.
  const { error } = await adminClient().rpc("sync_option_limits", {
    p_form: created.formId,
    p_limits: limitRows(s) as unknown as Json,
  });
  if (error) throw error;
  return created;
}

async function pick(browser: Browser, liveLink: string, option: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(liveLink);
  await page.getByRole("radio", { name: new RegExp(option) }).click();
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByRole("heading", { name: "You're booked" })).toBeVisible();
  await context.close();
}

test.describe("limits per option", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;

  test.beforeEach(async () => {
    user = await createConfirmedUser("e2e-limits");
  });

  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("shows places left, and Full once taken", async ({ page, browser }) => {
    const { formId, liveLink } = await limitedForm(
      user,
      schema({ opt_am: 1, opt_pm: 5 }),
    );
    await page.goto(liveLink);
    const morning = page.getByRole("radio", { name: /Morning/ });
    await expect(morning).toContainText("1 left");
    await expect(page.getByRole("radio", { name: /Evening/ })).toContainText("5 left");

    await pick(browser, liveLink, "Morning");

    const counts = await page.request.get(`/api/responses/limits?formId=${formId}`);
    expect(counts.status()).toBe(200);
    expect(counts.headers()["cache-control"]).toContain("s-maxage=5");
    expect(await counts.json()).toEqual({ counts: { q_slot: { opt_am: 0, opt_pm: 5 } } });

    await page.reload();
    await expect(morning).toContainText("Full");
    await expect(morning).toBeDisabled();
    await expect(page.getByRole("radio", { name: /Evening/ })).toBeEnabled();
  });

  test("losing the last place sends them back to the question", async ({
    page,
    browser,
  }) => {
    const { liveLink } = await limitedForm(user, schema({ opt_am: 1, opt_pm: 5 }));
    // Loaded while Morning still had a place.
    await page.goto(liveLink);
    await expect(page.getByRole("radio", { name: /Morning/ })).toContainText("1 left");
    await pick(browser, liveLink, "Morning");

    await page.getByRole("radio", { name: /Morning/ }).click();
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(
      page.getByText("Morning just filled up. Please pick another."),
    ).toBeVisible();
    await expect(page.getByRole("radio", { name: /Morning/ })).toContainText("Full");
    await page.getByRole("radio", { name: /Evening/ }).click();
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(page.getByRole("heading", { name: "You're booked" })).toBeVisible();
  });

  test("closes once every option is full; hides full options when set to", async ({
    page,
    browser,
  }) => {
    const { liveLink } = await limitedForm(
      user,
      schema({ opt_am: 1, opt_pm: 1 }, { whenFull: "hide" }),
    );
    await pick(browser, liveLink, "Morning");
    await page.goto(liveLink);
    await expect(page.getByRole("radio", { name: /Morning/ })).toHaveCount(0);
    await expect(page.getByRole("radio", { name: /Evening/ })).toBeVisible();

    await pick(browser, liveLink, "Evening");
    await page.goto(liveLink);
    await expect(page.getByTestId("form-closed")).toContainText("All places are taken.");
  });

  test("the builder shows places taken per option", async ({ page, browser }) => {
    const { formId, liveLink } = await limitedForm(user, schema({ opt_am: 2 }));
    await pick(browser, liveLink, "Morning");

    await skipWelcomeDialog(page);
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}?question=q_slot`);
    const limits = page.getByTestId("option-limits");
    await expect(limits).toContainText("1 of 2 taken");
    await expect(limits).toContainText("1 left");
    await expect(page.getByRole("spinbutton", { name: "Limit for Morning" })).toHaveValue(
      "2",
    );
    await expect(page.getByRole("spinbutton", { name: "Limit for Evening" })).toHaveValue(
      "",
    );

    await page.goto(`/forms/${formId}/responses`);
    await expect(page.getByTestId("places-card")).toContainText("1 of 2");
  });
});
