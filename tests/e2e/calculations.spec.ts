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
 * Formflow features, stage 2: calculator fields, with the pack's
 * workshop quote. Advanced (₹6,500) × 3 seats + workbook (₹500) × 3 is
 * ₹21,000, GST ₹3,780, total ₹24,780; going back to 4 seats makes it
 * ₹33,040. The server keeps its own sum with the response, the
 * Responses table and the CSV show it, and the builder works it out with
 * test answers.
 */
const INR = { kind: "currency", currency: "INR", decimals: 0 } as const;
const answer = (questionId: string) => ({ type: "answer", questionId }) as const;
const calc = (calcId: string) => ({ type: "calc", calcId }) as const;

const form = {
  schemaVersion: 1,
  meta: { title: "Workshop quote", autoAdvance: false },
  theme: {},
  endings: [
    { id: "end", title: "Thanks, {{answer:q_name}}: {{total}}", isDefault: true },
  ],
  logic: [],
  questions: [
    {
      id: "q_name",
      type: "short_text",
      order: 0,
      label: "Your name",
      required: true,
      settings: {},
    },
    {
      id: "q_ws",
      type: "single_select",
      order: 1,
      label: "Which workshop?",
      required: true,
      settings: {
        allowOther: false,
        optionValues: true,
        options: [
          { id: "basic", label: "Basics (half day)", value: 4000 },
          { id: "adv", label: "Advanced (full day)", value: 6500 },
          { id: "master", label: "Masterclass (two days)", value: 9000 },
        ],
      },
    },
    {
      id: "q_seats",
      type: "number",
      order: 2,
      label: "How many seats?",
      required: true,
      settings: { min: 1 },
    },
    {
      id: "q_book",
      type: "single_select",
      order: 3,
      label: "Printed workbook?",
      required: true,
      settings: {
        allowOther: false,
        optionValues: true,
        options: [
          { id: "yes", label: "Yes", value: 500 },
          { id: "no", label: "No", value: 0 },
        ],
      },
    },
    {
      id: "q_quote",
      type: "statement",
      order: 4,
      label: "Here's your quote, {{answer:q_name}}",
      settings: {
        summary: {
          lines: [
            { id: "l_sub", label: "Subtotal", calcId: "c_sub" },
            { id: "l_gst", label: "GST 18%", calcId: "c_gst" },
          ],
          total: { id: "l_total", label: "Total", calcId: "c_total" },
        },
      },
    },
  ],
  calculations: [
    {
      id: "c_sub",
      name: "subtotal",
      expr: {
        type: "binary",
        op: "+",
        left: { type: "binary", op: "*", left: answer("q_ws"), right: answer("q_seats") },
        right: {
          type: "binary",
          op: "*",
          left: answer("q_book"),
          right: answer("q_seats"),
        },
      },
      format: INR,
      store: true,
    },
    {
      id: "c_gst",
      name: "gst",
      expr: {
        type: "binary",
        op: "*",
        left: calc("c_sub"),
        right: { type: "literal", value: 0.18 },
      },
      format: INR,
      store: false,
    },
    {
      id: "c_total",
      name: "total",
      expr: { type: "binary", op: "+", left: calc("c_sub"), right: calc("c_gst") },
      format: INR,
      store: true,
    },
  ],
} as unknown as FormSchemaV1;

/** One CSV line's cells ("a","b, c",d). */
function csvCells(line: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      cells.push(cell);
      cell = "";
    } else cell += c;
  }
  cells.push(cell);
  return cells;
}

