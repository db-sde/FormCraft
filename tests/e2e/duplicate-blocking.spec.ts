import { test, expect, type Browser, type Page } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
} from "./helpers";

/**
 * Duplicate response blocking (P1 spec 8) through the running app: the
 * owner turns it on in Settings, a second enquiry with the same phone
 * number written another way gets the message page and nothing is
 * saved, the blocked attempt is listed (masked), and the owner, signed
 * in, can still send it twice.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Property enquiry" },
  theme: {},
  endings: [{ id: "end", title: "We'll be in touch", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_phone",
      type: "phone",
      order: 0,
      label: "WhatsApp number",
      required: true,
      settings: { defaultCountry: "IN" },
    },
    { id: "q_name", type: "short_text", order: 1, label: "Your name", settings: {} },
  ],
} as unknown as FormSchemaV1;

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

const MESSAGE =
  "We already have your enquiry, {{answer:q_name|friend}}. We'll call you soon.";

/** Answers the form; returns the page once it's past the phone step. */
async function enquire(page: Page, link: string, phone: string) {
  await page.goto(link);
  await page.getByRole("textbox").fill(phone);
  await page.getByRole("button", { name: "OK" }).click();
}

async function finish(page: Page) {
  await page.getByRole("textbox").fill("Priya");
  await page.getByRole("button", { name: /^Submit/ }).click();
}

async function asStranger(browser: Browser) {
  const context = await browser.newContext({ userAgent: BROWSER_UA });
  return { context, page: await context.newPage() };
}

test.describe("duplicate response blocking", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;

  test.beforeEach(async () => {
    user = await createConfirmedUser("e2e-dup");
  });

  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("owner turns it on; a repeat sees the message; the owner can test", async ({
    page,
    browser,
  }) => {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    await loginViaUI(page, user.email, user.password);

    // Settings → Duplicate responses.
    await page.goto(`/forms/${formId}/settings?section=duplicates`);
    const panel = page.getByTestId("duplicate-blocking");
    await panel.getByRole("switch", { name: "Block duplicate responses" }).click();
    await expect(
      panel.getByRole("radio", { name: /Same answer to a question/ }),
    ).toBeChecked();
    await expect(panel.getByLabel("Question to match")).toHaveValue("q_phone");
    await expect(panel).toContainText("Not listed: “Your name” (not required");
    await expect(panel).toContainText("Compared as +919822012345");
    await panel.getByLabel("What they see").fill(MESSAGE);
    await panel.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved. It applies straight away.")).toBeVisible();
    const { data: form } = await adminClient()
      .from("forms")
      .select("duplicate_blocking")
      .eq("id", formId)
      .single();
    expect(form?.duplicate_blocking).toMatchObject({
      method: "answer",
      questionId: "q_phone",
      window: "all",
    });

    // A first enquiry goes through.
    const first = await asStranger(browser);
    await enquire(first.page, liveLink, "+91 98220 12345");
    await finish(first.page);
    await expect(
      first.page.getByRole("heading", { name: "We'll be in touch" }),
    ).toBeVisible();
    await first.context.close();

    // The "Blocked repeats" filter is there before anything is blocked
    // (decision D-13), and says so.
    await page.goto(`/forms/${formId}/responses`);
    await page.getByRole("button", { name: /Blocked repeats/ }).click();
    await page.getByRole("menuitem", { name: "Blocked repeats (last 30 days)" }).click();
    await expect(page.getByTestId("blocked-repeats-list")).toContainText(
      "No blocked repeats in the last 30 days",
    );

    // The same number written another way, from another browser: the
    // message page, in place of the form, as soon as they move on.
    const second = await asStranger(browser);
    await enquire(second.page, liveLink, "098220 12345");
    await expect(second.page.getByTestId("form-closed")).toContainText(
      "We already have your enquiry, friend. We'll call you soon.",
    );
    await second.context.close();

    await expect
      .poll(async () => {
        const { count } = await adminClient()
          .from("responses")
          .select("id", { count: "exact", head: true })
          .eq("form_id", formId);
        return count;
      })
      .toBe(1);

    // Listed for the owner, masked, under Responses.
    await page.goto(`/forms/${formId}/responses?blocked=1`);
    const list = page.getByTestId("blocked-repeats-list");
    await expect(list).toContainText("1 blocked repeat in the last 30 days");
    await expect(list).toContainText("+91 98•••••345");
    await expect(list).not.toContainText("9822012345");

    // The owner, signed in, can send the same number twice to test.
    for (let i = 0; i < 2; i += 1) {
      await enquire(page, liveLink, "98220 12345");
      await finish(page);
      await expect(
        page.getByRole("heading", { name: "We'll be in touch" }),
      ).toBeVisible();
    }
  });

  test("Same browser stops a second visit as the form loads", async ({ browser }) => {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    await adminClient()
      .from("forms")
      .update({ duplicate_blocking: { method: "browser", window: "all" } })
      .eq("id", formId);
    const visitor = await asStranger(browser);
    await enquire(visitor.page, liveLink, "9000012345");
    await finish(visitor.page);
    await expect(
      visitor.page.getByRole("heading", { name: "We'll be in touch" }),
    ).toBeVisible();

    await visitor.page.goto(liveLink);
    await expect(visitor.page.getByTestId("form-closed")).toContainText(
      "We already have your response. Thank you!",
    );
    await expect(visitor.page.getByRole("textbox")).toHaveCount(0);
    await visitor.context.close();

    // A different browser still gets the form.
    const other = await asStranger(browser);
    await other.page.goto(liveLink);
    await expect(other.page.getByRole("textbox")).toBeVisible();
    await other.context.close();
  });
});
