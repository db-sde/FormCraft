import { readFileSync, writeFileSync } from "node:fs";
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
 * Lead checks (P2 spec 5) through the running app, with mail-server
 * lookups going to tests/e2e/fake-dns-server.mjs: the typo suggestion
 * and its button, a throwaway address refused in the browser and by the
 * API (422 with a reason), work email only with the owner's message,
 * fake and landline numbers refused and a real one stored in E.164, the
 * builder's checks with their PRO badges, and a consent certificate:
 * turned on in Settings, on the response page, downloaded as PDF and
 * JSON, and checked on /consent/verify, where a changed file doesn't
 * match.
 */
const theme = {
  primaryColor: "#0f172a",
  backgroundColor: "#ffffff",
  fontFamily: "inter",
  buttonStyle: "rounded",
};
const form = (layout: "classic" | "conversational", extra: object[] = []) =>
  ({
    schemaVersion: 1,
    meta: { title: "Site visit", layout },
    theme,
    endings: [{ id: "end", title: "We'll call you", isDefault: true }],
    logic: [],
    questions: [
      {
        id: "q_email",
        type: "email",
        order: 0,
        label: "Work email",
        required: true,
        settings: {
          checks: { typos: true, mx: true, disposable: true, workOnly: true },
        },
      },
      {
        id: "q_phone",
        type: "phone",
        order: 1,
        label: "Mobile",
        required: true,
        settings: {
          defaultCountry: "IN",
          checks: { valid: true, blockFake: true, mobileOnly: true },
        },
      },
      ...extra,
    ],
  }) as unknown as FormSchemaV1;

const consentBox = {
  id: "q_ok",
  type: "checkbox",
  order: 2,
  label: "Calls",
  required: true,
  settings: {
    consent: true,
    text: "I agree that Kiran Realty may call me about this visit",
  },
};

