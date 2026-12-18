import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  setPlan,
} from "./helpers";

/**
 * Importers for more tools (P3 spec 60) through the running app. The
 * other tools' APIs can't be reached from a test, so the import itself
 * is seeded as the job leaves it (a finished Typeform import of a form
 * with imported responses and its review items); the browser checks the
 * chooser (screen imp-01), the refusal of a link to another host, the
 * review (imp-02) with its CSV, and undo. The job is covered against the
 * database in tests/integration/importers.test.ts.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Product feedback 2026" },
  theme: { primaryColor: "#c43c26", backgroundColor: "#ffffff" },
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    { id: "q_name", type: "short_text", order: 0, label: "Your name", settings: {} },
    {
      id: "q_rank",
      type: "multi_select",
      order: 1,
      label: "Order these features",
      settings: {
        options: [
          { id: "o1", label: "Speed" },
          { id: "o2", label: "Price" },
        ],
      },
    },
  ],
} as unknown as FormSchemaV1;

test.describe("importers", () => {
  test("choose a tool, review an import, download its list and undo it", async ({
    page,
    request,
  }) => {
    const user = await createConfirmedUser("importers");
    try {
      const { formId } = await createPublishedForm(user, schema);
      await setPlan(user.userId, "pro");
      const admin = adminClient();
      const { data: form } = await admin
        .from("forms")
        .select("workspace_id")
        .eq("id", formId)
        .single();
      const { data: imported } = await admin
        .from("imports")
        .insert({
          workspace_id: form!.workspace_id,
          tool: "typeform",
          source_form_id: "tf1",
          source_name: "Product feedback 2026",
          form_id: formId,
          include_responses: true,
          status: "done",
          phase: "finished",
          token_deleted_at: new Date().toISOString(),
          finished_at: new Date().toISOString(),
          counts: {
            questions: { imported: 10, changed: 1, skipped: 1 },
            logic: { imported: 3, skipped: 1 },
            responses: 2,
          },
          created_by: user.userId,
        })
        .select("id")
        .single();
      await admin.from("import_items").insert([
        {
          workspace_id: form!.workspace_id,
          import_id: imported!.id,
          kind: "question",
          source_ref: "q_rank",
          result: "changed",
          label: "Order these features",
          note: "Became Multiple choice. The order people gave is not kept.",
          question_id: "q_rank",
        },
        {
          workspace_id: form!.workspace_id,
          import_id: imported!.id,
          kind: "question",
          source_ref: "pay",
          result: "skipped",
          label: "Pre-order deposit",
          note: "Payments aren't imported. Add a payment question and connect Stripe or Razorpay.",
        },
        {
          workspace_id: form!.workspace_id,
          import_id: imported!.id,
          kind: "setting",
          source_ref: "hidden_fields",
          result: "imported",
          label: "utm_source, utm_campaign",
          note: "Imported as hidden fields.",
        },
      ]);

      await loginViaUI(page, user.email, user.password);

      // The chooser: eight tools; Typeform asks for a token.
      await page.goto("/imports");
      await expect(
        page.getByRole("heading", { name: "Import from another tool" }),
      ).toBeVisible();
      await expect(page.getByRole("radio")).toHaveCount(8);
      await page.getByRole("radio", { name: /Typeform/ }).click();
      await expect(
        page.getByText("Scopes needed: forms:read and responses:read"),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Check and list my forms" }),
      ).toBeDisabled();
      await expect(
        page.getByText(/We use your token once for this import/),
      ).toBeVisible();

      // A link to any other host is refused.
      await page.getByRole("radio", { name: /Google Forms/ }).click();
      await page
        .getByPlaceholder("https://forms.gle/…")
        .fill("https://example.com/forms/d/e/x/viewform");
      await page.getByRole("button", { name: "Import form" }).click();
      await expect(
        page.getByRole("alert").filter({ hasText: "isn't on Google Forms" }),
      ).toBeVisible();

      // The review.
      await page.goto(`/imports/${imported!.id}`);
      await expect(
        page.getByRole("heading", { name: "Product feedback 2026" }),
      ).toBeVisible();
      await expect(page.getByText("11 of 12")).toBeVisible();
      await expect(page.getByText("3 of 4", { exact: true })).toBeVisible();
      await expect(page.getByRole("tab", { name: "Needs a look 2" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await expect(page.getByText("Order these features")).toBeVisible();
      await expect(page.getByText("utm_source, utm_campaign")).toBeHidden();
      await page.getByRole("tab", { name: "Everything 3" }).click();
      await expect(page.getByText("utm_source, utm_campaign")).toBeVisible();
      await expect(page.getByRole("link", { name: "Show in builder" })).toHaveAttribute(
        "href",
        `/forms/${formId}?question=q_rank`,
      );

      const csv = await request.get(`/api/imports/${imported!.id}/review.csv`, {
        headers: {
          cookie: (await page.context().cookies())
            .map((c) => `${c.name}=${c.value}`)
            .join("; "),
        },
      });
      expect(csv.status()).toBe(200);
      expect(await csv.text()).toContain("Not imported,Question,Pre-order deposit");

      // Undo deletes the form for good.
      await page.getByRole("button", { name: "Undo this import" }).click();
      await page.getByRole("button", { name: "Undo import", exact: true }).click();
      await expect(page.getByText("This import was undone")).toBeVisible();
      const { data: gone } = await admin
        .from("forms")
        .select("id")
        .eq("id", formId)
        .maybeSingle();
      expect(gone).toBeNull();
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("on a phone, the Google Forms panel sits under the tools", async ({ browser }) => {
    const user = await createConfirmedUser("importers-phone");
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    try {
      await loginViaUI(page, user.email, user.password);
      await page.goto("/imports");
      await page.getByRole("radio", { name: /Google Forms/ }).click();
      await expect(
        page.getByText("In Google Forms: Send, then the link icon."),
      ).toBeVisible();
      await expect(
        page.getByText(/Past responses can't be imported from a public link/),
      ).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
    } finally {
      await context.close();
      await deleteUser(user.userId);
    }
  });
});
