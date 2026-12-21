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
 * Sending a survey to a contact list (P3 spec 40) through the running
 * app: a CSV import with its report, a send set up and confirmed from
 * Share, the cron sending personal links (to the fake email server),
 * a respondent answering from their link and showing as Completed,
 * one-click unsubscribe, and the Unsubscribe page.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "December NPS" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  hiddenFields: [{ name: "email" }, { name: "name" }],
  questions: [
    {
      id: "q_setup",
      type: "short_text",
      order: 1,
      label: "How was your setup?",
      required: true,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

type Sent = {
  to: string | string[];
  subject?: string;
  html?: string;
  headers?: Record<string, string>;
};
const inbox = async () =>
  (await (await fetch(`${process.env.RESEND_BASE_URL}/sent`)).json()) as Sent[];
const to = (e: Sent) => (Array.isArray(e.to) ? e.to[0] : e.to);

test("a list gets personal links, answers show up, and unsubscribing works", async ({
  page,
  browser,
  request,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const secret = process.env.CRON_SECRET;
  test.skip(!secret, "CRON_SECRET not set");
  const owner = await createConfirmedUser("surveys");
  const tag = owner.userId.slice(0, 8);
  const ananya = `ananya-${tag}@example.com`;
  const rahul = `rahul-${tag}@example.com`;
  try {
    const { formId } = await createPublishedForm(owner, schema);
    await setPlan(owner.userId, "pro");
    await loginViaUI(page, owner.email, owner.password);

    // A CSV with one bad row: imported with a report.
    await page.goto("/contacts");
    await page.getByRole("button", { name: "New list" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Active customers");
    await dialog.getByTestId("contacts-csv-file").setInputFiles({
      name: "customers.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        `Email,First name\n${ananya},Ananya\nnot-an-email,Bad\n${rahul},Rahul\n`,
      ),
    });
    // Rows count from 1 under the header (HF-109).
    await expect(dialog.getByTestId("contacts-csv-preview")).toHaveText(
      "2 to add, 1 skipped: not an email address (row 2).",
    );
    await dialog.getByLabel("I have permission to email these people").check();
    await dialog.getByRole("button", { name: "Import" }).click();
    await expect(dialog.getByTestId("contacts-import-report")).toHaveText(
      "2 added, 1 skipped: not an email address (row 2).",
    );
    await dialog.getByRole("button", { name: "Close", exact: true }).first().click();
    await expect(page.getByTestId("contacts-table").getByText(ananya)).toBeVisible();

    // Share → Email to a list → New send.
    await page.goto(`/forms/${formId}/share`);
    await page.getByRole("button", { name: "New send" }).click();
    await page.waitForURL(/\/share\/email\/[0-9a-f-]{36}$/);
    await expect(page.getByTestId("send-audience")).toHaveText("2 will get it.");
    await expect(page.getByTestId("send-usage")).toContainText("Today 0 of 1,000 sent");
    // Any time of day, so the test doesn't depend on the clock.
    await page.getByLabel("Window starts").selectOption("0");
    await page.getByLabel("Window ends").selectOption("1440");
    await page.getByRole("button", { name: "Review and send" }).click();
    await expect(page.getByRole("heading", { name: "Send to 2 people?" })).toBeVisible();
    await page.getByTestId("send-confirm").click();
    await expect(page.getByTestId("send-status")).toHaveText(/Sending/i);

    // The cron sends both invites.
    const run = await request.post("/api/cron/surveys", {
      headers: { Authorization: `Bearer ${secret}` },
    });
    expect(run.ok()).toBeTruthy();
    const mails = (await inbox()).filter((e) => [ananya, rahul].includes(to(e)!));
    expect(mails).toHaveLength(2);
    const forAnanya = mails.find((e) => to(e) === ananya)!;
    expect(forAnanya.subject).toBe("We'd like your feedback");
    expect(forAnanya.html).toContain(
      "This link is just for you. Please don't forward it.",
    );
    const link = /href="([^"]+\/i\/[A-Za-z0-9_-]{43})"/.exec(forAnanya.html ?? "")![1]!;

    // Ananya answers from her own link, signed out.
    const respondent = await browser.newContext();
    const r = await respondent.newPage();
    await r.goto(new URL(new URL(link).pathname, baseURL).toString());
    await r.getByRole("textbox").fill("Smooth");
    await r.keyboard.press("Enter");
    await expect(r.getByText("Thanks")).toBeVisible();
    // Opening it again says so.
    await r.goto(new URL(new URL(link).pathname, baseURL).toString());
    await expect(
      r.getByRole("heading", { name: "You've already answered. Thanks!" }),
    ).toBeVisible();
    await respondent.close();

    // Rahul unsubscribes in one click from his mail app.
    const forRahul = mails.find((e) => to(e) === rahul)!;
    const oneClick = /^<(.+)>$/.exec(forRahul.headers?.["List-Unsubscribe"] ?? "")![1]!;
    expect(forRahul.headers?.["List-Unsubscribe-Post"]).toBe(
      "List-Unsubscribe=One-Click",
    );
    const oneClickUrl = new URL(oneClick);
    const unsub = await request.post(
      new URL(oneClickUrl.pathname + oneClickUrl.search, baseURL).toString(),
      {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        data: "List-Unsubscribe=One-Click",
      },
    );
    expect(unsub.ok()).toBeTruthy();
    // His footer link says he's done.
    const page2 = /href="([^"]+\/u\/[^"]+)"/.exec(forRahul.html ?? "")![1]!;
    await page.goto(new URL(new URL(page2).pathname, baseURL).toString());
    await expect(
      page.getByRole("heading", { name: "You're unsubscribed." }),
    ).toBeVisible();
    await expect(page.getByText("You won't get more surveys from")).toBeVisible();

    // The owner sees who completed and who unsubscribed.
    await page.goto(`/forms/${formId}/share`);
    await page.locator('a[href*="/share/email/"]').first().click();
    await expect(page.getByRole("tab", { name: "Completed 1" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Unsubscribed 1" })).toBeVisible();
    const { data: contact } = await adminClient()
      .from("contacts")
      .select("status")
      .eq("email", rahul)
      .single();
    expect(contact?.status).toBe("unsubscribed");
  } finally {
    await deleteUser(owner.userId);
  }
});
