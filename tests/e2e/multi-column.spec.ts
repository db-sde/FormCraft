import { test, expect, type Locator, type Page } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { createApiKey } from "@/domains/api/keys";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
} from "./helpers";

/**
 * Multi-column layouts (P1 spec 7) through the running app: rows side by
 * side on a desktop with inputs in line, a required error that doesn't
 * move its neighbour, Tab left to right then down, the 390 px phone
 * rules ("fit" and "Always stack"), the one-at-a-time layout ignoring
 * rows, the API's layout.rows, and the builder's page view: drag Last
 * name onto First name's right edge, no edge for long text, and the
 * keyboard way.
 */
const row = (id: string, items: string[], extra: object = {}) => ({
  id,
  items,
  widths: "equal",
  phone: "fit",
  minColumnPx: 140,
  ...extra,
});

function schemaFor(layout: "classic" | "conversational", rows: unknown[]) {
  return {
    schemaVersion: 1,
    meta: { title: "Book a visit", layout },
    theme: {},
    endings: [{ id: "end", title: "See you soon", isDefault: true }],
    logic: [],
    questions: [
      {
        id: "q_first",
        type: "short_text",
        order: 0,
        label: "First name",
        required: true,
        settings: { placeholder: "Asha" },
      },
      {
        id: "q_last",
        type: "short_text",
        order: 1,
        label: "Last name, as on your Aadhaar card or passport",
        settings: { placeholder: "Kulkarni" },
      },
      { id: "q_phone", type: "phone", order: 2, label: "WhatsApp number", settings: {} },
      { id: "q_email", type: "email", order: 3, label: "Email", settings: {} },
      { id: "q_city", type: "short_text", order: 4, label: "City", settings: {} },
      { id: "q_pin", type: "short_text", order: 5, label: "Pincode", settings: {} },
      {
        id: "q_branch",
        type: "dropdown",
        order: 6,
        label: "Preferred branch",
        settings: {
          options: [
            { id: "o_k", label: "Kothrud" },
            { id: "o_b", label: "Baner" },
          ],
        },
      },
      {
        id: "q_reason",
        type: "long_text",
        order: 7,
        label: "Reason for visit",
        settings: {},
      },
    ],
    rows,
  } as unknown as FormSchemaV1;
}

const ROWS = [
  row("r_name", ["q_first", "q_last"]),
  row("r_contact", ["q_phone", "q_email"], { phone: "stack" }),
  row("r_place", ["q_city", "q_pin", "q_branch"]),
];

const box = async (l: Locator) => (await l.boundingBox())!;

/** Drags `from` onto the right edge of `to` with the mouse: the edges
 * only catch the pointer while something is dragged. */
async function dragOntoRightEdge(page: Page, from: Locator, to: Locator) {
  const a = await box(from);
  const b = await box(to);
  await page.mouse.move(a.x + 20, a.y + 12);
  await page.mouse.down();
  await page.mouse.move(a.x + 40, a.y + 30, { steps: 4 });
  await page.mouse.move(b.x + b.width - 10, b.y + b.height / 2, { steps: 8 });
  await page.mouse.move(b.x + b.width - 8, b.y + b.height / 2, { steps: 2 });
  await page.mouse.up();
}
const input = (page: Page, label: string | RegExp) =>
  page.getByRole("textbox", { name: label });

