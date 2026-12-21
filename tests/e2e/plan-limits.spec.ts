import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  setPlan,
} from "./helpers";

/**
 * Plan limits and plan changes (bug list group 2): locked settings show
 * the plan badge, a reason and an Upgrade link (HF-11); choices from a
 * sheet can't be published on Starter (HF-10); a Pro owner asks for a
 * smaller plan, sees what stops working, and the request stays pending
 * until withdrawn (HF-13, HF-14); the old billing address opens the plan
 * page (HF-15).
 */
const theme = {
  primaryColor: "#0f172a",
  backgroundColor: "#ffffff",
  fontFamily: "inter",
  buttonStyle: "rounded",
};
const schema = (questions: object[]) =>
  ({
    schemaVersion: 1,
    meta: { title: "Plan limits", layout: "classic" },
    theme,
    endings: [{ id: "end", title: "Thanks", isDefault: true }],
    logic: [],
    questions,
  }) as unknown as FormSchemaV1;
const email = (settings: object) => ({
  id: "q_email",
  type: "email",
  order: 0,
  label: "Your email",
  required: false,
  settings,
});

test.describe("plan limits", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;

  test.beforeEach(async () => {
    user = await createConfirmedUser("plan-limits");
  });
  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("Free: Pro settings are locked with the badge, reason and Upgrade", async ({
    page,
  }) => {
    const { formId } = await createPublishedForm(
      user,
      schema([email({ checks: { typos: true } })]),
    );
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}?question=q_email`);
    await expect(
      page.getByRole("switch", { name: /Confirm with a code/ }),
    ).toBeDisabled();
    const lock = page.getByTestId("plan-lock-email_otp");
    await expect(lock).toContainText("Available on Pro and up.");
    await expect(lock.getByRole("link", { name: "Upgrade" })).toHaveAttribute(
      "href",
      "/settings?tab=plan&plan=pro#upgrade",
    );
    // Off and locked, not on and ignored (HF-12).
    const mx = page.getByRole("switch", { name: /Check the domain can get email/ });
    await expect(mx).not.toBeChecked();
    await expect(mx).toBeDisabled();
  });

  test("Starter: choices from a sheet are locked, and publishing would refuse them", async ({
    page,
  }) => {
    await createPublishedForm(user, schema([email({})]));
    await setPlan(user.userId, "starter");
    const { formId } = await createPublishedForm(
      user,
      schema([
        {
          id: "q_pick",
          type: "single_select",
          order: 0,
          label: "Pick one",
          required: false,
          settings: {
            options: [
              { id: "a", label: "A" },
              { id: "b", label: "B" },
            ],
            fromSheet: true,
          },
        },
      ]),
    );
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}?question=q_pick`);
    await expect(page.getByTestId("plan-lock-data_lookups")).toContainText(
      "Choices from a Google Sheet or Airtable are on Pro and up.",
    );
    // The builder says publishing will refuse it (the same check the
    // publish runs: tests/unit/plan-gates.test.ts).
    await expect(
      page
        .getByText(
          /This form uses Choices from a sheet, which aren't included in your plan\. Available on Pro and up\./,
        )
        .first(),
    ).toBeVisible();
  });

  test("Pro: asks for Starter, sees what stops working, then withdraws", async ({
    page,
  }) => {
    await createPublishedForm(user, schema([email({})]));
    await setPlan(user.userId, "pro");
    await createPublishedForm(user, schema([email({ verify: true })]));
    await loginViaUI(page, user.email, user.password);
    await page.goto("/settings?tab=plan");
    const change = page.getByRole("region", { name: "Change plan" });
    await change.getByRole("radio", { name: /Starter/ }).click();
    const impact = change.getByTestId("downgrade-impact");
    await expect(impact).toContainText("What changes on Starter");
    await expect(impact).toContainText(
      `"Plan limits" uses Email verification codes. It keeps running as it is`,
    );
    await change.getByRole("button", { name: "Request downgrade to Starter" }).click();
    await expect(change.getByTestId("plan-request-pending")).toContainText(
      "move to Starter",
    );
    // Still pending after a reload, and only one at a time.
    await page.reload();
    const pending = page.getByTestId("plan-request-pending");
    await expect(pending).toContainText("move to Starter");
    await pending.getByRole("button", { name: "Withdraw request" }).click();
    await expect(page.getByText("Request withdrawn.")).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("region", { name: "Change plan" }).getByRole("radio", {
        name: /Business/,
      }),
    ).toBeVisible();
  });

  test("the old billing address opens Settings → Plan", async ({ page }) => {
    await createPublishedForm(user, schema([email({})]));
    await loginViaUI(page, user.email, user.password);
    await page.goto("/settings/billing");
    await expect(page).toHaveURL(/\/settings\?tab=plan$/);
  });

  test("round two: ?tab=billing becomes the Plan tab's own address, highlighted and titled", async ({
    page,
  }) => {
    await createPublishedForm(user, schema([email({})]));
    await setPlan(user.userId, "pro");
    await loginViaUI(page, user.email, user.password);
    await page.goto("/settings?tab=billing");
    await expect(page).toHaveURL(/\/settings\?tab=plan$/);
    await expect(page).not.toHaveTitle(/Account/);
  });

  test("round two, Free: every AI entry and every paid integration is locked", async ({
    page,
  }) => {
    const { formId } = await createPublishedForm(user, schema([email({})]));
    await loginViaUI(page, user.email, user.password);

    // The New form dialog's AI option: badged, with the reason and Upgrade.
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "New form" }).first().click();
    await page.getByRole("radio", { name: /Describe it with AI/ }).click();
    await expect(page.getByTestId("plan-lock-ai_form_tools")).toContainText("Upgrade");
    await expect(page.getByRole("button", { name: "Draft it with AI" })).toBeDisabled();
    await page.keyboard.press("Escape");

    // Edit with AI in the builder opens the lock, not the box.
    await page.goto(`/forms/${formId}`);
    // It reads as locked (aria-disabled), but a click still explains
    // the lock, so force past Playwright's enabled check.
    await page
      .getByRole("button", { name: /Edit with AI/ })
      .first()
      .click({ force: true });
    const dialog = page.getByRole("dialog", { name: "Edit with AI" });
    await expect(dialog.getByTestId("plan-lock-ai_form_tools")).toBeVisible();
    await expect(dialog.getByRole("textbox")).toHaveCount(0);
    await page.keyboard.press("Escape");

    // Integrations: each paid section carries its plan badge.
    await page.goto(`/forms/${formId}/integrations`);
    const nav = page.getByRole("navigation", { name: "Integrations" });
    for (const name of ["Confirmation email", "Automations", "Approvals", "E-signatures"])
      await expect(nav.getByRole("link", { name: new RegExp(name) })).toContainText(
        /Starter|Pro|Business/,
      );
  });
});
