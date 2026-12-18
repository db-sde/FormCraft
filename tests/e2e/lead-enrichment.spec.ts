import { test, expect } from "@playwright/test";
import type { Json } from "@/lib/supabase/database.types";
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
 * Lead enrichment (P3 spec 59) through the running app. No provider or
 * company website is called: the settings are saved through the page,
 * and the responses' enrichment rows are written directly (as the
 * engine would), so the Company card, the table's columns and the
 * public form's privacy line are what's checked.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Book a demo" },
  theme: {
    primaryColor: "#0f172a",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    { id: "q_email", type: "email", order: 0, label: "Work email", settings: {} },
  ],
} as unknown as FormSchemaV1;

const BRIGHTLOOM = {
  name: "Brightloom Analytics",
  size: "51 to 200",
  industry: "Software",
  location: "Bengaluru, India",
  linkedin: "https://www.linkedin.com/company/brightloom",
  website: "brightloom.io",
};

/** A completed response with this email, and its enrichment row. */
async function enrichedResponse(
  formId: string,
  workspaceId: string,
  email: string,
  row: {
    status: "enriched" | "skipped";
    reason?: string;
    source?: string;
    data?: unknown;
  },
) {
  const admin = adminClient();
  const { data: version } = await admin
    .from("form_versions")
    .select("id")
    .eq("form_id", formId)
    .eq("status", "published")
    .single();
  const now = new Date().toISOString();
  const { data: response, error } = await admin
    .from("responses")
    .insert({
      form_id: formId,
      form_version_id: version!.id,
      status: "completed",
      completed_at: now,
    })
    .select("id")
    .single();
  if (error) throw error;
  await admin
    .from("answers")
    .insert({ response_id: response.id, question_id: "q_email", value: email as Json });
  await admin.from("response_enrichments").insert({
    response_id: response.id,
    workspace_id: workspaceId,
    form_id: formId,
    domain: email.split("@")[1],
    status: row.status,
    reason: row.reason ?? null,
    source: row.source ?? null,
    data: (row.data ?? null) as Json,
    finished_at: now,
  });
  return response.id;
}

test.describe("lead enrichment", () => {
  test("the owner turns it on; responses show the company", async ({ page }) => {
    const user = await createConfirmedUser("enrichment");
    try {
      const { formId, liveLink } = await createPublishedForm(user, schema);
      await setPlan(user.userId, "pro");
      const { data: form } = await adminClient()
        .from("forms")
        .select("workspace_id")
        .eq("id", formId)
        .single();
      const workspaceId = form!.workspace_id;
      await loginViaUI(page, user.email, user.password);

      // Settings → Lead enrichment: on, with the free website reader.
      await page.goto(`/forms/${formId}/settings?section=enrichment`);
      const panel = page.getByTestId("enrichment-panel");
      await expect(panel.getByText("Credits this month")).toBeVisible();
      const toggle = panel.getByRole("switch", {
        name: "Enrich leads from a work email",
      });
      await expect(async () => {
        await toggle.click();
        await expect(toggle).toBeChecked({ timeout: 1_000 });
      }).toPass();
      await expect(panel.getByLabel("Email question")).toHaveValue("q_email");
      // Choosing a provider without a key opens the key box.
      await panel.getByRole("radio", { name: "People Data Labs" }).click();
      await expect(panel.getByTestId("enrichment-key-box")).toBeVisible();
      await panel.getByRole("button", { name: "Cancel" }).click();
      await panel.getByRole("button", { name: "Save" }).click();
      await expect(
        page.getByText("Saved. New responses get company details."),
      ).toBeVisible();
      const { data: saved } = await adminClient()
        .from("forms")
        .select("enrichment")
        .eq("id", formId)
        .single();
      expect(saved?.enrichment).toMatchObject({
        on: true,
        questionId: "q_email",
        source: "website",
        monthlyLimit: 500,
      });

      // The public form says what's looked up.
      const visitor = await page.context().browser()!.newPage();
      await visitor.goto(liveLink);
      await expect(visitor.getByTestId("enrichment-privacy-line")).toHaveText(
        "We look up public details about your company from your email domain.",
      );
      await visitor.close();

      // Responses: the Company column and filter, then the card.
      const meera = await enrichedResponse(formId, workspaceId, "meera@brightloom.io", {
        status: "enriched",
        source: "peopledatalabs",
        data: BRIGHTLOOM,
      });
      await enrichedResponse(formId, workspaceId, "rahul.v@gmail.com", {
        status: "skipped",
        reason: "free_domain",
      });
      await page.goto(`/forms/${formId}/responses?tab=table`);
      await expect(page.getByText("Brightloom Analytics").first()).toBeVisible();
      await expect(
        page.getByText("Skipped: gmail.com is a free email provider").first(),
      ).toBeVisible();
      await page.goto(`/forms/${formId}/responses?tab=table&size=51%20to%20200`);
      await expect(page.getByText("rahul.v@gmail.com")).toHaveCount(0);

      await page.goto(`/forms/${formId}/responses/${meera}`);
      const card = page.getByTestId("company-card");
      await expect(card.getByTestId("company-name")).toHaveText("Brightloom Analytics");
      await expect(card.getByTestId("company-size")).toHaveText("51 to 200 people");
      await expect(card).toContainText("Only the domain brightloom.io was looked up.");
      await expect(card.getByTestId("company-source")).toContainText("People Data Labs");
      await expect(card.getByRole("button", { name: "Look up again" })).toBeVisible();

      // The CSV export has the company columns.
      const csv = await page.request.get(`/api/forms/${formId}/export.csv`);
      const text = await csv.text();
      expect(text).toContain("company_name");
      expect(text).toContain("Brightloom Analytics");
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("phone: the Company card shows chips and an Open LinkedIn button", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const user = await createConfirmedUser("enrichment-phone");
    try {
      const { formId } = await createPublishedForm(user, schema);
      await setPlan(user.userId, "pro");
      const { data: form } = await adminClient()
        .from("forms")
        .select("workspace_id")
        .eq("id", formId)
        .single();
      await adminClient()
        .from("forms")
        .update({ enrichment: { on: true, questionId: "q_email" } as Json })
        .eq("id", formId);
      const id = await enrichedResponse(
        formId,
        form!.workspace_id,
        "meera@brightloom.io",
        {
          status: "enriched",
          source: "peopledatalabs",
          data: BRIGHTLOOM,
        },
      );
      await loginViaUI(page, user.email, user.password);
      await page.goto(`/forms/${formId}/responses/${id}`);
      const card = page.getByTestId("company-card");
      // On a phone the details show as chips.
      await expect(card.locator("span").filter({ hasText: /^Software$/ })).toBeVisible();
      await expect(
        card.getByRole("link", { name: "Open LinkedIn page" }),
      ).toHaveAttribute("href", BRIGHTLOOM.linkedin);
    } finally {
      await deleteUser(user.userId);
    }
  });
});
