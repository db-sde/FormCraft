import { createServer, type Server } from "node:http";
import { test, expect } from "@playwright/test";
import type { Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { saveConnection } from "@/domains/connectors/framework";
import { encryptJson } from "@/lib/crypto/encryption";
import { linkSecretContext, signPrefillKey } from "@/domains/sources/prefill";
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
 * Choices and prefill from a sheet (P2 spec 11) through the running app.
 * A signed link opens the form with Priya's details filled in, the plan
 * locked "From your records" and the key gone from the address bar; the
 * pick-up points are the sheet's; a request that changes the locked plan
 * is stored with the sheet's plan. The owner tests a lookup and makes a
 * signed link in Settings. Google Sheets is a stand-in (CONNECTOR_API_BASE),
 * never the real API.
 */
const PORT = 4610;
test.describe.configure({ mode: "serial" });
const SHEET = "sheetCustomers0123456789abcdef";
const SECRET = "e2e-prefill-link-secret";
const customers = [
  ["Email", "Name", "City", "Plan"],
  ["priya.shah@example.com", "Priya Shah", "Pune", "Family"],
];
let server: Server;
let user: { userId: string; email: string; password: string };
let formId: string;
let liveLink: string;

const schema = {
  schemaVersion: 1,
  meta: { title: "Care plan renewal", layout: "classic" },
  theme: {
    primaryColor: "#1d4ed8",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks!", isDefault: true }],
  logic: [],
  questions: [
    { id: "q_name", type: "short_text", order: 0, label: "Full name", settings: {} },
    { id: "q_city", type: "short_text", order: 1, label: "City", settings: {} },
    {
      id: "q_plan",
      type: "dropdown",
      order: 2,
      label: "Care plan",
      settings: {
        options: [
          { id: "family", label: "Family" },
          { id: "solo", label: "Solo" },
        ],
      },
    },
    {
      id: "q_point",
      type: "single_select",
      order: 3,
      label: "Pick-up point",
      settings: { fromSheet: true, options: [{ id: "PU-001", label: "Dadar East" }] },
    },
  ],
} as unknown as FormSchemaV1;

test.beforeAll(async () => {
  test.setTimeout(240_000);
  server = createServer((req, res) => {
    const url = decodeURIComponent(req.url ?? "");
    res.setHeader("content-type", "application/json");
    if (!url.startsWith(`/sheets.googleapis.com/v4/spreadsheets/${SHEET}`)) {
      res.statusCode = 404;
      return res.end("{}");
    }
    const cells = url.split("/values/")[1]?.split("?")[0].split("!")[1] ?? "";
    let values = customers;
    if (cells === "1:1") values = customers.slice(0, 1);
    else if (/^[A-Z]:[A-Z]$/.test(cells)) values = customers.map((r) => [r[0]]);
    else if (/^A\d+:[A-Z]+\d+$/.test(cells))
      values = [customers[Number(cells.match(/^A(\d+)/)![1]) - 1] ?? []];
    else if (!url.includes("/values/"))
      return res.end(
        JSON.stringify({
          properties: { title: "Customers" },
          sheets: [{ properties: { title: "Customers" } }],
        }),
      );
    res.end(JSON.stringify({ values }));
  });
  await listenWhenFree(server, PORT);

  user = await createConfirmedUser("sheets");
  ({ formId, liveLink } = await createPublishedForm(user, schema));
  await setPlan(user.userId, "pro");
  const admin = adminClient();
  const { data: form } = await admin
    .from("forms")
    .select("workspace_id")
    .eq("id", formId)
    .single();
  const workspaceId = form!.workspace_id;
  const connectionId = await saveConnection(admin, {
    workspaceId,
    userId: null,
    provider: "google_sheets",
    tokens: { accessToken: "stand-in-token" },
    label: "ops@example.com",
    createdBy: user.userId,
  });
  await admin.from("choice_sources").insert({
    workspace_id: workspaceId,
    form_id: formId,
    question_id: "q_point",
    connection_id: connectionId,
    provider: "google_sheets",
    locator: { spreadsheetId: "sheetPoints0123456789abcdef", sheetTitle: "Points" },
    mapping: {
      labelColumn: "Point name",
      valueColumn: "Point ID",
      sort: "sheet",
      limit: 1000,
    },
    refresh: "manual",
    next_refresh_at: "9999-12-31T00:00:00Z",
    refreshed_at: new Date().toISOString(),
    option_count: 2,
    snapshot: [
      { id: "PU-001", value: "PU-001", label: "Dadar East" },
      { id: "PU-002", value: "PU-002", label: "Thane station" },
    ] as unknown as Json,
  });
  const { error } = await admin.from("prefill_sources").insert({
    workspace_id: workspaceId,
    form_id: formId,
    connection_id: connectionId,
    provider: "google_sheets",
    locator: { spreadsheetId: SHEET, sheetTitle: "Customers" },
    key: { from: "signed", name: "pf", column: "Email" },
    fields: [
      { column: "Name", questionId: "q_name", locked: false },
      { column: "City", questionId: "q_city", locked: false },
      { column: "Plan", questionId: "q_plan", locked: true },
    ],
    link_secret: encryptJson(SECRET, linkSecretContext(formId)) as unknown as Json,
  });
  if (error) throw error;
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (user) await deleteUser(user.userId);
});

test("a signed link fills the form and the plan stays the sheet's", async ({ page }) => {
  const pf = signPrefillKey(SECRET, formId, "priya.shah@example.com");
  // Whatever the browser sends for the locked plan, the server keeps the
  // sheet's: change it on the way out.
  await page.route("**/api/responses/*/complete", async (route) => {
    const body = route.request().postDataJSON() as { answers: Record<string, unknown> };
    body.answers.q_plan = "solo";
    await route.continue({ postData: JSON.stringify(body) });
  });
  await page.goto(`${liveLink}?pf=${encodeURIComponent(pf)}`);

  await expect(page.getByRole("textbox", { name: "Full name" })).toHaveValue(
    "Priya Shah",
  );
  await expect(
    page.getByText("We filled in what we know. Please check it."),
  ).toBeVisible();
  await expect(page.getByText("From your records")).toBeVisible();
  await expect(page.getByText("Family", { exact: true })).toBeVisible();
  // The key is personal: gone from the address bar once read.
  await expect.poll(() => new URL(page.url()).searchParams.has("pf")).toBe(false);

  // The sheet's points, not just the one in the published version.
  await page.getByRole("radio", { name: "Thane station" }).click();
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByRole("heading", { name: "Thanks!" })).toBeVisible();

  const { data: response } = await adminClient()
    .from("responses")
    .select("id, answers(question_id, value)")
    .eq("form_id", formId)
    .eq("status", "completed")
    .single();
  const answers = Object.fromEntries(
    (response!.answers as { question_id: string; value: unknown }[]).map((a) => [
      a.question_id,
      a.value,
    ]),
  );
  expect(answers).toMatchObject({
    q_name: "Priya Shah",
    q_plan: "family",
    q_point: "PU-002",
  });
});

test("a link without a valid signature opens the form empty", async ({ page }) => {
  const forged = `${Buffer.from("priya.shah@example.com").toString("base64url")}.bad`;
  await page.goto(`${liveLink}?pf=${forged}`);
  await expect(page.getByRole("textbox", { name: "Full name" })).toHaveValue("");
  await expect(page.getByText("From your records")).toHaveCount(0);
});

test("the owner tests a lookup and makes a signed link", async ({ page }) => {
  await loginViaUI(page, user.email, user.password);
  await page.goto(`/forms/${formId}/settings?section=prefill`);
  await expect(page.getByRole("heading", { name: "Prefill from a sheet" })).toBeVisible();
  await expect(page.getByText("fills 3 answers")).toBeVisible();

  await page.getByLabel("Key to look up").fill("Priya.Shah@example.com");
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(page.getByText("Priya Shah")).toBeVisible();

  await page.getByLabel("Key for the link").fill("priya.shah@example.com");
  await page.getByRole("button", { name: "Make link" }).click();
  const link = await page.locator("code", { hasText: "pf=" }).textContent();
  expect(link).toContain(
    `pf=${signPrefillKey(SECRET, formId, "priya.shah@example.com")}`,
  );
});
