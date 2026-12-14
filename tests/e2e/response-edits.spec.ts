import { test, expect, type Page } from "@playwright/test";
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
 * Respondents edit their answers after submitting (P2 spec 6) through
 * the running app: the owner turns it on, the link on the ending page and
 * in the confirmation email, a locked answer, "Update response", the
 * owner's "Edited 1 time" and version history, response.updated queued
 * with version 2, a second window refused (409), a locked change through
 * the API (422), an expired link, no Referer from the edit page, and quiz
 * forms greyed out.
 */
const theme = {
  primaryColor: "#0f172a",
  backgroundColor: "#ffffff",
  fontFamily: "inter",
  buttonStyle: "rounded",
};
const questions = [
  {
    id: "q_name",
    type: "short_text",
    order: 0,
    label: "Your name",
    required: true,
    settings: {},
  },
  {
    id: "q_email",
    type: "email",
    order: 1,
    label: "Email",
    required: true,
    settings: {},
  },
  {
    id: "q_diet",
    type: "single_select",
    order: 2,
    label: "Food on the trek",
    required: true,
    settings: {
      options: [
        { id: "veg", label: "Vegetarian" },
        { id: "any", label: "Anything" },
      ],
    },
  },
];
const form = (layout: "classic" | "conversational") =>
  ({
    schemaVersion: 1,
    meta: { title: "Rajmachi trek", layout },
    theme,
    endings: [{ id: "end", title: "See you on the trail", isDefault: true }],
    logic: [],
    questions,
  }) as unknown as FormSchemaV1;

const EDITS = {
  enabled: true,
  viaEnding: true,
  viaEmail: false,
  window: "7d",
  locked: ["q_email"],
  notify: false,
  integrations: true,
};

async function submitClassic(page: Page, link: string, name: string, email: string) {
  await page.goto(link);
  await page.getByRole("textbox", { name: "Your name" }).fill(name);
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("radio", { name: "Vegetarian" }).click();
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByRole("heading", { name: "See you on the trail" })).toBeVisible();
  const url = await page.getByLabel("Your edit link").inputValue();
  expect(url).toMatch(/\/e\/[A-Za-z0-9_-]{43}$/);
  return url;
}

