import { test, expect } from "@playwright/test";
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
 * Personality quizzes with outcomes (P3 spec 56) through the running
 * app: the respondent's own ending names their outcome with its bars,
 * an edited request can't pick another ending, the owner sees the
 * Outcome column, filter and chart, and the builder's scoring editor
 * and points grid, with the Free plan's publish warning.
 */
const choice = (
  id: string,
  order: number,
  label: string,
  options: [string, string][],
  points: Record<string, Record<string, number>>,
) => ({
  id,
  type: "single_select",
  order,
  label,
  outcomePoints: points,
  settings: { options: options.map(([oid, text]) => ({ id: oid, label: text })) },
});

const traveller = {
  schemaVersion: 1,
  meta: { title: "What kind of traveller are you?" },
  theme: {},
  endings: [
    { id: "end", title: "Thanks", isDefault: true },
    { id: "e_exp", title: "You're {{outcome}}", description: "{{outcome.description}}" },
    { id: "e_food", title: "You're {{outcome}}", description: "{{outcome.description}}" },
  ],
  logic: [],
  questions: [
    choice(
      "q1",
      1,
      "Pick a holiday view",
      [
        ["q1a", "Mountains"],
        ["q1b", "Street market"],
      ],
      { q1a: { exp: 3, food: 1 }, q1b: { food: 3 } },
    ),
    choice(
      "q2",
      2,
      "Your ideal first morning",
      [
        ["q2a", "A long hike"],
        ["q2b", "A food tour"],
      ],
      { q2a: { exp: 2 }, q2b: { food: 2 } },
    ),
  ],
  outcomes: {
    on: true,
    tie: "deciding",
    showScores: true,
    list: [
      {
        id: "exp",
        key: "explorer",
        label: "The Explorer",
        emoji: "🧭",
        description: "You'd rather get lost than follow a plan.",
        endingId: "e_exp",
      },
      {
        id: "food",
        key: "foodie",
        label: "The Foodie",
        emoji: "🍜",
        description: "You plan trips around meals.",
        endingId: "e_food",
      },
    ],
  },
} as unknown as FormSchemaV1;

test.describe("outcome quiz", () => {
  test("the respondent gets their outcome; the owner sees it in responses and analytics", async ({
    page,
    browser,
  }) => {
    const user = await createConfirmedUser("outcome-quiz");
    try {
      const { formId, liveLink } = await createPublishedForm(user, traveller);
      await setPlan(user.userId, "starter");

      // An edited submit asking for the Foodie's ending changes nothing.
      const respondent = await browser.newPage();
      await respondent.route("**/api/responses/*/complete", async (route) => {
        const body = JSON.parse(route.request().postData() ?? "{}");
        await route.continue({
          postData: JSON.stringify({
            ...body,
            endingId: "e_food",
            outcome: { key: "foodie", points: { foodie: 99 } },
          }),
        });
      });
      await respondent.goto(liveLink);
      await respondent.getByText("Mountains").click();
      await expect(respondent.getByText("Your ideal first morning")).toBeVisible();
      await respondent.getByText("A long hike").click();
      const submit = respondent.getByRole("button", { name: /submit/i });
      if (await submit.isVisible().catch(() => false)) await submit.click();

      await expect(
        respondent.getByRole("heading", { name: "You're The Explorer" }),
      ).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        respondent.getByText("You'd rather get lost than follow a plan."),
      ).toBeVisible();
      await expect(respondent.locator('[data-fc="outcome-emoji"]')).toHaveText("🧭");
      const scores = respondent.locator('[data-fc="outcome-scores"]');
      await expect(scores).toContainText("Explorer");
      await expect(scores).toContainText("83%");
      await respondent.close();

      const { data: saved } = await adminClient()
        .from("responses")
        .select("outcome_key, outcome_points, ending_id")
        .eq("form_id", formId)
        .eq("status", "completed")
        .single();
      expect(saved).toEqual({
        outcome_key: "explorer",
        outcome_points: { explorer: 5, foodie: 1 },
        ending_id: "e_exp",
      });

      await loginViaUI(page, user.email, user.password);
      await page.goto(`/forms/${formId}/responses`);
      await expect(page.getByTestId("outcome-cell").first()).toHaveText("The Explorer");
      await page.getByRole("button", { name: "Outcome", exact: true }).click();
      await page.getByRole("menuitem", { name: "The Foodie" }).click();
      await expect(page).toHaveURL(/outcome=foodie/);
      await expect(page.getByTestId("outcome-cell")).toHaveCount(0);

      await page.goto(`/forms/${formId}/responses?tab=summary`);
      const chart = page.getByTestId("outcome-chart");
      await expect(chart).toContainText("The Explorer");
      await expect(chart).toContainText("1 · 100%");
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("the builder edits outcomes and points; Free can build but not publish", async ({
    page,
  }) => {
    const user = await createConfirmedUser("outcome-builder");
    try {
      const { formId } = await createPublishedForm(user, traveller);
      await loginViaUI(page, user.email, user.password);
      await page.goto(`/forms/${formId}`);
      await expect(
        page.getByRole("status").filter({ hasText: "Outcome quizzes" }),
      ).toContainText("Available on Starter and up.");

      // The left column lists the outcomes; points questions are marked.
      await expect(page.getByTestId("outcomes-list")).toContainText("The Explorer");
      // The selected row (the first question) leaves its tags out.
      await expect(page.getByTestId("points-tag")).toHaveCount(1);

      // The points grid for a question.
      await page
        .getByRole("button", { name: /Pick a holiday view/ })
        .filter({ visible: true })
        .first()
        .click();
      const grid = page.getByTestId("points-grid");
      await expect(grid).toBeVisible();
      await expect(grid.getByLabel("Mountains: points for The Explorer")).toHaveValue(
        "3",
      );
      await grid.getByLabel("Street market: points for The Explorer").fill("2");
      await expect(page.getByTestId("highest-totals")).toContainText("🧭 5");

      // Quiz scoring: the editor, and Test the scoring.
      await page.getByRole("button", { name: /Quiz scoring/ }).click();
      await expect(page.getByTestId("outcome-row")).toHaveCount(2);
      await expect(
        page.getByText("Outcome quizzes are on Starter and up."),
      ).toBeVisible();
      const test = page.getByTestId("test-scoring");
      await test.getByLabel(/Test answer: 1 · Pick a holiday view/).selectOption("q1b");
      await test
        .getByLabel(/Test answer: 2 · Your ideal first morning/)
        .selectOption("q2b");
      await expect(page.getByTestId("test-winner")).toContainText("Winner: The Foodie");
    } finally {
      await deleteUser(user.userId);
    }
  });
});
