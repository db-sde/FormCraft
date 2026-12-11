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
 * Switch, checkbox and multi-select dropdown (P1 spec 16) through the
 * running app: an untouched switch saves false and counts in a
 * calculation, a required checkbox blocks with its message and keeps the
 * text and time, its link doesn't tick it, a link can't tick it, a
 * maximum of 3 stops a fourth pick, and the phone sheet.
 */
const answer = (questionId: string) => ({ type: "answer", questionId }) as const;
const DIETS = [
  "Vegetarian",
  "Jain",
  "Vegan",
  "No onion or garlic",
  "Gluten-free",
  "Nut allergy",
  "Dairy-free",
  "Eggless",
  "Low salt",
  "Diabetic",
];

function schemaFor(baseUrl: string) {
  return {
    schemaVersion: 1,
    meta: { title: "Rajmachi trek booking" },
    theme: {
      primaryColor: "#c43c26",
      backgroundColor: "#ffffff",
      fontFamily: "inter",
      buttonStyle: "rounded",
    },
    endings: [{ id: "end", title: "Booked!", isDefault: true }],
    questions: [
      {
        id: "q_people",
        type: "number",
        order: 0,
        label: "How many people?",
        required: true,
        settings: { min: 1, max: 12 },
        default: { value: 2, mode: "save" },
      },
      {
        id: "q_ins",
        type: "yes_no",
        order: 1,
        label: "Add travel insurance?",
        settings: { display: "switch", switchLabel: "Yes, ₹149 per person" },
      },
      {
        id: "q_agree",
        type: "checkbox",
        order: 2,
        label: "Before you book",
        required: true,
        prefillKey: "agree",
        settings: {
          text: `I've read the [trek safety rules](${baseUrl}/pricing) and I'm fit for a 12 km hike.`,
        },
      },
      {
        id: "q_diet",
        type: "multi_select",
        order: 3,
        label: "Dietary needs",
        settings: {
          options: DIETS.map((label, i) => ({ id: `d${i}`, label })),
          layout: "dropdown",
          maxSelections: 3,
        },
      },
    ],
    logic: [],
    calculations: [
      {
        id: "c_ins",
        name: "insurance",
        expr: {
          type: "binary",
          op: "*",
          left: {
            type: "binary",
            op: "*",
            left: answer("q_ins"),
            right: { type: "literal", value: 149 },
          },
          right: answer("q_people"),
        },
        format: { kind: "currency", currency: "INR", decimals: 0 },
        store: true,
      },
    ],
  } as unknown as FormSchemaV1;
}

const ok = (page: Page) => page.getByRole("button", { name: /^(OK|Submit)/ }).first();

async function completed(formId: string) {
  const admin = adminClient();
  let row: {
    calculations: unknown;
    answers: { question_id: string; value: unknown }[];
  } | null = null;
  await expect
    .poll(async () => {
      const { data } = await admin
        .from("responses")
        .select("calculations, answers(question_id, value)")
        .eq("form_id", formId)
        .eq("status", "completed");
      row = (data?.[0] as typeof row) ?? null;
      return row !== null;
    })
    .toBe(true);
  const r = row!;
  return {
    calculations: r.calculations as Record<string, number>,
    answers: Object.fromEntries(r.answers.map((a) => [a.question_id, a.value])),
  };
}

