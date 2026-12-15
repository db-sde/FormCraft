import { createServer, type Server } from "node:http";
import { test, expect, type Page } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  listenWhenFree,
  loginViaUI,
  setPlan,
} from "./helpers";

/**
 * The integration hub (P2 spec 1) through the running app: the catalogue
 * with search, categories and plan badges; "Ask for an integration";
 * connecting Close with a pasted key (a wrong one is refused in plain
 * words); a submission in the delivery log; a failure retried from the
 * log; the phone view; disconnecting names the forms it stops. Close is a
 * stand-in (CONNECTOR_API_BASE, playwright.config.ts), never the real API.
 */
const PORT = 4610;
// One stand-in on one port: this file's tests run one after another.
test.describe.configure({ mode: "serial" });
const GOOD_KEY = "api_e2e_good";
const leads: { name: string; email: string }[] = [];
let failNext = false;
let server: Server;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const path = new URL(req.url ?? "/", "http://x").pathname;
      res.setHeader("content-type", "application/json");
      const send = (status: number, body: unknown) => {
        res.statusCode = status;
        res.end(JSON.stringify(body));
      };
      if (!path.startsWith("/api.close.com/api/v1/"))
        return send(404, { error: "no route" });
      const auth = req.headers.authorization ?? "";
      if (auth !== `Basic ${Buffer.from(`${GOOD_KEY}:`).toString("base64")}`)
        return send(401, { error: "Unauthorized" });
      const route = path.slice("/api.close.com/api/v1".length);
      if (req.method === "GET" && route === "/me/")
        return send(200, { email: "sales@kiranrealty.in", first_name: "Kiran" });
      if (req.method === "GET" && route === "/custom_field/lead/")
        return send(200, { data: [] });
      if (req.method === "GET" && route === "/lead/") return send(200, { data: [] });
      if (req.method === "POST" && route === "/lead/") {
        if (failNext) {
          failNext = false;
          return send(400, { error: "Bad lead" });
        }
        const body = JSON.parse(raw) as {
          name: string;
          contacts: { emails: { email: string }[] }[];
        };
        leads.push({ name: body.name, email: body.contacts[0].emails[0].email });
        return send(200, { id: `lead_${leads.length}` });
      }
      send(404, { error: "no route" });
    });
  });
  // Shared with sheet-sources.spec.ts: waits while that file holds it.
  test.setTimeout(240_000);
  await listenWhenFree(server, PORT);
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const schema: FormSchemaV1 = {
  schemaVersion: 1,
  meta: { title: "Property enquiry" },
  theme: {
    primaryColor: "#1d4ed8",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks!", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_email",
      type: "email",
      order: 0,
      label: "Your email",
      required: true,
      settings: {},
    },
  ],
} as FormSchemaV1;

async function respond(page: Page, liveLink: string, email: string) {
  const visitor = await page.context().browser()!.newContext();
  const p2 = await visitor.newPage();
  await p2.goto(liveLink);
  await p2.getByRole("textbox").fill(email);
  await p2.getByRole("button", { name: "Submit" }).click();
  await expect(p2.getByRole("heading", { name: "Thanks!" })).toBeVisible();
  await visitor.close();
}

async function jobStatuses(formId: string) {
  const { data } = await adminClient()
    .from("connector_jobs")
    .select("status, connector_links!inner(form_id)")
    .eq("connector_links.form_id", formId)
    .eq("provider", "close")
    .order("created_at");
  return (data ?? []).map((j) => j.status);
}

const tile = (page: Page, name: string) =>
  page
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name, exact: true }) });

