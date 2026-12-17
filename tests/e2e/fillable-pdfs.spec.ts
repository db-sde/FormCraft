import { createHash, randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { Json } from "@/lib/supabase/database.types";
import { readPdf } from "@/domains/fillable-pdfs/read";
import { scholarshipPdf } from "../fixtures/scholarship-pdf";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  setPlan,
} from "./helpers";

/**
 * Fillable PDFs (P3 spec 30) through the running app: upload, the
 * mapper (pdf.js, auto-link, save, preview, make a form), and the
 * respondent's note and filled PDF.
 */
const scholarship = {
  schemaVersion: 1,
  meta: { title: "Scholarship" },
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
      id: "q_address",
      type: "long_text",
      order: 2,
      label: "Address",
      required: false,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

test.describe("fillable PDFs", () => {
  test("upload, auto-link, save, preview and make a form", async ({ page }) => {
    test.setTimeout(120_000);
    const user = await createConfirmedUser("pdf-mapper");
    try {
      const { formId } = await createPublishedForm(user, scholarship);
      await setPlan(user.userId, "pro");
      await loginViaUI(page, user.email, user.password);
      await page.goto(`/forms/${formId}/integrations?section=pdf`);
      const list = page.getByTestId("fillable-pdfs");
      await expect(list).toContainText("Fill in your own PDF");
      // Through the button's file picker, once the page is interactive.
      const pdf = {
        name: "Scholarship application.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from(await scholarshipPdf()),
      };
      await expect(async () => {
        const chooser = page.waitForEvent("filechooser", { timeout: 2_000 });
        await list.getByRole("button", { name: "Upload a PDF" }).click();
        await (await chooser).setFiles(pdf);
      }).toPass({ timeout: 20_000 });
      await expect(page).toHaveURL(
        new RegExp(`/forms/${formId}/integrations/pdfs/[0-9a-f-]{36}$`),
        { timeout: 30_000 },
      );
      const mapper = page.getByTestId("pdf-mapper");
      await expect(mapper.getByText("Fields · 42")).toBeVisible();
      await expect(mapper.getByText("Page 1 · 16 fields")).toBeVisible();
      await expect(mapper.getByText("0 of 42 fields linked")).toBeVisible();
      // pdf.js drew the page, with the fields' boxes over it.
      const pageView = page.getByTestId("pdf-page");
      await expect(pageView.locator("canvas")).toBeVisible({ timeout: 20_000 });
      await expect(
        pageView.getByRole("button", { name: /^applicant_name:/ }),
      ).toBeVisible();

      await mapper.getByRole("button", { name: "Auto-link" }).click();
      await expect(mapper.getByText("2 of 42 fields linked")).toBeVisible();
      await pageView.getByRole("button", { name: /^applicant_name:/ }).click();
      const panel = page.getByTestId("pdf-field-panel");
      await expect(panel).toContainText("applicant_name");
      await expect(panel).toContainText("Answer: Full name");
      await panel.getByRole("button", { name: "Looks right" }).click();
      await expect(panel).toContainText("Linked");

      await mapper.getByRole("button", { name: "Save PDF" }).click();
      await expect(page.getByText("PDF saved.")).toBeVisible();

      await mapper.getByRole("button", { name: "Preview with a response" }).click();
      await expect(mapper.getByRole("link", { name: "Download preview" })).toBeVisible({
        timeout: 30_000,
      });
      await expect(mapper.getByText(/^Preview with /)).toBeVisible();
      await mapper.getByRole("button", { name: "Back to fields" }).click();

      await mapper.getByRole("button", { name: "Make a form from this PDF" }).click();
      await expect(page).toHaveURL(/\/forms\/[0-9a-f-]{36}$/, { timeout: 30_000 });
      expect(page.url()).not.toContain(formId);

      // Listed on the Integrations page, with its links.
      await page.goto(`/forms/${formId}/integrations?section=pdf`);
      await expect(list).toContainText("Scholarship application");
      await expect(list).toContainText("2 of 42 fields linked");
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("the respondent sees the note and downloads the filled PDF", async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const user = await createConfirmedUser("pdf-respondent");
    const admin = adminClient();
    let sourcePath: string | null = null;
    try {
      const { formId, liveLink } = await createPublishedForm(user, scholarship);
      await setPlan(user.userId, "pro");
      const { data: form } = await admin
        .from("forms")
        .select("workspace_id")
        .eq("id", formId)
        .single();
      const bytes = await scholarshipPdf();
      const read = await readPdf(bytes);
      sourcePath = `${form!.workspace_id}/${formId}/${randomUUID()}.pdf`;
      await admin.storage
        .from("document-templates")
        .upload(sourcePath, bytes, { contentType: "application/pdf" });
      const base = { fontSize: "auto", align: "left", caps: false };
      const { error } = await admin.from("pdf_templates").insert({
        workspace_id: form!.workspace_id,
        form_id: formId,
        name: "Scholarship application",
        source_path: sourcePath,
        source_name: "Scholarship application.pdf",
        source_sha256: createHash("sha256").update(bytes).digest("hex"),
        source_bytes: bytes.byteLength,
        page_count: read.pageCount,
        page_sizes: read.pageSizes,
        fields: read.fields as unknown as Json,
        links: {
          applicant_name: { ...base, source: { kind: "question", questionId: "q_name" } },
        },
        settings: {
          respondentDownload: true,
          showNote: true,
          fileName: "Scholarship {{answer.full_name}}",
        },
      });
      if (error) throw error;
      await admin
        .from("forms")
        .update({ document_tag_keys: { q_name: "full_name", q_address: "address" } })
        .eq("id", formId);

      const visitor = await browser.newContext();
      const respondent = await visitor.newPage();
      await respondent.goto(liveLink);
      await expect(
        respondent.getByText(
          "This form fills in Scholarship application.pdf. You can download the filled PDF at the end.",
        ),
      ).toBeVisible();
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
      await expect(download).toBeVisible({ timeout: 30_000 });
      await expect(box).toContainText("Scholarship Priya Shah.pdf");
      const file = await respondent.request.get((await download.getAttribute("href"))!);
      expect(file.status()).toBe(200);
      expect((await file.body()).subarray(0, 5).toString()).toBe("%PDF-");
      await visitor.close();
    } finally {
      if (sourcePath) await admin.storage.from("document-templates").remove([sourcePath]);
      await deleteUser(user.userId);
    }
  });
});
