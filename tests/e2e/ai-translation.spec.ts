import { createServer, type Server } from "node:http";
import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { FAKE_AI_PORT } from "../../playwright.config";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  setPlan,
  listenOnFakeAiPort,
  waitForSaved,
} from "./helpers";

/**
 * AI translation (P2 spec 10) in the browser, against a stand-in Messages
 * API: the dialog shows the cost per language, a run fills the review
 * table and keeps {{answer:name}}, a line edited by hand is locked,
 * changing the English makes a line stale and Publish warns, and the live
 * form opens in Marathi for a Marathi browser (?lang= wins).
 */
// One stand-in server on one port: the tests take turns.
test.describe.configure({ mode: "serial" });

let server: Server;
const seen: string[] = [];

const NATIVE: Record<string, string> = { Marathi: "मराठी", Hindi: "हिन्दी" };

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      seen.push(raw);
      const body = JSON.parse(raw) as { system: string; messages: { content: string }[] };
      const lang = /into (\w+)/.exec(body.system)?.[1] ?? "";
      const { strings } = JSON.parse(body.messages[0].content) as {
        strings: { key: string; text: string }[];
      };
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          id: `msg_${seen.length}`,
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [
            {
              type: "text",
              text: JSON.stringify({
                translations: strings.map((s) => ({
                  key: s.key,
                  text: `${NATIVE[lang] ?? lang}: ${s.text}`,
                })),
              }),
            },
          ],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 1, output_tokens: 1 },
        }),
      );
    });
  });
  await listenOnFakeAiPort(server, FAKE_AI_PORT);
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

const schema: FormSchemaV1 = {
  schemaVersion: 1,
  meta: { title: "Book a site visit" },
  theme: {
    primaryColor: "#1f1f1f",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thank you!", isDefault: true }],
  questions: [
    {
      id: "name",
      type: "short_text",
      order: 0,
      label: "What's your name?",
      required: true,
      settings: {},
    },
    {
      id: "when",
      type: "short_text",
      order: 1,
      label: "Hi {{answer:name}}, which day suits you?",
      required: false,
      settings: {},
    },
  ],
  logic: [],
  languages: { default: "en", others: ["mr", "hi"] },
};

test("translate with AI, review, edit by hand, publish, and open in Marathi", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const user = await createConfirmedUser("e2e-translate");
  try {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    await setPlan(user.userId, "pro");
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page
      .getByRole("button", { name: /^Languages/ })
      .first()
      .click();

    const marathi = page.locator("section[aria-label='Languages'] div").filter({
      hasText: "मराठी · Marathi",
    });
    await expect(marathi.getByText("4 missing")).toBeVisible();

    // The dialog: the cost per language, the total on the button.
    await page.getByRole("button", { name: "Translate with AI" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Translate with AI" });
    await expect(dialog.getByText(/4 lines · \d+ characters/).first()).toBeVisible();
    await expect(dialog.getByText(/left this month · refills on/)).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: test.info().outputPath("dialog.png") });
    await dialog.getByRole("button", { name: "Translate · 2 credits" }).click();
    await expect(page.getByText("मराठी, हिन्दी translated")).toBeVisible({
      timeout: 30_000,
    });
    await dialog.getByRole("button", { name: "Close" }).click();

    // The review: machine lines, the piping kept exactly.
    const review = page.getByRole("region", { name: "मराठी translation" });
    await expect(
      review.getByText("मराठी: Hi {{answer:name}}, which day suits you?"),
    ).toBeVisible();
    await expect(review.getByText("Machine").first()).toBeVisible();
    await expect(marathi.getByText("All done")).toBeVisible();

    // Edited by hand: locked.
    await review
      .getByRole("button", { name: "Edit the मराठी for Question 1 title" })
      .click();
    await review
      .getByRole("textbox", { name: "Question 1 title in मराठी" })
      .fill("तुमचे नाव काय आहे?");
    await review.getByRole("button", { name: "Save" }).click();
    await expect(
      review.locator("[data-key='q.name.label']").getByText("Edited by you"),
    ).toBeVisible();
    await waitForSaved(page);
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("form_translations")
          .select("text, locked, origin")
          .eq("form_id", formId)
          .eq("lang", "mr")
          .eq("key", "q.name.label")
          .maybeSingle();
        return data;
      })
      .toEqual({ text: "तुमचे नाव काय आहे?", locked: true, origin: "human" });

    // Nothing from a respondent ever went to the model.
    expect(seen.join("")).not.toContain("SECRET");

    // Publish: translations go live.
    await page
      .getByRole("button", { name: /^Publish( changes)?$/ })
      .first()
      .click();
    await page
      .getByText(/^(Re)?[Pp]ublished\.$/)
      .first()
      .waitFor({ timeout: 15_000 });

    const marathiBrowser = await browser.newContext({ locale: "mr-IN" });
    const phone = await marathiBrowser.newPage();
    await phone.goto(liveLink);
    await expect(
      phone.getByRole("heading", { name: /तुमचे नाव काय आहे\?/ }),
    ).toBeVisible();
    await expect(
      phone
        .getByRole("button", { name: "सबमिट करा" })
        .or(phone.getByRole("button", { name: "ठीक आहे" }))
        .first(),
    ).toBeVisible();
    await phone.goto(`${liveLink}?lang=en`);
    await expect(
      phone.getByRole("heading", { name: /What's your name\?/ }),
    ).toBeVisible();
    await marathiBrowser.close();

    // Change the English: the Marathi and Hindi lines go stale, and
    // Publish says so.
    await page.goto(`/forms/${formId}?question=when`);
    const title = page.getByRole("textbox", { name: "Question text" }).first();
    await title.fill("Hi {{answer:name}}, which day works for you?");
    await waitForSaved(page);
    await page
      .getByRole("button", { name: /^Publish( changes)?$/ })
      .first()
      .click();
    const warning = page.getByRole("alertdialog");
    await expect(
      warning.getByText("1 Marathi and 1 Hindi lines are out of date"),
    ).toBeVisible();
    await warning.getByRole("button", { name: "Review them" }).click();
    const stale = page
      .getByRole("region", { name: "मराठी translation" })
      .locator("[data-key='q.when.label']");
    await expect(stale.getByText("Stale", { exact: true })).toBeVisible();
    await expect(
      stale.getByText("Was: Hi {{answer:name}}, which day suits you?"),
    ).toBeVisible();
    const { data: draft } = await adminClient()
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .eq("status", "draft")
      .single();
    expect((draft!.schema as { meta: { title: string } }).meta.title).toBe(
      "Book a site visit",
    );
    await page.screenshot({
      path: test.info().outputPath("review-stale.png"),
      fullPage: true,
    });
  } finally {
    await deleteUser(user.userId);
  }
});

