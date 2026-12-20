import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { Json } from "@/lib/supabase/database.types";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  setPlan,
  waitForSaved,
} from "./helpers";

/**
 * Custom code and HTML blocks (P2 spec 7) in a real browser: a block
 * runs sealed off from the form (no cookies, storage or parent page),
 * grows to fit and gets only the answers it lists; the owner's head and
 * after-submit code run on their custom domain and nowhere else, with
 * scripts from unlisted sites blocked; and the builder shows a block's
 * console, or that the plan doesn't have it.
 */
const theme = {
  primaryColor: "#1f1f1f",
  backgroundColor: "#ffffff",
  fontFamily: "inter",
  buttonStyle: "rounded",
} as const;

const BLOCK = `<div id="t" style="height:420px;font:16px sans-serif">waiting</div>
<script>
var out = [];
try { out.push("cookie:" + document.cookie); } catch (e) { out.push("cookie:blocked"); }
try { out.push("parent:" + parent.document.title); } catch (e) { out.push("parent:blocked"); }
try { localStorage.setItem("x", "1"); out.push("storage:open"); } catch (e) { out.push("storage:blocked"); }
document.getElementById("t").setAttribute("data-checks", out.join("|"));
document.getElementById("t").setAttribute("data-first", window.haikuform.answers.name || "none");
function show() { document.getElementById("t").textContent = "Hello " + (window.haikuform.answers.name || "?"); }
window.addEventListener("haikuform:answers", show);
show();
</script>`;

const blockForm = (): FormSchemaV1 =>
  ({
    schemaVersion: 1,
    meta: { title: "Estimate" },
    theme,
    endings: [{ id: "end", title: "Thanks!", isDefault: true }],
    questions: [
      {
        id: "name",
        type: "short_text",
        order: 0,
        label: "Your name?",
        required: true,
        settings: {},
      },
      {
        id: "notes",
        type: "short_text",
        order: 1,
        label: "Anything else?",
        required: false,
        settings: {},
        blocks: [
          {
            id: "blk_calc",
            kind: "html",
            code: BLOCK,
            height: { mode: "auto" },
            showOnPhones: true,
            answersIn: ["name"],
          },
        ],
      },
    ],
    logic: [],
  }) as unknown as FormSchemaV1;

