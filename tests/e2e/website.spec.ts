import { test, expect, type Page } from "@playwright/test";
import { adminClient, createConfirmedUser, deleteUser, loginViaUI } from "./helpers";

/**
 * The marketing website inside the app (owner, 18 Dec 2026): static pages
 * from public/site at clean addresses, the site's forms saved to
 * site_submissions, and "Use this template" making a copy in the builder.
 */
test.describe.configure({ mode: "serial" });

const TEMPLATE = "lead-capture-form";
const TEMPLATE_PAGE = `/templates/lead-generation/${TEMPLATE}`;

/** Fails the test on any console error or blocked resource (CSP). */
function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });
  page.on("pageerror", (e) => problems.push(e.message));
  return problems;
}

test.describe("website pages", () => {
  for (const path of [
    "/",
    "/pricing",
    "/features",
    "/templates",
    TEMPLATE_PAGE,
    "/support",
    "/legal/cookies",
    "/tools/nps-calculator",
  ]) {
    test(`${path} renders under the site's policy with no errors`, async ({ page }) => {
      const problems = watchConsole(page);
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      expect(response?.headers()["content-security-policy"]).toContain(
        "script-src 'self';",
      );
      await expect(page.locator("h1").first()).toBeVisible();
      expect(problems).toEqual([]);
    });
  }

  test("old template addresses and trailing slashes move to the clean address", async ({
    page,
  }) => {
    await page.goto(`/templates/${TEMPLATE}`);
    await expect(page).toHaveURL(new RegExp(`${TEMPLATE_PAGE}$`));
    await page.goto("/pricing/");
    await expect(page).toHaveURL(/\/pricing$/);
  });

  test("the app keeps its own legal pages, and public/site's file names aren't addresses", async ({
    page,
    request,
  }) => {
    await page.goto("/legal/privacy");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/privacy/i);
    expect((await request.get("/site/pricing/index.html")).status()).toBe(404);
  });

  test("robots.txt and sitemap.xml list the site", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("Disallow: /dashboard");
    expect(robots).toContain("Sitemap: https://www.haikuform.com/sitemap.xml");
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).toContain(`https://www.haikuform.com${TEMPLATE_PAGE}</loc>`);
    expect(sitemap).toContain("https://www.haikuform.com/legal/privacy</loc>");
    expect(sitemap).not.toContain("/sent/");
  });
});

