import { randomUUID } from "node:crypto";
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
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
 * E-signatures (P3 spec 28) through the running app: the owner places
 * fields and adds a second signer, a response comes in and its ending
 * links the signing page, the respondent draws, the second signer types,
 * the sealed PDF shows on the request page with an intact trail, and the
 * verify page knows it (and not a changed copy).
 */
const offer = {
  schemaVersion: 1,
  meta: { title: "Admission application" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_name",
      type: "short_text",
      order: 1,
      label: "Name",
      required: true,
      settings: {},
    },
    {
      id: "q_email",
      type: "email",
      order: 2,
      label: "Email",
      required: true,
      settings: {},
    },
    {
      id: "q_course",
      type: "short_text",
      order: 3,
      label: "Course",
      required: true,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

type Sent = { to: string | string[]; subject?: string; text?: string };
const inbox = async () =>
  (await (await fetch(`${process.env.RESEND_BASE_URL}/sent`)).json()) as Sent[];

async function submit(request: APIRequestContext, formId: string, email: string) {
  const start = await request.post("/api/responses/start", { data: { formId } });
  expect(start.ok()).toBeTruthy();
  const { responseId } = await start.json();
  const done = await request.post(`/api/responses/${responseId}/complete`, {
    data: {
      clientRevision: 1,
      lastQuestionId: "q_course",
      answers: { q_name: "Priya Shah", q_email: email, q_course: "MBA" },
      idempotencyKey: randomUUID(),
    },
  });
  expect(done.ok()).toBeTruthy();
  return { responseId, body: (await done.json()) as { signing?: string } };
}

/** Draws a short squiggle on the signature pad. */
async function draw(page: Page) {
  const pad = page.getByLabel("Draw your signature");
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + box.height * 0.6);
  await page.mouse.down();
  for (let i = 1; i <= 12; i += 1) {
    await page.mouse.move(box.x + 30 + i * 20, box.y + box.height * (i % 2 ? 0.3 : 0.7), {
      steps: 2,
    });
  }
  await page.mouse.up();
}

test.describe("e-signatures", () => {
  test("set up, sign on the ending page, sign from email, seal and verify", async ({
    page,
    browser,
    request,
  }) => {
    test.setTimeout(240_000);
    const user = await createConfirmedUser("signing");
    const second = `ananya-${randomUUID().slice(0, 8)}@example.com`;
    const respondent = `priya-${randomUUID().slice(0, 8)}@example.com`;
    try {
      const { formId } = await createPublishedForm(user, offer);
      await setPlan(user.userId, "pro");
      await loginViaUI(page, user.email, user.password);

      // The setup: the response as a PDF, a field for each signer.
      await page.goto(`/forms/${formId}/integrations?section=signatures`);
      const setup = page.getByTestId("signing-setup");
      await expect(setup).toBeVisible();
      await expect(setup.getByTestId("legal-note")).toContainText("Aadhaar eSign");
      await setup.getByLabel("Title").fill("Offer letter");
      await expect(setup.getByTestId("setup-page-1")).toBeVisible({ timeout: 30_000 });
      await setup.getByRole("radio", { name: "Signature", exact: true }).click();
      const sheet = (await setup.getByTestId("setup-page-1").boundingBox())!;
      await setup.getByTestId("setup-page-1").click({
        position: { x: sheet.width * 0.1, y: sheet.height * 0.6 },
      });
      await expect(setup.getByTestId("placed-field")).toHaveCount(1);

      await setup.getByRole("button", { name: /Add signer/ }).click();
      const row = setup.getByTestId("signer-row").nth(1);
      await row.getByLabel("Name", { exact: true }).fill("Ananya Rao");
      await row.getByLabel("Email", { exact: true }).fill(second);
      await row.getByLabel("Role").fill("Admissions head");
      await setup.getByRole("radio", { name: "Signer 2" }).click();
      await setup.getByRole("radio", { name: "Signature", exact: true }).click();
      await setup.getByTestId("setup-page-1").click({
        position: { x: sheet.width * 0.55, y: sheet.height * 0.6 },
      });
      await expect(setup.getByTestId("placed-field")).toHaveCount(2);
      await setup.getByRole("switch", { name: "Ask for signatures" }).click();
      await expect(setup.getByText("Saved.", { exact: true })).toBeVisible();

      // A response: the ending links the signing page.
      const { responseId, body } = await submit(request, formId, respondent);
      expect(body.signing).toMatch(/\/s\/[A-Za-z0-9_-]{43}\?from=ending$/);
      const link = new URL(body.signing!).pathname + "?from=ending";

      // The respondent signs: the document, "Tap to sign", draw, consent.
      const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const signer = await phone.newPage();
      await signer.goto(link);
      await expect(signer.getByText("Fields for you: 1")).toBeVisible({
        timeout: 30_000,
      });
      // Off until every field is filled and consent is ticked (HF-102).
      const finish = signer.getByRole("button", { name: "Finish signing" });
      await expect(finish).toBeDisabled();
      await expect(
        signer.getByText("Fill in 1 more field and tick the box to finish."),
      ).toBeVisible();
      await signer.getByTestId("field-signature").click();
      await draw(signer);
      await signer.getByRole("button", { name: "Use this signature" }).click();
      await expect(signer.getByTestId("fields-left")).toHaveText("All filled");
      await expect(finish).toBeDisabled();
      await expect(signer.getByText("Tick the box to finish.")).toBeVisible();
      await signer.getByLabel(/I agree to sign this document electronically/).check();
      await expect(finish).toBeEnabled();
      await signer.getByRole("button", { name: "Finish signing" }).click();
      await expect(signer.getByRole("heading", { name: "You signed it" })).toBeVisible();
      // The link again: already signed.
      await signer.goto(link);
      await expect(signer.getByText(/^You signed this on /)).toBeVisible();
      await phone.close();

      // Ananya's email; she types her signature.
      let second_link = "";
      await expect
        .poll(
          async () => {
            const mail = (await inbox()).find((m) => [m.to].flat().includes(second));
            second_link = /\/s\/[A-Za-z0-9_-]{43}/.exec(mail?.text ?? "")?.[0] ?? "";
            return second_link;
          },
          { timeout: 30_000 },
        )
        .not.toBe("");
      const desk = await browser.newContext();
      const ananya = await desk.newPage();
      await ananya.goto(second_link);
      await ananya.getByTestId("field-signature").click();
      await ananya.getByRole("tab", { name: "Type" }).click();
      await ananya.getByRole("radio", { name: "Dancing Script" }).click();
      await ananya.getByRole("button", { name: "Use this signature" }).click();
      await ananya.getByLabel(/I agree to sign this document electronically/).check();
      await ananya.getByRole("button", { name: "Finish signing" }).click();
      await expect(ananya.getByText(/Everyone has signed/)).toBeVisible();
      await desk.close();

      // Sealed: the request page from the response.
      const admin = adminClient();
      let requestId = "";
      await expect
        .poll(
          async () => {
            const { data } = await admin
              .from("signature_requests")
              .select("id, status")
              .eq("response_id", responseId)
              .single();
            requestId = data?.id ?? "";
            return data?.status;
          },
          { timeout: 60_000 },
        )
        .toBe("completed");
      await page.goto(`/forms/${formId}/responses/${responseId}`);
      const panel = page.getByTestId("response-signatures");
      await expect(panel.getByText("2 of 2 signed", { exact: false })).toBeVisible();
      await panel.getByRole("link", { name: "Offer letter" }).click();
      await expect(page.getByTestId("signing-request")).toBeVisible();
      await expect(page.getByTestId("audit-intact")).toHaveText("Audit trail intact");
      await expect(page.getByTestId("request-signer")).toHaveCount(2);
      await expect(page.getByTestId("audit-table")).toContainText(
        "Signed (drawn), 1 field",
      );
      await expect(page.getByTestId("audit-table")).toContainText(
        "Signed (typed), 1 field",
      );

      // The CSV and the sealed PDF.
      const csv = await page.request.get(
        `/api/forms/${formId}/signatures/${requestId}/audit.csv`,
      );
      expect(csv.headers()["content-type"]).toContain("text/csv");
      expect(await csv.text()).toContain("Time (UTC)");
      const pdf = await page.request.get(
        `/api/forms/${formId}/signatures/${requestId}/download`,
      );
      expect(pdf.ok()).toBeTruthy();
      const bytes = await pdf.body();
      expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");

      // The verify page: the sealed copy matches; one changed byte doesn't.
      await page.goto("/verify");
      await page.getByLabel("Signed PDF").setInputFiles({
        name: "signed.pdf",
        mimeType: "application/pdf",
        buffer: bytes,
      });
      await expect(page.getByTestId("verify-result")).toContainText(
        "This is the sealed copy",
      );
      const changed = Buffer.from(bytes);
      changed[changed.length - 20] ^= 1;
      await page.getByLabel("Signed PDF").setInputFiles({
        name: "changed.pdf",
        mimeType: "application/pdf",
        buffer: changed,
      });
      await expect(page.getByTestId("verify-result")).toContainText("No match");

      // The signer's API refuses a made-up link.
      const fake = await request.post(`/api/sign/${"A".repeat(43)}`, {
        data: { action: "decline", reason: "Not me at all" },
      });
      expect(fake.status()).toBe(404);
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("Free sees the plan note and can't save", async ({ page }) => {
    const user = await createConfirmedUser("signing-free");
    try {
      const { formId } = await createPublishedForm(user, offer);
      await loginViaUI(page, user.email, user.password);
      await page.goto(`/forms/${formId}/integrations?section=signatures`);
      // The shared lock note (HF-110).
      await expect(page.getByText("Needs Pro plan.").first()).toBeVisible();
      await expect(
        page.getByTestId("signing-setup").getByRole("button", { name: "Save" }),
      ).toBeDisabled();
      const put = await page.request.put(`/api/forms/${formId}/signatures`, {
        data: { setup: { enabled: true, signers: [], fields: [] } },
      });
      expect(put.status()).toBe(403);
    } finally {
      await deleteUser(user.userId);
    }
  });
});