test("calculator fields: the workshop quote, from builder to export", async ({
  browser,
  page,
}) => {
  test.setTimeout(180_000);
  const user = await createConfirmedUser("e2e-calcs");
  const admin = adminClient();
  try {
    const { formId, liveLink } = await createPublishedForm(user, form);

    // A respondent: the summary adds up, and follows a changed answer.
    const context = await browser.newContext();
    const r = await context.newPage();
    await r.goto(liveLink);
    await r.getByRole("textbox").fill("Priya");
    await r.getByRole("button", { name: "OK" }).click();
    await r.getByRole("radio", { name: /Advanced/ }).click();
    await r.getByRole("button", { name: "OK" }).click();
    await r.getByRole("spinbutton").fill("3");
    await r.getByRole("button", { name: "OK" }).click();
    await r.getByRole("radio", { name: /Yes/ }).click();
    await r.getByRole("button", { name: "OK" }).click();

    await expect(
      r.getByRole("heading", { name: "Here's your quote, Priya" }),
    ).toBeVisible();
    const summary = r.locator(".fc-summary");
    await expect(summary).toContainText("Subtotal₹21,000");
    await expect(summary).toContainText("GST 18%₹3,780");
    await expect(summary.locator(".fc-summary-total")).toHaveText("Total₹24,780");
    await expect(summary.locator(".fc-summary-total dd")).toHaveAttribute(
      "aria-live",
      "polite",
    );

    // Back to the seats: 4 makes it ₹33,040, without a reload.
    await r.getByRole("button", { name: "Back" }).click();
    await r.getByRole("button", { name: "Back" }).click();
    await r.getByRole("spinbutton").fill("4");
    await r.getByRole("button", { name: "OK" }).click();
    await r.getByRole("button", { name: "OK" }).click();
    await expect(summary.locator(".fc-summary-total")).toHaveText("Total₹33,040");
    await r.getByRole("button", { name: "Submit" }).click();
    await expect(
      r.getByRole("heading", { name: "Thanks, Priya: ₹33,040" }),
    ).toBeVisible();
    await context.close();

    // The server's own sum, only the kept ones (not gst).
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("responses")
          .select("calculations")
          .eq("form_id", formId)
          .eq("status", "completed")
          .maybeSingle();
        return data?.calculations;
      })
      .toEqual({ subtotal: 28000, total: 33040 });

    // The owner: a column per kept calculation, and the raw number in CSV.
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}/responses`);
    await expect(
      page.getByRole("columnheader", { name: "total", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("cell", { name: "₹33,040", exact: true })).toBeVisible();
    const csv = await (await page.request.get(`/api/forms/${formId}/export.csv`)).text();
    const [header, row] = csv.split(/\r?\n/).map(csvCells);
    expect(header).toContain("calc:total");
    expect(row[header.indexOf("calc:total")]).toBe("33040");
    expect(row[header.indexOf("calc:subtotal")]).toBe("28000");

    // The builder: the list shows test-answer values (each first option,
    // 1 for numbers); the formula shows answers as chips (NF26-06, 07).
    await page.goto(`/forms/${formId}`);
    const list = page.getByRole("list", { name: "Calculations" });
    // Basics 4,000 × 1 + workbook 500 × 1 = 4,500, plus GST.
    await expect(list.getByRole("button", { name: /^total/ })).toContainText("₹5,310");
    await list.getByRole("button", { name: /^subtotal/ }).click();
    await expect(
      page.getByRole("heading", { name: "subtotal", exact: true }),
    ).toBeVisible();
    const formula = page.getByRole("combobox", { name: "Formula" });
    await expect(formula.locator("[data-token]")).toHaveText([
      "2 · Which workshop?",
      "3 · How many seats?",
      "4 · Printed workbook?",
      "3 · How many seats?",
    ]);
    await expect(page.getByText("This formula works.")).toBeVisible();
    await expect(
      page.getByText(/With test answers: q2 Basics \(half day\), q3 1/),
    ).toBeVisible();

    // "Edit test answers": the workshop example from the screens.
    await page.getByRole("button", { name: "Edit test answers" }).click();
    await page.getByRole("combobox", { name: "2 · Which workshop?" }).click();
    await page.getByRole("option", { name: "Advanced (full day)" }).click();
    await page.getByLabel("3 · How many seats?").fill("3");
    await expect(list.getByRole("button", { name: /^total/ })).toContainText("₹24,780");

    // A typed formula; a loop is refused.
    await formula.fill("total + 1");
    await expect(
      page.getByText("This would loop back to itself. Pick something else."),
    ).toBeVisible();
    // The first problem is underlined where it is (NF26-19): "q9".
    await formula.fill("q2 × q9");
    await expect(page.getByText("There's no question 9.")).toBeVisible();
    await expect(formula).toHaveAttribute("data-problem-at", "5-7");
    await formula.fill("q2 × q3");
    // "q3" opens the picker, with its hint in place of the check (NF26-06).
    await expect(
      page.getByText(
        "Pick an answer or a calculation, or keep typing to narrow the list.",
      ),
    ).toBeVisible();
    await formula.press("Escape");
    await expect(page.getByText("This formula works.")).toBeVisible();
    await expect(list.getByRole("button", { name: /^subtotal/ })).toContainText(
      "₹19,500",
    );

    // "@" opens the picker; a pick is a chip, and Backspace takes out the
    // whole chip.
    await formula.fill("");
    await formula.pressSequentially("@seat");
    const picker = page.getByRole("listbox", { name: "Insert an answer" });
    await expect(
      picker.getByRole("option", { name: "3 · How many seats?" }),
    ).toBeVisible();
    await formula.press("Enter");
    await expect(picker).toHaveCount(0);
    await expect(formula.locator("[data-token]")).toHaveText(["3 · How many seats?"]);
    await formula.pressSequentially("× 2");
    await expect(page.getByText("This formula works.")).toBeVisible();
    await expect(list.getByRole("button", { name: /^subtotal/ })).toContainText("₹6");
    await formula.press("End");
    for (let i = 0; i < 4; i++) await formula.press("Backspace");
    await expect(formula.locator("[data-token]")).toHaveCount(1);
    await formula.press("Backspace");
    await expect(formula.locator("[data-token]")).toHaveCount(0);

    // A new one, from the chips and keys.
    await page.getByRole("button", { name: "Add calculation" }).click();
    await page.getByRole("button", { name: /q3 How many seats/ }).click();
    await page.getByRole("button", { name: "Insert ×" }).click();
    await formula.pressSequentially("100");
    await expect(formula).toHaveText(/How many seats\? × 100/);
    await expect(page.getByText("This formula works.")).toBeVisible();
    await expect(list.getByRole("button", { name: /calculation/ })).toContainText("300");

    // The quote screen on the canvas shows its lines, in rupees (NF26-18).
    await page.goto(`/forms/${formId}?question=q_quote`);
    await expect(page.getByText("Shown with test answers.")).toBeVisible();
    await expect(page.locator(".fc-summary dd").first()).toContainText("₹");

    // "@" in an ending's text offers the calculations (NF26-11).
    await page.getByRole("list", { name: "Endings" }).getByRole("button").first().click();
    const endingText = page.getByLabel("Ending description");
    await endingText.fill("Your total is ");
    await endingText.press("End");
    await endingText.pressSequentially("@tot");
    await page
      .getByRole("listbox", { name: "Insert an answer" })
      .getByRole("option", { name: "total (calculation)", exact: true })
      .click();
    await expect(endingText).toHaveValue("Your total is {{calc:total}}");
  } finally {
    await deleteUser(user.userId);
  }
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a calculation opens in a sheet with ⌫ and Done (NF26-12)", async ({ page }) => {
    const user = await createConfirmedUser("e2e-calcs-phone");
    try {
      const { formId } = await createPublishedForm(user, form);
      await loginViaUI(page, user.email, user.password);
      await page.goto(`/forms/${formId}`);
      await page
        .getByRole("list", { name: "Calculations" })
        .getByRole("button", { name: /^gst/ })
        .tap();
      const sheet = page.getByRole("dialog", { name: "Calculation" });
      await expect(sheet).toBeVisible();
      const formula = sheet.getByRole("combobox", { name: "Formula" });
      await expect(formula.locator("[data-token]")).toHaveCount(1);
      // ⌫ takes out the last piece: "0.18" a character at a time.
      for (let i = 0; i < 4; i++)
        await sheet.getByRole("button", { name: "Delete the last piece" }).tap();
      await expect(formula).not.toContainText("0.18");
      await sheet.getByRole("button", { name: "Done" }).tap();
      await expect(sheet).toBeHidden();
    } finally {
      await deleteUser(user.userId);
    }
  });
});
