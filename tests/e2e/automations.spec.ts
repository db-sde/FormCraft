import { randomUUID } from "node:crypto";
import { test, expect, type APIRequestContext } from "@playwright/test";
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
 * Automations (P3 spec 27) through the running app: a Starter owner
 * builds "new response → email the respondent", sees Wait locked to
 * Pro and no SMS step, tests it with a response (the email goes to them
 * only), turns it on; a real response runs it and the run log shows the
 * run and its steps.
 */
const admissions = {
  schemaVersion: 1,
  meta: { title: "Admission application" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_name",
      type: "short_text",
      order: 1,
      label: "Full name",
      required: true,
      settings: {},
    },
    {
      id: "q_email",
      type: "email",
      order: 2,
      label: "Email",
      required: true,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

type Sent = { to: string | string[]; subject?: string; text?: string };
const inbox = async () =>
  (await (await fetch(`${process.env.RESEND_BASE_URL}/sent`)).json()) as Sent[];

async function submit(request: APIRequestContext, formId: string, email: string) {
  const start = await request.post("/api/responses/start", { data: { formId } });
  expect(start.ok()).toBeTruthy();
  const { responseId } = await start.json();
  const done = await request.post(`/api/responses/${responseId}/complete`, {
    data: {
      clientRevision: 1,
      lastQuestionId: "q_email",
      answers: { q_name: "Priya Shah", q_email: email },
      idempotencyKey: randomUUID(),
    },
  });
  expect(done.ok()).toBeTruthy();
  return responseId as string;
}

test.describe("automations", () => {
  test("build, test, turn on, run and read the log", async ({
    page,
    request,
    playwright,
    baseURL,
  }) => {
    test.setTimeout(150_000);
    const user = await createConfirmedUser("automations");
    const first = `priya-${randomUUID().slice(0, 8)}@example.com`;
    const second = `rahul-${randomUUID().slice(0, 8)}@example.com`;
    try {
      const { formId } = await createPublishedForm(user, admissions);
      await setPlan(user.userId, "starter");
      // A response to test with.
      await submit(request, formId, first);
      await loginViaUI(page, user.email, user.password);

      await page.goto(`/forms/${formId}/integrations?section=automations`);
      const list = page.getByTestId("automations-list");
      await expect(list).toBeVisible();
      await list.getByRole("button", { name: "New automation" }).click();
      // HF-111: a draft, saved only on its first Save.
      await expect(page).toHaveURL(/\/automations\/new$/);
      const builder = page.getByTestId("automation-builder");
      await expect(builder.getByTestId("card-trigger")).toContainText("New response");
      await expect(builder.getByTestId("automation-meta")).toContainText(
        "Not saved yet · 0 of 5 steps",
      );
      const saved = () =>
        adminClient()
          .from("automations")
          .select("id", { count: "exact", head: true })
          .eq("form_id", formId)
          .then((r) => r.count);
      expect(await saved()).toBe(0);

      // The step picker: Wait needs Pro, and there's no SMS.
      await builder.getByRole("button", { name: "Add a step at the end" }).click();
      const picker = page.getByTestId("step-picker");
      await expect(picker.getByRole("menuitem", { name: /^Wait/ })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      await expect(picker.getByRole("menuitem", { name: /^Wait/ })).toContainText("Pro");
      await expect(picker.getByText(/SMS|WhatsApp/)).toHaveCount(0);
      await picker.getByRole("menuitem", { name: /^Send email/ }).click();

      const panel = page.getByTestId("step-panel");
      await expect(panel).toContainText("1. Send email");
      await panel
        .getByLabel("Subject", { exact: true })
        .fill("We have your application, ");
      await panel.getByLabel("Insert a tag").selectOption("answer.full_name");
      await expect(panel.getByLabel("Subject", { exact: true })).toHaveValue(
        "We have your application, {{answer.full_name}}",
      );
      await panel.getByLabel("Message", { exact: true }).fill("Thanks for applying.");
      await builder.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
      await expect(page).toHaveURL(/\/automations\/[0-9a-f-]{36}$/);
      expect(await saved()).toBe(1);

      // Test with the response: the email goes only to the owner.
      await builder.getByRole("button", { name: "Test with a response" }).click();
      const dialog = page.getByTestId("test-dialog");
      await dialog.getByRole("button", { name: "Run the test" }).click();
      await expect(dialog.getByTestId("test-step")).toContainText("Sent to you (test)");
      await expect
        .poll(async () =>
          (await inbox()).some(
            (m) =>
              [m.to].flat().includes(user.email) &&
              m.subject === "[Test] We have your application, Priya Shah",
          ),
        )
        .toBe(true);
      expect((await inbox()).some((m) => [m.to].flat().includes(first))).toBe(false);
      await page.keyboard.press("Escape");

      // Turn it on; a new response runs it.
      await builder.getByRole("switch", { name: "Run this automation" }).click();
      await expect(page.getByText("Saved. It's on.", { exact: true })).toBeVisible();
      await submit(request, formId, second);
      await expect
        .poll(
          async () =>
            (await inbox()).find((m) => [m.to].flat().includes(second))?.subject,
          {
            timeout: 30_000,
          },
        )
        .toBe("We have your application, Priya Shah");

      // The run log: one run, done, 1 of 1; its steps open on the side.
      await page.getByRole("link", { name: "Run log" }).click();
      const log = page.getByTestId("run-log");
      await expect(log.getByTestId("run-count")).toContainText(
        "1 run of 1,000 this month",
      );
      const row = log.getByTestId("run-row");
      await expect(row).toHaveCount(1);
      await expect(row).toContainText("Done");
      await expect(row).toContainText("1 of 1");
      await row.click();
      const detail = page.getByTestId("run-detail");
      await expect(detail.getByTestId("run-step")).toContainText("Sent to 1 address");
      await expect(detail).not.toContainText(second);

      // The list shows it on, with this month's run.
      await page.goto(`/forms/${formId}/integrations?section=automations`);
      await expect(page.getByTestId("automation-row")).toContainText("1 run this month");

      // Without a session, the API refuses.
      const { data: automation } = await adminClient()
        .from("automations")
        .select("id")
        .eq("form_id", formId)
        .single();
      // The test's own base URL (CI sets no PLAYWRIGHT_BASE_URL).
      const anonymous = await playwright.request.newContext({ baseURL });
      const res = await anonymous.put(
        `/api/forms/${formId}/automations/${automation!.id}`,
        {
          data: { name: "Hijacked" },
          maxRedirects: 0,
        },
      );
      // Signed out: sent to log in, and nothing changes.
      expect([302, 303, 307, 308, 401, 403]).toContain(res.status());
      await anonymous.dispose();
      const kept = await adminClient()
        .from("automations")
        .select("name")
        .eq("id", automation!.id)
        .single();
      expect(kept.data!.name).not.toBe("Hijacked");

      // HF-111: a bad recipient is named on its step and can't be turned
      // on; Duplicate makes an off copy; Delete removes it.
      await page.goto(`/forms/${formId}/automations/${automation!.id}`);
      await builder.getByTestId("card-step1").click();
      await panel.getByLabel("To", { exact: true }).selectOption("address");
      await panel.getByLabel("Address", { exact: true }).fill("not-an-email");
      await expect(builder.getByTestId("card-step1")).toContainText(
        "“not-an-email” isn't an email address.",
      );
      await builder.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByText("Fix these before turning it on.")).toBeVisible();
      await panel.getByLabel("Address", { exact: true }).fill("team@example.com");
      await expect(builder.getByTestId("automation-problems")).toHaveCount(0);
      await builder.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByText("Saved. It's on.", { exact: true })).toBeVisible();
      await builder.getByRole("button", { name: "More actions" }).click();
      await page.getByRole("menuitem", { name: "Duplicate" }).click();
      await expect(builder.getByLabel("Automation name")).toHaveValue(/^Copy of /);
      await expect(
        builder.getByRole("switch", { name: "Run this automation" }),
      ).not.toBeChecked();
      await builder.getByRole("button", { name: "More actions" }).click();
      await page.getByRole("menuitem", { name: "Delete" }).click();
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      await expect(page).toHaveURL(/section=automations/);
      expect(await saved()).toBe(1);
    } finally {
      await deleteUser(user.userId);
    }
  });
});
