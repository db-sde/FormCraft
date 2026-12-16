import { createHash, randomBytes } from "node:crypto";
import { test, expect } from "@playwright/test";
import type { Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { saveCredential } from "@/domains/integrations/credentials";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
} from "./helpers";

/**
 * Test or staging mode (P3 spec 55) through the running app: a test link
 * runs the form with a banner, its response is kept apart on Responses
 * and cleared on its own, a revoked link says so, and "Test the draft"
 * in the builder opens the unpublished draft.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Pottery weekend" },
  theme: {
    primaryColor: "#c43c26",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "See you at the wheel", isDefault: true }],
  logic: [],
  questions: [
    { id: "q_name", type: "short_text", order: 0, label: "Your name", settings: {} },
  ],
} as unknown as FormSchemaV1;

async function testLink(
  formId: string,
  userId: string,
  target: "live" | "draft" = "live",
): Promise<{ id: string; token: string }> {
  const admin = adminClient();
  const { data: form } = await admin
    .from("forms")
    .select("workspace_id")
    .eq("id", formId)
    .single();
  const token = randomBytes(32).toString("base64url");
  const { data, error } = await admin
    .from("form_test_links")
    .insert({
      workspace_id: form!.workspace_id,
      form_id: formId,
      name: "Priya's checks",
      token_hash: createHash("sha256").update(token).digest("hex"),
      target,
      settings: {} as Json,
      created_by: userId,
    })
    .select("id")
    .single();
  if (error) throw error;
  return { id: data.id, token };
}

test.describe("test mode", () => {
  test("a test link runs the form, kept apart on Responses", async ({
    page,
    browser,
  }) => {
    const user = await createConfirmedUser("test-mode");
    try {
      const { formId } = await createPublishedForm(user, schema);
      const link = await testLink(formId, user.userId);

      // A respondent with the link: no sign-in, a banner that stays.
      const visitor = await browser.newPage();
      await visitor.goto(`/t/${link.token}`);
      await expect(
        visitor.getByText("Test mode", { exact: false }).first(),
      ).toBeVisible();
      await expect(
        visitor.getByText("Responses won't count and nothing is sent to your apps."),
      ).toBeVisible();
      await visitor.getByRole("textbox").first().fill("Ananya");
      await visitor
        .getByRole("button", { name: /^(OK|Submit)/ })
        .first()
        .click();
      await expect(
        visitor.getByRole("heading", { name: "See you at the wheel" }),
      ).toBeVisible();

      const admin = adminClient();
      const { data: rows } = await admin
        .from("responses")
        .select("is_test, status, test_link_id")
        .eq("form_id", formId);
      expect(rows).toEqual([
        { is_test: true, status: "completed", test_link_id: link.id },
      ]);

      // The owner: Live shows nothing, Test shows it, then it's cleared.
      await loginViaUI(page, user.email, user.password);
      await page.goto(`/forms/${formId}/responses`);
      const sw = page.getByRole("navigation", { name: "Live or test responses" });
      await expect(sw.getByRole("link", { name: "Live 0" })).toBeVisible();
      await sw.getByRole("link", { name: "Test 1" }).click();
      await expect(page.getByTestId("test-tag").first()).toBeVisible();
      await expect(page.getByText("Test responses don't count")).toBeVisible();
      await page.getByRole("button", { name: "Clear test responses" }).click();
      await expect(page.getByText("Delete 1 test response?")).toBeVisible();
      await page.getByRole("button", { name: "Delete" }).click();
      await expect(page.getByText("Deleted 1 test response.")).toBeVisible();
      await expect
        .poll(async () => {
          const { count } = await admin
            .from("responses")
            .select("id", { count: "exact", head: true })
            .eq("form_id", formId);
          return count;
        })
        .toBe(0);

      // Revoked: the link says so.
      await admin
        .from("form_test_links")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", link.id);
      await visitor.goto(`/t/${link.token}`);
      await expect(
        visitor.getByText("This test link has expired.", { exact: false }),
      ).toBeVisible();
      await visitor.close();
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("Share: make a test link, copy it once, revoke it", async ({ page, browser }) => {
    const user = await createConfirmedUser("test-links");
    try {
      const { formId } = await createPublishedForm(user, schema);
      await loginViaUI(page, user.email, user.password);
      await page.goto(`/forms/${formId}/share`);
      const card = page.getByTestId("test-links");
      await expect(
        card.getByText("Anyone with this link can send test responses."),
      ).toBeVisible();
      await expect(card.getByText("0 of 5")).toBeVisible();
      await card.getByRole("button", { name: "New link" }).click();
      await card.getByLabel("Name").fill("Priya's checks");
      await card.getByRole("button", { name: "Make link" }).click();
      const url = card.getByTestId("test-link-url");
      await expect(url).toHaveText(/\/t\/[A-Za-z0-9_-]{43}$/);
      await expect(card.getByText("1 of 5")).toBeVisible();
      const address = (await url.textContent())!;

      const visitor = await browser.newPage();
      await visitor.goto(address);
      await expect(
        visitor.getByText("Responses won't count and nothing is sent to your apps."),
      ).toBeVisible();

      await card.getByRole("button", { name: "Revoke" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Revoke" }).click();
      await expect(card.getByText("0 of 5")).toBeVisible();
      await visitor.reload();
      await expect(
        visitor.getByText("This test link has expired.", { exact: false }),
      ).toBeVisible();
      await visitor.close();
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("a test payment never uses live keys: without test keys it's simulated", async ({
    page,
  }) => {
    const user = await createConfirmedUser("test-pay");
    try {
      const { formId } = await createPublishedForm(user, schema);
      const admin = adminClient();
      const { data: form } = await admin
        .from("forms")
        .select("workspace_id")
        .eq("id", formId)
        .single();
      const workspaceId = form!.workspace_id;
      await admin
        .from("workspaces")
        .update({ plan_id: "business" })
        .eq("id", workspaceId);
      await admin
        .from("forms")
        .update({
          payment_config: {
            provider: "razorpay",
            amount: 499,
            amountVariableId: null,
            fromOrder: false,
            currency: "inr",
            description: "Wheel session",
          },
        })
        .eq("id", formId);
      // Live keys only: a test response must not be charged with them.
      await saveCredential(
        admin,
        workspaceId,
        "razorpay",
        {
          keyId: "rzp_live_e2eLIVEkey01",
          keySecret: "e2eLiveSecretValue0001",
          webhookSecret: "e2e-live-hook",
        },
        "rzp_live_e2eLIVEkey01",
      );
      const link = await testLink(formId, user.userId);

      await page.goto(`/t/${link.token}`);
      await page.getByRole("textbox").first().fill("Meera");
      await page
        .getByRole("button", { name: /^(OK|Submit)/ })
        .first()
        .click();
      const step = page.getByRole("dialog", { name: "Payment" });
      await step.getByRole("button", { name: "Pay ₹499.00" }).click();
      await expect(
        step.getByText("the payment is simulated", { exact: false }),
      ).toBeVisible();
      await step.getByRole("button", { name: "Fail (simulated)" }).click();
      await expect(step.getByRole("alert")).toHaveText(
        "The payment failed (simulated). You can try again.",
      );
      await step.getByRole("button", { name: "Pay (simulated)" }).click();
      await expect(
        page.getByRole("heading", { name: "See you at the wheel" }),
      ).toBeVisible();

      const { data: attempts } = await admin
        .from("payment_attempts")
        .select("provider_ref, livemode, status")
        .eq("form_id", formId)
        .order("created_at");
      expect(attempts?.map((a) => a.status)).toEqual(["failed", "paid"]);
      expect(attempts?.every((a) => /^sim_/.test(a.provider_ref) && !a.livemode)).toBe(
        true,
      );
    } finally {
      await deleteUser(user.userId);
    }
  });

  test('"Test the draft" opens unpublished changes', async ({ page }) => {
    const user = await createConfirmedUser("test-draft");
    try {
      const { formId } = await createPublishedForm(user, schema);
      // An unpublished change: a second question, only in the draft.
      const admin = adminClient();
      await admin
        .from("form_versions")
        .update({
          schema: {
            ...schema,
            questions: [
              ...schema.questions,
              {
                id: "q_clay",
                type: "short_text",
                order: 1,
                label: "Favourite clay?",
                settings: {},
              },
            ],
          } as unknown as Json,
        })
        .eq("form_id", formId)
        .eq("status", "draft");

      await loginViaUI(page, user.email, user.password);
      await page.goto(`/forms/${formId}`);
      await page.getByRole("button", { name: "Preview" }).first().click();
      const [tab] = await Promise.all([
        page.context().waitForEvent("page"),
        page.getByRole("menuitem", { name: "Test the draft" }).click(),
      ]);
      await tab.waitForURL(/\/t\/[A-Za-z0-9_-]{43}$/);
      await expect(tab.getByText(/^Draft r\d+$/)).toBeVisible();
      await tab.getByRole("textbox").first().fill("Kabir");
      await tab
        .getByRole("button", { name: /^(OK|Submit)/ })
        .first()
        .click();
      await expect(tab.getByRole("heading", { name: "Favourite clay?" })).toBeVisible();
      await tab.close();
    } finally {
      await deleteUser(user.userId);
    }
  });
});
