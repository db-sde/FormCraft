import { test, expect, type Page } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { Database, Json } from "@/lib/supabase/database.types";
import { setFormPassword } from "@/domains/forms/access";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
} from "./helpers";

/**
 * Full white-label, phase A (P1 spec 3): every page a respondent of a
 * white-label workspace can reach on its custom domain has no
 * "Haikuform" in its HTML, the headers the app controls, its title, its
 * link preview, its icons or its window globals; script URLs stay on the
 * custom domain. Chrome resolves *.localhost to this machine, so a
 * verified domain row for "wl-….localhost" acts as the agency's domain.
 */
const BRAND = /haikuform/i;

const schema = (title: string, ending = "Thanks"): FormSchemaV1 => ({
  schemaVersion: 1,
  meta: { title },
  theme: {
    primaryColor: "#0f6e6a",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: ending, isDefault: true, showMadeWith: true }],
  questions: [
    {
      id: "q1",
      type: "short_text",
      order: 0,
      label: `${title}: your name?`,
      required: true,
      settings: {},
    },
  ],
  logic: [],
});

/** Everything about the page that a curious client could read. */
async function leaks(page: Page, html: string, headers: Record<string, string>) {
  const found: string[] = [];
  const line = (s: string) => {
    const i = s.search(BRAND);
    return s.slice(Math.max(0, i - 60), i + 40);
  };
  if (BRAND.test(html)) found.push(`html: …${line(html)}…`);
  for (const [k, v] of Object.entries(headers)) {
    if (BRAND.test(k) || BRAND.test(v)) found.push(`header ${k}: ${v.slice(0, 80)}`);
  }
  const title = await page.title();
  if (BRAND.test(title)) found.push(`title: ${title}`);
  const globals = await page.evaluate(() =>
    Object.keys(window).filter((k) => /haikuform|formcraft/i.test(k)),
  );
  if (globals.length) found.push(`globals: ${globals.join(", ")}`);
  const icons = await page.evaluate(() =>
    [...document.querySelectorAll("link[rel~='icon'], link[rel='apple-touch-icon']")].map(
      (l) => (l as HTMLLinkElement).href,
    ),
  );
  for (const href of icons) {
    if (/\/(favicon\.ico|icon\.svg|apple-icon\.png)/.test(href) || BRAND.test(href)) {
      found.push(`icon: ${href}`);
    }
  }
  const scripts = await page.evaluate(() =>
    [...document.querySelectorAll("script[src]")].map(
      (s) => (s as HTMLScriptElement).src,
    ),
  );
  for (const src of scripts) {
    if (!src.startsWith(new URL(page.url()).origin)) found.push(`script: ${src}`);
  }
  return found;
}

