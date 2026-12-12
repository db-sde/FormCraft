import { test, expect, type Browser } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
} from "./helpers";

/**
 * Template library stage 3: a poll's live results and one vote per
 * person, and a quiz's answer review on the ending.
 */
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

const poll = {
  schemaVersion: 1,
  meta: {
    title: "Team lunch",
    autoAdvance: false,
    liveResults: "after_submit",
    oneResponsePerPerson: true,
  },
  theme: {},
  endings: [{ id: "end", title: "Thanks for voting", isDefault: true }],
  questions: [
    {
      id: "q_food",
      type: "single_select",
      order: 0,
      label: "Where should we eat?",
      required: true,
      settings: {
        allowOther: false,
        options: [
          { id: "pizza", label: "Pizza place" },
          { id: "thali", label: "Thali house" },
        ],
      },
    },
  ],
  logic: [],
} as unknown as FormSchemaV1;

const quiz = {
  schemaVersion: 1,
  meta: { title: "Capitals", autoAdvance: false, answerReview: true },
  theme: {},
  variables: [{ id: "v_score", name: "score", type: "number" }],
  endings: [{ id: "end", title: "You scored {{score}} of 2", isDefault: true }],
  questions: [
    {
      id: "q_fr",
      type: "single_select",
      order: 0,
      label: "Capital of France?",
      required: true,
      explanation: "Paris has been the capital since the tenth century.",
      settings: {
        allowOther: false,
        options: [
          {
            id: "paris",
            label: "Paris",
            correct: true,
            scores: [{ variableId: "v_score", points: 1 }],
          },
          { id: "lyon", label: "Lyon" },
        ],
      },
    },
    {
      id: "q_au",
      type: "single_select",
      order: 1,
      label: "Capital of Australia?",
      required: true,
      explanation: "Canberra was built as a compromise between Sydney and Melbourne.",
      settings: {
        allowOther: false,
        options: [
          { id: "sydney", label: "Sydney" },
          {
            id: "canberra",
            label: "Canberra",
            correct: true,
            scores: [{ variableId: "v_score", points: 1 }],
          },
        ],
      },
    },
  ],
  logic: [],
} as unknown as FormSchemaV1;

async function vote(browser: Browser, link: string, choice: string) {
  const context = await browser.newContext({ userAgent: BROWSER_UA });
  const page = await context.newPage();
  await page.goto(link);
  await page.getByRole("radio", { name: new RegExp(choice) }).click();
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByRole("heading", { name: "Thanks for voting" })).toBeVisible();
  return { context, page };
}

test("a poll shows its results after voting, and takes one vote per person", async ({
  browser,
}) => {
  const user = await createConfirmedUser("e2e-poll");
  try {
    const { liveLink, formId } = await createPublishedForm(user, poll);
    // What migration 120 gives a form that had "one response per
    // person": duplicate blocking by browser, with the same message.
    await adminClient()
      .from("forms")
      .update({
        duplicate_blocking: {
          method: "browser",
          window: "all",
          message: "You've already responded to this form. Thank you!",
        },
      })
      .eq("id", formId);

    const first = await vote(browser, liveLink, "Pizza place");
    const results = first.page.getByRole("region", { name: "Results so far" });
    await expect(results).toContainText("1 vote");
    await expect(results).toContainText("Pizza place · your vote");
    await expect(results).toContainText("100%");

    const second = await vote(browser, liveLink, "Thali house");
    const now = second.page.getByRole("region", { name: "Results so far" });
    await expect(now).toContainText("2 votes");
    await expect(now.getByText("50%")).toHaveCount(2);
    await second.context.close();

    // The first browser again: a thank-you and the totals, not the form.
    await first.page.goto(liveLink);
    await expect(first.page.getByText("You've already responded")).toBeVisible();
    await expect(first.page.getByRole("radio")).toHaveCount(0);
    await expect(
      first.page.getByRole("region", { name: "Results so far" }),
    ).toContainText("2 votes");
    // And the server refuses a second start from it.
    const start = await first.page.request.post("/api/responses/start", {
      data: { formId },
    });
    expect(start.status()).toBe(410);
    await first.context.close();

    const { count } = await adminClient()
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .eq("status", "completed");
    expect(count).toBe(2);
  } finally {
    await deleteUser(user.userId);
  }
});

test("a quiz reviews the answers on its ending; explanations wait until then", async ({
  browser,
  request,
}) => {
  const user = await createConfirmedUser("e2e-quiz-review");
  try {
    const { liveLink } = await createPublishedForm(user, quiz);
    const html = await (await request.get(liveLink)).text();
    expect(html).toContain("Capital of France?");
    expect(html).not.toContain("tenth century");

    const context = await browser.newContext({ userAgent: BROWSER_UA });
    const page = await context.newPage();
    await page.goto(liveLink);
    await page.getByRole("radio", { name: /Paris/ }).click();
    await page.getByRole("button", { name: "OK" }).click();
    await page.getByRole("radio", { name: /Sydney/ }).click();
    await page.getByRole("button", { name: "Submit" }).click();

    await expect(page.getByRole("heading", { name: "You scored 1 of 2" })).toBeVisible();
    const review = page.getByRole("region", { name: /Your answers/ });
    await expect(review).toContainText("1 of 2 right");
    const items = review.getByRole("listitem");
    await expect(items.nth(0)).toContainText("Capital of France?");
    await expect(items.nth(0)).toContainText("Right");
    await expect(items.nth(0)).toContainText("tenth century");
    await expect(items.nth(1)).toContainText("Your answer: Sydney");
    await expect(items.nth(1)).toContainText("Right answer: Canberra");
    await expect(items.nth(1)).toContainText("compromise");
    await context.close();
  } finally {
    await deleteUser(user.userId);
  }
});
