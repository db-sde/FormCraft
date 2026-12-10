import { test, expect, type Browser } from "@playwright/test";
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
 * Formflow features, stage 1: per-step analytics. Two respondents (one
 * on a phone who finishes, one on a computer who leaves at question 2),
 * the owner's own visit not counted, then the Question by question tab
 * on Pro, Starter and Free.
 */
const DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const PHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

const form = {
  schemaVersion: 1,
  meta: { title: "Course enquiry", autoAdvance: false },
  theme: {},
  endings: [{ id: "end", title: "Thanks, we'll be in touch", isDefault: true }],
  questions: [
    {
      id: "q_name",
      type: "short_text",
      order: 0,
      label: "Your name",
      required: true,
      settings: {},
    },
    {
      id: "q_note",
      type: "long_text",
      order: 1,
      label: "Anything else we should know?",
      required: false,
      settings: {},
    },
    {
      id: "q_topic",
      type: "single_select",
      order: 2,
      label: "Which topic?",
      required: true,
      settings: {
        allowOther: false,
        options: [
          { id: "mba", label: "Online MBA" },
          { id: "cert", label: "Certificate" },
        ],
      },
    },
  ],
  logic: [],
} as unknown as FormSchemaV1;

async function respondent(browser: Browser, phone: boolean) {
  const context = await browser.newContext(
    phone
      ? { userAgent: PHONE_UA, viewport: { width: 390, height: 844 }, hasTouch: true }
      : { userAgent: DESKTOP_UA, viewport: { width: 1280, height: 800 } },
  );
  return { context, page: await context.newPage() };
}