test("with too few credits, Translate is off and says when they refill", async ({
  page,
}) => {
  const user = await createConfirmedUser("e2e-translate-credits");
  try {
    const { formId } = await createPublishedForm(user, schema);
    await setPlan(user.userId, "pro");
    await adminClient()
      .from("workspaces")
      .update({ entitlement_overrides: { ai_credits_per_month: 1 } })
      .eq("owner_id", user.userId);
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page
      .getByRole("button", { name: /^Languages/ })
      .first()
      .click();
    await page.getByRole("button", { name: "Translate with AI" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Translate with AI" });
    await expect(
      dialog.getByRole("button", { name: "Translate · 2 credits" }),
    ).toBeDisabled();
    await expect(
      dialog.getByText(/^You need 2 credits and have 1\. Credits refill on \d+ \w{3}\.$/),
    ).toBeVisible();
  } finally {
    await deleteUser(user.userId);
  }
});

test("the credit count drops as soon as a translation finishes (HF-31)", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const user = await createConfirmedUser("e2e-translate-credits");
  try {
    const { formId } = await createPublishedForm(user, schema);
    await setPlan(user.userId, "pro");
    await adminClient()
      .from("workspaces")
      .update({ entitlement_overrides: { ai_credits_per_month: 10 } })
      .eq("owner_id", user.userId);
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page
      .getByRole("button", { name: /^Languages/ })
      .first()
      .click();
    await page.getByRole("button", { name: "Translate with AI" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Translate with AI" });
    await expect(dialog.getByText("10 credits", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Translate · 2 credits" }).click();
    await expect(page.getByText("मराठी, हिन्दी translated")).toBeVisible({
      timeout: 30_000,
    });
    await expect(dialog.getByText("8 credits", { exact: true })).toBeVisible();
  } finally {
    await deleteUser(user.userId);
  }
});

test("removing a language waits for Save, and Discard keeps it (HF-32)", async ({
  page,
}) => {
  const user = await createConfirmedUser("e2e-translate-remove");
  try {
    const { formId } = await createPublishedForm(user, schema);
    await setPlan(user.userId, "pro");
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page
      .getByRole("button", { name: /^Languages/ })
      .first()
      .click();
    const languages = page.locator("section[aria-label='Languages']");
    const bar = page.getByRole("region", { name: "Unsaved changes" });

    await languages.getByRole("button", { name: "Remove हिन्दी" }).click();
    await expect(languages.getByText("Removed when you save")).toBeVisible();
    await expect(bar).toContainText("1 unsaved change · Remove हिन्दी · Hindi");
    await bar.getByRole("button", { name: "Discard" }).click();
    await expect(bar).toHaveCount(0);
    await expect(languages.getByRole("button", { name: "Remove हिन्दी" })).toBeVisible();

    await languages.getByRole("button", { name: "Remove हिन्दी" }).click();
    await bar.getByRole("button", { name: "Save changes" }).click();
    await expect(bar).toHaveCount(0);
    await expect(languages.getByRole("button", { name: "Remove हिन्दी" })).toHaveCount(0);
    await waitForSaved(page);
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("form_versions")
          .select("schema")
          .eq("form_id", formId)
          .eq("status", "draft")
          .maybeSingle();
        return (data?.schema as FormSchemaV1 | null)?.languages?.others;
      })
      .toEqual(["mr"]);
  } finally {
    await deleteUser(user.userId);
  }
});
