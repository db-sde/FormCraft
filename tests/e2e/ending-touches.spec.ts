import { test, expect, type Page } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  waitForSaved,
} from "./helpers";

/**
 * Ending page touches (P1 spec 17) through the running app: confetti,
 * the tick, reduced motion, the button and its countdown. The link's
 * site is answered by the browser; nothing leaves the machine.
 */
test.describe.configure({ mode: "serial" });

const SITE = "https://sahyadritreks.example";

function bookingForm(
  booked: Record<string, unknown>,
  full: Record<string, unknown> = {},
): FormSchemaV1 {
  return {
    schemaVersion: 1,
    meta: { title: "Rajmachi trek booking" },
    theme: {
      primaryColor: "#c93a23",
      backgroundColor: "#ffffff",
      fontFamily: "inter",
      buttonStyle: "rounded",
    },
    endings: [
      {
        id: "booked",
        title: "You're booked, {{answer:q_name}}!",
        description: "We've sent the kit list and meeting point to your WhatsApp.",
        isDefault: true,
        ...booked,
      },
      { id: "full", title: "Trek is full", isDefault: false, ...full },
    ],
    questions: [
      {
        id: "q_name",
        type: "short_text",
        order: 0,
        label: "Your name",
        required: false,
        settings: {},
      },
      {
        id: "q_full",
        type: "yes_no",
        order: 1,
        label: "Try the full date?",
        required: false,
        settings: {},
      },
    ],
    logic: [
      {
        id: "r_full",
        questionId: "q_full",
        operator: "equals",
        value: true,
        action: { type: "jump_to_ending", endingId: "full" },
      },
    ],
  } as unknown as FormSchemaV1;
}

async function finish(page: Page, liveLink: string, full = false) {
  await page.goto(liveLink);
  await page.getByRole("textbox").fill("Priya");
  await page.getByRole("button", { name: "OK" }).click();
  await page.getByRole("radio", { name: full ? "Yes" : "No" }).click();
  // The last answer usually sends the form by itself; if it stays, send.
  const last = page.getByRole("heading", { name: "Try the full date?" });
  try {
    await expect(last).toBeHidden({ timeout: 3000 });
  } catch {
    await page.getByRole("button", { name: "Submit" }).click();
  }
}

const siteVisits = (page: Page) => {
  const visits: string[] = [];
  return page
    .route(`${SITE}/**`, (route) => {
      visits.push(route.request().url());
      return route.fulfill({ contentType: "text/html", body: "<h1>Sahyadri Treks</h1>" });
    })
    .then(() => visits);
};

