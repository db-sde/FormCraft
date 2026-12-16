import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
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
 * The WordPress plugin (P1 spec 6) on a real WordPress: start one with
 * `wordpress/test/up.sh <password-file>` and run with
 * WP_ADMIN_PASSWORD_FILE=<password-file>. Skipped when it isn't running.
 */
test.describe.configure({ mode: "serial" });

const WP = process.env.WP_BASE_URL ?? "http://localhost:8088";
const APP = "http://localhost:3007";
const PASSWORD_FILE = process.env.WP_ADMIN_PASSWORD_FILE ?? "";

/** WP-CLI against the test site. */
function wp(...args: string[]): string {
  return execFileSync(
    "docker",
    [
      "run",
      "--rm",
      "-i",
      "--network",
      "hkwp",
      "--volumes-from",
      "hkwp",
      "--user",
      "33:33",
      "-e",
      "HOME=/tmp",
      "-e",
      "WORDPRESS_DB_HOST=hkwp-db",
      "-e",
      "WORDPRESS_DB_USER=wp",
      "-e",
      "WORDPRESS_DB_PASSWORD=wp",
      "-e",
      "WORDPRESS_DB_NAME=wp",
      "wordpress:cli",
      "wp",
      ...args,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  ).trim();
}

/** Requests the WordPress server made (the test site logs them). */
function serverRequests(): string[] {
  return execFileSync(
    "docker",
    [
      "exec",
      "hkwp",
      "sh",
      "-c",
      "cat /var/www/html/wp-content/hk-http.log 2>/dev/null || true",
    ],
    { encoding: "utf8" },
  )
    .split("\n")
    .filter(Boolean);
}
function clearServerRequests() {
  execFileSync("docker", [
    "exec",
    "hkwp",
    "sh",
    "-c",
    ": > /var/www/html/wp-content/hk-http.log",
  ]);
}

const posts: string[] = [];
/** A published page with this content; returns its address. */
function page(content: string, title = "Get a quote"): string {
  const id = wp(
    "post",
    "create",
    "--post_type=page",
    "--post_status=publish",
    `--post_title=${title}`,
    `--post_content=${content}`,
    "--porcelain",
  );
  posts.push(id);
  return `${WP}/?page_id=${id}`;
}

function quoteForm(title: string): FormSchemaV1 {
  return {
    schemaVersion: 1,
    meta: { title },
    theme: {
      primaryColor: "#c93a23",
      backgroundColor: "#ffffff",
      fontFamily: "inter",
      buttonStyle: "rounded",
    },
    endings: [{ id: "end", title: "Thanks!", isDefault: true }],
    hiddenFields: [{ name: "page_url" }, { name: "utm_source" }, { name: "email" }],
    questions: [
      {
        id: "q_room",
        type: "short_text",
        order: 0,
        label: "Which room are we quoting for?",
        required: false,
        settings: {},
      },
    ],
    logic: [],
  } as unknown as FormSchemaV1;
}

async function wpLogin(context: BrowserContext): Promise<Page> {
  const p = await context.newPage();
  // After the page loads, its own script moves the focus to the user
  // box; typing before then can land in the wrong one.
  await p.goto(`${WP}/wp-login.php`, { waitUntil: "load" });
  await p.waitForTimeout(300);
  const password = readFileSync(PASSWORD_FILE, "utf8").trim();
  await p.locator("#user_login").fill("admin");
  await p.locator("#user_pass").fill(password);
  await expect(p.locator("#user_login")).toHaveValue("admin");
  await p.locator("#wp-submit").click();
  await p.waitForURL(/wp-admin/);
  return p;
}

/** GET on the app with another Host, as a custom domain's visitor. */
function getAs(
  host: string,
  path: string,
): Promise<{ status: number; body: Buffer; type: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { host: "localhost", port: 3007, path, headers: { host } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks),
            type: String(res.headers["content-type"] ?? ""),
          }),
        );
      },
    );
    req.on("error", reject);
    req.end();
  });
}

