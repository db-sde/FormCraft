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
import { COURSE_ENQUIRY } from "../fixtures/course-enquiry";

/**
 * Formflow features, stage 4: the visual flow map, with the pack's
 * Course enquiry example (plus question 7, reached only by "More than
 * 5" after question 4).
 */

const form = COURSE_ENQUIRY as unknown as FormSchemaV1;
const shots = process.env.FLOW_SHOTS;
async function shot(page: Page, name: string) {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
}

const map = (page: Page) => page.getByTestId("flow-map");
const node = (page: Page, name: RegExp | string) =>
  map(page).getByRole("button", { name });

async function center(page: Page, selector: string) {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`nothing at ${selector}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Drag from the selected question's dot onto another node. */
async function dragDot(page: Page, fromId: string, toId: string) {
  const from = await center(
    page,
    `[data-map-node="${fromId}"] .react-flow__handle.source`,
  );
  const to = await center(page, `[data-map-node="${toId}"]`);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 8 });
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
}

async function draftRules(formId: string) {
  const { data } = await adminClient()
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .eq("status", "draft")
    .single();
  return ((data?.schema as unknown as FormSchemaV1).rules ?? []).map((r) => ({
    on: r.on,
    when: r.when,
    then: r.then,
  }));
}

test.describe("flow map on a computer", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;
  let formId: string;

  test.beforeAll(async () => {
    user = await createConfirmedUser("e2e-flowmap");
    ({ formId } = await createPublishedForm(user, form));
  });
  test.afterAll(async () => {
    if (user) await deleteUser(user.userId);
  });

  test("draws every path, edits on the map, and flags issues", async ({ page }) => {
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page.getByRole("radio", { name: "Map" }).click();
    await expect(map(page)).toBeVisible();

    // As in flow-01: three rules after 3, four endings, labelled lines.
    await expect(
      node(page, "Question 3: What are you looking for?, 3 rules"),
    ).toBeVisible();
    await expect(
      node(page, "Question 4: Years of work experience?, 2 rules"),
    ).toBeVisible();
    await expect(node(page, /^Ending: /)).toHaveCount(4);
    for (const label of [
      "Online MBA",
      "Certificate",
      "Just browsing",
      "Less than 2",
      "More than 5",
    ]) {
      await expect(
        map(page).getByRole("button", { name: label, exact: true }),
      ).toBeVisible();
    }
    await expect(page.getByTestId("map-issues-button")).toHaveText("No issues");
    await shot(page, "flow-1-map");

    // Remembered for this form.
    await page.reload();
    await expect(map(page)).toBeVisible();

    // A rule's line opens the rule editor.
    await map(page).getByRole("button", { name: "Just browsing", exact: true }).click();
    const panel = page.getByTestId("map-rule-panel");
    await expect(panel.getByRole("heading", { name: "Rule after 3" })).toBeVisible();
    await expect(panel).toContainText("Thanks for visiting");
    await expect(panel.getByText("OTHER RULES AFTER 3", { exact: false })).toBeVisible();
    await shot(page, "flow-2-rule");

    // Drag 6's dot onto "Thanks for visiting": which answer? Data.
    await node(page, /^Question 6: Which topic\?/).click();
    await expect(node(page, /^Question 6: Which topic\?/)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await dragDot(page, "q_topic", "e_thanks");
    const which = page.getByRole("dialog", { name: "Which answer is this jump for?" });
    await expect(which).toBeVisible();
    await shot(page, "flow-3-which-answer");
    await which.getByRole("button", { name: "Data", exact: true }).click();
    await expect(panel.getByRole("heading", { name: "Rule after 6" })).toBeVisible();
    await expect(panel).toContainText("“Thanks for visiting”");
    await expect(
      map(page).getByRole("button", { name: "Data", exact: true }),
    ).toBeVisible();

    // A jump back is refused, and nothing is saved.
    await node(page, /^Question 6: Which topic\?/).click();
    await dragDot(page, "q_topic", "q_goal");
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: "Jumps go forward, so nobody gets stuck in a loop" }),
    ).toBeVisible();
    await expect(which).toBeHidden();
    await expect(node(page, "Question 6: Which topic?, 2 rules")).toBeVisible();
    await shot(page, "flow-4-refused");

    await waitForSaved(page);
    await expect
      .poll(async () => (await draftRules(formId)).length)
      .toBe(form.rules!.length + 1);
    expect(await draftRules(formId)).toContainEqual({
      on: { event: "question_answered", questionId: "q_topic" },
      when: {
        type: "compare",
        left: { type: "answer", questionId: "q_topic" },
        op: "eq",
        right: { type: "literal", value: "data" },
      },
      then: [{ type: "jump_to_ending", endingId: "e_thanks" }],
    });

    // Delete 7's only way in: flagged straight away.
    await map(page).getByRole("button", { name: "More than 5", exact: true }).click();
    await panel.getByRole("button", { name: "Delete rule" }).click();
    await expect(page.getByTestId("map-issues-button")).toHaveText("1 issue", {
      timeout: 1000,
    });
    await expect(
      node(page, "Question 7: Monthly budget?, can't be reached"),
    ).toBeVisible();
    // The header counts every logic issue from the one check (bug list
    // HF-73): this path, plus the new rule an earlier one always beats.
    await expect(page.getByRole("button", { name: "2 logic issues" })).toBeVisible();
    await page.getByTestId("map-issues-button").click();
    const issues = page.getByTestId("map-issues");
    await expect(issues).toContainText("Nobody can reach 7");
    await shot(page, "flow-5-issues");

    // The fix: move it after 4, which still has a next line.
    await issues.getByRole("button", { name: "Move it after 4" }).click();
    await expect(page.getByTestId("map-issues-button")).toHaveText("No issues");
    await expect(page.getByRole("button", { name: "1 logic issue" })).toBeVisible();
    await expect(node(page, "Question 5: Monthly budget?")).toBeVisible();

    // The list builder shows the rule made on the map.
    await page.getByRole("radio", { name: "List" }).click();
    await page
      .getByRole("button", { name: /Which topic\?/ })
      .first()
      .click();
    await expect(page.getByText("Answer jumps")).toBeVisible();
    await expect(page.getByText("If Data, end with “Thanks for visiting”")).toBeVisible();
    await shot(page, "flow-8-list");

    // The header's issue button opens Logic's Check tab, whatever is open
    // (retest HF-73).
    await page.getByRole("button", { name: "1 logic issue" }).click();
    await expect(page.getByRole("tab", { name: /Check/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  test("moving a node keeps its spot, and Tidy up clears it", async ({ page }) => {
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page.getByRole("radio", { name: "Map" }).click();
    const target = page.locator('[data-map-node="q_name"]');
    await expect(target).toBeVisible();
    const before = await target.boundingBox();
    await page.mouse.move(before!.x + 30, before!.y + 30);
    await page.mouse.down();
    await page.mouse.move(before!.x + 30, before!.y + 150, { steps: 10 });
    await page.mouse.up();
    await waitForSaved(page);
    await page.reload();
    await expect(page.getByRole("button", { name: /Tidy up/ })).toBeVisible();
    await page.getByRole("button", { name: /Tidy up/ }).click();
    await expect(page.getByRole("button", { name: /Tidy up/ })).toBeHidden();
  });
});

test.describe("flow map on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;
  let formId: string;

  test.beforeAll(async () => {
    user = await createConfirmedUser("e2e-flowmap-phone");
    ({ formId } = await createPublishedForm(user, form));
  });
  test.afterAll(async () => {
    if (user) await deleteUser(user.userId);
  });

  test("view only, top to bottom, a tap opens the rules", async ({ page }) => {
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page.getByRole("radio", { name: "Map" }).click();
    await expect(map(page)).toBeVisible();
    await expect(page.getByTestId("map-view-only")).toHaveText("Map · view only");
    await expect(
      page.getByText("Pinch to zoom. Tap a question to see its rules."),
    ).toBeVisible();
    // No drag handles.
    await expect(page.locator(".react-flow__handle.connectable")).toHaveCount(0);
    // Top to bottom: 2 sits below 1.
    const one = await page.locator('[data-map-node="q_name"]').boundingBox();
    const two = await page.locator('[data-map-node="q_email"]').boundingBox();
    expect(two!.y).toBeGreaterThan(one!.y);
    await shot(page, "flow-6-phone");

    await node(page, "Question 3: What are you looking for?, 3 rules").tap();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toContainText("Rules after this question · 3");
    await expect(
      sheet.getByRole("button", { name: /“Online MBA” → go to 4/ }),
    ).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Edit question" })).toBeVisible();
    await shot(page, "flow-7-phone-sheet");
    await expect(
      page.getByText("Pinch to zoom. Tap a question to see its rules."),
    ).toBeHidden();

    // A rule row opens the phone's rule editor.
    await sheet.getByRole("button", { name: /“Certificate” → go to 6/ }).tap();
    await expect(
      page.getByRole("heading", { name: "Logic", exact: true }).first(),
    ).toBeVisible();
    // Scrolled to and outlined in the list.
    await expect(page.locator("[id^=rule-]:focus")).toContainText("Certificate");
  });
});