test.describe("respondent edits", () => {
  let user: { userId: string; email: string; password: string };

  test.beforeEach(async () => {
    user = await createConfirmedUser("edits");
  });
  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("turned on in Settings; edited from the ending and the email; history for the owner", async ({
    page,
    browser,
  }) => {
    const { formId, liveLink } = await createPublishedForm(user, form("classic"));
    await setPlan(user.userId, "starter");
    const admin = adminClient();
    // Confirmation emails to the Email question, so the link can go by email.
    await admin
      .from("confirmation_emails")
      .insert({ form_id: formId, enabled: true, recipient_question_id: "q_email" });
    // A webhook that asked for edits (a blocked address: nothing is sent,
    // the delivery is queued).
    await admin.from("webhook_endpoints").insert({
      form_id: formId,
      url: "https://127.0.0.1/hook",
      signing_secret: "whsec_e2e_edits",
      config: { events: ["response.updated"] } as Json,
    });

    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}/settings?section=edits`);
    const panel = page.getByTestId("response-edits");
    await panel.getByRole("switch", { name: "Let people edit their response" }).click();
    await expect(panel.getByText("always locked: it receives the link")).toBeVisible();
    await panel.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved. It applies straight away.")).toBeVisible();

    // The respondent.
    const visitor = await browser.newContext();
    const respondent = await visitor.newPage();
    const url = await submitClassic(respondent, liveLink, "Asha", "asha@example.com");
    await expect(
      respondent.getByText("Keep this link to change your answers"),
    ).toBeVisible();

    // …and the same link in the confirmation email.
    await expect
      .poll(async () => {
        const sent = (await (
          await fetch(`${process.env.RESEND_BASE_URL}/sent`)
        ).json()) as {
          to: string | string[];
          text?: string;
        }[];
        return sent.some(
          (m) =>
            [m.to].flat().includes("asha@example.com") &&
            (m.text ?? "").includes(`Keep this link to change your answers: ${url}`),
        );
      })
      .toBe(true);

    // The edit page: no Referer leaves it.
    const referers: string[] = [];
    respondent.on("request", (r) => {
      const referer = r.headers()["referer"];
      if (referer) referers.push(referer);
    });
    const opened = await respondent.goto(new URL(url).pathname);
    expect(opened?.headers()["referrer-policy"]).toBe("no-referrer");
    await expect(respondent.getByText(/You're editing your response from/)).toBeVisible();
    await expect(respondent.getByRole("textbox", { name: "Your name" })).toHaveValue(
      "Asha",
    );
    await expect(respondent.getByText("asha@example.com")).toBeVisible();
    await expect(respondent.getByText("This can't be changed")).toBeVisible();
    await expect(respondent.getByRole("radio", { name: "Vegetarian" })).toBeChecked();
    await respondent.getByRole("radio", { name: "Anything" }).click();
    await respondent.getByRole("button", { name: "Update response" }).click();
    await expect(respondent.getByTestId("changes-saved")).toHaveText(
      "Your changes are saved",
    );
    await expect(
      respondent.getByRole("heading", { name: "See you on the trail" }),
    ).toBeVisible();
    expect(referers.filter((r) => r.includes("/e/"))).toEqual([]);
    await visitor.close();

    const { data: response } = await admin
      .from("responses")
      .select("id, version, edit_count")
      .eq("form_id", formId)
      .single();
    expect(response).toMatchObject({ version: 2, edit_count: 1 });
    // response.updated, with the version and what changed.
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("webhook_deliveries")
          .select("payload")
          .eq("response_id", response!.id)
          .eq("event_type", "response.updated");
        return data?.map((d) => {
          const p = d.payload as { version: number; changed: string[]; answers: Json };
          return { version: p.version, changed: p.changed, answers: p.answers };
        });
      })
      .toEqual([
        {
          version: 2,
          changed: ["q_diet"],
          answers: { q_name: "Asha", q_email: "asha@example.com", q_diet: "any" },
        },
      ]);

    // The owner sees the newest answers, the tag and the history.
    await page.goto(`/forms/${formId}/responses`);
    await expect(page.getByTestId("edited-tag")).toBeVisible();
    await page.goto(`/forms/${formId}/responses/${response!.id}`);
    await expect(page.getByTestId("edited-count")).toContainText("Edited 1 time");
    const history = page.getByTestId("response-edits");
    await expect(history.getByText("Respondent")).toBeVisible();
    await expect(history.locator("del")).toHaveText("Vegetarian");
    await expect(history.locator("b", { hasText: "Anything" })).toBeVisible();

    // CSV: when it was last edited, and how often.
    const csv = await (await page.request.get(`/api/forms/${formId}/export.csv`)).text();
    const [header, row] = csv.replace(/^﻿/, "").split(/\r?\n/);
    expect(header).toContain("Last edited at (UTC)");
    expect(header).toContain("Edit count");
    const cells = row.split(",");
    expect(cells[header.split(",").indexOf("Edit count")]).toBe("1");

    // "Stop edits": the link shows the expired page.
    await history.getByRole("button", { name: "Stop edits" }).click();
    await expect(
      page.getByText("Edits stopped. Their link no longer works."),
    ).toBeVisible();
    const after = await browser.newPage();
    await after.goto(new URL(url).pathname);
    await expect(
      after.getByRole("heading", { name: "This link has expired" }),
    ).toBeVisible();
    await expect(after.getByRole("textbox", { name: "Your name" })).toHaveCount(0);
    await after.close();
  });

  test("a second window gets 409, a locked change 422, and an old link expires", async ({
    browser,
  }) => {
    const { formId, liveLink } = await createPublishedForm(user, form("conversational"));
    await setPlan(user.userId, "starter");
    const admin = adminClient();
    await admin
      .from("forms")
      .update({ response_edits: EDITS as Json })
      .eq("id", formId);

    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(liveLink);
    await page.getByRole("textbox").fill("Ravi");
    await page.keyboard.press("Enter");
    await page.getByRole("textbox").fill("ravi@example.com");
    await page.keyboard.press("Enter");
    await page.getByRole("radio", { name: "Vegetarian" }).click();
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(
      page.getByRole("heading", { name: "See you on the trail" }),
    ).toBeVisible();
    const url = await page.getByLabel("Your edit link").inputValue();
    const path = new URL(url).pathname;
    const token = path.split("/").pop()!;

    // Two windows on the same link.
    const first = await context.newPage();
    const second = await context.newPage();
    for (const p of [first, second]) {
      await p.goto(path);
      await expect(p.getByText(/You're editing your response from/)).toBeVisible();
    }
    for (const [p, choice] of [
      [first, "Anything"],
      [second, "Vegetarian"],
    ] as const) {
      await p.getByRole("textbox").fill(p === first ? "Ravi K" : "Ravi S");
      await p.keyboard.press("Enter");
      // The locked email: shown, not asked.
      await expect(p.getByText("ravi@example.com")).toBeVisible();
      await expect(p.getByText("This can't be changed")).toBeVisible();
      await p.getByRole("button", { name: "OK" }).click();
      await p.getByRole("radio", { name: choice }).click();
      await p.getByRole("button", { name: "Update response" }).click();
    }
    await expect(first.getByTestId("changes-saved")).toBeVisible();
    await expect(
      second.getByText(
        "This response was changed in another window. Reload to see the latest answers.",
      ),
    ).toBeVisible();
    const { data: own } = await admin
      .from("responses")
      .select("id, answers(question_id, value)")
      .eq("form_id", formId)
      .single();
    expect(own!.answers.find((a) => a.question_id === "q_name")?.value).toBe("Ravi K");

    // Changing a locked answer through the API.
    const locked = await page.request.post("/api/responses/edit", {
      data: {
        token,
        version: 2,
        answers: { q_name: "Ravi K", q_email: "other@example.com", q_diet: "any" },
      },
    });
    expect(locked.status()).toBe(422);
    expect((await locked.json()).error.code).toBe("locked_changed");

    // Past its window.
    await admin
      .from("responses")
      .update({ edit_expires_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("form_id", formId);
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: "This link has expired" }),
    ).toBeVisible();
    await expect(page.getByText("You can no longer change this response.")).toBeVisible();
    await context.close();
  });

  test("quiz forms show it greyed out, with the reason", async ({ page }) => {
    const quiz = {
      ...form("classic"),
      questions: [
        {
          id: "q1",
          type: "single_select",
          order: 0,
          label: "2 + 2?",
          required: true,
          settings: {
            options: [
              { id: "a", label: "4", correct: true },
              { id: "b", label: "5" },
            ],
          },
        },
      ],
    } as unknown as FormSchemaV1;
    const { formId } = await createPublishedForm(user, quiz);
    await setPlan(user.userId, "starter");
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}/settings?section=edits`);
    const panel = page.getByTestId("response-edits");
    await expect(
      panel.getByRole("switch", { name: "Let people edit their response" }),
    ).toBeDisabled();
    await expect(panel.getByText(/Not on quiz and score forms/)).toBeVisible();
  });
});