test.describe("custom code and HTML blocks", () => {
  test("an HTML block is sealed off, grows to fit and gets only its answers", async ({
    page,
  }) => {
    const owner = await createConfirmedUser("e2e-html");
    try {
      const { formId, liveLink } = await createPublishedForm(owner, blockForm());
      await setPlan(owner.userId, "business");
      await page.goto(liveLink);
      await page.getByRole("textbox").fill("Ada");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { name: "Anything else?" })).toBeVisible();

      const frame = page.frameLocator('iframe[data-testid="html-block"]');
      await expect(frame.locator("#t")).toHaveText("Hello Ada");
      // Read as the block's code first ran (retest HF-77): already there.
      await expect(frame.locator("#t")).toHaveAttribute("data-first", "Ada");
      await expect(frame.locator("#t")).toHaveAttribute(
        "data-checks",
        "cookie:blocked|parent:blocked|storage:blocked",
      );
      const box = await page.locator('iframe[data-testid="html-block"]').boundingBox();
      expect(box!.height).toBeGreaterThan(419);
      expect(box!.height).toBeLessThan(600);
      await expect(page.locator('iframe[data-testid="html-block"]')).toHaveAttribute(
        "sandbox",
        "allow-scripts allow-popups allow-forms",
      );

      // Opened as a page of its own, a block isn't served.
      const { data: version } = await adminClient()
        .from("form_versions")
        .select("id")
        .eq("form_id", formId)
        .eq("status", "published")
        .single();
      expect((await page.goto(`/b/${version!.id}/blk_calc`))?.status()).toBe(404);

      // Off the plan, the block doesn't show.
      await setPlan(owner.userId, "pro");
      await page.goto(liveLink);
      await page.getByRole("textbox").fill("Ada");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { name: "Anything else?" })).toBeVisible();
      await expect(page.locator('iframe[data-testid="html-block"]')).toHaveCount(0);
    } finally {
      await deleteUser(owner.userId);
    }
  });

  test("head and after-submit code run on the custom domain only", async ({ page }) => {
    const owner = await createConfirmedUser("e2e-code");
    const unique = crypto.randomUUID().slice(0, 8);
    const host = `code-${unique}.localhost`;
    try {
      const { formId, liveLink } = await createPublishedForm(owner, {
        schemaVersion: 1,
        meta: { title: "Join" },
        theme,
        endings: [{ id: "end", title: "You're in", isDefault: true }],
        questions: [
          {
            id: "q1",
            type: "short_text",
            order: 0,
            label: "Your email?",
            required: true,
            settings: {},
          },
        ],
        logic: [],
      } as unknown as FormSchemaV1);
      await setPlan(owner.userId, "business");
      const admin = adminClient();
      const { data: form } = await admin
        .from("forms")
        .update({
          custom_code: {
            head: '<script>document.documentElement.dataset.hkHead = "ran";</script><script src="https://unlisted.example/track.js"></script>',
            bodyEnd: "",
            afterSubmit:
              "<script>document.body.dataset.hkDone = window.haikuform.response.id;</script>",
            allowedHosts: ["googletagmanager.com"],
            useWorkspaceCode: true,
          } as Json,
        })
        .eq("id", formId)
        .select("workspace_id")
        .single();
      await admin.from("custom_domains").insert({
        workspace_id: form!.workspace_id,
        hostname: host,
        status: "verified",
        verification_token: crypto.randomUUID().replace(/-/g, ""),
      });
      const port =
        new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000").port ||
        "3000";
      const slug = liveLink.split("/").pop()!;

      const refused: string[] = [];
      page.on("console", (m) => {
        if (/unlisted\.example/.test(m.text())) refused.push(m.text());
      });
      const res = await page.goto(`http://${host}:${port}/${slug}`);
      const csp = res!.headers()["content-security-policy"] ?? "";
      expect(csp).toContain("https://*.googletagmanager.com");
      expect(csp).not.toContain("'strict-dynamic'");
      await expect(page.locator("html")).toHaveAttribute("data-hk-head", "ran");
      await expect.poll(() => refused.length).toBeGreaterThan(0);

      await page.getByRole("textbox").fill("ada@example.com");
      await page.getByRole("button", { name: "Submit" }).click();
      await expect(page.getByRole("heading", { name: "You're in" })).toBeVisible();
      const { data: response } = await admin
        .from("responses")
        .select("id")
        .eq("form_id", formId)
        .eq("status", "completed")
        .single();
      await expect(page.locator("body")).toHaveAttribute("data-hk-done", response!.id);

      // Haikuform's own address runs none of it.
      const shared = await page.goto(liveLink);
      expect(shared!.headers()["content-security-policy"]).toContain("'strict-dynamic'");
      await expect(page.getByRole("heading", { name: "Your email?" })).toBeVisible();
      await expect(page.locator("html")).not.toHaveAttribute("data-hk-head", "ran");
    } finally {
      await deleteUser(owner.userId);
    }
  });

  test("the builder runs a block on the canvas and shows its console", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const owner = await createConfirmedUser("e2e-html-builder");
    try {
      const { formId } = await createPublishedForm(owner, {
        ...blockForm(),
        questions: [blockForm().questions[0]],
      } as FormSchemaV1);
      await setPlan(owner.userId, "pro");
      await loginViaUI(page, owner.email, owner.password);
      await page.goto(`/forms/${formId}`);
      await page
        .getByRole("list", { name: "Questions" })
        .getByRole("button", { name: /^1\b/ })
        .first()
        .click();

      // On Pro it's offered with its plan, and says so.
      await page.getByRole("button", { name: "Add under the title" }).click();
      const item = page.getByRole("menuitem", { name: /HTML block/ });
      await expect(item).toContainText("Business and up");
      await item.click();
      await expect(page.getByText("HTML blocks are on Business and up.")).toBeVisible();
      // The new block is in the saved draft before the page reloads.
      await expect
        .poll(async () => {
          const { data } = await adminClient()
            .from("form_versions")
            .select("schema")
            .eq("form_id", formId)
            .eq("status", "draft")
            .single();
          return JSON.stringify(data?.schema ?? {}).includes('"kind":"html"');
        })
        .toBe(true);

      await setPlan(owner.userId, "business");
      await page.reload();
      await page
        .getByRole("list", { name: "Questions" })
        .getByRole("button", { name: /^1\b/ })
        .first()
        .click();
      await page.getByRole("button", { name: "HTML block", exact: true }).click();
      await page
        .getByRole("textbox", { name: "HTML, CSS and JavaScript" })
        .fill(
          '<p id="hi">Rates from 8.5%</p><script>console.error("rate table missing")</script>',
        );
      await waitForSaved(page);
      const frame = page.frameLocator('iframe[data-testid="html-block"]').first();
      await expect(frame.locator("#hi")).toHaveText("Rates from 8.5%");
      await expect(
        page.getByRole("log", { name: "Console for this block" }),
      ).toContainText("rate table missing");
    } finally {
      await deleteUser(owner.userId);
    }
  });

  test("Settings → Custom code saves the code, lists its domains and its changes", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const owner = await createConfirmedUser("e2e-code-settings");
    try {
      const { formId } = await createPublishedForm(owner, {
        ...blockForm(),
        questions: [blockForm().questions[0]],
      } as FormSchemaV1);
      await setPlan(owner.userId, "business");
      await loginViaUI(page, owner.email, owner.password);
      await page.goto(`/forms/${formId}/settings?section=code`);
      const panel = page.getByTestId("custom-code");
      await expect(
        panel.getByRole("link", { name: "Add a custom domain" }),
      ).toBeVisible();
      await expect(
        panel
          .getByRole("list", { name: "Allowed domains" })
          .getByText("googletagmanager.com"),
      ).toBeVisible();

      await panel
        .getByLabel("In the page head")
        .fill(
          '<script async src="https://www.googletagmanager.com/gtag/js?id=G-TEST"></script>',
        );
      await panel.getByLabel("Add a domain").fill("https://cdn.example-tools.com/x.js");
      await panel.getByRole("button", { name: "Add" }).click();
      await expect(
        panel
          .getByRole("list", { name: "Allowed domains" })
          .getByText("cdn.example-tools.com"),
      ).toBeVisible();
      await panel.getByLabel("Add a domain").fill("not a domain");
      await panel.getByRole("button", { name: "Add" }).click();
      await expect(panel.getByRole("alert")).toHaveText(
        "Type a domain like cdn.example.com.",
      );

      await panel.getByRole("button", { name: "Save code" }).click();
      await expect(
        page.getByText("Saved. It runs from the next page load."),
      ).toBeVisible();
      const { data } = await adminClient()
        .from("forms")
        .select("custom_code")
        .eq("id", formId)
        .single();
      const saved = data!.custom_code as { head: string; allowedHosts: string[] };
      expect(saved.head).toContain("G-TEST");
      expect(saved.allowedHosts).toContain("cdn.example-tools.com");

      await page.reload();
      await expect(panel.getByText(/added the head code/)).toBeVisible();
    } finally {
      await deleteUser(owner.userId);
    }
  });
});
