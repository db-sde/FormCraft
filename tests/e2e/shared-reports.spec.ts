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
 * Shareable results reports (P2 spec 9) through the running app. A Pro
 * owner makes a report, turns two questions off and shares the link; a
 * logged-out browser sees the charts (email never offered, a 2-answer
 * bar as "Fewer than 3", a filter that leaves 2 as "Not enough"), the
 * data route returns aggregates only and the PDF downloads. A password
 * report refuses a wrong password; a link turned off, and a workspace on
 * Starter, show their notices.
 */
test.describe.configure({ mode: "serial" });

let user: { userId: string; email: string; password: string };
let formId: string;
let link = "";

const schema = {
  schemaVersion: 1,
  meta: { title: "Patient feedback" },
  theme: {
    primaryColor: "#2f6f62",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks!", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_branch",
      type: "single_select",
      order: 0,
      label: "Which branch did you visit?",
      settings: {
        options: [
          { id: "kothrud", label: "Kothrud" },
          { id: "baner", label: "Baner" },
        ],
      },
    },
    {
      id: "q_rate",
      type: "rating",
      order: 1,
      label: "How was your visit overall?",
      settings: { scale: 5 },
    },
    {
      id: "q_ok",
      type: "yes_no",
      order: 2,
      label: "Did we start on time?",
      settings: {},
    },
    {
      id: "q_wait",
      type: "number",
      order: 3,
      label: "How long did you wait?",
      settings: {},
    },
    { id: "q_email", type: "email", order: 4, label: "Your email", settings: {} },
    { id: "q_phone", type: "phone", order: 5, label: "Your phone", settings: {} },
  ],
} as unknown as FormSchemaV1;

test.beforeAll(async () => {
  test.setTimeout(120_000);
  user = await createConfirmedUser("reports");
  ({ formId } = await createPublishedForm(user, schema));
  await setPlan(user.userId, "pro");
  const admin = adminClient();
  const { data: version } = await admin
    .from("form_versions")
    .select("id")
    .eq("form_id", formId)
    .eq("status", "published")
    .single();
  const people: [string, number, boolean, number][] = [
    ["kothrud", 5, true, 10],
    ["kothrud", 5, true, 12],
    ["kothrud", 4, true, 8],
    ["kothrud", 4, false, 20],
    ["kothrud", 5, true, 9],
    ["baner", 2, false, 45],
    ["baner", 3, true, 15],
  ];
  for (const [i, [branch, rate, ok, wait]] of people.entries()) {
    const { data: response } = await admin
      .from("responses")
      .insert({
        form_id: formId,
        form_version_id: version!.id,
        status: "completed",
        started_at: new Date(Date.now() - 200_000).toISOString(),
        completed_at: new Date().toISOString(),
      } as never)
      .select("id")
      .single();
    await admin.from("answers").insert(
      Object.entries({
        q_branch: branch,
        q_rate: rate,
        q_ok: ok,
        q_wait: wait,
        q_email: `patient${i}@example.com`,
      }).map(([question_id, value]) => ({
        response_id: response!.id,
        question_id,
        value: value as Json,
      })),
    );
  }
});

test.afterAll(async () => {
  await deleteUser(user.userId);
});