test("question by question: where people leave, how long, on which device", async ({
  browser,
  page,
}) => {
  test.setTimeout(180_000);
  const user = await createConfirmedUser("e2e-steps");
  const admin = adminClient();
  try {
    const { formId, liveLink } = await createPublishedForm(user, form);
    await setPlan(user.userId, "pro");

    // A phone: answers, skips the optional question, finishes.
    const a = await respondent(browser, true);
    await a.page.goto(liveLink);
    await a.page.getByRole("textbox").fill("Asha");
    await a.page.waitForTimeout(1200);
    await a.page.getByRole("button", { name: "OK" }).click();
    await a.page.waitForTimeout(1200);
    await a.page.getByRole("button", { name: "OK" }).click();
    await a.page.getByRole("radio", { name: /Online MBA/ }).click();
    await a.page.getByRole("button", { name: "Submit" }).click();
    await expect(
      a.page.getByRole("heading", { name: "Thanks, we'll be in touch" }),
    ).toBeVisible();

    // A computer: answers question 1 and leaves at question 2.
    const b = await respondent(browser, false);
    await b.page.goto(liveLink);
    await b.page.getByRole("textbox").fill("Ravi");
    await b.page.waitForTimeout(1200);
    await b.page.getByRole("button", { name: "OK" }).click();
    await expect(b.page.getByText("Anything else we should know?")).toBeVisible();
    // Long enough to be seen and for a batch to go.
    await b.page.waitForTimeout(6500);
    await b.context.close();
    await a.context.close();

    // The owner looking at their own live form isn't counted.
    await loginViaUI(page, user.email, user.password);
    await page.goto(liveLink);
    await page.getByRole("textbox").fill("Owner test");
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: "OK" }).click();
    await page.waitForTimeout(6000);

    await expect
      .poll(
        async () => {
          const { data } = await admin
            .from("step_sessions")
            .select("device, ended_at, last_question_id")
            .eq("form_id", formId);
          return (data ?? [])
            .map((s) => `${s.device}:${s.ended_at ? "ended" : s.last_question_id}`)
            .sort();
        },
        { timeout: 20_000 },
      )
      .toEqual(["computer:q_note", "phone:ended"]);

    // Summary's reach still learns that the phone's response was shown
    // the optional question it skipped (question_viewed with its id).
    const { data: finished } = await admin
      .from("responses")
      .select("id")
      .eq("form_id", formId)
      .eq("status", "completed")
      .single();
    await expect
      .poll(
        async () => {
          const { data } = await admin
            .from("analytics_events")
            .select("metadata")
            .eq("form_id", formId)
            .eq("event_type", "question_viewed")
            .eq("session_id", finished!.id);
          return (data ?? [])
            .map((e) => (e.metadata as { questionId?: string }).questionId)
            .sort();
        },
        { timeout: 10_000 },
      )
      .toContain("q_note");

    // Nobody came back for half an hour. No scheduled roll-up has run:
    // opening the view brings this form's numbers up to date (NF26-16,
    // NF26-30).
    await admin
      .from("step_sessions")
      .update({ last_seen_at: new Date(Date.now() - 3_600_000).toISOString() })
      .eq("form_id", formId)
      .is("ended_at", null);

    // Pro: everything.
    await page.goto(`/forms/${formId}/responses?tab=steps`);
    const headline = page.getByRole("region", {
      name: "This form, question by question",
    });
    await expect(headline).toContainText("Views2");
    await expect(headline).toContainText("Starts2");
    await expect(headline).toContainText("Completions1");
    const table = page.getByRole("table", { name: /Where people leave/ });
    const row = (label: string) => table.getByRole("row").filter({ hasText: label });
    await expect(row("Your name")).toContainText("2");
    await expect(row("Anything else")).toContainText("50.0%");
    await expect(row("Which topic?")).toContainText("0.0%");
    await expect(table.getByRole("columnheader", { name: "Median time" })).toBeVisible();
    await expect(row("Which topic?")).toBeVisible();

    // The read API (Formflow spec 03): every question on Pro.
    const pro = await (
      await page.request.get(`/api/forms/${formId}/analytics/steps?range=30d`)
    ).json();
    expect(pro).toMatchObject({ views: 2, starts: 2, completions: 1, locked: false });
    expect(pro.questions.map((q: { id: string }) => q.id)).toEqual([
      "q_name",
      "q_note",
      "q_topic",
    ]);
    expect(pro.questions[1]).toMatchObject({ saw: 2, leftHere: 1, dropOff: 0.5 });
    expect(pro.questions[1]).toHaveProperty("medianMs");

    await row("Anything else")
      .getByRole("link", { name: /Anything else/ })
      .click();
    const detail = page.getByRole("complementary", { name: /2 · Anything else/ });
    await expect(detail).toBeVisible();
    await expect(detail).toContainText("1 of 2");
    await expect(detail.getByRole("listitem").filter({ hasText: "Phone" })).toContainText(
      "1 saw",
    );
    await expect(
      detail.getByRole("listitem").filter({ hasText: "Computer" }),
    ).toContainText("100.0%");
    await expect(detail.getByRole("link", { name: "Open in builder" })).toHaveAttribute(
      "href",
      `/forms/${formId}?question=q_note`,
    );

    // One device.
    await page.goto(`/forms/${formId}/responses?tab=steps&device=phone`);
    await expect(row("Anything else")).toContainText("0.0%");

    const csv = await page.request.get(`/api/forms/${formId}/steps.csv`);
    expect(csv.status()).toBe(200);
    const text = await csv.text();
    expect(text).toContain("Median seconds");
    expect(text).toContain("Anything else we should know?,2,0,1,1,50.0");

    // Starter: the form's numbers and the first two questions, with the
    // upgrade card (NF26-29); time, devices and the detail are Pro,
    // whatever the address asks for.
    await setPlan(user.userId, "starter");
    await page.goto(`/forms/${formId}/responses?tab=steps&step=q_note&device=phone`);
    await expect(headline).toContainText("Starts2");
    await expect(row("Anything else")).toContainText("50.0%");
    await expect(row("Which topic?")).toHaveCount(0);
    await expect(table.getByRole("columnheader", { name: "Median time" })).toHaveCount(0);
    await expect(
      page.getByRole("complementary", { name: /2 · Anything else/ }),
    ).toHaveCount(0);
    await expect(
      page.getByText(
        "Your Starter plan shows drop-off for the first two questions. Pro shows every question, the time spent on each, and the split by device.",
      ),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Upgrade to Pro" })).toBeVisible();
    const starter = await (
      await page.request.get(`/api/forms/${formId}/analytics/steps`)
    ).json();
    expect(starter.locked).toBe(true);
    expect(starter.questions.map((q: { id: string }) => q.id)).toEqual([
      "q_name",
      "q_note",
    ]);
    expect(starter.questions[0]).not.toHaveProperty("medianMs");
    const starterCsv = await (
      await page.request.get(`/api/forms/${formId}/steps.csv?device=phone`)
    ).text();
    expect(starterCsv).not.toContain("Median seconds");
    expect(starterCsv).toContain("Anything else we should know?,2,0,1,1,50.0");

    // Free: a preview of what Starter shows.
    await setPlan(user.userId, "free");
    await page.goto(`/forms/${formId}/responses?tab=steps`);
    await expect(
      page.getByRole("region", { name: "See where people leave, question by question" }),
    ).toBeVisible();
    await expect(page.getByRole("table", { name: /Where people leave/ })).toHaveCount(0);
    expect((await page.request.get(`/api/forms/${formId}/steps.csv`)).status()).toBe(403);
    expect(
      (await page.request.get(`/api/forms/${formId}/analytics/steps`)).status(),
    ).toBe(403);
  } finally {
    await deleteUser(user.userId);
  }
});
