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
 * The first question inside a survey email (P3 spec 41) through the
 * running app: the toggle and preview on a send, the 0 to 10 boxes in
 * the email, link scanners (plain GETs) saving nothing, a tap saving the
 * answer and opening question 2 with the banner, a second tap replacing
 * it, the "Answered in email" tag, copied HTML on the form's own link,
 * and the toggle greyed for a first question that can't go in an email.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Lotus Fibre feedback" },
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
    {
      id: "q_why",
      type: "long_text",
      order: 2,
      label: "What's the main reason for your score?",
      required: false,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

const longTextFirst = {
  ...schema,
  meta: { title: "Open feedback" },
  questions: [{ ...schema.questions[1], order: 1 }],
} as unknown as FormSchemaV1;

type Sent = { to: string | string[]; html?: string; text?: string };
const inbox = async () =>
  (await (await fetch(`${process.env.RESEND_BASE_URL}/sent`)).json()) as Sent[];
const to = (e: Sent) => (Array.isArray(e.to) ? e.to[0] : e.to);

async function eventually<T>(read: () => Promise<T>, ok: (v: T) => boolean) {
  for (let i = 0; i < 40; i++) {
    const value = await read();
    if (ok(value)) return value;
    await new Promise((r) => setTimeout(r, 250));
  }
  return read();
}

test("a tapped answer in the email is saved by the page, not by the link", async ({
  page,
  browser,
  request,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const secret = process.env.CRON_SECRET;
  test.skip(!secret, "CRON_SECRET not set");
  const owner = await createConfirmedUser("inmail");
  const tag = owner.userId.slice(0, 8);
  const ananya = `ananya-${tag}@example.com`;
  const admin = adminClient();
  try {
    const { formId, liveLink } = await createPublishedForm(owner, schema);
    await setPlan(owner.userId, "pro");
    await loginViaUI(page, owner.email, owner.password);

    await page.goto("/contacts");
    await page.getByRole("button", { name: "New list" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Lotus customers");
    await dialog.getByTestId("contacts-csv-file").setInputFiles({
      name: "customers.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(`Email,First name\n${ananya},Ananya\n`),
    });
    await dialog.getByLabel("I have permission to email these people").check();
    await dialog.getByRole("button", { name: "Import" }).click();
    await expect(dialog.getByTestId("contacts-import-report")).toBeVisible();
    await dialog.getByRole("button", { name: "Close", exact: true }).first().click();

    // A send with the first question in the email.
    await page.goto(`/forms/${formId}/share`);
    await page.getByRole("button", { name: "New send" }).click();
    await page.waitForURL(/\/share\/email\/[0-9a-f-]{36}$/);
    const section = page.getByTestId("inmail-section");
    await expect(section).toContainText(
      "1 · How likely are you to recommend Lotus Fibre to a friend? · Opinion scale 0 to 10",
    );
    await section
      .getByRole("switch", { name: "Put the first question in the email" })
      .click();
    await expect(section.getByLabel("Text above the question")).toHaveValue(
      "Hi {{first_name|there}}, one quick question:",
    );
    await expect(section.getByTestId("inmail-sample-link")).toContainText(
      "?a=10&email=*|EMAIL|*",
    );
    const preview = page.getByTestId("inmail-preview");
    await expect(preview.locator("iframe")).toBeVisible();
    await preview.getByRole("button", { name: "Phone" }).click();
    await expect(
      preview.frameLocator("iframe").getByText("Hi Ananya, one quick question:"),
    ).toBeVisible();
    await page.getByLabel("Window starts").selectOption("0");
    await page.getByLabel("Window ends").selectOption("1440");
    await page.getByRole("button", { name: "Review and send" }).click();
    await page.getByTestId("send-confirm").click();
    await expect(page.getByTestId("send-status")).toHaveText(/Sending/i);
    const run = await request.post("/api/cron/surveys", {
      headers: { Authorization: `Bearer ${secret}` },
    });
    expect(run.ok()).toBeTruthy();

    // The email: boxes 0 to 10, each its own link, and a plain link.
    const mail = (await inbox()).find((e) => to(e) === ananya)!;
    expect(mail.html).toContain(
      "How likely are you to recommend Lotus Fibre to a friend?",
    );
    expect(mail.html).toContain("Hi Ananya, one quick question:");
    expect(mail.html).toContain("Or open the survey");
    expect(mail.html).not.toMatch(/<script|<form/i);
    const links = [
      ...(mail.html ?? "").matchAll(/href="([^"]+\/i\/[A-Za-z0-9_-]{43})\?a=(\d+)"/g),
    ];
    expect(links.map((m) => m[2])).toEqual(
      Array.from({ length: 11 }, (_, i) => String(i)),
    );
    expect(mail.text).toContain("9: ");
    const personal = new URL(new URL(links[0]![1]!).pathname, baseURL).toString();

    // A link scanner opens all 11 without running scripts: nothing saved.
    for (let i = 0; i <= 10; i++) {
      const res = await request.get(`${personal}?a=${i}`);
      expect(res.ok()).toBeTruthy();
    }
    const { data: scanned } = await admin
      .from("survey_send_recipients")
      .select("response_id, inmail_answer, contacts!inner(email)")
      .eq("contacts.email", ananya)
      .single();
    expect(scanned).toMatchObject({ response_id: null, inmail_answer: null });

    // Ananya taps 9: the form opens on question 2 with the banner.
    const respondent = await browser.newContext();
    const r = await respondent.newPage();
    await r.goto(`${personal}?a=9`);
    await expect(r.getByText("Thanks, Ananya. We saved your answer: 9")).toBeVisible();
    await expect(r.getByText("What's the main reason for your score?")).toBeVisible();
    const recipient = await eventually(
      async () =>
        (
          await admin
            .from("survey_send_recipients")
            .select("status, inmail_answer, response_id, contacts!inner(email)")
            .eq("contacts.email", ananya)
            .single()
        ).data,
      (v) => v?.status === "started",
    );
    expect(recipient).toMatchObject({
      status: "started",
      inmail_answer: { questionId: "q_nps", index: 9, answer: 9 },
    });

    // Then 7 from the same email, and she closes the page.
    await r.goto(`${personal}?a=7`);
    await expect(r.getByText("Thanks, Ananya. We saved your answer: 7")).toBeVisible();
    await respondent.close();
    const { data: responses } = await admin
      .from("responses")
      .select("id, status, started_in_email, answers(question_id, value)")
      .eq("form_id", formId)
      .eq("is_test", false);
    expect(responses).toHaveLength(1);
    expect(responses![0]).toMatchObject({ status: "partial", started_in_email: true });
    expect(responses![0]!.answers).toEqual([{ question_id: "q_nps", value: 7 }]);

    // The owner's unfinished responses tag it.
    await page.goto(`/forms/${formId}/responses?view=incomplete`);
    await expect(page.getByTestId("inmail-tag").first()).toHaveText("Answered in email");

    // Copied HTML on the form's own link: a normal response, with the
    // email in the hidden field, saved once the page is up.
    const copied = `copied-${tag}@example.com`;
    const other = await browser.newContext();
    const o = await other.newPage();
    await o.goto(`${liveLink}?a=10&email=${encodeURIComponent(copied)}`);
    await expect(o.getByText("Thanks. We saved your answer: 10")).toBeVisible();
    await expect(o.getByText("What's the main reason for your score?")).toBeVisible();
    const fromCopy = await eventually(
      async () =>
        (
          await admin
            .from("responses")
            .select("hidden_fields, answers(question_id, value)")
            .eq("form_id", formId)
            .contains("hidden_fields", { email: copied })
            .maybeSingle()
        ).data,
      (v) => (v?.answers?.length ?? 0) > 0,
    );
    expect(fromCopy?.answers).toEqual([{ question_id: "q_nps", value: 10 }]);
    await other.close();

    // A first question that can't go in an email: the toggle is greyed.
    const second = await createPublishedForm(owner, longTextFirst);
    await page.goto(`/forms/${second.formId}/share`);
    await page.getByRole("button", { name: "New send" }).click();
    await page.waitForURL(/\/share\/email\/[0-9a-f-]{36}$/);
    await expect(page.getByTestId("inmail-reason")).toHaveText(
      "Your first question must be a star rating, an opinion scale of up to 11 points, or yes or no.",
    );
    await expect(
      page.getByRole("switch", { name: "Put the first question in the email" }),
    ).toBeDisabled();
  } finally {
    await deleteUser(owner.userId);
  }
});
