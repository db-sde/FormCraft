import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
} from "./helpers";

/**
 * Slider question (P1 spec 4) through the running app: required means
 * moved, keyboard only, the value shown formatted and stored as the raw
 * number, off-step answers refused by the server, and the builder's
 * panel counting positions.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Property enquiry" },
  theme: {
    primaryColor: "#0f172a",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks!", isDefault: true }],
  questions: [
    {
      id: "q_budget",
      type: "slider",
      order: 0,
      label: "What's your budget?",
      required: true,
      settings: {
        min: 0,
        max: 5_000_000,
        step: 50_000,
        format: { kind: "currency", currency: "INR", decimals: 0 },
        leftLabel: "Starter flat",
        rightLabel: "Premium",
        showValue: true,
        typeable: false,
        topIsOrMore: true,
      },
    },
    {
      id: "q_people",
      type: "slider",
      order: 1,
      label: "How many people?",
      required: false,
      settings: {
        min: 0,
        max: 100,
        step: 5,
        suffix: "people",
        format: { kind: "plain", decimals: 0 },
        showValue: true,
        typeable: false,
        topIsOrMore: false,
      },
    },
  ],
  logic: [],
} as unknown as FormSchemaV1;

test.describe("slider question", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;

  test.beforeEach(async () => {
    user = await createConfirmedUser("e2e-slider");
  });

  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("required means moved; keys pick values; the raw number is stored", async ({
    page,
  }) => {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    await page.goto(liveLink);

    const budget = page.getByRole("slider", { name: "What's your budget?" });
    await expect(budget).toBeVisible();
    await expect(page.getByTestId("slider-bubble")).toHaveText("Drag to choose");

    // Untouched: no answer, so OK waits, with the slider's own message.
    await expect(page.getByRole("button", { name: "OK" })).toBeDisabled();
    await expect(page.getByText("Move the slider to choose a value.")).toBeVisible();

    // Keyboard only: End, then Left ×3.
    await budget.focus();
    await page.keyboard.press("End");
    await expect(page.getByTestId("slider-bubble")).toHaveText("₹50,00,000+");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByTestId("slider-bubble")).toHaveText("₹48,50,000");
    await expect(budget).toHaveAttribute("aria-valuetext", "₹48,50,000");
    await page.keyboard.press("Enter");

    // The optional one, left alone, stores nothing.
    await expect(page.getByRole("slider", { name: "How many people?" })).toBeVisible();
    await page
      .getByRole("button", { name: /^(Submit|OK)/ })
      .first()
      .click();
    await expect(page.getByRole("heading", { name: "Thanks!" })).toBeVisible();

    const admin = adminClient();
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("responses")
          .select("status, answers(question_id, value)")
          .eq("form_id", formId)
          .eq("status", "completed");
        return data?.[0]?.answers ?? [];
      })
      .toEqual([{ question_id: "q_budget", value: 4_850_000 }]);
  });

  test("the server refuses a value off the step", async ({ page }) => {
    const { formId } = await createPublishedForm(user, schema);
    const start = await page.request.post("/api/responses/start", { data: { formId } });
    const { responseId } = await start.json();
    const done = await page.request.post(`/api/responses/${responseId}/complete`, {
      data: {
        clientRevision: 1,
        lastQuestionId: "q_people",
        answers: { q_budget: 2_500_000, q_people: 33 },
        idempotencyKey: crypto.randomUUID(),
      },
    });
    expect(done.status()).toBe(422);
    const body = await done.json();
    expect(body.error.code).toBe("invalid_answer");
    expect(body.error.errors).toEqual([
      { questionId: "q_people", message: "Choose a value on the slider." },
    ]);
  });

  test("the builder counts positions and shows the format", async ({ page }) => {
    const { formId } = await createPublishedForm(user, schema);
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page
      .getByRole("list", { name: "Questions" })
      .getByRole("button", { name: /^1\b/ })
      .first()
      .click();
    await expect(page.getByTestId("slider-positions")).toHaveText(
      "101 positions · shown as ₹25,00,000 · CSV gets 2500000",
    );
    await page.getByRole("spinbutton", { name: "Step" }).fill("3");
    await expect(
      page.getByText("The step must divide the range into whole steps."),
    ).toBeVisible();
  });
});

test("on a phone, dragging the slider doesn't scroll the page and a tap jumps", async ({
  browser,
}) => {
  const user = await createConfirmedUser("e2e-slider-phone");
  try {
    const { liveLink } = await createPublishedForm(user, schema);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.goto(liveLink);
    const budget = page.getByRole("slider", { name: "What's your budget?" });
    const box = (await budget.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    const before = await page.evaluate(() => window.scrollY);
    // A tap near the right end moves the handle there.
    await page.touchscreen.tap(box.x + box.width * 0.9, box.y + box.height / 2);
    await expect(page.getByTestId("slider-bubble")).not.toHaveText("Drag to choose");
    expect(Number(await budget.inputValue())).toBeGreaterThan(4_000_000);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
    await context.close();
  } finally {
    await deleteUser(user.userId);
  }
});
