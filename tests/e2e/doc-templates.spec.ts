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
 * Documents from the owner's own templates (P3 spec 29) through the
 * running app: the editor's tag check and preview, the respondent's
 * download on the ending page, and the response's Documents panel.
 */
const offer = {
  schemaVersion: 1,
  meta: { title: "Offer letter" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_name",
      type: "short_text",
      order: 1,
      label: "Full name",
      required: true,
      settings: {},
    },
    {
      id: "q_phone",
      type: "short_text",
      order: 2,
      label: "Phone",
      required: false,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

test.describe("document templates", () => {
  test("the editor blocks an unknown tag, fixes it, saves and previews", async ({
    page,
  }) => {
    const user = await createConfirmedUser("doc-editor");
    try {
      const { formId } = await createPublishedForm(user, offer);
      await setPlan(user.userId, "pro");
      await loginViaUI(page, user.email, user.password);
      await page.goto(`/forms/${formId}/integrations?section=pdf`);
      await page.getByRole("link", { name: "New template" }).click();
      await expect(page.getByTestId("doc-template-editor")).toBeVisible();
      // The tags panel lists the form's answers by key.
      await expect(page.getByText("{{answer.full_name}}")).toBeVisible();

      await page.getByRole("tab", { name: "HTML" }).click();
      await page
        .getByLabel("Template HTML")
        .fill("<p>Hello {{answer.full_name}}</p>\n<p>{{answer.phone_no}}</p>");
      const alert = page.getByTestId("doc-template-editor").getByRole("alert");
      await expect(alert).toContainText(
        "Unknown tag {{answer.phone_no}} on line 2. Did you mean {{answer.phone}}?",
      );
      await expect(page.getByRole("button", { name: "Save template" })).toBeDisabled();
      await page.getByRole("button", { name: "Use answer.phone" }).click();
      await expect(alert).toHaveCount(0);
      await expect(page.getByLabel("Template HTML")).toHaveValue(/\{\{answer\.phone\}\}/);

      await page.getByRole("button", { name: "Save template" }).click();
      await expect(page).toHaveURL(
        new RegExp(`/forms/${formId}/integrations/documents/[0-9a-f-]{36}$`),
      );
      await page.getByRole("button", { name: "Make PDF preview" }).click();
      await expect(page.getByText(/PDF · about \d+ KB/)).toBeVisible({ timeout: 60_000 });

      // Listed on the Integrations page.
      await page.goto(`/forms/${formId}/integrations?section=pdf`);
      await expect(page.getByTestId("doc-templates")).toContainText(
        "Offer letter document",
      );
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("the respondent downloads their PDF; the response lists it", async ({
    page,
    browser,
  }) => {
    const user = await createConfirmedUser("doc-ending");
    try {
      const { formId, liveLink } = await createPublishedForm(user, offer);
      await setPlan(user.userId, "pro");
      const admin = adminClient();
      const { data: form } = await admin
        .from("forms")
        .select("workspace_id")
        .eq("id", formId)
        .single();
      await admin
        .from("forms")
        .update({ document_tag_keys: { q_name: "full_name" } })
        .eq("id", formId);
      const { error } = await admin.from("document_templates").insert({
        workspace_id: form!.workspace_id,
        form_id: formId,
        name: "Offer",
        kind: "html",
        html: "<h1>Offer for {{answer.full_name}}</h1>",
        tags_used: ["answer.full_name"],
        settings: { respondentDownload: true, fileName: "Offer {{answer.full_name}}" },
      });
      if (error) throw error;

      const visitor = await browser.newContext();
      const respondent = await visitor.newPage();
      await respondent.goto(liveLink);
      await respondent.getByRole("textbox").first().fill("Priya Shah");
      await respondent.keyboard.press("Enter");
      await respondent.getByRole("button", { name: /submit/i }).click();
      await expect(respondent.getByRole("heading", { name: "Thanks" })).toBeVisible({
        timeout: 15_000,
      });
      const box = respondent.getByTestId("ending-document");
      const download = box.getByRole("link", {
        name: /Download your document \(PDF, \d+ KB\)/,
      });
      await expect(download).toBeVisible({ timeout: 20_000 });
      await expect(box).toContainText("Offer Priya Shah.pdf");
      await expect(box).toContainText("The link works for 24 hours.");
      const href = await download.getAttribute("href");
      const file = await respondent.request.get(href!);
      expect(file.status()).toBe(200);
      expect((await file.body()).subarray(0, 5).toString()).toBe("%PDF-");
      // Someone else's link (a changed token) gets nothing.
      const bad = await respondent.request.get(href!.replace(/t=[^&]+/, "t=1.x"), {
        maxRedirects: 0,
      });
      expect(bad.status()).toBe(404);
      await visitor.close();

      await loginViaUI(page, user.email, user.password);
      const { data: response } = await admin
        .from("responses")
        .select("id")
        .eq("form_id", formId)
        .eq("status", "completed")
        .single();
      await page.goto(`/forms/${formId}/responses/${response!.id}`);
      const panel = page.getByTestId("response-documents");
      await expect(panel).toContainText("Offer Priya Shah.pdf");
      await expect(panel).toContainText("version 1");
      await expect(panel.getByRole("link", { name: "Download" })).toBeVisible();
      await panel.getByRole("button", { name: "Make again: Offer" }).click();
      await expect(panel.getByText("Offer Priya Shah.pdf")).toHaveCount(2, {
        timeout: 30_000,
      });
    } finally {
      await deleteUser(user.userId);
    }
  });
});
