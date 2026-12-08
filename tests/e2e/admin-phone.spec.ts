import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
} from "./helpers";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { totp } from "../totp";

/**
 * Phone fixes P1-10: the staff portal on a phone. Customers as cards with
 * a filter sheet, the customer page with its send bar in view, approvals,
 * operations as rows, and the menu from the right with Sign out in view.
 * Runs against an admin build (ADMIN_BASE_URL, the `admin-3010` config);
 * like admin.spec.ts it resets the local staff tables, so run it alone.
 */
const ADMIN = process.env.ADMIN_BASE_URL;
const DB_URL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q: string) =>
  execFileSync("psql", [DB_URL, "-tAq", "-v", "ON_ERROR_STOP=1", "-c", q], {
    encoding: "utf8",
  }).trim();
const RESET =
  "delete from private.change_requests; delete from private.staff_invites; delete from private.staff_members;";

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("the staff portal on a phone (P1-10)", () => {
  test.skip(!ADMIN, "set ADMIN_BASE_URL to an admin build");
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  let owner: Awaited<ReturnType<typeof createConfirmedUser>>;
  let customer: Awaited<ReturnType<typeof createConfirmedUser>>;

  test.beforeAll(async () => {
    sql(RESET);
    owner = await createConfirmedUser("e2e-phone-staff");
    customer = await createConfirmedUser("e2e-phone-cust");
    await createPublishedForm(customer, {
      schemaVersion: 1,
      meta: { title: "Phone customer survey" },
      theme: {},
      endings: [{ id: "end", title: "Thanks", isDefault: true }],
      questions: [
        {
          id: "q1",
          type: "short_text",
          order: 0,
          label: "Your name",
          required: false,
          settings: {},
        },
      ],
      logic: [],
    } as unknown as FormSchemaV1);
    const { error } = await adminClient().rpc("admin_bootstrap_owner", {
      p_user_id: owner.userId,
      p_display_name: "Pat Phone",
    });
    if (error) throw error;
  });

  test.afterAll(async () => {
    sql(RESET);
    for (const u of [owner, customer]) if (u) await deleteUser(u.userId);
  });

  test("customers, a customer, approvals, operations and the menu", async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    const shot = (name: string) =>
      page.screenshot({ path: testInfo.outputPath(`admin-${name}.png`) });

    // Sign in: password, then set up the authenticator.
    await page.goto(`${ADMIN}/admin`);
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel("Password", { exact: true }).fill(owner.password);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Set up authenticator" }).click();
    const secret = (await page.locator("code").first().textContent())!.trim();
    await page.getByLabel("6-digit code").fill(totp(secret));
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: /^Good / })).toBeVisible();

    // Customers: search, three chips, a filter sheet, cards.
    const tabs = page.getByRole("navigation", { name: "Quick links" });
    await tabs.getByRole("link", { name: "Customers" }).click();
    const views = page.getByRole("navigation", { name: "Customer views" });
    await expect(views.getByRole("link", { name: /^All/ })).toBeVisible();
    await expect(views.getByRole("link", { name: /^Payment failed/ })).toBeVisible();
    await page.getByRole("button", { name: "Filter and sort" }).click();
    const sheet = page.getByRole("dialog", { name: "Filter and sort" });
    await expect(sheet.getByRole("combobox", { name: "Sort" })).toBeVisible();
    await sheet.getByRole("button", { name: "Done" }).click();
    await page
      .getByRole("searchbox", { name: "Search customers", exact: true })
      .fill(customer.email);
    await page
      .getByRole("searchbox", { name: "Search customers", exact: true })
      .press("Enter");
    await expect(page).toHaveURL(/[?&]q=/);
    const cards = page.getByRole("list", { name: "Customers" });
    await expect(cards.getByRole("link").first()).toContainText(customer.email);
    await expect(cards.getByRole("link").first()).toContainText("1 form");
    await noSidewaysScroll(page);
    await shot("1-customers");

    // A customer: back arrow, tiles, tabs; once something changes, the
    // send bar is pinned in view, as one row (QA AD24-14: before that it
    // stays in the page, not over it).
    await cards.getByRole("link").first().click();
    await expect(page.getByRole("link", { name: "Back to Customers" })).toBeVisible();
    await expect(page.getByText(`Owner: ${customer.email}`)).toBeVisible();
    await page.getByRole("link", { name: /^Plan/ }).click();
    await expect(page.getByRole("heading", { name: "Change plan" })).toBeVisible();
    const send = page.getByRole("button", { name: "Send for approval" });
    await expect(send).not.toBeInViewport();
    await page.getByLabel(/^Reason/).fill("Customer asked on a ticket");
    await expect(send).toBeInViewport();
    const discard = (await page.getByRole("button", { name: "Discard" }).boundingBox())!;
    const sendBox = (await send.boundingBox())!;
    expect(Math.abs(discard.y - sendBox.y)).toBeLessThan(4);
    await shot("2-customer-plan");
    const box = (await send.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(844 - 56);
    await noSidewaysScroll(page);
    await page.getByRole("link", { name: "Team" }).click();
    await expect(page.getByText(customer.email).last()).toBeVisible();
    await noSidewaysScroll(page);

    // Approvals: short tab names.
    await tabs.getByRole("link", { name: /^Approvals/ }).click();
    await expect(page.getByRole("link", { name: /^For me/ })).toBeVisible();
    await noSidewaysScroll(page);
    await shot("3-approvals");

    // The menu: from the right, grouped, Sign out in view.
    await page.getByRole("button", { name: "Open the menu" }).click();
    const menu = page.getByRole("dialog", { name: "Menu" });
    await expect(menu).toBeVisible();
    // It sits against the right edge once it has finished opening.
    await expect
      .poll(async () => {
        const m = (await menu.boundingBox())!;
        return Math.round(m.x + m.width);
      })
      .toBe(390);
    await expect(menu.getByRole("button", { name: "Sign out" })).toBeInViewport();
    await expect(menu.getByText("Trust and compliance")).toBeVisible();
    await shot("4-menu");

    // Operations: health as rows, switches with a full-width button.
    await menu.getByRole("link", { name: "Operations", exact: true }).click();
    await expect(page.getByRole("heading", { name: "System health" })).toBeVisible();
    const turnOff = page.getByRole("button", { name: "Turn off…" }).first();
    await expect(turnOff).toBeVisible();
    expect((await turnOff.boundingBox())!.width).toBeGreaterThan(250);
    await noSidewaysScroll(page);
    await shot("5-operations");
    // It still asks first.
    await turnOff.click();
    await expect(
      page.getByRole("dialog").getByText("Who should it apply to"),
    ).toBeVisible();
  });
});
