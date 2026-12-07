import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
} from "./helpers";

/**
 * Phone fixes P3, the quick wins: fields big enough that an iPhone
 * doesn't zoom, no locked "New folder" on Free, readable dates on a
 * response, "Tap" not "Click", and Undo after deleting a form.
 */
const schema = (title: string) =>
  ({
    schemaVersion: 1,
    meta: { title },
    theme: {},
    endings: [{ id: "end", title: "Thanks", isDefault: true }],
    questions: [
      {
        id: "q_name",
        type: "short_text",
        order: 0,
        label: "Your name",
        required: false,
        settings: {},
      },
      {
        id: "q_born",
        type: "date",
        order: 1,
        label: "Date of birth",
        required: false,
        settings: { format: "DMY" },
      },
    ],
    logic: [],
  }) as unknown as FormSchemaV1;

async function submit(request: APIRequestContext, formId: string) {
  const start = await request.post("/api/responses/start", { data: { formId } });
  const { responseId } = (await start.json()) as { responseId: string };
  const done = await request.post(`/api/responses/${responseId}/complete`, {
    data: {
      clientRevision: 1,
      lastQuestionId: "q_born",
      idempotencyKey: crypto.randomUUID(),
      answers: { q_name: "Grace Hopper", q_born: "1990-06-15" },
    },
  });
  expect(done.status()).toBe(200);
}

/** Every visible text field on the page, and its font size. */
async function smallFields(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("input, select, textarea")]
      .filter((el) => {
        const type = (el as HTMLInputElement).type;
        const box = el.getBoundingClientRect();
        return (
          !["checkbox", "radio", "range", "color", "file", "hidden"].includes(type) &&
          box.width > 0 &&
          box.height > 0
        );
      })
      .map((el) => ({
        name: el.getAttribute("aria-label") ?? el.getAttribute("name") ?? el.id,
        size: parseFloat(getComputedStyle(el).fontSize),
      }))
      .filter((f) => f.size < 16),
  );
}

test.describe("phone quick wins (P3)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("fields, folders, dates, words and Undo", async ({ page, request }) => {
    test.setTimeout(90_000);
    const user = await createConfirmedUser("e2e-phone-p3");
    try {
      const { formId } = await createPublishedForm(user, schema("Keep me"));
      await createPublishedForm(user, schema("Delete me"));
      await submit(request, formId);
      await loginViaUI(page, user.email, user.password);
      await page.goto("/dashboard");

      // Free has no folders: no locked "New folder" chip.
      await expect(
        page.getByRole("link", { name: "Keep me" }).filter({ visible: true }),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: /New folder/ })).toHaveCount(0);
      expect(await smallFields(page)).toEqual([]);

      // Deleting asks first, then offers 5 seconds to undo.
      await page
        .getByRole("button", { name: "Actions for “Delete me”" })
        .filter({ visible: true })
        .click();
      await page.getByRole("menuitem", { name: "Delete" }).click();
      await page
        .getByRole("alertdialog", { name: /Delete/ })
        .getByRole("button", { name: "Delete form" })
        .click();
      await expect(
        page.getByRole("link", { name: "Delete me" }).filter({ visible: true }),
      ).toHaveCount(0);
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(
        page.getByRole("link", { name: "Delete me" }).filter({ visible: true }),
      ).toBeVisible();
      // Still there after a reload: nothing reached the server.
      await page.reload();
      await expect(
        page.getByRole("link", { name: "Delete me" }).filter({ visible: true }),
      ).toBeVisible();

      // Without Undo it goes for good once the toast has gone.
      await page
        .getByRole("button", { name: "Actions for “Delete me”" })
        .filter({ visible: true })
        .click();
      await page.getByRole("menuitem", { name: "Delete" }).click();
      await page
        .getByRole("alertdialog", { name: /Delete/ })
        .getByRole("button", { name: "Delete form" })
        .click();
      await expect(page.getByRole("button", { name: "Undo" })).toBeHidden({
        timeout: 10_000,
      });
      await expect
        .poll(
          async () => {
            await page.reload();
            return page
              .getByRole("link", { name: "Delete me" })
              .filter({ visible: true })
              .count();
          },
          { timeout: 10_000 },
        )
        .toBe(0);

      // A response's date reads as a date, not ISO.
      await page.goto(`/forms/${formId}/responses`);
      await page.getByText("Grace Hopper").first().click();
      await expect(page).toHaveURL(/\/responses\/[0-9a-f-]{36}$/);
      await expect(page.getByText("15 Jun 1990")).toBeVisible();
      await expect(page.getByText("1990-06-15")).toHaveCount(0);

      // Settings: every field 16px or more.
      await page.goto("/settings");
      expect(await smallFields(page)).toEqual([]);
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("touch screens say Tap, not Click", async ({ page, request }) => {
    const user = await createConfirmedUser("e2e-phone-tap");
    try {
      const { formId } = await createPublishedForm(user, schema("Tap words"));
      await submit(request, formId);
      await loginViaUI(page, user.email, user.password);
      // The desktop responses header, on a touch tablet.
      await page.setViewportSize({ width: 1024, height: 900 });
      await page.goto(`/forms/${formId}/responses`);
      const line = page.getByText(/a name to open the full response/);
      await expect(line).toBeVisible();
      // What's shown, not what's in the page: both words are there.
      const shown = await line.evaluate((el) => (el as HTMLElement).innerText);
      expect(shown).toContain("Tap a name");
      expect(shown).not.toContain("Click");
    } finally {
      await deleteUser(user.userId);
    }
  });
});
