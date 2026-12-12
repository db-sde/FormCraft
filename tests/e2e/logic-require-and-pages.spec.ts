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
 * Logic that requires a question or shows a page (P1 spec 9) through the
 * running app: the star comes and goes as the budget changes, a page a
 * rule shows appears only for Commercial, the server answers 422 for a
 * missing required-by-rule answer, and the builder adds the new actions.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Property enquiry", layout: "classic" },
  theme: {
    primaryColor: "#c43c26",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "We'll be in touch", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_kind",
      type: "single_select",
      order: 0,
      label: "Property type",
      settings: {
        options: [
          { id: "home", label: "Home" },
          { id: "commercial", label: "Commercial" },
        ],
      },
    },
    { id: "q_budget", type: "number", order: 1, label: "Your budget", settings: {} },
    { id: "q_phone", type: "short_text", order: 2, label: "Phone", settings: {} },
    {
      id: "p_office",
      type: "page_break",
      order: 3,
      label: "Office details",
      settings: {},
    },
    { id: "q_office", type: "short_text", order: 4, label: "Office size", settings: {} },
  ],
  rules: [
    {
      id: "r_phone",
      on: { event: "question_answered", questionId: "q_budget" },
      when: {
        type: "compare",
        left: { type: "answer", questionId: "q_budget" },
        op: "gt",
        right: { type: "literal", value: 2_000_000 },
      },
      then: [{ type: "require_question", questionId: "q_phone" }],
    },
    {
      id: "r_office",
      on: { event: "question_answered", questionId: "q_kind" },
      when: {
        type: "compare",
        left: { type: "answer", questionId: "q_kind" },
        op: "eq",
        right: { type: "literal", value: "commercial" },
      },
      then: [{ type: "show_page", pageId: "p_office" }],
    },
  ],
} as unknown as FormSchemaV1;

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

test.describe("logic: require and show pages", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;

  test.beforeEach(async () => {
    user = await createConfirmedUser("e2e-logic9");
  });

  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("respondents: the star follows the budget, the page follows the type", async ({
    browser,
    request,
  }) => {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    const context = await browser.newContext({ userAgent: BROWSER_UA });
    const page = await context.newPage();
    await page.goto(liveLink);

    const phone = page.getByRole("heading", { name: /^Phone/ });
    await expect(phone).toBeVisible();
    await expect(phone).not.toContainText("*");
    const budget = page.locator('[data-step-question="q_budget"] input');
    await budget.fill("2500000");
    await expect(phone).toContainText("*");
    await expect(page.getByText("This question is now required.")).toBeAttached();
    await budget.fill("100000");
    await expect(phone).not.toContainText("*");
    await budget.fill("2500000");
    await expect(phone).toContainText("*");

    // Home: no office page, and the phone is needed.
    await page.getByRole("radio", { name: "Home" }).click();
    await page.getByRole("button", { name: /^Submit/ }).click();
    await expect(page.getByText(/required|answer this/i).first()).toBeVisible();
    await page.locator('[data-step-question="q_phone"] input').fill("98220 12345");

    // Commercial: the office page comes next.
    await page.getByRole("radio", { name: "Commercial" }).click();
    await page.getByRole("button", { name: /^Next/ }).click();
    await expect(page.getByRole("heading", { name: "Office details" })).toBeVisible();
    await page.locator('[data-step-question="q_office"] input').fill("40 seats");
    // Back to Home: the office answer is kept here, but not sent.
    await page.getByRole("button", { name: /^Back/ }).click();
    await page.getByRole("radio", { name: "Home" }).click();
    await page.getByRole("button", { name: /^Submit/ }).click();
    await expect(page.getByRole("heading", { name: "We'll be in touch" })).toBeVisible();
    await context.close();

    const admin = adminClient();
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("answers")
          .select("question_id, responses!inner(form_id, status)")
          .eq("responses.form_id", formId)
          .eq("responses.status", "completed");
        return (data ?? []).map((a) => a.question_id).sort();
      })
      .toEqual(["q_budget", "q_kind", "q_phone"]);

    // The server works the rule out itself: 422 without the phone.
    const start = await request.post("/api/responses/start", { data: { formId } });
    const { responseId } = (await start.json()) as { responseId: string };
    const missing = await request.post(`/api/responses/${responseId}/complete`, {
      data: {
        clientRevision: 1,
        lastQuestionId: "q_phone",
        answers: { q_kind: "home", q_budget: 2_500_000 },
        idempotencyKey: crypto.randomUUID(),
      },
    });
    expect(missing.status()).toBe(422);
    expect(await missing.json()).toMatchObject({
      error: { code: "missing_required" },
      question_id: "q_phone",
    });
  });

  test("builder: add Require a question and see it in the summary", async ({ page }) => {
    const { formId } = await createPublishedForm(user, schema);
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page.getByRole("button", { name: /^Logic/ }).click();
    await expect(page.getByTestId("rule-count")).toHaveText("Logic rules · 2 of 100");

    const states = page.getByTestId("rule-states");
    await expect(states).toContainText("Page 2 starts hidden. Rule 2 shows it.");
    await expect(states).toContainText("required by rule 1");
    await expect(
      page.getByText("1 of 20 conditions · 1 of 20 actions").first(),
    ).toBeVisible();

    // Rule 2 also makes the phone optional.
    const rule2 = page.locator("#rule-r_office");
    await rule2.getByRole("button", { name: "Action" }).click();
    const menu = page.getByRole("menu");
    await expect(
      menu.getByRole("menuitem", { name: /Require a question\s*New/ }),
    ).toBeVisible();
    await menu.getByRole("menuitem", { name: /Make a question optional/ }).click();
    await expect(rule2.getByText(/and make .*optional/)).toBeVisible();
    await expect(states).toContainText("optional if rule 2");
    await expect(rule2.getByText("1 of 20 conditions · 2 of 20 actions")).toBeVisible();
  });
});
