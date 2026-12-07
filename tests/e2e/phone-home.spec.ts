import { test, expect, type Page } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
} from "./helpers";

/**
 * Phone fixes P1 rest: the forms home with its tab bar and new-form sheet
 * (P1-1, P1-2), the Inbox tab, templates, Design with a live preview
 * (P1-5), and settings as a list (P1-9), at three phone widths.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Yoga class sign-up" },
  theme: {
    primaryColor: "#C93A23",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [
    {
      id: "q_batch",
      type: "single_select",
      order: 0,
      label: "Which batch suits you?",
      required: false,
      settings: {
        options: [
          { id: "o_am", label: "Morning" },
          { id: "o_pm", label: "Evening" },
        ],
      },
    },
  ],
  logic: [],
} as unknown as FormSchemaV1;

async function respond(formId: string) {
  const admin = adminClient();
  const { data: version } = await admin
    .from("form_versions")
    .select("id")
    .eq("form_id", formId)
    .eq("status", "published")
    .single();
  const { data: r } = await admin
    .from("responses")
    .insert({ form_id: formId, form_version_id: version!.id, status: "in_progress" })
    .select("id")
    .single();
  const at = new Date().toISOString();
  await admin
    .from("responses")
    .update({
      status: "completed",
      completed_at: at,
      last_active_at: at,
      ending_id: "end",
    })
    .eq("id", r!.id);
}

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

for (const width of [360, 390, 430]) {
  test.describe(`the app on a ${width}px phone (P1 rest)`, () => {
    test.use({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true });
    let user: Awaited<ReturnType<typeof createConfirmedUser>>;
    test.beforeEach(async () => {
      user = await createConfirmedUser("e2e-phone-home");
    });
    test.afterEach(async () => {
      await deleteUser(user.userId);
    });

    test("forms home, inbox, templates, account and a form's settings", async ({
      page,
    }, testInfo) => {
      const shot = (name: string) =>
        page.screenshot({ path: testInfo.outputPath(`${width}-${name}.png`) });
      const { formId } = await createPublishedForm(user, schema);
      await respond(formId);
      await respond(formId);

      await loginViaUI(page, user.email, user.password);
      await page.goto("/dashboard");

      // Forms home: tab bar, the form as a card with its new responses.
      const tabs = page.getByRole("navigation", { name: "App" });
      await expect(tabs.getByRole("link", { name: "Forms" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      await expect(page.getByRole("link", { name: "2 new", exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: /Free.*Upgrade/ })).toBeVisible();
      await noSidewaysScroll(page);
      await shot("1-forms");

      // The new-form sheet: blank form named here, or the other ways in.
      await page.getByRole("button", { name: "New form" }).click();
      const sheet = page.getByRole("dialog", { name: "Start a new form" });
      await expect(sheet).toBeVisible();
      await expect(sheet.getByRole("link", { name: /From a template/ })).toBeVisible();
      await expect(sheet.getByRole("link", { name: /Describe it/ })).toBeVisible();
      await shot("2-new-form");
      await page.keyboard.press("Escape");

      // Inbox: forms with responses nobody has opened.
      await tabs.getByRole("link", { name: "Inbox" }).click();
      await expect(page).toHaveURL(/\/inbox$/);
      const fresh = page.getByRole("region", { name: "New responses" });
      await expect(fresh.getByRole("link", { name: /Yoga class sign-up/ })).toContainText(
        "2 new",
      );
      await noSidewaysScroll(page);
      await shot("3-inbox");

      // Templates: the header names the tab (categories show as chips
      // when the gallery has more than one; the local seed may have none).
      await tabs.getByRole("link", { name: "Templates" }).click();
      await expect(page).toHaveURL(/\/templates$/);
      await expect(page.getByRole("banner")).toContainText("Templates");
      await noSidewaysScroll(page);
      await shot("4-templates");

      // Account: a list, each row its own page with a way back.
      await tabs.getByRole("link", { name: "Account" }).click();
      await expect(page.getByRole("link", { name: /Plan and billing/ })).toBeVisible();
      await expect(
        page.getByRole("navigation", { name: "Settings sections" }),
      ).toBeHidden();
      await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
      await noSidewaysScroll(page);
      await shot("5-account");
      await page.getByRole("link", { name: /Plan and billing/ }).click();
      await expect(page).toHaveURL(/tab=plan/);
      await expect(page.getByRole("heading", { name: "Plan and billing" })).toBeVisible();
      await page.getByRole("link", { name: "Back to settings" }).click();
      await expect(page.getByRole("link", { name: /Plan and billing/ })).toBeVisible();

      // A form's settings: the same list, then Integrations.
      await page.goto(`/forms/${formId}/settings`);
      const list = page.getByRole("navigation", { name: "Form settings" });
      await expect(list.getByRole("link", { name: /Password/ })).toBeVisible();
      await noSidewaysScroll(page);
      await shot("6-form-settings");
      await list.getByRole("link", { name: /Password/ }).click();
      await expect(page.getByRole("heading", { name: "Password" }).first()).toBeVisible();
      await page.getByRole("link", { name: "Back to settings" }).click();
      await page
        .getByRole("navigation", { name: "Form settings" })
        .getByRole("link", { name: /Notifications and connected apps/ })
        .click();
      const integrations = page.getByRole("navigation", { name: "Integrations" });
      await expect(
        integrations.getByRole("link", { name: /Email notifications/ }),
      ).toBeVisible();
      await noSidewaysScroll(page);
      await shot("7-integrations");
    });

    test("Design shows the question live while the theme changes", async ({
      page,
    }, testInfo) => {
      const { formId } = await createPublishedForm(user, schema);
      await loginViaUI(page, user.email, user.password);
      await page.goto(`/forms/${formId}?pane=design`);

      const preview = page.getByLabel("Live preview");
      await expect(preview).toContainText("Which batch suits you?");
      await expect(preview).toContainText("1 of 1");
      const settings = page.getByRole("region", { name: "Design settings" });
      await expect(settings.getByRole("tab", { name: "Theme" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await noSidewaysScroll(page);
      await page.screenshot({ path: testInfo.outputPath(`${width}-design.png`) });

      // A button colour changes the preview's button at once.
      const next = preview.getByText("Next", { exact: true });
      const before = await next.evaluate((el) => getComputedStyle(el).backgroundColor);
      await settings.getByRole("button", { name: "Green" }).click();
      await expect
        .poll(() => next.evaluate((el) => getComputedStyle(el).backgroundColor))
        .not.toBe(before);
      await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();

      // The font list is searchable.
      await settings.getByRole("tab", { name: "Font" }).click();
      await settings.getByRole("searchbox", { name: "Search fonts" }).fill("lora");
      await settings.getByRole("radio", { name: /Lora/ }).click();
      await expect(settings.getByRole("radio", { name: /Lora/ })).toHaveAttribute(
        "aria-checked",
        "true",
      );

      // Everything else is one row away, with a way back.
      await settings
        .getByRole("button", { name: "Logo, background and custom CSS" })
        .click();
      await expect(
        page.getByRole("heading", { name: "Logo, background and custom CSS" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Back to design" }).click();
      await expect(preview).toBeVisible();

      // Done goes back to the questions.
      await page.getByRole("button", { name: "Done" }).click();
      await expect(preview).toBeHidden();
    });
  });
}
