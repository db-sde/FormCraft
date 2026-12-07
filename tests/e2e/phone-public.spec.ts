import { test, expect, type Page } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { Json } from "@/lib/supabase/database.types";
import { adminClient, createConfirmedUser, deleteUser, loginViaUI } from "./helpers";

/**
 * Phone fixes P2-12 to P2-14: the public site, sign-in and the app menu
 * on a phone. Log in in the header, the template gallery without signing
 * in, an FAQ, footer rows big enough to tap, a show-password eye, a
 * sign-in link by email, and the plan in the app menu.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Gallery sign-up" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [
    {
      id: "q_name",
      type: "short_text",
      order: 0,
      label: "What should we call you?",
      required: false,
      settings: {},
    },
  ],
  logic: [],
} as unknown as FormSchemaV1;

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

for (const width of [360, 390, 430]) {
  test.describe(`the public site on a ${width}px phone (P2)`, () => {
    test.use({ viewport: { width, height: 800 }, hasTouch: true, isMobile: true });

    test("header, gallery, FAQ and footer", async ({ page }, testInfo) => {
      const shot = (name: string) =>
        page.screenshot({ path: testInfo.outputPath(`${width}-${name}.png`) });
      const slug = `gallery-sign-up-${width}-${Date.now()}`;
      const { data: template } = await adminClient()
        .from("templates")
        .insert({
          slug,
          title: `Gallery sign-up ${width}`,
          category: "Phone test",
          description: "A one-question sign-up.",
          schema: schema as unknown as Json,
        })
        .select("id")
        .single();
      try {
        await page.goto("/");
        const header = page.getByRole("banner");
        await expect(header.getByRole("link", { name: "Log in" })).toBeVisible();
        await noSidewaysScroll(page);
        await shot("1-home");

        // The FAQ opens; the footer's links are rows a thumb can hit.
        const faq = page.getByRole("region", { name: "Questions people ask" });
        await faq.getByText("Is there a free plan?").click();
        await expect(faq.getByText(/doesn't need a card/)).toBeVisible();
        const footer = page.getByRole("navigation", { name: "Footer" });
        for (const link of await footer.getByRole("link").all())
          expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);

        // The Product menu goes to each feature's own line.
        await header.getByRole("button", { name: "Menu" }).click();
        await page.getByRole("button", { name: "Product" }).click();
        await expect(
          page.getByRole("link", { name: "Logic and branching" }).first(),
        ).toHaveAttribute("href", "/#feature-logic-and-branching");
        await page.keyboard.press("Escape");

        // Templates without signing in: search, then a template's page
        // with its questions and a preview to try.
        await page.goto("/templates");
        await expect(page).toHaveURL(/\/templates$/);
        await expect(page.getByRole("heading", { name: "Form templates" })).toBeVisible();
        await noSidewaysScroll(page);
        const search = page.getByRole("searchbox", { name: "Search templates" });
        await search.fill(`Gallery sign-up ${width}`);
        await search.press("Enter");
        await expect(page).toHaveURL(/\/templates\?q=/);
        await expect(
          page.getByRole("heading", {
            name: `1 template for “Gallery sign-up ${width}”`,
          }),
        ).toBeVisible();
        await page.getByRole("link", { name: `Gallery sign-up ${width}` }).click();
        await expect(page).toHaveURL(new RegExp(`/templates/${slug}$`));
        await expect(
          page.getByRole("region", { name: "What's in this template" }),
        ).toContainText("What should we call you?");
        const preview = page.getByRole("region", { name: "Try the template" });
        await expect(preview.getByText("What should we call you?")).toBeVisible();
        await expect(
          page.getByRole("link", { name: "Use this template, free" }),
        ).toHaveAttribute(
          "href",
          `/signup?next=${encodeURIComponent(`/templates/${slug}`)}`,
        );
        await noSidewaysScroll(page);
        await shot("2-template");
      } finally {
        await adminClient().from("templates").delete().eq("id", template!.id);
      }
    });

    test("show password, and a sign-in link by email", async ({ page }, testInfo) => {
      await page.goto("/login");
      const password = page.getByLabel("Password", { exact: true });
      await expect(password).toHaveAttribute("type", "password");
      await page.getByRole("button", { name: "Show password" }).click();
      await expect(password).toHaveAttribute("type", "text");
      await page.getByRole("button", { name: "Hide password" }).click();
      await expect(password).toHaveAttribute("type", "password");
      await page.screenshot({ path: testInfo.outputPath(`${width}-login.png`) });

      await page.getByRole("link", { name: "Email me a sign-in link instead" }).click();
      await expect(page).toHaveURL(/\/login\/link$/);
      await page.getByLabel("Email").fill(`nobody-${width}@example.com`);
      await page.getByRole("button", { name: "Email me a link" }).click();
      // The same answer whether or not the address has an account.
      await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    });

    test("the app menu shows the plan, with no stray close button", async ({ page }) => {
      const user = await createConfirmedUser("e2e-phone-menu");
      try {
        await loginViaUI(page, user.email, user.password);
        await page.goto("/dashboard");
        await page.getByRole("button", { name: "Open menu" }).click();
        const menu = page.getByRole("dialog", { name: "Menu" });
        await expect(menu.getByText("Free plan")).toBeVisible();
        await expect(menu.getByRole("link", { name: "Upgrade" })).toBeVisible();
        await expect(menu.getByText(/responses this month/)).toBeVisible();
        await expect(menu.getByRole("button", { name: "Close menu" })).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(menu).toBeHidden();
      } finally {
        await deleteUser(user.userId);
      }
    });
  });
}
