import { test, expect, type APIRequestContext } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
} from "./helpers";

/**
 * The responses table (other screens §1): numbered question columns,
 * columns people choose and keep, ticked rows for the bulk bar, and a
 * delete that asks first and can be undone for ten seconds.
 */
const schema: FormSchemaV1 = {
  schemaVersion: 1,
  meta: { title: "Table form" },
  theme: {
    primaryColor: "#F2B233",
    backgroundColor: "#FFFFFF",
    textColor: "#1C1C1C",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks!", isDefault: true }],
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
      label: "Work email",
      required: false,
      settings: {},
    },
    {
      id: "q_notes",
      type: "long_text",
      order: 2,
      label: "Anything else?",
      required: false,
      settings: {},
    },
  ],
  logic: [],
};

async function submit(request: APIRequestContext, formId: string, name: string) {
  const start = await request.post("/api/responses/start", { data: { formId } });
  const { responseId } = (await start.json()) as { responseId: string };
  const done = await request.post(`/api/responses/${responseId}/complete`, {
    data: {
      clientRevision: 1,
      lastQuestionId: "q_notes",
      idempotencyKey: crypto.randomUUID(),
      answers: {
        q_name: name,
        q_email: `${name.split(" ")[0].toLowerCase()}@example.com`,
        q_notes: "A long note",
      },
    },
  });
  expect(done.status()).toBe(200);
}

test("choose columns, tick rows, export the ticked ones, delete with undo", async ({
  page,
  request,
  isMobile,
}) => {
  test.skip(isMobile, "The table is the desktop layout; phones get cards.");
  test.setTimeout(90_000);
  const user = await createConfirmedUser("e2e-resp-table");
  try {
    const { formId } = await createPublishedForm(user, schema);
    for (const name of ["Ada Lovelace", "Grace Hopper", "Alan Turing"]) {
      await submit(request, formId, name);
    }
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}/responses`);

    // Numbered like the builder; the long answer starts hidden.
    await expect(
      page.getByRole("columnheader", { name: "1 What's your name?" }),
    ).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "2 Work email" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: /Anything else/ })).toHaveCount(
      0,
    );
    await expect(page.getByText(/of starts ·/)).toBeVisible();

    // Shown again from Columns, and kept after a reload. The "No." column
    // (retest HF-45) counts too.
    await page.getByRole("button", { name: /^Columns · 6 of 8$/ }).click();
    await page.getByRole("checkbox", { name: "3 · Anything else?" }).check();
    await page.keyboard.press("Escape");
    await page.reload();
    await expect(
      page.getByRole("columnheader", { name: "3 Anything else?" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /^Columns · 7 of 8$/ })).toBeVisible();

    // Tick one row: the bulk bar exports just that one.
    await page
      .getByRole("checkbox", { name: "Select response from Ada Lovelace" })
      .check();
    const bulk = page.getByRole("region", { name: "Bulk actions" });
    await expect(bulk.getByText("1 selected")).toBeVisible();
    await bulk.getByRole("button", { name: "Export selected" }).click();
    const csvHref = await page
      .getByRole("menuitem", { name: /CSV/ })
      .getAttribute("href");
    expect(csvHref).toContain("ids=");
    await page.keyboard.press("Escape");
    const csv = await (await page.request.get(csvHref!)).text();
    expect(csv).toContain("Ada Lovelace");
    expect(csv).not.toContain("Grace Hopper");

    // Delete asks first, Cancel has focus, and Undo brings it back.
    await bulk.getByRole("button", { name: "Delete" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByText(/Ada Lovelace\. They go to Trash/)).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    await dialog.getByRole("button", { name: "Delete response" }).click();
    await expect(page.getByRole("link", { name: "Ada Lovelace" })).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("link", { name: "Ada Lovelace" })).toBeVisible();

    // The row menu deletes too; after ten seconds it's in Trash (P1 spec 11).
    await page.getByRole("button", { name: "More actions for Grace Hopper" }).click();
    await page.getByRole("menuitem", { name: "Delete response…" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete response" })
      .click();
    await expect(page.getByRole("link", { name: "Grace Hopper" })).toHaveCount(0);
    await expect
      .poll(
        async () => {
          const { count } = await adminClient()
            .from("responses")
            .select("id", { count: "exact", head: true })
            .eq("form_id", formId);
          return count;
        },
        { timeout: 20_000 },
      )
      .toBe(2);
    await expect(page.getByRole("link", { name: "Ada Lovelace" })).toBeVisible();
    const { data: trashed } = await adminClient()
      .from("trash_items")
      .select("item_count")
      .eq("form_id", formId)
      .eq("kind", "responses");
    expect(trashed).toEqual([{ item_count: 1 }]);
  } finally {
    await deleteUser(user.userId);
  }
});