test.describe("white-label: the respondent side", () => {
  let owner: Awaited<ReturnType<typeof createConfirmedUser>>;
  let workspaceId = "";
  let origin = "";
  const slugs: Record<string, string> = {};

  test.beforeAll(async () => {
    owner = await createConfirmedUser("e2e-white-label");
    const admin = adminClient();
    const main = await createPublishedForm(owner, schema("Site visit", "See you soon"));
    const { data: form } = await admin
      .from("forms")
      .select("workspace_id")
      .eq("id", main.formId)
      .single();
    workspaceId = form!.workspace_id;
    slugs.main = main.liveLink.split("/").pop()!;
    for (const name of [
      "closed",
      "scheduled",
      "paused",
      "password",
      "archived",
      "kiosk",
    ] as const) {
      const f = await createPublishedForm(owner, schema(`Form ${name}`));
      slugs[name] = f.liveLink.split("/").pop()!;
      const update: Database["public"]["Tables"]["forms"]["Update"] = {
        closed: { closes_at: new Date(Date.now() - 3_600_000).toISOString() },
        scheduled: {
          opens_at: new Date(Date.now() + 3 * 86_400_000).toISOString(),
          schedule_tz: "Asia/Kolkata",
        },
        paused: { staff_paused_at: new Date().toISOString() },
        password: {},
        archived: { archived_at: new Date().toISOString() },
        kiosk: { kiosk_config: { resetSeconds: 3, idleSeconds: 60 } as Json },
      }[name];
      if (Object.keys(update).length) {
        await admin.from("forms").update(update).eq("id", f.formId);
      }
      if (name === "password") await setFormPassword(admin, f.formId, "open-sesame");
    }

    // Agency plan, white-label on, and the agency's domain.
    const { error } = await admin.rpc("billing_apply_subscription", {
      p_workspace_id: workspaceId,
      p_provider: "stripe",
      p_subscription_id: `sub_wl_${workspaceId.slice(0, 8)}`,
      p_customer_id: "cus_wl",
      p_plan_id: "agency",
      p_interval: "month",
      p_currency: "usd",
      p_status: "active",
      p_current_period_end: new Date(Date.now() + 20 * 86_400_000).toISOString(),
      p_cancel_at_period_end: false,
      p_extra_slots: 0,
    });
    if (error) throw error;
    await admin
      .from("workspaces")
      .update({
        white_label: {
          enabled: true,
          productName: "Acme Forms",
          colours: { primary: "#0F6E6A", primaryText: "#FFFFFF" },
          supportEmail: "help@acme.example",
        },
      })
      .eq("id", workspaceId);
    const host = `wl-${crypto.randomUUID().slice(0, 8)}.localhost`;
    await admin.from("custom_domains").insert({
      workspace_id: workspaceId,
      hostname: host,
      status: "verified",
      verification_token: crypto.randomUUID().replace(/-/g, ""),
      default_form_id: main.formId,
    });
    const port =
      new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000").port || "3000";
    origin = `http://${host}:${port}`;
  });

  test.afterAll(async () => {
    await deleteUser(owner.userId);
  });

  test("no Haikuform on any page a respondent can reach", async ({ page }) => {
    const pages: [string, string][] = [
      ["form (default)", "/"],
      ["form by slug", `/${slugs.main}`],
      ["form embedded", `/${slugs.main}?embed=1`],
      ["resume link that no longer works", `/${slugs.main}?resume=not-a-real-token`],
      ["closed", `/${slugs.closed}`],
      ["not open yet", `/${slugs.scheduled}`],
      ["paused by staff", `/${slugs.paused}`],
      ["password", `/${slugs.password}`],
      ["archived", `/${slugs.archived}`],
      ["kiosk", `/${slugs.kiosk}?kiosk=1`],
      ["missing form", "/no-such-form-here"],
      ["payment return", `/f/${slugs.main}/payment?canceled=1`],
    ];
    const problems: string[] = [];
    for (const [name, path] of pages) {
      const response = await page.goto(`${origin}${path}`);
      expect(response, name).not.toBeNull();
      const html = await response!.text();
      await page.waitForLoadState("networkidle");
      for (const leak of await leaks(page, html, response!.headers())) {
        problems.push(`${name}: ${leak}`);
      }
    }
    expect(problems).toEqual([]);
  });

  test("the ending has no badge, and the link preview names the agency", async ({
    page,
  }) => {
    const response = await page.goto(`${origin}/`);
    const html = await response!.text();
    expect(html).toContain('property="og:site_name" content="Acme Forms"');
    await page.getByRole("textbox").fill("Ada");
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(page.getByRole("heading", { name: "See you soon" })).toBeVisible();
    await expect(page.getByText(/Made with/)).toHaveCount(0);
  });

  test("the embed script on the custom domain has no brand in it", async ({ page }) => {
    const script = await page.goto(`${origin}/embed.js`);
    expect(script!.status()).toBe(200);
    const body = await script!.text();
    expect(body).not.toMatch(/haikuform|formcraft/i);
    expect(body).toContain("window.__forms");
    // It mounts a form from this domain.
    await page.setContent(
      `<div data-form="${slugs.main}"></div><script src="${origin}/embed.js"></script>`,
    );
    const frame = page.locator(`iframe[data-form-inline]`);
    await expect(frame).toHaveAttribute("src", new RegExp(`^${origin}/f/${slugs.main}`));
    await expect(
      page
        .frameLocator("iframe")
        .getByRole("heading", { name: "Site visit: your name?" }),
    ).toBeVisible();
  });

  test("turned off, Haikuform's branding is back", async ({ page }) => {
    const admin = adminClient();
    await admin
      .from("workspaces")
      .update({
        white_label: {
          enabled: false,
          productName: "Acme Forms",
          colours: { primary: "#0F6E6A", primaryText: "#FFFFFF" },
        },
      })
      .eq("id", workspaceId);
    await page.goto(`${origin}/`);
    await page.getByRole("textbox").fill("Ada");
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(page.getByText("Made with Haikuform")).toBeVisible();
  });
});

