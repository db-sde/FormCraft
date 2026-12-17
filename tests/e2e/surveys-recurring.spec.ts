import { test, expect } from "@playwright/test";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  setPlan,
} from "./helpers";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";

/**
 * Recurring surveys (P3 spec 42) through the running app: a schedule set
 * up from Share with the next three dates shown, turned on, its first
 * wave started and sent by the cron, an answer through a wave link, the
 * waves table, NPS and the hollow "still changing" point, the wave's
 * own page, the Wave filter in Responses, Pause and Resume, Edit
 * schedule, End now, and the Pro gate on Starter.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Monthly NPS" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  hiddenFields: [{ name: "email" }, { name: "name" }],
  questions: [
    {
      id: "q_nps",
      type: "opinion_scale",
      order: 1,
      label: "How likely are you to recommend Lotus Fibre to a friend?",
      required: true,
      settings: { min: 0, max: 10, leftLabel: "Not likely", rightLabel: "Very likely" },
    },
  ],
} as unknown as FormSchemaV1;

type Sent = { to: string | string[]; html?: string; subject?: string };
const inbox = async () =>
  (await (await fetch(`${process.env.RESEND_BASE_URL}/sent`)).json()) as Sent[];
const to = (e: Sent) => (Array.isArray(e.to) ? e.to[0] : e.to);

test("a recurring survey sends waves and follows NPS by wave", async ({
  page,
  browser,
  request,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const secret = process.env.CRON_SECRET;
  test.skip(!secret, "CRON_SECRET not set");
  const owner = await createConfirmedUser("recurring");
  const tag = owner.userId.slice(0, 8);
  const people = ["ananya", "rahul", "meera"].map((n) => `${n}-${tag}@example.com`);
  const admin = adminClient();
  try {
    const { formId } = await createPublishedForm(owner, schema);
    await setPlan(owner.userId, "pro");
    await loginViaUI(page, owner.email, owner.password);

    await page.goto("/contacts");
    await page.getByRole("button", { name: "New list" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Business customers");
    await dialog.getByTestId("contacts-csv-file").setInputFiles({
      name: "customers.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        `Email,First name\n${people[0]},Ananya\n${people[1]},Rahul\n${people[2]},Meera\n`,
      ),
    });
    await dialog.getByLabel("I have permission to email these people").check();
    await dialog.getByRole("button", { name: "Import" }).click();
    await expect(dialog.getByTestId("contacts-import-report")).toBeVisible();
    await dialog.getByRole("button", { name: "Close", exact: true }).first().click();

    // Share → Recurring surveys → New.
    await page.goto(`/forms/${formId}/share`);
    await page.getByRole("button", { name: "New recurring survey" }).click();
    await page.waitForURL(/\/share\/recurring\/[0-9a-f-]{36}$/);
    await expect(page.getByTestId("schedule-name")).toHaveValue("Monthly NPS, recurring");
    await expect(page.getByTestId("schedule-trend")).toHaveValue("q_nps");
    await expect(page.getByTestId("schedule-audience")).toContainText("3 will get it");
    // Monthly on the first Tuesday at 10:00 AM by default, three dates.
    await expect(page.getByTestId("schedule-runs")).toHaveText(
      /^Waves go out on Tue \d+ \w+, Tue \d+ \w+ and Tue \d+ \w+ \d{4} at 10:00 AM\.$/,
    );
    await page.getByTestId("schedule-name").fill("Monthly NPS, business customers");
    await page.getByTestId("schedule-skip-days").fill("45");
    await page.getByTestId("schedule-every").selectOption("week");
    await expect(page.getByTestId("schedule-runs")).toContainText("Waves go out on");
    await page.getByTestId("schedule-start").click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Turn on" }).click();
    await expect(page.getByTestId("schedule-status")).toHaveText("Active");
    await expect(page.getByTestId("schedule-next")).toContainText("Next wave: 1,");
    await expect(page.getByTestId("schedule-settings")).toContainText(
      "Yes, in the last 45 days",
    );

    // Make the first wave due now, inside its sending window.
    const { data: sch } = await admin
      .from("survey_schedules")
      .select("id, rule")
      .eq("form_id", formId)
      .single();
    const minutes = new Date().getUTCHours() * 60 + new Date().getUTCMinutes();
    await admin
      .from("survey_schedules")
      .update({
        time_zone: "UTC",
        rule: { ...(sch!.rule as object), time: Math.floor(minutes / 15) * 15 },
        next_run_at: new Date(Date.now() - 60_000).toISOString(),
      })
      .eq("id", sch!.id);
    const run = await request.post("/api/cron/surveys", {
      headers: { Authorization: `Bearer ${secret}` },
    });
    expect(run.ok()).toBeTruthy();
    expect((await run.json()).schedules).toMatchObject({ waves: 1 });
    const mails = (await inbox()).filter((e) => people.includes(to(e)!));
    expect(mails).toHaveLength(3);

    // Ananya answers 10 through her wave 1 link.
    const forAnanya = mails.find((e) => to(e) === people[0])!;
    const link = /href="([^"]+\/i\/[A-Za-z0-9_-]{43})"/.exec(forAnanya.html ?? "")![1]!;
    const respondent = await browser.newContext();
    const r = await respondent.newPage();
    await r.goto(new URL(new URL(link).pathname, baseURL).toString());
    await r.getByRole("radio", { name: "10" }).click();
    await r.getByRole("button", { name: "Submit" }).click();
    await expect(r.getByText("Thanks")).toBeVisible();
    await respondent.close();

    // The waves table and the trend.
    await page.reload();
    const table = page.getByTestId("waves-table");
    const row = table.locator("tbody tr").first();
    await expect(row).toContainText(/^1 · \d+ \w+/);
    await expect(row.locator("td").nth(1)).toHaveText("3");
    await expect(row.locator("td").nth(3)).toHaveText("1");
    await expect(row.locator("td").nth(4)).toHaveText("33%");
    await expect(row.locator("td").nth(5)).toHaveText("100");
    await expect(row).toContainText("In progress");
    await expect(page.getByTestId("trend-latest")).toHaveText("100");
    // Open, with fewer than 30 answers: a hollow point.
    await expect(
      page.getByTestId("trend-chart").locator('circle[data-hollow="true"]'),
    ).toHaveCount(1);
    await expect(page.getByTestId("schedule-next")).toContainText("Next wave: 2,");
    await expect(page.getByTestId("schedule-next")).toContainText(
      "Pausing stops future waves. Wave 1 carries on, reminders too.",
    );

    // The wave's own page, back to the schedule.
    await row.getByRole("link").first().click();
    await page.waitForURL(/\/share\/email\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("wave 1");
    await expect(page.getByRole("tab", { name: "Completed 1" })).toBeVisible();
    await page.getByRole("link", { name: "Recurring survey" }).click();
    await page.waitForURL(/\/share\/recurring\//);

    // Responses filtered to wave 1.
    const { data: wave } = await admin
      .from("survey_sends")
      .select("id")
      .eq("schedule_id", sch!.id)
      .single();
    await page.goto(`/forms/${formId}/responses?wave=${wave!.id}`);
    await expect(page.getByRole("button", { name: /^Wave 1 · / })).toBeVisible();
    await expect(page.getByRole("link", { name: "Clear the wave filter" })).toBeVisible();

    // Pause and resume.
    await page.goto(`/forms/${formId}/share/recurring/${sch!.id}`);
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByTestId("schedule-status")).toHaveText("Paused");
    await expect(page.getByTestId("schedule-next")).toContainText(
      "Resuming picks the next date",
    );
    await page.getByRole("button", { name: "Resume" }).click();
    await expect(page.getByTestId("schedule-status")).toHaveText("Active");

    // Edit the schedule.
    await page.getByRole("link", { name: "Edit schedule" }).click();
    await page.waitForURL(/\?edit=1$/);
    await page.getByTestId("schedule-link-days").selectOption("7");
    await page.getByTestId("schedule-save").click();
    await page.waitForURL(/\/share\/recurring\/[0-9a-f-]{36}$/);
    await expect(page.getByTestId("schedule-settings")).toContainText(
      "After 7 days, or when the next wave starts",
    );

    // End now: past waves stay.
    await page.getByRole("button", { name: "End now" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "End now" }).click();
    await expect(page.getByTestId("schedule-status")).toHaveText("Ended");
    await expect(page.getByTestId("waves-table").locator("tbody tr")).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Edit schedule" })).toHaveCount(0);

    // Share lists it; on Starter, it's a Pro feature.
    await page.goto(`/forms/${formId}/share`);
    await expect(page.getByTestId("schedules-list")).toContainText(
      "Monthly NPS, business customers",
    );
    await setPlan(owner.userId, "starter");
    await page.reload();
    await expect(
      page.getByText(
        "Recurring surveys aren't included in your plan. Available on Pro and up.",
      ),
    ).toBeVisible();
  } finally {
    await deleteUser(owner.userId);
  }
});