test.describe("lead checks", () => {
  let user: { userId: string; email: string; password: string };

  test.beforeEach(async () => {
    user = await createConfirmedUser("leads");
  });
  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("a typo gets a suggestion; tapping it fixes the address", async ({ page }) => {
    const { liveLink } = await createPublishedForm(user, form("conversational"));
    await setPlan(user.userId, "pro");
    await page.goto(liveLink);
    const email = page.getByRole("textbox", { name: "Work email" });
    await email.fill("priya@gmial.com");
    const hint = page.getByTestId("email-suggestion");
    await expect(hint).toContainText("Did you mean priya@gmail.com?");
    // Leaving the field asks the server; gmial.com has no mail server, so
    // the suggestion stays.
    await email.blur();
    await expect(hint).toBeVisible();
    await hint.getByRole("button", { name: "Use priya@gmail.com" }).click();
    await expect(email).toHaveValue("priya@gmail.com");
    await expect(hint).toBeHidden();
  });

  test("a refused address takes focus back from OK, every time (retest HF-53)", async ({
    page,
  }) => {
    const { liveLink } = await createPublishedForm(user, form("conversational"));
    await setPlan(user.userId, "pro");
    await page.goto(liveLink);
    const email = page.getByRole("textbox", { name: "Work email" });
    await email.fill("x@mailinator.com");
    const ok = page.getByRole("button", { name: "OK", exact: true });
    for (let i = 0; i < 2; i++) {
      await ok.click();
      await expect(
        page.getByText("Please use a permanent email address, not a throwaway one."),
      ).toBeVisible();
      await expect(email).toHaveAttribute("aria-invalid", "true");
      await expect(email).toBeFocused();
    }
  });

  test("refuses throwaway, free, fake and landline answers; stores E.164", async ({
    page,
    request,
  }) => {
    const { formId, liveLink } = await createPublishedForm(user, form("classic"));
    await setPlan(user.userId, "pro");
    await page.goto(liveLink);
    const email = page.getByRole("textbox", { name: "Work email" });
    const phone = page.getByRole("textbox", { name: "Mobile" });

    await email.fill("x@mailinator.com");
    await email.blur();
    await expect(
      page.getByText("Please use a permanent email address, not a throwaway one."),
    ).toBeVisible();
    // What was typed stays.
    await expect(email).toHaveValue("x@mailinator.com");

    await email.fill("priya@gmail.com");
    await email.blur();
    await expect(page.getByText("Please use your work email")).toBeVisible();

    await email.fill("priya@kiranrealty.in");
    await email.blur();
    await expect(page.getByText("Please use your work email")).toBeHidden();

    await phone.fill("99999 99999");
    await phone.blur();
    await expect(
      page.getByText("This doesn't look like a real Indian mobile number."),
    ).toBeVisible();
    await phone.fill("020 2553 0000");
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(
      page.getByText("This looks like a landline. Please enter a mobile number."),
    ).toBeVisible();
    await phone.fill("98220 12345");
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(page.getByRole("heading", { name: "We'll call you" })).toBeVisible();

    const admin = adminClient();
    const { data: stored } = await admin
      .from("answers")
      .select("value, responses!inner(form_id, status)")
      .eq("responses.form_id", formId)
      .eq("responses.status", "completed")
      .eq("question_id", "q_phone");
    expect(stored?.map((a) => a.value)).toEqual(["+919822012345"]);

    // The API is held to the same checks.
    const start = await request.post("/api/responses/start", { data: { formId } });
    const { responseId } = await start.json();
    const refused = await request.post(`/api/responses/${responseId}/complete`, {
      data: {
        clientRevision: 1,
        lastQuestionId: "q_phone",
        answers: { q_email: "x@mailinator.com", q_phone: "+91 98220 12345" },
        idempotencyKey: crypto.randomUUID(),
      },
    });
    expect(refused.status()).toBe(422);
    const body = await refused.json();
    expect(body.error.code).toBe("invalid_answer");
    expect(body.reason).toBe("disposable");
    expect(body.question_id).toBe("q_email");

    // The check endpoint the browser uses.
    const check = await request.post("/api/responses/check-email", {
      data: { formId, questionId: "q_email", email: "a@nomail-e2e.test" },
    });
    expect(await check.json()).toMatchObject({ ok: false, reason: "no_mail" });
    const slow = await request.post("/api/responses/check-email", {
      data: { formId, questionId: "q_email", email: "a@slowdns-e2e.test" },
    });
    // A lookup that never answers lets the address through.
    expect(await slow.json()).toMatchObject({ ok: true, hasMail: null });
  });

  test("builder: checks on email and phone questions, PRO ones locked below Pro", async ({
    page,
  }) => {
    const { formId } = await createPublishedForm(user, form("classic"));
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}?question=q_email`);
    await expect(page.getByText("Suggest fixes for typos")).toBeVisible();
    // Below Pro the Pro checks show off and locked, work email only
    // included (bug list HF-12, D-10), with the badge and an Upgrade link.
    for (const name of [
      /Check the domain can get email/,
      /Block throwaway addresses/,
      /Work email only/,
      /Block team addresses/,
    ]) {
      const toggle = page.getByRole("switch", { name });
      await expect(toggle).not.toBeChecked();
      await expect(toggle).toBeDisabled();
    }
    const lock = page.getByTestId("plan-lock-lead_checks").first();
    await expect(lock).toContainText(
      "Mail-server, throwaway, work-email and team-address checks are on Pro and up.",
    );
    await expect(lock.getByRole("link", { name: "Upgrade" })).toHaveAttribute(
      "href",
      "/settings?tab=plan&plan=pro#upgrade",
    );
    await page.goto(`/forms/${formId}?question=q_phone`);
    await expect(page.getByText("Verify with a code")).toBeVisible();
    await expect(page.getByRole("switch", { name: /Verify with a code/ })).toBeDisabled();
  });

  test("consent certificate: kept, shown, downloaded and verified", async ({
    page,
    browser,
  }, testInfo) => {
    const { formId, liveLink } = await createPublishedForm(
      user,
      form("classic", [consentBox]),
    );
    await setPlan(user.userId, "business");
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}/settings?section=consent`);
    const panel = page.getByTestId("consent-certificates");
    await expect(panel.getByText("Calls")).toBeVisible();
    await panel
      .getByRole("switch", { name: "Keep a consent certificate for each response" })
      .click();
    await expect(
      page.getByText("On. Each new response gets a consent certificate."),
    ).toBeVisible();

    const visitor = await browser.newContext();
    const respondent = await visitor.newPage();
    await respondent.goto(liveLink);
    await respondent
      .getByRole("textbox", { name: "Work email" })
      .fill("priya@kiranrealty.in");
    await respondent.getByRole("textbox", { name: "Mobile" }).fill("98220 12345");
    await respondent.getByRole("checkbox").click();
    await respondent.getByRole("button", { name: "Submit" }).click();
    await expect(
      respondent.getByRole("heading", { name: "We'll call you" }),
    ).toBeVisible();
    await visitor.close();

    const { data: response } = await adminClient()
      .from("responses")
      .select("id")
      .eq("form_id", formId)
      .eq("status", "completed")
      .single();
    await page.goto(`/forms/${formId}/responses/${response!.id}`);
    const card = page.getByTestId("consent-certificate");
    await expect(
      card.getByText("I agree that Kiran Realty may call me about this visit"),
    ).toBeVisible();
    await expect(card.getByText("Ticked by the respondent")).toBeVisible();
    await expect(card.getByText(/•••$/)).toBeVisible();
    const id = (await card.getByTestId("certificate-id").innerText()).trim();
    expect(id).toMatch(/^HKC(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);

    const [pdf] = await Promise.all([
      page.waitForEvent("download"),
      card.getByRole("link", { name: "PDF" }).click(),
    ]);
    expect(pdf.suggestedFilename()).toBe(`consent-certificate-${id}.pdf`);
    const pdfPath = testInfo.outputPath("certificate.pdf");
    await pdf.saveAs(pdfPath);
    expect(readFileSync(pdfPath).subarray(0, 5).toString()).toBe("%PDF-");

    const [json] = await Promise.all([
      page.waitForEvent("download"),
      card.getByRole("link", { name: "JSON" }).click(),
    ]);
    const jsonPath = testInfo.outputPath("certificate.json");
    await json.saveAs(jsonPath);
    const tamperedPath = testInfo.outputPath("tampered.json");
    writeFileSync(
      tamperedPath,
      readFileSync(jsonPath, "utf8").replace("may call me", "may text me"),
    );

    // Anyone can check the file; the page shows nothing else.
    const checker = await browser.newContext();
    const verify = await checker.newPage();
    await verify.goto(`/consent/verify?id=${id}`);
    await expect(verify.getByLabel("Certificate id")).toHaveValue(id);
    await verify.getByLabel("Certificate file (.json)").setInputFiles(jsonPath);
    await verify.getByRole("button", { name: "Check" }).click();
    await expect(verify.getByTestId("verify-result")).toHaveText(
      "This certificate matches our records.",
    );
    await verify.getByLabel("Certificate file (.json)").setInputFiles(tamperedPath);
    await verify.getByRole("button", { name: "Check" }).click();
    await expect(verify.getByTestId("verify-result")).toContainText("doesn't match");
    await expect(verify.getByText("priya@kiranrealty.in")).toBeHidden();
    await checker.close();

    // The table marks it, and the export names it.
    await page.goto(`/forms/${formId}/responses`);
    await expect(page.getByTestId("certificate-tag").first()).toBeVisible();
  });
});
