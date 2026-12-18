import { test, expect, type Page } from "@playwright/test";
import { createConfirmedUser, deleteUser, loginViaUI } from "./helpers";

/**
 * Phone fixes P2-12 to P2-14: the public site, sign-in and the app menu
 * on a phone. The website's menu and template pages with no sideways
 * scroll, a show-password eye, a sign-in link by email, and the plan in
 * the app menu.
 */
async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

for (const width of [360, 390, 430]) {
  test.describe(`the public site on a ${width}px phone (P2)`, () => {
    test.use({ viewport: { width, height: 800 }, hasTouch: true, isMobile: true });

    test("the website: menu, templates and a template's page", async ({
      page,
    }, testInfo) => {
      const shot = (name: string) =>
        page.screenshot({ path: testInfo.outputPath(`${width}-${name}.png`) });
      // The marketing website (18 Dec 2026) on a phone.
      await page.goto("/pricing");
      await noSidewaysScroll(page);
      await page.getByRole("button", { name: "Open menu" }).click();
      const drawer = page.getByRole("navigation", { name: "Menu" });
      await expect(drawer.getByRole("link", { name: "Log in" })).toHaveAttribute(
        "href",
        "/login",
      );
      await shot("1-menu");

      await page.goto("/templates");
      await noSidewaysScroll(page);
      await page.goto("/templates/lead-generation/lead-capture-form");
      await noSidewaysScroll(page);
      await expect(
        page.getByRole("link", { name: "Use this template" }).first(),
      ).toHaveAttribute("href", "/templates/lead-capture-form/use?src=hero");
      await shot("2-template");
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
