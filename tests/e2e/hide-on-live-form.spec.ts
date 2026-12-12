import { test, expect, type Browser } from "@playwright/test";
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
 * Hiding a question on the live form (P1 spec 10) through the running
 * app: the builder's eye button, the "Used elsewhere" list and the
 * changes chip; respondents still see it until the next publish, then
 * don't; a link value for it is still saved; it can be shown again; and
 * the last shown question can't be hidden.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Property enquiry" },
  theme: {
    primaryColor: "#c43c26",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "We'll be in touch", isDefault: true }],
  logic: [],
  questions: [
    { id: "q_name", type: "short_text", order: 0, label: "Your name", settings: {} },
    {
      id: "q_area",
      type: "short_text",
      order: 1,
      label: "Which area?",
      required: true,
      prefillKey: "area",
      settings: {},
    },
    {
      id: "q_note",
      type: "short_text",
      order: 2,
      label: "Anything about {{answer:q_area|your chosen area}}?",
      settings: {},
    },
  ],
  rules: [
    {
      id: "r_area",
      on: { event: "question_answered", questionId: "q_area" },
      when: {
        type: "compare",
        left: { type: "answer", questionId: "q_area" },
        op: "eq",
        right: { type: "literal", value: "Baner" },
      },
      then: [{ type: "jump_to_ending", endingId: "end" }],
    },
  ],
} as unknown as FormSchemaV1;

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

/** The live form's question titles, answering each with "x". */
async function walk(browser: Browser, link: string): Promise<string[]> {
  const context = await browser.newContext({ userAgent: BROWSER_UA });
  const page = await context.newPage();
  await page.goto(link);
  const seen: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    const ending = page.getByRole("heading", { name: "We'll be in touch" });
    const heading = page.getByRole("heading", { level: 2 }).or(ending).first();
    await heading.waitFor();
    if (await ending.isVisible()) break;
    const title = (await heading.textContent())?.replace(/\s*\*.*$/, "").trim() ?? "";
    seen.push(title);
    await page.getByRole("textbox").first().fill("Priya");
    await page
      .getByRole("button", { name: /^(OK|Submit)/ })
      .first()
      .click();
    await expect(page.getByRole("heading", { name: title })).toHaveCount(0);
  }
  await context.close();
  return seen;
}

test.describe("hide on the live form", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;

  test.beforeEach(async () => {
    user = await createConfirmedUser("e2e-hide");
  });

  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("hide, publish, prefill, show again", async ({ page, browser }) => {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    const list = page.getByRole("list", { name: "Questions" });

    await list.getByRole("button", { name: /^2 / }).click();
    await page
      .getByRole("button", { name: 'Hide "Which area?" from respondents' })
      .click();
    await expect(page.getByTestId("hidden-banner")).toContainText(
      "Hidden on the live form from your next publish.",
    );
    const uses = page.getByTestId("hidden-uses");
    await expect(uses).toContainText("Rule 1 uses this question");
    await expect(uses).toContainText("shows its fallback text, “your chosen area”");
    await expect(uses).toContainText("?area=");
    await expect(page.getByText("is ignored while it's hidden")).toBeVisible();
    await expect(page.getByText("Questions · 3 · 1 hidden")).toBeVisible();
    await waitForSaved(page);
    await expect(page.getByTestId("changes-to-publish")).toHaveText(
      "1 change to publish",
    );

    // Not published yet: respondents still see it.
    expect(await walk(browser, liveLink)).toEqual([
      "Your name",
      "Which area?",
      "Anything about Priya?",
    ]);

    await page.getByRole("button", { name: "Publish changes" }).click();
    await expect(page.getByRole("button", { name: "Published" })).toBeVisible();
    const admin = adminClient();
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("form_versions")
          .select("schema")
          .eq("form_id", formId)
          .eq("status", "published")
          .single();
        const questions = (data?.schema as unknown as FormSchemaV1).questions;
        return questions.find((q) => q.id === "q_area")?.hiddenFromRespondents;
      })
      .toBe(true);
    expect(await walk(browser, liveLink)).toEqual([
      "Your name",
      "Anything about your chosen area?",
    ]);

    // A link value for the hidden question is still saved.
    expect(await walk(browser, `${liveLink}?area=Wakad`)).toEqual([
      "Your name",
      "Anything about your chosen area?",
    ]);
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("answers")
          .select("value, responses!inner(form_id)")
          .eq("question_id", "q_area")
          .eq("responses.form_id", formId);
        return (data ?? []).map((a) => a.value).sort();
      })
      // The answer given before it was hidden is kept too.
      .toEqual(["Priya", "Wakad"]);

    // Show it again.
    await page.getByRole("button", { name: "Show again" }).click();
    await expect(page.getByTestId("hidden-banner")).toHaveCount(0);
    await waitForSaved(page);
    await page.getByRole("button", { name: "Publish changes" }).click();
    await expect(page.getByRole("button", { name: "Publish changes" })).toHaveCount(0);
    expect(await walk(browser, liveLink)).toContain("Which area?");
  });

  test("the last shown question can't be hidden", async ({ page }) => {
    const { formId } = await createPublishedForm(user, schema);
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    const list = page.getByRole("list", { name: "Questions" });
    for (const [n, label] of [
      [1, "Your name"],
      [2, "Which area?"],
    ] as const) {
      await list.getByRole("button", { name: new RegExp(`^${n} `) }).click();
      await page
        .getByRole("button", { name: `Hide "${label}" from respondents` })
        .click();
    }
    await list.getByRole("button", { name: /^3 / }).click();
    await page
      .getByRole("button", { name: /^Hide "Anything about .*" from respondents$/ })
      .click();
    await expect(
      page.getByText("A form needs at least one question that respondents can see."),
    ).toBeVisible();
    await expect(page.getByText("Questions · 3 · 2 hidden")).toBeVisible();
  });
});