test.describe("integration hub", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;
  test.beforeEach(async () => {
    user = await createConfirmedUser("e2e-hub");
  });
  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("the catalogue: search, categories, plan badges and asking for an app", async ({
    page,
  }) => {
    const { formId } = await createPublishedForm(user, schema);
    await setPlan(user.userId, "free");
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}/integrations?section=apps`);
    await expect(page.getByRole("heading", { name: "Apps", exact: true })).toBeVisible();

    // On Free, a CRM shows the plan it needs; Google Sheets doesn't.
    await expect(tile(page, "Close").getByText("Pro", { exact: true })).toBeVisible();
    await expect(tile(page, "Close").getByText("New", { exact: true })).toBeVisible();
    await expect(tile(page, "Google Sheets").getByText(/Pro|Starter/)).toHaveCount(0);

    await page.getByRole("searchbox", { name: "Search apps" }).fill("mix");
    await expect(page.getByRole("link", { name: "Mixpanel", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Close", exact: true })).toHaveCount(0);
    await page.getByRole("searchbox", { name: "Search apps" }).fill("");
    await page.getByRole("button", { name: /^CRM/ }).click();
    await expect(
      page.getByRole("link", { name: "Freshsales", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Coda", exact: true })).toHaveCount(0);

    // Opening a locked app says which plan has it, with no Connect.
    await page.getByRole("link", { name: "Close", exact: true }).click();
    await expect(
      page.getByText("Close is included on the Pro plan and up."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Connect Close" })).toHaveCount(0);

    await page.goto(`/forms/${formId}/integrations?section=apps`);
    await page.getByRole("button", { name: "Ask for an integration" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("App").fill("Kit");
    await dialog.getByLabel(/What should it send/).fill("New subscribers with tags");
    await dialog.getByRole("button", { name: "Send request" }).click();
    await expect(page.getByText("Thanks. We've got your request.")).toBeVisible();
    const { data } = await adminClient()
      .from("integration_requests")
      .select("service, details")
      .eq("user_id", user.userId);
    expect(data).toEqual([{ service: "Kit", details: "New subscribers with tags" }]);
  });

  test("connect Close with a key; deliveries in the log; retry; phone; disconnect", async ({
    page,
  }) => {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    await setPlan(user.userId, "business");
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}/integrations?section=apps&app=close`);
    await expect(page.getByRole("heading", { name: "Close", exact: true })).toBeVisible();
    await expect(page.getByText("Settings → Developer → API Keys")).toBeVisible();

    // A wrong key is refused before anything is saved.
    await page.getByLabel("API key").fill("api_wrong");
    await page.getByRole("button", { name: "Connect Close" }).click();
    await expect(page.getByText("Close didn't accept the API key.")).toBeVisible();
    const { count } = await adminClient()
      .from("connector_connections")
      .select("id", { count: "exact", head: true })
      .eq("provider", "close")
      .eq("created_by", user.userId);
    expect(count).toBe(0);

    await page.getByLabel("API key").fill(GOOD_KEY);
    await page.getByRole("button", { name: "Connect Close" }).click();
    await expect(
      page.getByText("Connected as Close (sales@kiranrealty.in)"),
    ).toBeVisible();
    // The key is never shown again.
    await expect(page.getByText(GOOD_KEY)).toHaveCount(0);

    await page.getByRole("combobox", { name: "Email address", exact: true }).click();
    await page.getByRole("option", { name: "1 · Your email", exact: true }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved.")).toBeVisible();

    await respond(page, liveLink, "asha@example.com");
    await expect.poll(() => jobStatuses(formId)).toEqual(["succeeded"]);
    expect(leads.at(-1)).toEqual({ name: "asha@example.com", email: "asha@example.com" });

    // Close refuses the next one: it shows as failed, and Retry sends it.
    failNext = true;
    await respond(page, liveLink, "ravi@example.com");
    await expect.poll(() => jobStatuses(formId)).toEqual(["succeeded", "exhausted"]);

    await page.getByRole("tab", { name: /Delivery log/ }).click();
    const rows = page.getByRole("row");
    await expect(rows.filter({ hasText: "asha@example.com" })).toContainText("Delivered");
    const failed = rows.filter({ hasText: "ravi@example.com" });
    await expect(failed).toContainText("Failed");
    await expect(failed).toContainText("HTTP 400: Bad lead");
    // The details list what was sent by name and size; the log keeps no
    // answers (the respondent's name is read from the response itself).
    await failed.getByRole("button", { name: "Details" }).click();
    const details = page.getByRole("dialog");
    await expect(details.getByText("What Close said:")).toBeVisible();
    await expect(details.getByRole("cell", { name: "email", exact: true })).toBeVisible();
    await expect(details.getByText("16 characters")).toBeVisible();
    await page.keyboard.press("Escape");

    // On a phone: the form's apps with failures and Retry failed; setup
    // waits for a computer.
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`/forms/${formId}/integrations?section=apps`);
    const strip = page.getByRole("region", { name: /ON THIS FORM/ });
    await expect(strip.getByText("1 failed").first()).toBeVisible();
    await expect(strip.getByRole("button", { name: "Retry failed" })).toBeVisible();
    await page.goto(`/forms/${formId}/integrations?section=apps&app=close`);
    await expect(page.getByText("Set this up on a computer.")).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto(`/forms/${formId}/integrations?section=apps&app=close&tab=log`);
    await page
      .getByRole("row")
      .filter({ hasText: "ravi@example.com" })
      .getByRole("button", { name: "Retry" })
      .click();
    await expect(page.getByText("Sent again.")).toBeVisible();
    await expect.poll(() => jobStatuses(formId)).toEqual(["succeeded", "succeeded"]);
    expect(leads.at(-1)?.email).toBe("ravi@example.com");
    await expect(
      page.getByRole("row").filter({ hasText: "ravi@example.com" }),
    ).toContainText("Delivered");

    // Disconnecting names the forms it stops first.
    await page.getByRole("button", { name: "Disconnect" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm.getByText("Property enquiry")).toBeVisible();
    await confirm.getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByText("Close disconnected.")).toBeVisible();
    await expect(page.getByText("Not connected", { exact: true })).toBeVisible();
  });
});