test.describe("multi-column layouts", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;
  test.beforeAll(async () => {
    user = await createConfirmedUser("e2e-cols");
  });
  test.afterAll(async () => {
    await deleteUser(user.userId);
  });

  test("side by side on a desktop; errors and Tab keep the row in order", async ({
    page,
  }, testInfo) => {
    const { liveLink } = await createPublishedForm(user, schemaFor("classic", ROWS));
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(liveLink);
    const first = input(page, /^First name/);
    const last = input(page, /^Last name/);
    await expect(first).toBeVisible();
    // Side by side, inputs in line though Last name's title wraps.
    const [a, b] = [await box(first), await box(last)];
    expect(Math.abs(a.y - b.y)).toBeLessThan(2);
    expect(b.x).toBeGreaterThan(a.x + a.width);
    // Three in the place row, Reason on its own, full width.
    const city = await box(input(page, "City"));
    const pin = await box(input(page, "Pincode"));
    expect(Math.abs(city.y - pin.y)).toBeLessThan(2);
    const reason = await box(input(page, "Reason for visit"));
    expect(reason.width).toBeGreaterThan(city.width * 2.5);
    await page.screenshot({ path: testInfo.outputPath("1-desktop.png") });

    // A required error on the left doesn't move the right input.
    await page
      .getByRole("button", { name: "Next" })
      .or(page.getByRole("button", { name: "Submit" }))
      .first()
      .click();
    await expect(page.getByRole("alert").first()).toBeVisible();
    expect((await box(last)).y).toBeCloseTo(b.y, 0);
    await page.screenshot({ path: testInfo.outputPath("2-error.png") });

    // Tab: left to right, then down.
    await first.focus();
    await page.keyboard.press("Tab");
    await expect(last).toBeFocused();
    await page.keyboard.press("Tab");
    // The phone question's country picker comes before its number.
    const order: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      order.push(
        await page.evaluate(
          () =>
            document.activeElement
              ?.closest("[data-step-question]")
              ?.getAttribute("data-step-question") ?? "",
        ),
      );
      await page.keyboard.press("Tab");
    }
    const seen = [...new Set(order.filter(Boolean))];
    expect(seen.slice(0, 3)).toEqual(["q_phone", "q_email", "q_city"]);
  });

  test("a 390 px phone: two fit, three stack, Always stack stacks two", async ({
    browser,
  }, testInfo) => {
    const { liveLink } = await createPublishedForm(user, schemaFor("classic", ROWS));
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.goto(liveLink);
    const first = await box(input(page, /^First name/));
    const last = await box(input(page, /^Last name/));
    expect(Math.abs(first.y - last.y)).toBeLessThan(2);
    // "Always stack": WhatsApp and Email one under the other.
    const email = await box(input(page, "Email"));
    const city = await box(input(page, "City"));
    const pin = await box(input(page, "Pincode"));
    expect(email.y).toBeGreaterThan(first.y + first.height);
    // Three don't fit at 140 px: they stack.
    expect(pin.y).toBeGreaterThan(city.y + city.height);
    await page.screenshot({ path: testInfo.outputPath("3-phone.png"), fullPage: true });
    await context.close();
  });

  test("one question at a time ignores rows, in reading order", async ({ page }) => {
    const { liveLink } = await createPublishedForm(
      user,
      schemaFor("conversational", ROWS),
    );
    await page.goto(liveLink);
    await expect(page.getByRole("heading", { name: /^First name/ })).toBeVisible();
    await expect(page.getByRole("textbox")).toHaveCount(1);
    await page.getByRole("textbox").fill("Asha");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: /^Last name/ })).toBeVisible();
    await expect(page.getByRole("textbox")).toHaveCount(1);
  });

  test("the API returns layout.rows; old clients still get every question", async ({
    request,
  }) => {
    const { formId } = await createPublishedForm(user, schemaFor("classic", ROWS));
    const admin = adminClient();
    const { data: form } = await admin
      .from("forms")
      .select("workspace_id")
      .eq("id", formId)
      .single();
    await admin
      .from("workspaces")
      .update({ plan_id: "business" })
      .eq("id", form!.workspace_id);
    const { key } = await createApiKey(admin, {
      workspaceId: form!.workspace_id,
      name: "Zapier",
      createdBy: user.userId,
    });
    const res = await request.get(`/api/v1/forms/${formId}`, {
      headers: { Authorization: `Bearer ${key}` },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.published.schema.questions).toHaveLength(8);
    expect(body.published.layout.rows.map((r: { items: string[] }) => r.items)).toEqual([
      ["q_first", "q_last"],
      ["q_phone", "q_email"],
      ["q_city", "q_pin", "q_branch"],
      ["q_reason"],
    ]);
  });

  test("the builder's page view: drag onto an edge, long text refused, keyboard", async ({
    page,
  }, testInfo) => {
    const { formId } = await createPublishedForm(user, schemaFor("classic", []));
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page.getByRole("radio", { name: "Page" }).click();
    const board = page.getByTestId("page-board");
    await expect(board).toBeVisible();
    const card = (id: string) => board.locator(`[data-board-question="${id}"]`);

    // Last name onto First name's right edge.
    await dragOntoRightEdge(page, card("q_last"), card("q_first"));
    await expect(board.locator("[data-board-row]").first()).toContainText("Last name");
    const first = await box(card("q_first"));
    const last = await box(card("q_last"));
    expect(Math.abs(first.y - last.y)).toBeLessThan(2);
    await expect(
      page
        .getByRole("list", { name: "Questions" })
        .getByRole("listitem")
        .filter({ hasText: "Last name" }),
    ).toContainText("row 1");

    // Long text has no edge to land on.
    await dragOntoRightEdge(page, card("q_reason"), card("q_city"));
    const reason = await box(card("q_reason"));
    const city = await box(card("q_city"));
    expect(reason.y).toBeGreaterThan(city.y);

    // The row's settings: widths, then the keyboard way to make a row.
    await page.getByRole("button", { name: "Row 1 settings" }).click();
    await expect(page.getByRole("heading", { name: "Row 1 · layout" })).toBeVisible();
    await page.getByRole("radio", { name: "Wide left" }).check();
    await page.screenshot({ path: testInfo.outputPath("4-builder.png") });

    await card("q_pin").getByRole("button").click();
    await page.getByRole("button", { name: "Put beside the question above" }).click();
    await expect(card("q_pin")).toBeVisible();
    expect(
      Math.abs((await box(card("q_pin"))).y - (await box(card("q_city"))).y),
    ).toBeLessThan(2);

    // Saved: the draft holds both rows.
    await expect
      .poll(
        async () => {
          const { data } = await adminClient()
            .from("form_versions")
            .select("schema")
            .eq("form_id", formId)
            .eq("status", "draft")
            .maybeSingle();
          const rows = (data?.schema as { rows?: { items: string[]; widths: string }[] })
            ?.rows;
          return rows?.map((r) => `${r.items.join("+")}:${r.widths}`) ?? [];
        },
        { timeout: 10_000 },
      )
      .toEqual(["q_first+q_last:wide-left", "q_city+q_pin:equal"]);
  });
});
