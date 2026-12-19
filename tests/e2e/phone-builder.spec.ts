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
 * Phone fixes P1-3 and P1-4: the builder on a phone is one 60px header,
 * a list of question cards that open in place, a bottom sheet to add
 * questions, and one tab bar for the whole form.
 */
const theme = {
  primaryColor: "#C93A23",
  backgroundColor: "#ffffff",
  fontFamily: "inter",
  buttonStyle: "rounded",
} as const;

const schema = {
  schemaVersion: 1,
  meta: { title: "Workshop sign-up" },
  theme,
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [
    {
      id: "q_name",
      type: "short_text",
      order: 0,
      label: "What's your name?",
      required: true,
      settings: {},
    },
    {
      id: "q_email",
      type: "email",
      order: 1,
      label: "Your email",
      required: true,
      settings: {},
    },
    {
      id: "q_session",
      type: "single_select",
      order: 2,
      label: "Which session will you join?",
      required: true,
      settings: {
        options: [
          { id: "o_am", label: "Morning, 10 AM" },
          { id: "o_pm", label: "Evening, 6 PM" },
        ],
      },
    },
  ],
  logic: [],
} as unknown as FormSchemaV1;

async function draftLabels(formId: string) {
  const { data } = await adminClient()
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .eq("status", "draft")
    .single();
  return (data!.schema as unknown as FormSchemaV1).questions
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((q) => q.label);
}

/** Every visible button and link in `scope` is at least 44px tall. */
async function expectTouchSized(page: Page, scope: string) {
  const small = await page.evaluate((selector) => {
    const root = document.querySelector(selector);
    if (!root) return ["(missing)"];
    return Array.from(root.querySelectorAll<HTMLElement>("button, a, [role=switch]"))
      .filter((el) => el.offsetParent !== null && el.getClientRects().length > 0)
      .filter((el) => {
        const r = el.getBoundingClientRect();
        // A switch is 28px tall inside a 44px row.
        const target = el.getAttribute("role") === "switch" ? el.parentElement! : el;
        return r.width > 0 && target.getBoundingClientRect().height < 44;
      })
      .map((el) => el.getAttribute("aria-label") || el.textContent?.trim() || el.tagName);
  }, scope);
  expect(small, `small touch targets in ${scope}`).toEqual([]);
}