test.describe("white-label: the settings tab", () => {
  test.describe.configure({ mode: "serial" });
  const users: Awaited<ReturnType<typeof createConfirmedUser>>[] = [];
  let homeId = "";

  test.afterAll(async () => {
    const admin = adminClient();
    if (homeId) {
      const { data: agency } = await admin
        .from("agencies")
        .select("id")
        .eq("home_workspace_id", homeId)
        .maybeSingle();
      if (agency) {
        await admin
          .from("workspaces")
          .delete()
          .eq("agency_id", agency.id)
          .neq("id", homeId);
      }
    }
    for (const u of users.reverse()) await deleteUser(u.userId);
  });

  test("the agency sets it up; a low-contrast colour gets a fix; clients copy it; client users never see it", async ({
    page,
  }) => {
    const admin = adminClient();
    const owner = await createConfirmedUser("e2e-wl-agency");
    users.push(owner);
    await loginViaUI(page, owner.email, owner.password);
    const { data: home } = await admin
      .from("workspaces")
      .select("id")
      .eq("owner_id", owner.userId)
      .single();
    homeId = home!.id;

    // Not an agency yet: no tab.
    await page.goto("/settings");
    await expect(
      page.getByRole("navigation", { name: "Settings sections" }).getByRole("link", {
        name: "White-label",
      }),
    ).toHaveCount(0);

    const { error } = await admin.rpc("billing_apply_subscription", {
      p_workspace_id: homeId,
      p_provider: "stripe",
      p_subscription_id: `sub_wlset_${homeId.slice(0, 8)}`,
      p_customer_id: "cus_wlset",
      p_plan_id: "agency",
      p_interval: "month",
      p_currency: "usd",
      p_status: "active",
      p_current_period_end: new Date(Date.now() + 20 * 86_400_000).toISOString(),
      p_cancel_at_period_end: false,
      p_extra_slots: 0,
    });
    if (error) throw error;

    await page.goto("/settings?tab=white-label");
    await expect(page.getByRole("heading", { name: "White-label" })).toBeVisible();
    await page.getByLabel("Product name").fill("Acme Forms");
    await page.getByLabel("Support email").fill("help@acme.example");
    // A pale yellow: white text can't be read on it.
    await page.getByLabel("Button colour", { exact: true }).fill("#F2C94C");
    await expect(page.getByText("White text needs 4.5 : 1 on buttons.")).toBeVisible();
    await page.getByRole("button", { name: "Save" }).click();
    const fix = page.getByRole("button", { name: /^Use #[0-9A-F]{6}$/ });
    await expect(fix).toBeVisible();
    await fix.click();
    await expect(page.getByText("White text needs 4.5 : 1 on buttons.")).toHaveCount(0);
    await page
      .getByRole("checkbox", { name: /Use these settings for new client/ })
      .click();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved.", { exact: false })).toBeVisible();
    await page.getByRole("switch", { name: "White-label" }).click();
    await expect(page.getByText("Saved. Respondents see your brand.")).toBeVisible();

    const { data: saved } = await admin
      .from("workspaces")
      .select("white_label")
      .eq("id", homeId)
      .single();
    const wl = saved!.white_label as {
      enabled: boolean;
      productName: string;
      colours: { primary: string };
    };
    expect(wl.enabled).toBe(true);
    expect(wl.productName).toBe("Acme Forms");
    expect(wl.colours.primary).not.toBe("#F2C94C");

    // A new client starts with the agency's settings.
    await page.goto("/clients");
    await page.getByRole("button", { name: "New client workspace" }).click();
    const dialog = page.getByRole("dialog", { name: /New client workspace/ });
    await dialog.getByLabel("Client name").fill("Kiran Realty");
    await dialog.getByRole("button", { name: "Create workspace" }).click();
    await expect(dialog).toBeHidden();
    const { data: agency } = await admin
      .from("agencies")
      .select("id")
      .eq("home_workspace_id", homeId)
      .single();
    const { data: client } = await admin
      .from("workspaces")
      .select("id, white_label")
      .eq("agency_id", agency!.id)
      .eq("name", "Kiran Realty")
      .single();
    expect((client!.white_label as { productName?: string } | null)?.productName).toBe(
      "Acme Forms",
    );

    // A client's own admin doesn't get the tab, and can't open it by URL.
    const clientUser = await createConfirmedUser("e2e-wl-client");
    users.push(clientUser);
    await admin
      .from("workspace_members")
      .insert({ workspace_id: client!.id, user_id: clientUser.userId, role: "admin" });
    const other = await page.context().browser()!.newPage();
    await loginViaUI(other, clientUser.email, clientUser.password);
    await other.getByRole("button", { name: "Workspace menu" }).click();
    const row = other.getByRole("button", { name: /Kiran Realty/ });
    if ((await row.getAttribute("aria-current")) !== "true") {
      await row.click();
      await other.waitForLoadState("networkidle");
    } else {
      await other.keyboard.press("Escape");
    }
    await other.goto("/settings?tab=white-label");
    await expect(other.getByRole("heading", { name: "White-label" })).toHaveCount(0);
    await expect(
      other.getByRole("navigation", { name: "Settings sections" }).getByRole("link", {
        name: "White-label",
      }),
    ).toHaveCount(0);
    await other.close();
  });

  test("phase B: emails go from the agency's own domain once it's verified", async ({
    page,
  }) => {
    test.skip(!process.env.RESEND_BASE_URL, "needs the stand-in email API");
    const fakeEmail = process.env.RESEND_BASE_URL!;
    const owner = users[0]!;
    const domain = `mail-${homeId.slice(0, 8)}.acme.example.com`;
    await loginViaUI(page, owner.email, owner.password);
    await page.goto("/settings?tab=white-label");
    await expect(
      page.getByRole("heading", { name: "Send emails from your own domain" }),
    ).toBeVisible();
    await page.getByLabel("Sending domain").fill(domain);
    await page.getByRole("button", { name: "Add domain" }).click();
    const records = page.getByRole("list", { name: "DNS records" });
    await expect(records.getByText("resend._domainkey")).toBeVisible();
    await expect(records.getByText("Not found yet").first()).toBeVisible();
    await expect(page.getByText(/Until all required records are found/)).toBeVisible();

    // The agency adds the records; the provider (a stand-in) finds them.
    await fetch(`${fakeEmail}/__domains/${encodeURIComponent(domain)}/verified`, {
      method: "POST",
    });
    await page.getByRole("button", { name: "Check records" }).click();
    await expect(
      page.getByText(`Verified. Emails now go from Acme Forms <forms@${domain}>.`),
    ).toBeVisible();
    await expect(
      page.getByRole("listitem").filter({ hasText: `Emails from forms@${domain}` }),
    ).toContainText("Verified");

    // An invitation now comes from the agency, with no Haikuform in it.
    const invitee = `e2e-wl-invite-${homeId.slice(0, 8)}@example.com`;
    await page.goto("/settings?tab=members");
    await page.getByLabel("Email").fill(invitee);
    await page.getByRole("button", { name: "Invite", exact: true }).click();
    await expect(page.getByText(/^Invitation sent to /)).toBeVisible();
    await expect
      .poll(async () => {
        const sent = (await (await fetch(`${fakeEmail}/sent`)).json()) as {
          from?: string;
          to: string[] | string;
          subject: string;
        }[];
        const mail = sent.findLast((m) => [m.to].flat().includes(invitee));
        return mail
          ? { from: mail.from, haikuform: /haikuform/i.test(mail.subject) }
          : null;
      })
      .toEqual({ from: `Acme Forms <forms@${domain}>`, haikuform: false });
  });
});
