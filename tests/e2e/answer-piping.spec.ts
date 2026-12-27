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
 * Answer piping in more places (P1 spec 14) through the running app:
 * choices, "Other" and the Submit button read the earlier answers, on
 * desktop and a phone; a skipped answer shows the fallback; a budget
 * reads ₹85,00,000; typed markup stays text; the response page shows the
 * label as shown; and the builder's "@" menu and fallback chips.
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
      id: "q_budget",
      type: "slider",
      order: 1,
      label: "Your budget",
      settings: {
        min: 0,
        max: 20_000_000,
        step: 500_000,
        format: { kind: "currency", currency: "INR", decimals: 0 },
      },
      default: { value: 8_500_000, mode: "save" },
    },
    {
      id: "q_area",
      type: "multi_select",
      order: 2,
      label: "Which area?",
      settings: {
        options: [
          { id: "baner", label: "Baner" },
          { id: "wakad", label: "Wakad" },
          { id: "aundh", label: "Aundh" },
        ],
      },
    },
    {
      id: "q_send",
      type: "multi_select",
      order: 3,
      label: "Thanks, {{answer:q_name}}. What should we send first?",
      required: true,
      buttonLabel: "Send me homes in {{answer:q_area|Pune}}",
      settings: {
        options: [
          { id: "listings", label: "New listings in {{answer:q_area|your chosen area}}" },
          { id: "under", label: "Homes under {{answer:q_budget}}" },
          { id: "loans", label: "Home loan offers" },
        ],
        allowOther: true,
        otherLabel: "Anything else about {{answer:q_area|the area}}?",
      },
    },
  ],
} as unknown as FormSchemaV1;

const ok = (page: Page) => page.getByRole("button", { name: /^OK/ }).first();

async function answerUpTo(page: Page, name: string, areas: string[]) {
  await page.getByRole("textbox").first().fill(name);
  await ok(page).click();
  await ok(page).click(); // the budget keeps its ₹85,00,000
  for (const area of areas) await page.getByRole("checkbox", { name: area }).click();
  await ok(page).click();
}

test.describe("answer piping", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;

  test.beforeEach(async () => {
    user = await createConfirmedUser("e2e-pipes");
  });

  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("choices, Other and the button read earlier answers", async ({ page }) => {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    await page.goto(liveLink);
    await answerUpTo(page, "<script>Priya</script>", ["Baner"]);

    // Typed markup is text, never HTML.
    await expect(
      page.getByRole("heading", { name: "Thanks, <script>Priya</script>. What should" }),
    ).toBeVisible();
    await expect(
      page.getByRole("checkbox", { name: "New listings in Baner" }),
    ).toBeVisible();
    await expect(
      page.getByRole("checkbox", { name: "Homes under ₹85,00,000" }),
    ).toBeVisible();
    await expect(
      page.getByRole("checkbox", { name: "Anything else about Baner?" }),
    ).toBeVisible();
    await page.getByRole("checkbox", { name: "New listings in Baner" }).click();
    const submit = page.getByRole("button", { name: "Send me homes in Baner" });
    await expect(submit).toBeVisible();
    await submit.click();
    await expect(page.getByRole("heading", { name: "We'll be in touch" })).toBeVisible();

    // Stored by its fixed id; the response page shows the label as shown.
    const admin = adminClient();
    let responseId = "";
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("responses")
          .select("id, answers(question_id, value)")
          .eq("form_id", formId)
          .eq("status", "completed");
        const row = data?.[0];
        responseId = row?.id ?? "";
        return row?.answers.find((a) => a.question_id === "q_send")?.value;
      })
      .toEqual(["listings"]);
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}/responses/${responseId}`);
    await expect(page.getByText("New listings in Baner").first()).toBeVisible();
  });

  test("a skipped answer shows the fallback, on a phone", async ({ browser }) => {
    const { liveLink } = await createPublishedForm(user, schema);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.goto(liveLink);
    await answerUpTo(page, "Priya", []);
    await expect(
      page.getByRole("checkbox", { name: "New listings in your chosen area" }),
    ).toBeVisible();
    await expect(
      page.getByRole("checkbox", { name: "Anything else about the area?" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Send me homes in Pune" }),
    ).toBeVisible();
    // Back to pick two areas: the labels follow.
    await page.getByRole("button", { name: /back/i }).first().click();
    await page.getByRole("checkbox", { name: "Baner" }).click();
    await page.getByRole("checkbox", { name: "Wakad" }).click();
    await ok(page).click();
    await expect(
      page.getByRole("checkbox", { name: "New listings in Baner and Wakad" }),
    ).toBeVisible();
    await context.close();
  });

  test("the builder pipes with @ and sets a fallback from the chip", async ({ page }) => {
    const { formId } = await createPublishedForm(user, schema);
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    const list = page.getByRole("list", { name: "Questions" });

    // On "Which area?" only the questions before it are offered.
    await list.getByRole("button", { name: /^3 / }).click();
    await page.getByLabel("Button text").fill("Next for @");
    const menu = page.getByRole("listbox", { name: "Insert an answer" });
    await expect(menu.getByRole("option", { name: "Your name" })).toBeVisible();
    await expect(menu.getByRole("option", { name: /What should we send/ })).toHaveCount(
      0,
    );
    await menu.getByRole("option", { name: "Your name" }).click();
    // By name while it's edited too, never the code (round-four retest).
    await expect(page.getByLabel("Button text")).toHaveValue("Next for [Your name]");

    // A fallback from the chip.
    const chips = page.getByTestId("pipe-chips");
    await chips.getByRole("button", { name: /Your name in Button/ }).click();
    await page.getByRole("textbox", { name: "Fallback" }).fill("you");
    await page.getByRole("textbox", { name: "Fallback" }).press("Enter");
    await expect(page.getByLabel("Button text")).toHaveValue("Next for [Your name]");
    // The draft keeps the code, fallback and all.
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("form_versions")
          .select("schema")
          .eq("form_id", formId)
          .eq("status", "draft")
          .single();
        return JSON.stringify(data?.schema);
      })
      .toContain("Next for {{answer:q_name|you}}");
  });
});