for (const width of [360, 390, 430]) {
  test.describe(`the builder on a ${width}px phone (P1-3, P1-4)`, () => {
    test.use({
      viewport: { width, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    let user: Awaited<ReturnType<typeof createConfirmedUser>>;
    test.beforeEach(async () => {
      user = await createConfirmedUser(`e2e-phone-${width}`);
    });
    test.afterEach(async () => {
      await deleteUser(user.userId);
    });

    test("one header, cards that open in place, a sheet to add, and one tab bar", async ({
      page,
    }, testInfo) => {
      const { formId } = await createPublishedForm(user, schema);
      const shot = (name: string) =>
        page.screenshot({ path: testInfo.outputPath(`${width}-${name}.png`) });
      await loginViaUI(page, user.email, user.password);
      await page.goto(`/forms/${formId}`);

      // The header: back, the name with its state, preview, Publish.
      const header = page.locator("header").filter({ visible: true }).first();
      await expect(header.getByRole("link", { name: "Back to forms" })).toBeVisible();
      await expect(header.getByText("Live · All changes saved")).toBeVisible();
      await expect(header.getByRole("button", { name: "Preview" })).toBeVisible();
      expect((await header.boundingBox())!.height).toBe(60);
      // The tab bar: the whole form's four places.
      const tabs = page.getByRole("navigation", { name: "Builder" });
      await expect(tabs.getByRole("button", { name: "Questions" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      await expect(tabs.getByRole("button", { name: "Design" })).toBeVisible();
      await expect(tabs.getByRole("link", { name: "Settings" })).toBeVisible();
      await expect(tabs.getByRole("link", { name: /^Responses/ })).toBeVisible();
      // No desktop words on a phone.
      await expect(page.locator("body")).not.toContainText(/drag|click|press enter/i, {
        useInnerText: true,
      });
      await shot("1-list");

      // Tapping a question opens it in place.
      const list = page.getByRole("list", { name: "Questions" });
      await list.getByRole("button", { name: /Which session will you join\?/ }).click();
      const card = page.getByRole("region", { name: "Editing question 3" });
      await expect(card).toBeVisible();
      await expect(card.getByLabel("Question text")).toHaveValue(
        "Which session will you join?",
      );
      await expect(card.getByRole("textbox", { name: "Option 1" })).toHaveValue(
        "Morning, 10 AM",
      );
      await expect(card.getByRole("switch", { name: "Required" })).toBeChecked();
      await shot("2-open");
      await expectTouchSized(page, "header");
      await expectTouchSized(page, "nav[aria-label=Builder]");
      await expectTouchSized(page, "section[aria-label='Editing question 3']");

      // Its menu moves it.
      await card.getByRole("button", { name: "More for this question" }).click();
      await page.getByRole("menuitem", { name: "Move up" }).click();
      await waitForSaved(page);
      await expect
        .poll(() => draftLabels(formId))
        .toEqual(["What's your name?", "Which session will you join?", "Your email"]);

      // Add question: a sheet, nothing focused, common types first.
      await page.getByRole("button", { name: "Add question" }).click();
      const sheet = page.getByRole("dialog", { name: "Add a question" });
      await expect(sheet).toBeVisible();
      await expect(
        sheet.getByRole("searchbox", { name: "Search question types" }),
      ).not.toBeFocused();
      for (const name of [
        "Short text",
        "Multiple choice",
        "Email",
        "Phone",
        "Net Promoter Score",
      ]) {
        await expect(sheet.getByRole("button", { name, exact: true })).toBeVisible();
      }
      await expect(
        sheet.getByText("Switches this form to the classic page-by-page layout"),
      ).toBeVisible();
      await shot("3-add-sheet");
      await sheet.getByRole("button", { name: "See all question types" }).click();
      await expect(sheet.getByRole("button", { name: /^Signature/ })).toBeVisible();
      await sheet.getByRole("searchbox").fill("phone");
      await sheet
        .getByRole("button", { name: /^Phone/ })
        .first()
        .click();
      await expect(sheet).toBeHidden();
      // The new one goes at the end (HF-71) and opens with its text ready to type.
      const added = page.getByRole("region", { name: /^Editing question/ });
      await expect(added.getByLabel("Question text")).toBeFocused();
      await added.getByLabel("Question text").fill("Your phone number");
      await waitForSaved(page);
      await expect.poll(() => draftLabels(formId)).toContain("Your phone number");

      // More settings opens full screen, with a way back.
      await added.getByRole("button", { name: "More settings" }).click();
      await expect(
        page.getByRole("heading", { name: "Question 4 settings" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Back to questions" }).click();
      await expect(
        page.getByRole("region", { name: "Editing question 4" }),
      ).toBeVisible();

      // Design is a tab of its own: a live preview over the settings (P1-5).
      await tabs.getByRole("button", { name: "Design" }).click();
      await expect(page.getByLabel("Live preview")).toBeVisible();
      await expect(page.getByRole("region", { name: "Design settings" })).toBeVisible();
      await shot("4-design");
      await page.getByRole("button", { name: "Back to questions" }).click();
      await expect(tabs.getByRole("button", { name: "Questions" })).toHaveAttribute(
        "aria-current",
        "page",
      );

      // The page never scrolls sideways.
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });
}

test.describe("long-press to reorder on a phone (P1-3)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;
  test.beforeEach(async () => {
    user = await createConfirmedUser("e2e-phone-drag");
  });
  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("a card held down lifts and drops where the finger lets go; a quick tap opens it", async ({
    page,
  }) => {
    const { formId } = await createPublishedForm(user, schema);
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    const list = page.getByRole("list", { name: "Questions" });
    const rows = list.getByRole("listitem");
    const from = rows
      .filter({ hasText: "Which session will you join?" })
      .locator("div")
      .first();
    const to = rows.filter({ hasText: "What's your name?" });
    const start = (await from.boundingBox())!;
    const target = (await to.boundingBox())!;
    const point = (x: number, y: number) => ({
      pointerType: "touch",
      pointerId: 9,
      isPrimary: true,
      clientX: x,
      clientY: y,
      bubbles: true,
    });
    await from.dispatchEvent("pointerdown", point(start.x + 40, start.y + 20));
    await page.waitForTimeout(600);
    // Lifted: a full brand border on the card, in a dashed slot; no thin
    // bar under another card (drag highlight, 8 Dec 2026).
    const lifted = list.locator("li[data-dragging]");
    await expect(lifted).toHaveCount(1);
    await expect(lifted).toContainText("Which session will you join?");
    expect(
      await lifted.evaluate((li) => ({
        slot: getComputedStyle(li).outlineStyle,
        card: getComputedStyle(li.firstElementChild!).boxShadow,
      })),
    ).toEqual({
      slot: "dashed",
      card: expect.stringContaining("rgb(201, 58, 35) 0px 0px 0px 2px inset"),
    });
    await from.dispatchEvent("pointermove", point(target.x + 40, target.y + 10));
    // Drawn where it would land: first.
    await expect(rows.first()).toContainText("Which session will you join?");
    await from.dispatchEvent("pointerup", point(target.x + 40, target.y + 10));
    await expect
      .poll(() => draftLabels(formId))
      .toEqual(["Which session will you join?", "What's your name?", "Your email"]);
    // Dropping doesn't open it, and the card looks as before.
    await expect(page.getByRole("region", { name: /^Editing/ })).toHaveCount(0);
    await expect(list.locator("li[data-dragging]")).toHaveCount(0);
  });

  test("typing in an open card: the tab bar hides and Add question isn't over the card", async ({
    page,
  }) => {
    const { formId } = await createPublishedForm(user, schema);
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    const tabs = page.getByRole("navigation", { name: "Builder" });
    const position = () =>
      page
        .locator("[data-add-question-bar]")
        .evaluate((el) => getComputedStyle(el).position);
    await expect(tabs).toBeVisible();
    // Folded cards: pinned in sight at the bottom (QA FC11-06).
    expect(await position()).toBe("sticky");
    await page.getByRole("button", { name: /Your email/ }).click();
    const editing = page.getByRole("region", { name: /^Editing/ });
    await expect(editing).toBeVisible();
    // With a card open, Add question sits after it, not pinned over it.
    expect(await position()).not.toBe("sticky");
    const field = editing.getByRole("textbox").first();
    await field.focus();
    // Focus alone doesn't hide it: on Android the keyboard can close while
    // the field keeps focus.
    await expect(tabs).toBeVisible();
    // The keyboard opening: what's visible gets 340px shorter.
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: size.width, height: size.height - 340 });
    await expect(tabs).toBeHidden();
    await expect(field).toBeInViewport();
    // And closing, with the field still focused.
    await page.setViewportSize(size);
    await expect(tabs).toBeVisible();
    await expect(field).toBeFocused();
  });
});