test("an owner makes and shares a report; a logged-out browser sees the charts", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await loginViaUI(page, user.email, user.password);
  await page.goto(`/forms/${formId}/responses`);
  await page.getByRole("tab", { name: "Reports" }).first().click();
  await expect(page).toHaveURL(new RegExp(`/forms/${formId}/responses/reports$`));
  await page.getByRole("button", { name: "New report" }).first().click();
  await expect(page).toHaveURL(/\/responses\/reports\/[0-9a-f-]{36}$/);
  const settings = page.getByRole("complementary", { name: "Report settings" });
  await expect(settings.getByText("Questions shown · 4 of 4")).toBeVisible();
  // Email and phone are listed as never shown, with no switch.
  await expect(settings.getByText("never shown")).toHaveCount(2);
  await expect(settings.getByRole("switch", { name: /Your email/ })).toHaveCount(0);
  // Two questions off; the branch is a viewer filter.
  await settings.getByRole("switch", { name: "Show “Did we start on time?”" }).click();
  await settings.getByRole("switch", { name: "Show “How long did you wait?”" }).click();
  await settings.getByRole("checkbox", { name: "Which branch did you visit?" }).check();
  await settings.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Report saved")).toBeVisible();
  await expect(settings.getByText("Questions shown · 2 of 4")).toBeVisible();

  await page.getByRole("button", { name: "Share" }).click();
  const dialog = page.getByRole("dialog", { name: "Share this report" });
  link = await dialog.getByRole("textbox", { name: "Report link" }).inputValue();
  expect(link).toMatch(/\/r\/[A-Za-z0-9]{22}$/);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Sharing saved")).toBeVisible();

  const viewer = await browser.newContext();
  const v = await viewer.newPage();
  const path = new URL(link).pathname;
  const response = await v.goto(path);
  expect(response?.headers()["x-robots-tag"]).toContain("noindex");
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(
    v.getByRole("heading", { name: "Results: Patient feedback" }),
  ).toBeVisible();
  const branch = v.getByRole("region", { name: "Which branch did you visit?" });
  await expect(branch.getByText("5 · 71%")).toBeVisible();
  // Baner has 2 answers: hidden as a small group.
  await expect(branch.getByText("Fewer than 3")).toBeVisible();
  await expect(
    v.getByRole("region", { name: "How was your visit overall?" }),
  ).toBeVisible();
  await expect(v.getByRole("region", { name: "Did we start on time?" })).toHaveCount(0);
  await expect(v.getByText("@example.com")).toHaveCount(0);
  await expect(v.getByRole("link", { name: /Log in|Edit/ })).toHaveCount(0);

  // A filter that leaves 2 responses.
  await v.getByRole("link", { name: "Baner" }).click();
  await expect(v.getByText("Not enough responses for this filter")).toBeVisible();

  // The data route: aggregates only.
  const data = await v.request.get(`${path.replace("/r/", "/api/r/")}/data`);
  expect(data.status()).toBe(200);
  const body = await data.text();
  expect(body).not.toContain("@example.com");
  expect(body).not.toMatch(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/,
  );
  expect(JSON.parse(body)).toMatchObject({ total: 7 });

  const pdf = await v.request.get(`${path.replace("/r/", "/api/r/")}/pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  await viewer.close();
});

test("a password report refuses a wrong password; a link turned off says so", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await loginViaUI(page, user.email, user.password);
  await page.goto(`/forms/${formId}/responses/reports`);
  await page.getByRole("link", { name: /Results: Patient feedback/ }).click();
  await page.getByRole("button", { name: "Share" }).click();
  const dialog = page.getByRole("dialog", { name: "Share this report" });
  await dialog.getByRole("radio", { name: /Password/ }).check();
  await dialog.getByLabel("Password", { exact: true }).fill("open-sesame");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Sharing saved")).toBeVisible();

  const viewer = await browser.newContext();
  const v = await viewer.newPage();
  const path = new URL(link).pathname;
  await v.goto(path);
  await v.getByLabel("Password").fill("not-it");
  await v.getByRole("button", { name: "Open the report" }).click();
  await expect(v.getByText("That password isn't right.")).toBeVisible();
  await v.getByLabel("Password").fill("open-sesame");
  await v.getByRole("button", { name: "Open the report" }).click();
  await expect(
    v.getByRole("heading", { name: "Results: Patient feedback" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Share" }).click();
  await page.getByRole("button", { name: "Turn off link" }).click();
  await expect(page.getByText("Link turned off")).toBeVisible();
  await v.reload();
  await expect(
    v.getByRole("heading", { name: "This report is no longer shared" }),
  ).toBeVisible();
  await viewer.close();

  // The owner's page still opens with the link off (bug list HF-40).
  await page.reload();
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  await expect(page.getByText("Link off", { exact: true })).toBeVisible();
});

test("on Starter there are no new reports, and shared links are paused", async ({
  page,
  browser,
}) => {
  await adminClient().from("reports").update({ revoked_at: null }).eq("form_id", formId);
  await setPlan(user.userId, "starter");
  await loginViaUI(page, user.email, user.password);
  await page.goto(`/forms/${formId}/responses/reports`);
  await expect(page.getByText("Share live results with a link")).toBeVisible();
  await expect(page.getByRole("button", { name: "New report" })).toHaveCount(0);
  const viewer = await browser.newContext();
  const v = await viewer.newPage();
  await v.goto(new URL(link).pathname);
  await expect(v.getByRole("heading", { name: "This report is paused" })).toBeVisible();
  await viewer.close();
  await setPlan(user.userId, "pro");
});