test.describe("switch, checkbox and multi-select dropdown", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;

  test.beforeEach(async () => {
    user = await createConfirmedUser("e2e-toggles");
  });

  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("an untouched switch saves false; the checkbox and the dropdown", async ({
    page,
    baseURL,
  }) => {
    const { formId, liveLink } = await createPublishedForm(user, schemaFor(baseURL!));
    // A link can't tick the box.
    await page.goto(`${liveLink}?agree=true`);
    await ok(page).click();

    // The switch: off, announced as a switch, left alone.
    const sw = page.getByRole("switch", { name: "Yes, ₹149 per person" });
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await ok(page).click();

    // The checkbox: not ticked by the link; required blocks with its message.
    const box = page.getByRole("checkbox", { name: /trek safety rules/ });
    await expect(box).not.toBeChecked();
    // OK is dimmed until it's ticked; pressing it says why.
    await ok(page).click({ force: true });
    await expect(page.getByText("Please tick this box to go on")).toBeVisible();
    // The link opens a new tab and doesn't tick the box.
    const popup = page.waitForEvent("popup");
    await page.getByRole("link", { name: "trek safety rules" }).click();
    await (await popup).close();
    await expect(box).not.toBeChecked();
    await box.check();
    await ok(page).click();

    // The dropdown: picking keeps the list open; a fourth pick is stopped.
    const combo = page.getByRole("combobox", { name: "Dietary needs" });
    await combo.click();
    const list = page.getByRole("listbox", { name: "Dietary needs" });
    await expect(list).toHaveAttribute("aria-multiselectable", "true");
    for (const name of ["Vegetarian", "Jain", "Vegan"]) {
      await list.getByRole("option", { name }).click();
    }
    await expect(list).toBeVisible();
    await expect(page.getByText("3 picked of up to 3")).toBeVisible();
    await list.getByRole("option", { name: "Gluten-free" }).click({ force: true });
    await expect(page.getByText("Pick up to 3")).toBeVisible();
    await expect(list.getByRole("option", { name: "Gluten-free" })).toHaveAttribute(
      "aria-selected",
      "false",
    );
    // Searching, then removing a chip.
    await combo.fill("eggl");
    await expect(list.getByRole("option")).toHaveCount(1);
    await page.getByRole("button", { name: "Remove Vegan" }).click();
    await list.getByRole("option", { name: "Eggless" }).click();
    await page.keyboard.press("Escape");
    await ok(page).click();
    await expect(page.getByRole("heading", { name: "Booked!" })).toBeVisible();

    const { answers, calculations } = await completed(formId);
    expect(answers.q_ins).toBe(false);
    expect(answers.q_diet).toEqual(["d0", "d1", "d7"]);
    expect(answers.q_agree).toMatchObject({
      value: true,
      agreed_text: expect.stringContaining("trek safety rules"),
    });
    expect(
      Date.parse((answers.q_agree as { agreed_at: string }).agreed_at),
    ).toBeGreaterThan(Date.now() - 5 * 60_000);
    expect(calculations.insurance).toBe(0);
  });

  test("insurance × 149 × people is 298 for 2 people with the switch on", async ({
    page,
    baseURL,
  }) => {
    const { formId, liveLink } = await createPublishedForm(user, schemaFor(baseURL!));
    await page.goto(liveLink);
    await ok(page).click();
    const sw = page.getByRole("switch", { name: "Yes, ₹149 per person" });
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await ok(page).click();
    await page.getByRole("checkbox", { name: /trek safety rules/ }).check();
    await ok(page).click();
    await ok(page).click();
    await expect(page.getByRole("heading", { name: "Booked!" })).toBeVisible();
    const { answers, calculations } = await completed(formId);
    expect(answers.q_ins).toBe(true);
    expect(calculations.insurance).toBe(298);
  });

  test("on a 390 px phone the list is a sheet with search and Done", async ({
    browser,
    baseURL,
  }) => {
    const { liveLink } = await createPublishedForm(user, schemaFor(baseURL!));
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.goto(liveLink);
    await ok(page).click();
    await ok(page).click();
    await page.getByRole("checkbox", { name: /trek safety rules/ }).check();
    await ok(page).click();

    await page.getByRole("combobox", { name: "Dietary needs" }).click();
    const sheet = page.getByRole("dialog", { name: "Dietary needs" });
    await expect(sheet).toBeVisible();
    const search = sheet.getByRole("textbox", { name: "Search the choices" });
    // 16 px, so iOS doesn't zoom.
    expect(await search.evaluate((el) => getComputedStyle(el).fontSize)).toBe("16px");
    await search.fill("jain");
    await sheet.getByRole("option", { name: "Jain" }).click();
    await search.fill("");
    await sheet.getByRole("option", { name: "Vegan" }).click();
    const row = await sheet.getByRole("option", { name: "Vegan" }).boundingBox();
    expect(row!.height).toBeGreaterThanOrEqual(48);
    await sheet.getByRole("button", { name: "Done · 2 picked" }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByText("2 picked of up to 3")).toBeVisible();
    await context.close();
  });

  test("the Add question menu tags the three new types", async ({ page, baseURL }) => {
    const { formId } = await createPublishedForm(user, schemaFor(baseURL!));
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page.getByRole("button", { name: "Add question" }).first().click();
    for (const name of ["Switch", "Checkbox", "Multi-select dropdown"]) {
      await expect(
        page
          .locator(`[data-type]`)
          .filter({ hasText: name })
          .filter({ hasText: "New" })
          .first(),
      ).toBeVisible();
    }
    await page.locator('[data-type="switch"]').click();
    await expect(page.getByRole("switch", { name: "Show as a switch" })).toBeChecked();
  });
});
