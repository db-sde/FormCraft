import { createHash, randomBytes } from "node:crypto";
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
 * Restrict by country (P3 spec 54) through the running app. Locally
 * nothing sets `x-vercel-ip-country`, so each visitor sends it (on
 * Vercel, Vercel sets it and a browser can't). A blocked visitor gets
 * the 403 page and the API refuses them; an allowed one gets the form;
 * a signed-in member is never blocked; the owner sets the rule and sees
 * the log in Settings.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Property enquiry" },
  theme: {
    primaryColor: "#c43c26",
    backgroundColor: "#fdf8f2",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "We'll call you", isDefault: true }],
  logic: [],
  questions: [
    { id: "q_name", type: "short_text", order: 0, label: "Your name", settings: {} },
  ],
} as unknown as FormSchemaV1;

const rule = {
  mode: "allow",
  countries: ["IN", "AE", "GB", "US", "SG"],
  unknown: "allow",
  message: {
    en: "Sorry, this form is for buyers in India and NRIs in the UAE, UK, US and Singapore.",
  },
  show_country: true,
  check_phone: false,
};

async function setRule(formId: string, value: unknown) {
  const { error } = await adminClient()
    .from("forms")
    .update({ geo_rule: value as Json })
    .eq("id", formId);
  if (error) throw error;
}