test.describe("website forms", () => {
  test("support, contact, abuse reports, suggestions and the newsletter are saved", async ({
    page,
  }) => {
    const stamp = crypto.randomUUID().slice(0, 8);
    const email = `site-${stamp}@example.com`;

    await page.goto("/support");
    await page.getByLabel("Your email").fill(email);
    await page.getByLabel("What do you need help with?").selectOption("Responses");
    await page.getByLabel("What happened?").fill(`The export stalled ${stamp}`);
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page).toHaveURL(/\/sent\/message$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Thanks, we got your message",
    );

    await page.goto("/roadmap");
    await page.getByLabel("What should Haikuform do?").fill(`Dark mode ${stamp}`);
    await page.getByRole("button", { name: "Send suggestion" }).click();
    await expect(page).toHaveURL(/\/sent\/idea$/);

    await page.goto("/report-abuse");
    await page.getByLabel("Link to the form").fill("https://example.com/f/phish");
    await page.getByLabel("What's wrong with it?").selectOption({ index: 1 });
    await page
      .getByRole("textbox", { name: "Details" })
      .fill(`Asks for bank details ${stamp}`);
    await page.getByRole("button", { name: "Send report" }).click();
    await expect(page).toHaveURL(/\/sent\/report$/);

    for (let i = 0; i < 2; i++) {
      await page.goto("/about");
      await page.getByLabel("Email for product updates").fill(email);
      await page.getByRole("button", { name: "Subscribe" }).click();
      await expect(page).toHaveURL(/\/sent\/newsletter$/);
    }

    const { data } = await adminClient()
      .from("site_submissions")
      .select("kind, email, fields, emailed_at")
      .or(
        `email.eq.${email},fields->>idea.eq.Dark mode ${stamp},fields->>details.eq.Asks for bank details ${stamp}`,
      );
    const kinds = (data ?? []).map((r) => r.kind).sort();
    // Subscribing twice keeps one row.
    expect(kinds).toEqual(["feature_request", "newsletter", "report_abuse", "support"]);
    const support = data!.find((r) => r.kind === "support")!;
    expect(support.fields).toEqual({
      topic: "Responses",
      message: `The export stalled ${stamp}`,
    });
    // The team email went out through the (fake) email service.
    expect(support.emailed_at).not.toBeNull();
    await adminClient()
      .from("site_submissions")
      .delete()
      .or(
        `email.eq.${email},fields->>idea.eq.Dark mode ${stamp},fields->>details.eq.Asks for bank details ${stamp}`,
      );
  });

  test("a bad post lands on the error page, and a post from another site is refused", async ({
    page,
    request,
  }) => {
    await page.goto("/support");
    // The browser's own checks would stop an empty form: post it directly.
    const bad = await request.post("/api/support", {
      form: { email: "not-an-email", topic: "x", message: "y" },
      maxRedirects: 0,
    });
    expect(bad.status()).toBe(303);
    expect(bad.headers().location).toMatch(/\/sent\/error$/);
    const foreign = await request.post("/api/newsletter", {
      form: { email: "a@example.com" },
      headers: { origin: "https://evil.example" },
      maxRedirects: 0,
    });
    expect(foreign.headers().location).toMatch(/\/sent\/error$/);
  });
});

test.describe("Use this template", () => {
  test("signed out, it signs up first and comes back to the copy", async ({ page }) => {
    await page.goto(TEMPLATE_PAGE);
    await page.getByRole("link", { name: "Use this template" }).first().click();
    await expect(page).toHaveURL(/\/signup\?next=/);
    expect(decodeURIComponent(new URL(page.url()).searchParams.get("next") ?? "")).toBe(
      `/forms/from-template/${TEMPLATE}?src=hero`,
    );
  });

  test("signed in, it opens a copy in the builder; a link from another site doesn't", async ({
    page,
  }) => {
    const user = await createConfirmedUser("site-use");
    try {
      await loginViaUI(page, user.email, user.password);
      // Templates is the app's own gallery when signed in.
      await page.goto("/templates");
      await expect(
        page.getByRole("heading", { name: "Choose a template" }),
      ).toBeVisible();

      await page.goto(TEMPLATE_PAGE);
      await page.getByRole("link", { name: "Use this template" }).first().click();
      await page.waitForURL(/\/forms\/[0-9a-f-]{36}/);
      const formId = /\/forms\/([0-9a-f-]{36})/.exec(page.url())![1];
      const { data: form } = await adminClient()
        .from("forms")
        .select("source_template_slug, title")
        .eq("id", formId)
        .single();
      expect(form?.source_template_slug).toBe(TEMPLATE);

      // Arriving from another site's link: the template's page, no copy.
      const before = await adminClient()
        .from("forms")
        .select("id", { count: "exact", head: true })
        .eq("created_by", user.userId);
      const foreign = await page.request.get(`/forms/from-template/${TEMPLATE}`, {
        headers: { "sec-fetch-site": "cross-site" },
        maxRedirects: 0,
      });
      expect(foreign.status()).toBe(303);
      expect(foreign.headers().location).toMatch(new RegExp(`${TEMPLATE_PAGE}$`));
      const after = await adminClient()
        .from("forms")
        .select("id", { count: "exact", head: true })
        .eq("created_by", user.userId);
      expect(after.count).toBe(before.count);
    } finally {
      await deleteUser(user.userId);
    }
  });
});