test.describe("ending page touches", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;

  test.beforeEach(async () => {
    user = await createConfirmedUser("e2e-ending");
  });
  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("confetti for about 2 seconds, then the tick; the button still takes taps", async ({
    page,
  }) => {
    const { liveLink } = await createPublishedForm(
      user,
      bookingForm({
        celebration: { kind: "confetti" },
        blocks: [{ id: "kit", kind: "text", text: "Bring **2 litres** of water." }],
        buttonLabel: "Back to Sahyadri Treks",
        redirectUrl: SITE,
        autoRedirect: false,
      }),
    );
    const visits = await siteVisits(page);
    await finish(page, liveLink);
    await expect(
      page.getByRole("heading", { name: "You're booked, Priya!" }),
    ).toBeVisible();
    const confetti = page.getByTestId("confetti");
    await expect(confetti).toBeVisible();
    await expect(confetti).toHaveAttribute("aria-hidden", "true");
    await expect(page.getByTestId("content-blocks").locator("strong")).toHaveText(
      "2 litres",
    );
    // No countdown: the switch is off.
    await expect(page.getByTestId("redirect-countdown")).toHaveCount(0);
    // Gone after about 2 seconds; the tick stays.
    await expect(confetti).toHaveCount(0, { timeout: 4000 });
    await expect(page.locator("[data-celebration=confetti] path")).toBeVisible();

    // Again, tapping the button while the confetti falls.
    await finish(page, liveLink);
    await expect(page.getByTestId("confetti")).toBeVisible();
    await page.getByRole("button", { name: "Back to Sahyadri Treks" }).click();
    await expect(page).toHaveURL(`${SITE}/`);
    expect(visits).toHaveLength(1);
  });

  test("with reduced motion only a still tick shows", async ({ browser }) => {
    const { liveLink } = await createPublishedForm(
      user,
      bookingForm({ celebration: { kind: "confetti" } }),
    );
    const context = await browser.newContext({
      reducedMotion: "reduce",
      viewport: { width: 390, height: 760 },
    });
    const page = await context.newPage();
    await finish(page, liveLink);
    await expect(
      page.getByRole("heading", { name: "You're booked, Priya!" }),
    ).toBeVisible();
    await expect(page.locator("[data-celebration=confetti]")).toBeVisible();
    await page.waitForTimeout(300);
    await expect(page.getByTestId("confetti")).toHaveCount(0);
    expect(
      await page
        .locator("[data-celebration=confetti] path")
        .evaluate((el) => getComputedStyle(el).animationName),
    ).toBe("none");
    await context.close();
  });

  test("the countdown goes to the link; Stay here stops it", async ({ page }) => {
    const { liveLink } = await createPublishedForm(
      user,
      bookingForm({
        buttonLabel: "Back to Sahyadri Treks",
        redirectUrl: SITE,
        autoRedirect: true,
        redirectDelaySeconds: 3,
      }),
    );
    const visits = await siteVisits(page);
    await finish(page, liveLink);
    const countdown = page.getByTestId("redirect-countdown");
    await expect(countdown).toContainText("Taking you to sahyadritreks.example in");
    await page.getByRole("button", { name: "Stay here" }).click();
    await expect(countdown).toHaveCount(0);
    await page.waitForTimeout(4000);
    expect(visits).toEqual([]);
    await expect(
      page.getByRole("button", { name: "Back to Sahyadri Treks" }),
    ).toBeVisible();

    await finish(page, liveLink);
    await expect(page.getByTestId("redirect-countdown")).toBeVisible();
    await expect(page).toHaveURL(`${SITE}/`, { timeout: 8000 });
  });

  test('the "Trek is full" ending has no confetti', async ({ page }) => {
    const { liveLink } = await createPublishedForm(
      user,
      bookingForm(
        { celebration: { kind: "confetti" } },
        { celebration: { kind: "none" } },
      ),
    );
    await finish(page, liveLink, true);
    await expect(page.getByRole("heading", { name: "Trek is full" })).toBeVisible();
    await expect(page.getByTestId("confetti")).toHaveCount(0);
    await expect(page.locator("[data-celebration]")).toHaveCount(0);
  });

  test("the builder sets the celebration, the button and the switch", async ({
    page,
  }) => {
    const { formId } = await createPublishedForm(user, bookingForm({}));
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page.getByRole("list", { name: "Endings" }).getByRole("button").first().click();

    const celebration = page.getByRole("radiogroup", { name: "Celebration" });
    await expect(celebration.getByRole("radio", { name: "Tick" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await celebration.getByRole("radio", { name: "Confetti" }).click();
    await expect(
      page.getByText("Confetti plays once for about 2 seconds, then the tick."),
    ).toBeVisible();

    await page.getByLabel("Button label").fill("Back to Sahyadri Treks");
    const link = page.getByLabel("Button link");
    await link.fill("http://sahyadritreks.example");
    await expect(
      page.getByText("Use an https:// link, like https://example.com."),
    ).toBeVisible();
    await link.fill("sahyadritreks.example");
    const auto = page.getByRole("switch", { name: /Redirect there by itself after/ });
    await expect(auto).toHaveAttribute("aria-checked", "false");
    await auto.click();
    await expect(
      page.getByRole("switch", { name: "Redirect there by itself after 5 seconds" }),
    ).toHaveAttribute("aria-checked", "true");
    await waitForSaved(page);

    const { data } = await adminClient()
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .eq("status", "draft")
      .maybeSingle();
    const ending = (data?.schema as unknown as FormSchemaV1).endings[0];
    expect(ending).toMatchObject({
      celebration: { kind: "confetti" },
      buttonLabel: "Back to Sahyadri Treks",
      redirectUrl: SITE,
      autoRedirect: true,
      redirectDelaySeconds: 5,
    });
  });
});