test.describe("restrict by country", () => {
  test("a visitor from Brazil gets the blocked page; India gets the form", async ({
    browser,
    request,
  }) => {
    const user = await createConfirmedUser("country-rules");
    try {
      const { formId, liveLink } = await createPublishedForm(user, schema);
      await setPlan(user.userId, "pro");
      await setRule(formId, rule);
      // The proxy keeps a lookup for a few seconds.
      await new Promise((resolve) => setTimeout(resolve, 5_500));

      const brazil = await browser.newContext({
        extraHTTPHeaders: { "x-vercel-ip-country": "BR" },
      });
      const page = await brazil.newPage();
      const response = await page.goto(liveLink);
      expect(response?.status()).toBe(403);
      expect(response?.headers()["cache-control"]).toBe("private, no-store");
      expect(response?.headers()["x-robots-tag"]).toContain("noindex");
      await expect(page).toHaveTitle("Property enquiry");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(rule.message.en);
      await expect(page.getByText("We think you're in Brazil.")).toBeVisible();
      // No questions reach the browser.
      expect(await page.content()).not.toContain("Your name");

      // Reloading adds one row an hour to the log.
      for (let i = 0; i < 9; i += 1) await page.reload();
      await expect
        .poll(async () => {
          const { count } = await adminClient()
            .from("geo_blocks")
            .select("id", { count: "exact", head: true })
            .eq("form_id", formId)
            .eq("kind", "view");
          return count;
        })
        .toBe(1);
      await brazil.close();

      // The API is the rule: starting is refused too.
      const start = await request.post("/api/responses/start", {
        headers: { "x-vercel-ip-country": "BR" },
        data: { formId },
      });
      expect(start.status()).toBe(403);
      expect((await start.json()).error.code).toBe("country_blocked");

      // India: the form, as usual.
      const india = await browser.newContext({
        extraHTTPHeaders: { "x-vercel-ip-country": "IN" },
      });
      const visitor = await india.newPage();
      const ok = await visitor.goto(liveLink);
      expect(ok?.status()).toBe(200);
      await expect(visitor.getByText("Your name")).toBeVisible();
      await india.close();

      // Anyone can preview the blocked page; it isn't logged.
      const preview = await browser.newPage();
      await preview.goto(`${liveLink}?country_preview=1`);
      await expect(preview.getByTestId("country-blocked")).toBeVisible();
      await preview.close();

      // HF-108: a test link keeps out the same visitors, and previews.
      const admin = adminClient();
      const { data: form } = await admin
        .from("forms")
        .select("workspace_id")
        .eq("id", formId)
        .single();
      const token = randomBytes(32).toString("base64url");
      await admin.from("form_test_links").insert({
        workspace_id: form!.workspace_id,
        form_id: formId,
        name: "Country checks",
        token_hash: createHash("sha256").update(token).digest("hex"),
        target: "live",
        settings: {} as Json,
        created_by: user.userId,
      });
      const brazilTest = await browser.newContext({
        extraHTTPHeaders: { "x-vercel-ip-country": "BR" },
      });
      const tester = await brazilTest.newPage();
      const blockedTest = await tester.goto(`/t/${token}`);
      expect(blockedTest?.status()).toBe(403);
      await expect(tester.getByTestId("country-blocked")).toBeVisible();
      await brazilTest.close();
      const previewTest = await browser.newPage();
      await previewTest.goto(`/t/${token}?country_preview=1`);
      await expect(previewTest.getByTestId("country-blocked")).toBeVisible();
      await previewTest.close();
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("a signed-in member abroad can open the form; Settings sets the rule", async ({
    page,
  }) => {
    const user = await createConfirmedUser("country-rules");
    try {
      const { formId, liveLink } = await createPublishedForm(user, schema);
      await setPlan(user.userId, "pro");
      await loginViaUI(page, user.email, user.password);

      // Settings: "Only allow" needs a country.
      await page.goto(`/forms/${formId}/settings?section=country`);
      const panel = page.getByTestId("country-rule");
      // Once the page is interactive.
      const allow = panel.getByRole("radio", { name: "Only allow these countries" });
      await expect(async () => {
        await allow.click();
        await expect(allow).toBeChecked({ timeout: 1_000 });
      }).toPass();
      await panel.getByRole("button", { name: "Save" }).click();
      await expect(
        panel.getByText("Pick at least one country, or turn this off."),
      ).toBeVisible();

      const add = panel.getByLabel("Add a country");
      await add.fill("India");
      await add.press("Enter");
      await add.fill("sg");
      await panel.getByRole("option", { name: /Singapore/ }).click();
      await expect(panel.getByTestId("geo-countries")).toContainText("IN");
      await expect(panel.getByTestId("geo-countries")).toContainText("SG");
      await panel.getByRole("button", { name: "Save" }).click();
      await expect(page.getByText("Saved. It applies to new visits")).toBeVisible();
      const { data: saved } = await adminClient()
        .from("forms")
        .select("geo_rule")
        .eq("id", formId)
        .single();
      expect(saved?.geo_rule).toMatchObject({
        mode: "allow",
        countries: ["IN", "SG"],
        unknown: "allow",
        show_country: true,
      });

      // A member in Germany still gets the form.
      await new Promise((resolve) => setTimeout(resolve, 5_500));
      await page.setExtraHTTPHeaders({ "x-vercel-ip-country": "DE" });
      const response = await page.goto(liveLink);
      expect(response?.status()).toBe(200);
      await expect(page.getByText("Your name")).toBeVisible();
      await page.setExtraHTTPHeaders({});

      // The log, and its CSV.
      await adminClient().rpc("log_country_block", {
        p_form_id: formId,
        p_country: "BR",
        p_kind: "submit",
        p_device: "phone",
        p_visitor_hash: "e2e-visitor-0001",
      });
      await page.goto(`/forms/${formId}/settings?section=country`);
      const log = page.getByTestId("country-blocks");
      await expect(log).toContainText("1 visit blocked");
      await expect(log).toContainText("Brazil");
      await expect(log).toContainText("Tried to submit");
      const download = page.waitForEvent("download");
      await log.getByRole("link", { name: "Export CSV" }).click();
      const csv = await (await download).createReadStream();
      let text = "";
      for await (const chunk of csv) text += chunk.toString();
      expect(text).toContain("When (UTC),Country code,Country,Blocked,Device");
      expect(text).toContain("BR,Brazil,Tried to submit,Phone");

      // Turning it off.
      const off = page.getByTestId("country-rule").getByRole("radio", { name: "Off" });
      await expect(async () => {
        await off.click();
        await expect(off).toBeChecked({ timeout: 1_000 });
      }).toPass();
      await page
        .getByTestId("country-rule")
        .getByRole("button", { name: "Save" })
        .click();
      await expect(page.getByText("Off. Anyone can open the form again.")).toBeVisible();
    } finally {
      await deleteUser(user.userId);
    }
  });
});
