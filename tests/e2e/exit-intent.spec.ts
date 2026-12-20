import {
  test,
  expect,
  type Browser,
  type BrowserContextOptions,
  type Page,
} from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  setPlan,
} from "./helpers";

/**
 * Exit-intent popups (P3 spec 52) through the running app: the owner
 * sets it up in Share → Embed, and a visitor on another site sees the
 * popup as they go to leave (a computer) or scroll back up (a phone),
 * on the pages chosen, once, and never again after answering. Below
 * Starter the embed stays a button.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Pricing guide" },
  theme: {
    primaryColor: "#c43c26",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "It's on its way", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_email",
      type: "short_text",
      order: 0,
      label: "Work email",
      required: true,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

/** Another site's pages, on another origin (port 3999, made up here).
 * It stays on localhost: over plain http the response cookie only goes
 * to the same site (on https it's SameSite=None and partitioned), and
 * browsers ask before another site may reach a local address (Local
 * Network Access, which the visitors' browsers allow). */
const SITE = "http://localhost:3999";

async function customerSite(page: Page, code: string) {
  await page.route(`${SITE}/**`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><title>Brightdesk</title>
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <h1>Team plans</h1><div style="height:5000px"></div>${code}`,
    }),
  );
}

/** A visitor's browser. Chromium asks before another site may reach a
 * local address (Local Network Access); the test site is one. */
async function visitorContext(browser: Browser, options: BrowserContextOptions = {}) {
  const context = await browser.newContext(options);
  await context.grantPermissions(["local-network-access"]);
  return context;
}

/** The pointer leaving the window through its top edge. */
async function leaveThroughTop(page: Page) {
  await page.mouse.move(400, 200);
  await page.mouse.move(400, 1);
  // A real browser fires this as the pointer crosses the tab strip; the
  // test's mouse can't leave the page, so the page is told the same.
  await page.evaluate(() =>
    document.dispatchEvent(
      new MouseEvent("mouseout", { bubbles: true, clientY: 0, relatedTarget: null }),
    ),
  );
}

test.describe("exit-intent popups", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;
  let formId = "";
  let slug = "";

  test.beforeAll(async () => {
    user = await createConfirmedUser("e2e-exit");
    const form = await createPublishedForm(user, schema);
    formId = form.formId;
    slug = form.liveLink.split("/").pop()!;
  });
  test.afterAll(async () => {
    if (user) await deleteUser(user.userId);
  });

  test("set up in Share → Embed; opens as a visitor leaves, on the chosen pages, once", async ({
    page,
    browser,
  }) => {
    test.slow();
    await setPlan(user.userId, "starter");
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}/share?embed=1`);
    await page.getByRole("button", { name: "Popup", exact: true }).click();
    await page.getByLabel("When it opens").selectOption("exit");
    const panel = page.getByTestId("exit-intent");
    await panel.getByLabel("Wait before it can show, in seconds").fill("1");
    await panel.getByLabel("Only these pages").check();
    await panel.getByLabel("Show on: path 1").fill("/pricing");
    await panel.getByRole("button", { name: "Add rule" }).last().click();
    await panel.getByLabel("Don't show on: path 1").fill("/checkout");
    await panel.getByLabel("Test a URL").fill("/checkout/pay");
    await expect(panel.getByTestId("exit-test-result")).toHaveText(
      "Wouldn't show: matches starts with /checkout",
    );
    await panel.getByLabel("Test a URL").fill("/pricing/team");
    await expect(panel.getByTestId("exit-test-result")).toHaveText(
      "Would show: matches starts with /pricing",
    );
    await expect(panel.getByText(`trigger="exit"]`)).toBeVisible();
    await panel.getByRole("button", { name: "Save exit settings" }).click();
    await expect(
      page.getByText("Saved. Sites pick it up within a minute."),
    ).toBeVisible();
    const code = (await page.locator("pre").first().textContent())!;
    expect(code).toContain('data-trigger="exit"');

    const { data: saved } = await adminClient()
      .from("forms")
      .select("embed_config")
      .eq("id", formId)
      .single();
    expect(saved!.embed_config).toMatchObject({
      exit: { min_time_s: 1, include: ["/pricing*"], exclude: ["/checkout*"], cap: "7d" },
    });

    // A visitor on a computer.
    const visitor = await visitorContext(browser);
    const site = await visitor.newPage();
    await customerSite(site, code);
    await site.goto(`${SITE}/pricing/team`);
    await site.waitForTimeout(1_200);
    await expect(site.getByRole("dialog")).toBeHidden();
    await leaveThroughTop(site);
    const dialog = site.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const form = site.frameLocator("iframe[data-haikuform-frame]");
    await form.getByRole("textbox").fill("asha@brightdesk.io");
    await form.getByRole("button", { name: /submit|send/i }).click();
    await expect(form.getByText("It's on its way")).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();

    // Answered: never again in this browser, even on another page.
    await site.goto(`${SITE}/pricing/enterprise`);
    await site.waitForTimeout(1_200);
    await leaveThroughTop(site);
    await site.waitForTimeout(500);
    await expect(site.getByRole("dialog")).toBeHidden();
    await visitor.close();

    // A new visitor on a page it doesn't show on.
    const other = await visitorContext(browser);
    const checkout = await other.newPage();
    await customerSite(checkout, code);
    await checkout.goto(`${SITE}/checkout/pay`);
    await checkout.waitForTimeout(1_200);
    await leaveThroughTop(checkout);
    await checkout.waitForTimeout(500);
    await expect(checkout.getByRole("dialog")).toBeHidden();
    await other.close();

    // A phone: a quick scroll back up after reading part of the page.
    const phone = await visitorContext(browser, {
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const mobile = await phone.newPage();
    await customerSite(mobile, code);
    await mobile.goto(`${SITE}/pricing/team`);
    await mobile.waitForTimeout(1_200);
    await expect(mobile.getByRole("dialog")).toBeHidden();
    await mobile.evaluate(() => window.scrollTo(0, 2_400));
    await mobile.waitForTimeout(100);
    await mobile.evaluate(() => window.scrollTo(0, 2_000));
    await expect(mobile.getByRole("dialog")).toBeVisible();
    await phone.close();

    // Counted by device, with the response.
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("analytics_events")
          .select("event_type, metadata")
          .eq("form_id", formId)
          .in("event_type", ["embed_opened", "embed_submitted"]);
        return (data ?? [])
          .map(
            (e) =>
              `${e.event_type}:${(e.metadata as { device?: string } | null)?.device ?? ""}`,
          )
          .sort();
      })
      .toEqual([
        "embed_opened:computer",
        "embed_opened:phone",
        "embed_submitted:computer",
      ]);
    await page.reload();
    await page.getByRole("button", { name: "Popup", exact: true }).click();
    await page.getByLabel("When it opens").selectOption("exit");
    await expect(page.getByTestId("exit-stats")).toHaveText(
      "Exit popup: shown 2 times · 1 response · 50.0% in the last 30 days",
    );
  });

  test("below Starter, the embed stays a button and the owner is told why", async ({
    page,
    browser,
    baseURL,
  }) => {
    await setPlan(user.userId, "free");
    const visitor = await visitorContext(browser);
    const site = await visitor.newPage();
    await customerSite(
      site,
      `<div data-haikuform="${slug}" data-mode="popup" data-trigger="exit" data-label="Get the guide"></div>
       <script src="${baseURL}/api/embed/sdk.js" async></script>`,
    );
    await site.goto(`${SITE}/pricing/team`);
    await expect(site.getByRole("button", { name: "Get the guide" })).toBeVisible();
    await site.waitForTimeout(1_200);
    await leaveThroughTop(site);
    await site.waitForTimeout(500);
    await expect(site.getByRole("dialog")).toBeHidden();
    await site.getByRole("button", { name: "Get the guide" }).click();
    await expect(site.getByRole("dialog")).toBeVisible();
    await visitor.close();

    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}/share?embed=1`);
    await page.getByRole("button", { name: "Popup", exact: true }).click();
    // Locked off plan: the option isn't offered and the shared lock note
    // says why (HF-110).
    await expect(page.getByTestId("plan-lock-exit_intent")).toBeVisible();
    await expect(
      page.getByRole("option", { name: /when they're about to leave/ }),
    ).toBeDisabled();
    await expect(page.getByRole("button", { name: "Save exit settings" })).toHaveCount(0);
  });
});