test.describe("the WordPress plugin", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;
  let slug = "";
  let formId = "";
  let apiKey = "";
  let customHost = "";

  test.beforeAll(async () => {
    let up = false;
    try {
      up = (await fetch(`${WP}/wp-login.php`)).ok && PASSWORD_FILE !== "";
    } catch {
      up = false;
    }
    test.skip(!up, "Start the test WordPress: wordpress/test/up.sh");
    user = await createConfirmedUser("e2e-wordpress");
    const quote = await createPublishedForm(user, quoteForm("Workshop quote"));
    await createPublishedForm(user, quoteForm("Site visit booking"));
    formId = quote.formId;
    slug = quote.liveLink.replace("/f/", "");
    for (const option of [
      "haikuform_api_key",
      "haikuform_workspace",
      "haikuform_form_hosts",
      "haikuform_defaults",
    ]) {
      try {
        wp("option", "delete", option);
      } catch {
        // wasn't set
      }
    }
    wp("transient", "delete", "haikuform_forms");
    wp(
      "user",
      "meta",
      "update",
      "admin",
      "wp_persisted_preferences",
      '{"core/edit-post":{"welcomeGuide":false},"core":{"welcomeGuide":false}}',
      "--format=json",
    );
  });

  test.afterAll(async () => {
    for (const id of posts) {
      try {
        wp("post", "delete", id, "--force");
      } catch {
        // already gone
      }
    }
    if (customHost)
      await adminClient().from("custom_domains").delete().eq("hostname", customHost);
    if (user) await deleteUser(user.userId);
  });

  test("with no key, a shortcode shows the form and WordPress never calls Haikuform", async ({
    browser,
  }) => {
    clearServerRequests();
    const url = page(`[haikuform form="${APP}/f/${slug}"]`);
    const visitor = await browser.newContext();
    const p = await visitor.newPage();
    await p.goto(url);
    const frame = p.locator("iframe[data-haikuform-inline]");
    await expect(frame).toHaveAttribute("src", new RegExp(`^${APP}/f/${slug}\\?embed=1`));
    await expect(
      p
        .frameLocator("iframe[data-haikuform-inline]")
        .getByText("Which room are we quoting for?"),
    ).toBeVisible();
    // The script comes from the form's host, once, in the footer.
    const scripts = await p.locator(`script[src="${APP}/api/embed/sdk.js"]`).count();
    expect(scripts).toBe(1);
    await expect(p.locator("noscript")).toHaveCount(1);
    await visitor.close();
    expect(serverRequests().filter((u) => /3007|host\.docker\.internal/.test(u))).toEqual(
      [],
    );
  });

  test("all six embed types work as Haikuform's own embed code does", async ({
    browser,
  }) => {
    const visitor = await browser.newContext();
    const p = await visitor.newPage();
    const types = [
      ["inline", "inline"],
      ["popup", "popup"],
      ["slider", "slide-in"],
      ["side_tab", "side-tab"],
      ["full_page", "full-page"],
      ["button", "button"],
    ] as const;
    for (const [type, mode] of types) {
      await p.goto(
        page(
          `[haikuform form="${APP}/f/${slug}" type="${type}" button_text="Get a quote"]`,
        ),
      );
      const holder = p.locator(`div[data-haikuform="${slug}"]`);
      await expect(holder).toHaveAttribute("data-mode", mode);
      await expect(holder).toHaveAttribute("data-source", "wordpress");
      if (type === "inline") {
        await expect(p.locator("iframe[data-haikuform-inline]")).toBeVisible();
        continue;
      }
      await p.getByRole("button", { name: "Get a quote" }).click();
      const dialog = p.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog.locator("iframe")).toHaveAttribute(
        "src",
        new RegExp(`^${APP}/f/${slug}\\?embed=1`),
      );
      await dialog.getByRole("button", { name: "Close" }).click();
      await expect(dialog).toBeHidden();
    }
    // A popup can open by itself after a delay.
    await p.goto(
      page(`[haikuform form="${APP}/f/${slug}" type="popup" trigger="delay" delay="1"]`),
    );
    await expect(p.getByRole("dialog")).toBeVisible({ timeout: 5000 });
    await visitor.close();
  });

  test("the block draws the same embed; page details go to hidden fields", async ({
    browser,
  }) => {
    const block = `<!-- wp:haikuform/form ${JSON.stringify({
      form: `${APP}/f/${slug}`,
      type: "button",
      buttonText: "Book a site visit",
      buttonColor: "#2f6f4e",
    })} /-->`;
    const visitor = await browser.newContext();
    const p = await visitor.newPage();
    await p.goto(page(block));
    const button = p.getByRole("button", { name: "Book a site visit" });
    await expect(button).toBeVisible();
    expect(await button.evaluate((b) => getComputedStyle(b).backgroundColor)).toBe(
      "rgb(47, 111, 78)",
    );

    // Off by default; on, the page's address and UTM values go along. The
    // visitor's details only for a logged-in visitor, when asked.
    const detailsUrl = page(
      `[haikuform form="${APP}/f/${slug}" page_details="yes" user_details="yes"]`,
    );
    await p.goto(`${detailsUrl}&utm_source=newsletter`);
    let src = new URL(
      (await p.locator("iframe[data-haikuform-inline]").getAttribute("src")) ?? "",
    );
    expect(src.searchParams.get("utm_source")).toBe("newsletter");
    expect(src.searchParams.get("page_url")).toBe(p.url());
    expect(src.searchParams.has("email")).toBe(false);
    await visitor.close();

    const admin = await browser.newContext();
    const a = await wpLogin(admin);
    await a.goto(detailsUrl);
    src = new URL(
      (await a.locator("iframe[data-haikuform-inline]").getAttribute("src")) ?? "",
    );
    expect(src.searchParams.get("email")).toBe("admin@example.test");
    await admin.close();
  });

  test("Share → WordPress makes a read-forms key; connected, the block lists and finds forms", async ({
    page: app,
    browser,
  }) => {
    test.setTimeout(120_000);
    await loginViaUI(app, user.email, user.password);
    await app.goto(`/forms/${formId}/share`);
    const section = app.getByTestId("share-wordpress");
    await expect(section.getByTestId("wordpress-shortcode")).toHaveText(
      `[haikuform form="${APP}/f/${slug}" type="inline"]`,
    );
    await section
      .getByLabel("Your WordPress site (optional)")
      .fill("https://www.kiranrealty.com/");
    await section.getByRole("button", { name: "Make a key for WordPress" }).click();
    apiKey = (await section.getByTestId("wordpress-key").textContent()) ?? "";
    expect(apiKey).toMatch(/^fc_live_/);
    const { data: key } = await adminClient()
      .from("api_keys")
      .select("name, scopes")
      .eq("prefix", apiKey.slice(0, 14))
      .single();
    expect(key).toEqual({ name: "WordPress – kiranrealty.com", scopes: ["forms:read"] });

    const context = await browser.newContext();
    const a = await wpLogin(context);
    await a.goto(`${WP}/wp-admin/options-general.php?page=haikuform`);
    await expect(a.getByText("Connect to pick forms from a list.")).toBeVisible();
    await a.getByLabel("API key").fill(apiKey);
    await a.getByRole("button", { name: "Save key" }).click();
    await expect(a.getByText("Key saved.")).toBeVisible();
    await expect(a.getByText(/Connected to E2E workspace/)).toBeVisible();
    await a.getByRole("button", { name: "Test" }).click();
    await expect(a.getByText("Works. Workspace: E2E workspace · 2 forms")).toBeVisible();
    // Masked, and nowhere in the page.
    await expect(a.getByLabel("API key")).toHaveValue(/^fc_live_•{16}.{4}$/);
    expect(await a.content()).not.toContain(apiKey);

    // The block: the forms by name, and search.
    await a.goto(`${WP}/wp-admin/post-new.php`);
    await a.waitForFunction(() =>
      Boolean((window as unknown as { wp?: { blocks?: unknown } }).wp?.blocks),
    );
    await a.evaluate(() => {
      const w = window as unknown as {
        wp: {
          data: { dispatch: (s: string) => { insertBlocks: (b: unknown) => void } };
          blocks: { createBlock: (n: string) => unknown };
        };
      };
      w.wp.data
        .dispatch("core/block-editor")
        .insertBlocks(w.wp.blocks.createBlock("haikuform/form"));
    });
    const canvas = a.frameLocator('iframe[name="editor-canvas"]');
    const list = canvas.getByRole("list", { name: "Your forms" });
    await expect(list.getByRole("button", { name: /Workshop quote/ })).toBeVisible();
    await expect(list.getByRole("button", { name: /Site visit booking/ })).toBeVisible();
    await canvas.getByRole("searchbox", { name: "Search your forms" }).fill("Workshop");
    await expect(list.getByRole("button")).toHaveCount(1);
    const viewsBefore = await viewCount(formId);
    await list.getByRole("button", { name: /Workshop quote/ }).click();
    // A look-only preview of the live form, which counts no view.
    const preview = canvas.locator("iframe.haikuform-preview-frame");
    await expect(preview).toHaveAttribute("src", `${APP}/f/${slug}?embed=1&preview=1`);
    await expect(
      canvas
        .frameLocator("iframe.haikuform-preview-frame")
        .getByText("Which room are we quoting for?"),
    ).toBeVisible();
    await a.waitForTimeout(1500);
    expect(await viewCount(formId)).toBe(viewsBefore);
    await expect(a.getByRole("link", { name: /Open in Haikuform/ })).toHaveAttribute(
      "href",
      `${APP}/forms/${formId}`,
    );

    // The key isn't in the block, nor in the REST API's settings.
    const leaks = await a.evaluate(async (k) => {
      const w = window as unknown as {
        wp: {
          data: { select: (s: string) => { getBlocks: () => unknown[] } };
          apiFetch: (o: { path: string }) => Promise<unknown>;
        };
      };
      const blocks = JSON.stringify(w.wp.data.select("core/block-editor").getBlocks());
      const settings = JSON.stringify(await w.wp.apiFetch({ path: "/wp/v2/settings" }));
      return {
        block: blocks.includes(k),
        settings: settings.includes(k),
        haikuform: settings.includes("haikuform"),
      };
    }, apiKey);
    expect(leaks).toEqual({ block: false, settings: false, haikuform: false });

    // Convert to shortcode, from the block's ⋯ menu.
    await a
      .getByRole("toolbar", { name: "Block tools" })
      .getByRole("button", { name: "Options" })
      .click();
    await a.getByRole("menuitem", { name: "Convert to shortcode" }).click();
    const converted = await a.evaluate(() => {
      const w = window as unknown as {
        wp: {
          data: {
            select: (s: string) => {
              getBlocks: () => { name: string; attributes: { text?: string } }[];
            };
          };
        };
      };
      const [b] = w.wp.data.select("core/block-editor").getBlocks();
      return { name: b.name, text: b.attributes.text };
    });
    expect(converted.name).toBe("core/shortcode");
    expect(converted.text).toContain(`[haikuform form="${APP}/f/${slug}" type="inline"`);
    await context.close();
  });

  test("a Haikuform link on its own line becomes the form", async ({ browser }) => {
    clearServerRequests();
    const url = page(
      `Tell us about your kitchen.\n\n${APP}/f/${slug}\n\nWe reply within a day.`,
    );
    const visitor = await browser.newContext();
    const p = await visitor.newPage();
    await p.goto(url);
    await expect(p.locator(`div[data-haikuform="${slug}"]`)).toHaveAttribute(
      "data-source",
      "wordpress",
    );
    await expect(p.locator("iframe[data-haikuform-inline]")).toBeVisible();
    await visitor.close();
    expect(
      serverRequests().some(
        (u) => u.includes("/api/oembed?") && u.includes("source=wordpress"),
      ),
    ).toBe(true);

    // In the block editor, the embed block shows it too.
    const context = await browser.newContext();
    const a = await wpLogin(context);
    await a.goto(`${WP}/wp-admin/post-new.php`);
    await a.waitForFunction(() =>
      Boolean((window as unknown as { wp?: { blocks?: unknown } }).wp?.blocks),
    );
    await a.evaluate((link) => {
      const w = window as unknown as {
        wp: {
          data: { dispatch: (s: string) => { insertBlocks: (b: unknown) => void } };
          blocks: { createBlock: (n: string, a: unknown) => unknown };
        };
      };
      w.wp.data
        .dispatch("core/block-editor")
        .insertBlocks(w.wp.blocks.createBlock("core/embed", { url: link }));
    }, `${APP}/f/${slug}`);
    await expect(
      a
        .frameLocator('iframe[name="editor-canvas"]')
        .locator(".wp-block-embed iframe, .components-sandbox"),
    ).toHaveCount(1, { timeout: 15_000 });
    await context.close();

    // The endpoint: a missing form is a 404, other links aren't embeds.
    const res = await fetch(
      `${APP}/api/oembed?url=${encodeURIComponent(`${APP}/f/${slug}`)}&maxwidth=640`,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      type: "rich",
      version: "1.0",
      width: 640,
      title: "Workshop quote",
    });
    expect(
      (
        await fetch(
          `${APP}/api/oembed?url=${encodeURIComponent(`${APP}/f/no-such-form-x1`)}`,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await fetch(
          `${APP}/api/oembed?url=${encodeURIComponent("https://evil.example/f/x")}`,
        )
      ).status,
    ).toBe(404);
  });

  test("a form on a custom domain loads from that domain alone", async ({ browser }) => {
    customHost = `forms-${crypto.randomUUID().slice(0, 6)}.acme.agency`;
    const { data: ws } = await adminClient()
      .from("workspaces")
      .select("id")
      .eq("owner_id", user.userId)
      .single();
    await adminClient()
      .from("custom_domains")
      .insert({
        workspace_id: ws!.id,
        hostname: customHost,
        status: "verified",
        verification_token: "0".repeat(32),
        verified_at: new Date().toISOString(),
      });
    // The embed script is served on the custom domain, and cached.
    const sdk = await getAs(customHost, "/api/embed/sdk.js");
    expect(sdk.status).toBe(200);
    expect(sdk.type).toContain("javascript");

    // Not yet a trusted domain: nothing for visitors.
    const pageUrl = page(`[haikuform form="https://${customHost}/${slug}"]`);
    const visitor = await browser.newContext();
    const v = await visitor.newPage();
    await v.goto(pageUrl);
    await expect(v.locator("div[data-haikuform]")).toHaveCount(0);
    await expect(v.locator(".haikuform-notice")).toHaveCount(0);

    // Connected: the forms list brings the domain with it.
    wp("transient", "delete", "haikuform_forms");
    wp("eval", "Haikuform_Api::forms();");
    expect(wp("option", "get", "haikuform_form_hosts", "--format=json")).toContain(
      customHost,
    );
    const seen: string[] = [];
    v.on("request", (r) => seen.push(r.url()));
    await v.route(`https://${customHost}/**`, async (route) => {
      const u = new URL(route.request().url());
      const res = await getAs(customHost, u.pathname + u.search);
      await route.fulfill({ status: res.status, body: res.body, contentType: res.type });
    });
    await v.goto(pageUrl);
    await expect(
      v.locator(`script[src="https://${customHost}/api/embed/sdk.js"]`),
    ).toHaveCount(1);
    await expect(v.locator("iframe[data-haikuform-inline]")).toHaveAttribute(
      "src",
      new RegExp(`^https://${customHost.replace(/\./g, "\\.")}/f/${slug}\\?embed=1`),
    );
    await expect(
      v
        .frameLocator("iframe[data-haikuform-inline]")
        .getByText("Which room are we quoting for?"),
    ).toBeVisible();
    expect(seen.filter((u) => u.includes("localhost:3007"))).toEqual([]);
    await visitor.close();
  });

  test("on a 390px phone the form fits the page and the popup's close button is 44px", async ({
    browser,
  }) => {
    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const p = await phone.newPage();
    await p.goto(page(`[haikuform form="${APP}/f/${slug}"]`));
    const frame = p.locator("iframe[data-haikuform-inline]");
    await expect(frame).toBeVisible();
    const box = (await frame.boundingBox())!;
    const content = (await p.locator(".haikuform-embed").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(Math.round(box.width)).toBe(Math.round(content.width));
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);

    await p.goto(
      page(`[haikuform form="${APP}/f/${slug}" type="popup" button_text="Get a quote"]`),
    );
    await p.getByRole("button", { name: "Get a quote" }).click();
    const close = (await p
      .getByRole("dialog")
      .getByRole("button", { name: "Close" })
      .boundingBox())!;
    expect(close.width).toBeGreaterThanOrEqual(44);
    expect(close.height).toBeGreaterThanOrEqual(44);
    await phone.close();
  });

  test("the Elementor widget draws the same embed, and a still preview in the editor", async ({
    browser,
  }) => {
    test.skip(
      !wp("plugin", "list", "--status=active", "--field=name")
        .split("\n")
        .includes("elementor"),
      "Elementor isn't active on the test WordPress",
    );
    test.setTimeout(120_000);
    const widget = (settings: Record<string, string>) =>
      JSON.stringify([
        {
          id: "a1b2c3d",
          elType: "container",
          isInner: false,
          settings: {},
          elements: [
            {
              id: "e4f5a6b",
              elType: "widget",
              widgetType: "haikuform",
              settings,
              elements: [],
            },
          ],
        },
      ]);
    const id = wp(
      "post",
      "create",
      "--post_type=page",
      "--post_status=publish",
      "--post_title=Elementor visit",
      "--porcelain",
    );
    posts.push(id);
    wp("post", "meta", "update", id, "_elementor_edit_mode", "builder");
    wp("post", "meta", "update", id, "_elementor_version", "4.4.3");
    wp(
      "post",
      "meta",
      "update",
      id,
      "_elementor_data",
      widget({
        form: `${APP}/f/${slug}`,
        type: "popup",
        button_text: "Book a visit",
        button_color: "#2f6f4e",
      }),
    );

    // A visitor gets the embed, as from the block.
    const visitor = await browser.newContext();
    const v = await visitor.newPage();
    await v.goto(`${WP}/?page_id=${id}`);
    const holder = v.locator(`.elementor-widget-haikuform div[data-haikuform="${slug}"]`);
    await expect(holder).toHaveAttribute("data-mode", "popup");
    await expect(holder).toHaveAttribute("data-source", "wordpress");
    const button = v.getByRole("button", { name: "Book a visit" });
    expect(await button.evaluate((b) => getComputedStyle(b).backgroundColor)).toBe(
      "rgb(47, 111, 78)",
    );
    await button.click();
    await expect(v.getByRole("dialog").locator("iframe")).toHaveAttribute(
      "src",
      new RegExp(`^${APP}/f/${slug}\\?embed=1`),
    );
    await visitor.close();

    // In Elementor's editor: listed under its name, and an inline form
    // shows as a look-only preview.
    wp(
      "post",
      "meta",
      "update",
      id,
      "_elementor_data",
      widget({ form: `${APP}/f/${slug}`, type: "inline" }),
    );
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const a = await wpLogin(context);
    const errors: string[] = [];
    a.on("pageerror", (e) => errors.push(e.message));
    await a.goto(`${WP}/wp-admin/post.php?post=${id}&action=elementor`);
    const preview = a.frameLocator("#elementor-preview-iframe");
    await expect(preview.locator(".elementor-widget-haikuform iframe")).toHaveAttribute(
      "src",
      `${APP}/f/${slug}?embed=1&preview=1`,
      { timeout: 60_000 },
    );
    await expect(
      preview.locator(".elementor-widget-haikuform div[data-haikuform]"),
    ).toHaveCount(0);
    await a.locator("#elementor-panel-elements-search-input").fill("Haikuform");
    await expect(
      a.locator(".elementor-element").filter({ hasText: "Haikuform form" }),
    ).toBeVisible();
    const controls = await a.evaluate(() =>
      Object.keys(
        (
          window as unknown as {
            elementor: {
              widgetsCache: Record<string, { controls: Record<string, unknown> }>;
            };
          }
        ).elementor.widgetsCache.haikuform.controls,
      ),
    );
    expect(controls).toEqual(
      expect.arrayContaining(["form", "type", "trigger", "page_details", "button_color"]),
    );
    expect(errors.filter((e) => /haikuform/i.test(e))).toEqual([]);
    await context.close();
  });

  test("exit intent: the shortcode's options, and leaving opens the popup (1.1)", async ({
    browser,
  }) => {
    await setPlan(user.userId, "starter");
    const url = page(
      `[haikuform form="${APP}/f/${slug}" type="popup" trigger="exit" exit_mobile="time" exit_time="45" cap="1d" min_time="0" pages="/*,bad path" consent="no"]`,
    );
    const visitor = await browser.newContext();
    const p = await visitor.newPage();
    const loaded = p.waitForResponse((r) => r.url().includes("/api/embed/config/"));
    await p.goto(url);
    await loaded;
    const holder = p.locator(`div[data-haikuform="${slug}"]`);
    await expect(holder).toHaveAttribute("data-trigger", "exit");
    await expect(holder).toHaveAttribute("data-exit-mobile", "time");
    await expect(holder).toHaveAttribute("data-exit-time", "45");
    await expect(holder).toHaveAttribute("data-cap", "1d");
    await expect(holder).toHaveAttribute("data-min-time", "0");
    await expect(holder).toHaveAttribute("data-pages", "/*");
    await expect(holder).toHaveAttribute("data-consent", "0");
    await expect(p.getByRole("button", { name: "Open form" })).toBeVisible();
    await leaveThroughTop(p);
    await expect(p.getByRole("dialog")).toBeVisible();
    await visitor.close();
  });

  test("exit intent site-wide: Settings → Haikuform shows it on one category's posts only", async ({
    browser,
  }) => {
    await setPlan(user.userId, "starter");
    await adminClient()
      .from("forms")
      .update({ embed_config: { exit: { min_time_s: 0 } } })
      .eq("id", formId);
    const category = `Kitchens ${Date.now()}`;
    const kitchens = wp("term", "create", "category", category, "--porcelain");
    try {
      const post = (title: string, category: string) => {
        const id = wp(
          "post",
          "create",
          "--post_status=publish",
          `--post_title=${title}`,
          `--post_category=${category}`,
          "--porcelain",
        );
        posts.push(id);
        return `${WP}/?p=${id}`;
      };
      const inKitchens = post("Five kitchen layouts", kitchens);
      const elsewhere = post("Garden rooms", "1");

      const admin = await browser.newContext();
      const settings = await wpLogin(admin);
      await settings.goto(`${WP}/wp-admin/options-general.php?page=haikuform`);
      await expect(
        settings.getByRole("heading", { name: "Show a form when visitors leave" }),
      ).toBeVisible();
      await settings.getByLabel("Show a form when visitors leave").check();
      // Connected (as it is by now): a list of the account's forms.
      await settings
        .getByLabel("Form", { exact: true })
        .selectOption({ label: "Workshop quote" });
      await settings.getByLabel("Only these:").check();
      await settings
        .locator('input[name="haikuform_exit[categories][]"]')
        .and(settings.getByLabel(category))
        .check();
      await settings.getByRole("button", { name: "Save changes" }).click();
      await expect(settings.getByText("Settings saved.")).toBeVisible();
      await admin.close();
      expect(
        JSON.parse(wp("option", "get", "haikuform_exit", "--format=json")),
      ).toMatchObject({
        enabled: true,
        form: expect.stringMatching(new RegExp(`/${slug}$`)),
        where: "some",
        categories: [Number(kitchens)],
      });
      // The list offers the form at the workspace's custom domain (set
      // up earlier in this file), which doesn't resolve here.
      wp(
        "eval",
        `$o = get_option('haikuform_exit'); $o['form'] = '${APP}/f/${slug}'; update_option('haikuform_exit', $o);`,
      );

      const visitor = await browser.newContext();
      const p = await visitor.newPage();
      await p.goto(elsewhere);
      await expect(p.locator("div[data-haikuform]")).toHaveCount(0);
      const loaded = p.waitForResponse((r) => r.url().includes("/api/embed/config/"));
      await p.goto(inKitchens);
      await loaded;
      const holder = p.locator(`div[data-haikuform="${slug}"]`);
      await expect(holder).toHaveAttribute("data-trigger", "exit");
      await expect(holder).toHaveAttribute("data-launcher", "off");
      await expect(p.getByRole("button", { name: "Open form" })).toHaveCount(0);
      await leaveThroughTop(p);
      await expect(p.getByRole("dialog")).toBeVisible();
      await visitor.close();
    } finally {
      wp("option", "delete", "haikuform_exit");
      wp("term", "delete", "category", kitchens);
    }
  });

  test("uninstalling removes every haikuform_ option and transient", async () => {
    wp("option", "update", "haikuform_defaults", '{"type":"popup"}', "--format=json");
    wp("option", "update", "haikuform_exit", '{"enabled":false}', "--format=json");
    wp("transient", "set", "haikuform_forms", "x", "300");
    wp(
      "eval",
      "define('WP_UNINSTALL_PLUGIN', true); include WP_PLUGIN_DIR . '/haikuform/uninstall.php';",
    );
    const left = wp("option", "list", "--search=*haikuform*", "--field=option_name");
    expect(left).toBe("");
  });
});

/** The pointer leaving the window through its top edge (the test's
 * mouse can't leave the page, so the page is told). */
async function leaveThroughTop(p: Page) {
  await p.evaluate(() =>
    document.dispatchEvent(
      new MouseEvent("mouseout", { bubbles: true, clientY: 0, relatedTarget: null }),
    ),
  );
}

async function viewCount(formId: string): Promise<number> {
  const { count } = await adminClient()
    .from("analytics_events")
    .select("id", { count: "exact", head: true })
    .eq("form_id", formId)
    .eq("event_type", "form_viewed");
  return count ?? 0;
}
