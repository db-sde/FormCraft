import { test, expect, type Page } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
} from "./helpers";

/**
 * Default values (P1 spec 15) through the running app: a saved default
 * is the answer untouched, a link value wins, a required suggestion
 * asks to be checked, an optional one saves nothing, a rule on the
 * default fires straight away, "today" is the respondent's date, and
 * the builder refuses a default that isn't a valid answer.
 */
const theme = {
  primaryColor: "#0f172a",
  backgroundColor: "#ffffff",
  fontFamily: "inter",
  buttonStyle: "rounded",
};

const schema = {
  schemaVersion: 1,
  meta: { title: "Table booking" },
  theme,
  endings: [{ id: "end", title: "Booked!", isDefault: true }],
  questions: [
    {
      id: "q_people",
      type: "number",
      order: 0,
      label: "How many people?",
      required: true,
      prefillKey: "people",
      settings: { min: 1, max: 12 },
      default: { value: 2, mode: "save" },
    },
    {
      id: "q_solo",
      type: "short_text",
      order: 1,
      label: "Just you, then?",
      settings: {},
    },
    {
      id: "q_group",
      type: "short_text",
      order: 2,
      label: "Name for the group",
      required: true,
      settings: {},
      default: { value: "Friends", mode: "suggest" },
    },
    {
      id: "q_note",
      type: "short_text",
      order: 3,
      label: "Anything else?",
      settings: {},
      default: { value: "No allergies", mode: "suggest" },
    },
    {
      id: "q_day",
      type: "date",
      order: 4,
      label: "Which day?",
      settings: {},
      default: { value: { kind: "today" }, mode: "save" },
    },
  ],
  // people > 1 → straight to the group's name.
  logic: [
    {
      id: "r_group",
      questionId: "q_people",
      operator: "gt",
      value: 1,
      action: { type: "jump_to_question", questionId: "q_group" },
    },
  ],
} as unknown as FormSchemaV1;

async function storedAnswers(formId: string) {
  const admin = adminClient();
  let found: Record<string, unknown> = {};
  await expect
    .poll(async () => {
      const { data } = await admin
        .from("responses")
        .select("answers(question_id, value)")
        .eq("form_id", formId)
        .eq("status", "completed");
      found = Object.fromEntries(
        (data?.[0]?.answers ?? []).map((a) => [a.question_id, a.value]),
      );
      return Object.keys(found).length;
    })
    .toBeGreaterThan(0);
  return found;
}

/** The respondent's own date, from the browser. */
async function browserToday(page: Page) {
  return page.evaluate(() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
}

const ok = (page: Page) => page.getByRole("button", { name: /^(OK|Submit)/ }).first();

test.describe("default values", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;

  test.beforeEach(async () => {
    user = await createConfirmedUser("e2e-defaults");
  });

  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("saved default, the rule on it, a required suggestion and today", async ({
    page,
  }) => {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    await page.goto(liveLink);

    // People starts at 2, in the normal colour, and counts as answered.
    const people = page.getByRole("spinbutton", { name: "How many people?" });
    await expect(people).toHaveValue("2");
    await expect(page.getByTestId("default-tag")).toHaveCount(0);
    await ok(page).click();

    // people > 1 fired straight away: the group's name, not "Just you".
    const group = page.getByRole("textbox", { name: "Name for the group" });
    await expect(group).toHaveValue("Friends");
    await expect(page.getByTestId("default-tag")).toHaveText("Default");
    // Required and untouched: asked to check it first.
    await ok(page).click();
    await expect(page.getByText("Check this answer and press OK")).toBeVisible();
    await expect(group).toBeVisible();
    await expect(page.getByTestId("default-tag")).toHaveCount(0);
    await ok(page).click();

    // Optional suggestion left alone: shown, saves nothing.
    await expect(page.getByRole("textbox", { name: "Anything else?" })).toHaveValue(
      "No allergies",
    );
    await ok(page).click();

    // "Today" is the respondent's date.
    const today = await browserToday(page);
    await expect(page.getByRole("heading", { name: "Which day?" })).toBeVisible();
    await ok(page).click();
    await expect(page.getByRole("heading", { name: "Booked!" })).toBeVisible();

    expect(await storedAnswers(formId)).toEqual({
      q_people: 2,
      q_group: "Friends",
      q_day: today,
    });
  });

  test("a link value beats the default", async ({ page }) => {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    await page.goto(`${liveLink}?people=1`);
    await expect(page.getByRole("spinbutton", { name: "How many people?" })).toHaveValue(
      "1",
    );
    await ok(page).click();
    // people = 1: the rule doesn't fire.
    await expect(page.getByRole("textbox", { name: "Just you, then?" })).toBeVisible();
    await page.getByRole("textbox", { name: "Just you, then?" }).fill("Yes");
    await ok(page).click();
    await page.getByRole("textbox", { name: "Name for the group" }).fill("Solo");
    await ok(page).click();
    await ok(page).click();
    await ok(page).click();
    await expect(page.getByRole("heading", { name: "Booked!" })).toBeVisible();
    expect(await storedAnswers(formId)).toMatchObject({ q_people: 1, q_solo: "Yes" });

    await page.goto(`${liveLink}?people=4`);
    await expect(page.getByRole("spinbutton", { name: "How many people?" })).toHaveValue(
      "4",
    );
  });

  test("the builder refuses a default of 15 with a max of 12", async ({ page }) => {
    const { formId } = await createPublishedForm(user, schema);
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    const list = page.getByRole("list", { name: "Questions" });
    // The tag shows on rows that aren't selected (question 1 is).
    await expect(list.getByText("default today")).toBeVisible();
    await list.getByRole("button", { name: /^1\b/ }).first().click();

    const value = page.getByRole("spinbutton", { name: "Default answer" });
    await expect(value).toHaveValue("2");
    await value.fill("15");
    await expect(
      page.getByRole("alert").filter({ hasText: "isn't a valid answer" }),
    ).toBeVisible();
    // Not saved: the draft keeps 2.
    const admin = adminClient();
    await page.waitForTimeout(2500);
    const { data } = await admin
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .eq("status", "draft")
      .maybeSingle();
    const draft = data?.schema as unknown as FormSchemaV1 | undefined;
    const saved = draft?.questions.find((q) => q.id === "q_people")?.default?.value;
    expect(saved === undefined || saved === 2).toBe(true);

    await value.fill("12");
    await expect(
      page.getByRole("alert").filter({ hasText: "isn't a valid answer" }),
    ).toHaveCount(0);

    // Another question selected: question 1's tag shows the new default.
    await list.getByRole("button", { name: /^2\b/ }).first().click();
    await expect(list.getByText("default 12")).toBeVisible();
  });
});
