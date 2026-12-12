import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { Json } from "@/lib/supabase/database.types";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  setPlan,
} from "./helpers";

/**
 * Phone fixes P1-7: the responses inbox on a phone. People first, with
 * who answered, when, and a line of what they said; New, Starred and
 * Unfinished chips; the answers first on a response; delete with Undo.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Workshop sign-up" },
  theme: {
    primaryColor: "#C93A23",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [
    {
      id: "q_name",
      type: "short_text",
      order: 0,
      label: "Your name",
      required: false,
      settings: {},
    },
    {
      id: "q_session",
      type: "single_select",
      order: 1,
      label: "Which session?",
      required: false,
      settings: {
        options: [
          { id: "o_am", label: "Morning, 10 AM" },
          { id: "o_pm", label: "Evening, 6 PM" },
        ],
      },
    },
    {
      id: "q_heard",
      type: "short_text",
      order: 2,
      label: "How did you hear about it?",
      required: false,
      settings: {},
    },
  ],
  logic: [],
} as unknown as FormSchemaV1;

async function respond(
  formId: string,
  answers: Record<string, unknown>,
  options: { finished?: boolean; seen?: boolean; minutesAgo?: number } = {},
) {
  const { finished = true, seen = false, minutesAgo = 5 } = options;
  const admin = adminClient();
  const { data: version } = await admin
    .from("form_versions")
    .select("id")
    .eq("form_id", formId)
    .eq("status", "published")
    .single();
  const at = new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const { data: r } = await admin
    .from("responses")
    .insert({ form_id: formId, form_version_id: version!.id, status: "in_progress" })
    .select("id")
    .single();
  await admin.from("answers").insert(
    Object.entries(answers).map(([question_id, value]) => ({
      response_id: r!.id,
      question_id,
      value: value as Json,
    })),
  );
  await admin
    .from("responses")
    .update(
      finished
        ? {
            status: "completed",
            completed_at: at,
            last_active_at: at,
            ending_id: "end",
            seen_at: seen ? at : null,
          }
        : { status: "partial", last_active_at: at, last_question_id: "q_session" },
    )
    .eq("id", r!.id);
  return r!.id;
}

test.describe("the responses inbox on a phone (P1-7)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;
  test.beforeEach(async () => {
    user = await createConfirmedUser("e2e-phone-inbox");
  });
  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("people first, new ones until opened, star, and delete with undo", async ({
    page,
  }, testInfo) => {
    // Two Undo windows (11 seconds of waiting) on top of the steps.
    test.setTimeout(60_000);
    const { formId } = await createPublishedForm(user, schema);
    await setPlan(user.userId, "starter");
    const anita = await respond(formId, {
      q_name: "Anita Kulkarni",
      q_session: "o_pm",
      q_heard: "Instagram",
    });
    await respond(
      formId,
      { q_name: "Dev Joshi", q_session: "o_am", q_heard: "A friend" },
      { seen: true, minutesAgo: 60 * 30 },
    );
    await respond(formId, { q_session: "o_am" }, { seen: true, minutesAgo: 90 });
    await respond(formId, { q_name: "Left early" }, { finished: false });

    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}/responses`);

    // The header: how many, how many new, and export.
    await expect(page.getByRole("heading", { name: "Responses" })).toBeVisible();
    await expect(page.getByText("3 in total, 1 new")).toBeVisible();
    await expect(page.getByRole("button", { name: "Download or export" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "People" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // The numbers are under Summary, not above the people.
    await expect(page.getByRole("region", { name: "Form performance" })).toBeHidden();
    // No desktop words on a phone.
    await expect(page.locator("main")).not.toContainText(/click a name/i, {
      useInnerText: true,
    });

    // Rows: who, when, and what they said; a new one says so.
    const list = page.getByRole("list", { name: "People who answered" });
    const first = list.getByRole("link").first();
    await expect(first).toContainText("Anita Kulkarni");
    await expect(first).toContainText(/\d+ min ago/);
    await expect(first).toContainText("Evening, 6 PM · Instagram");
    await expect(first).toContainText("new");
    await expect(list.getByRole("link", { name: /No name given/ })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("1-inbox.png") });

    // Chips: New, then Unfinished says where they stopped.
    const chips = page.getByRole("navigation", { name: "Which responses" });
    await chips.getByRole("link", { name: /^New/ }).click();
    await expect(list.getByRole("link")).toHaveCount(1);
    await chips.getByRole("link", { name: /^Unfinished/ }).click();
    await expect(list.getByRole("link").first()).toContainText(
      "Stopped at question 2 of 3",
    );
    await chips.getByRole("link", { name: "All" }).click();

    // Opening one: answers first, it's no longer new, and it can be starred.
    await list.getByRole("link", { name: /Anita Kulkarni/ }).click();
    await expect(page).toHaveURL(new RegExp(`/responses/${anita}$`));
    await expect(page.getByText("Instagram")).toBeVisible();
    await page.getByRole("button", { name: "Star" }).click();
    await expect(page.getByRole("button", { name: "Star" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("responses")
          .select("seen_at, starred_at")
          .eq("id", anita)
          .single();
        return Boolean(data?.seen_at && data.starred_at);
      })
      .toBe(true);
    await page.screenshot({ path: testInfo.outputPath("2-response.png") });

    // Starred shows it; delete is in the menu, with five seconds to undo.
    await page.goto(`/forms/${formId}/responses?show=starred`);
    await expect(list.getByRole("link")).toHaveCount(1);
    await list.getByRole("link", { name: /Anita Kulkarni/ }).click();
    await page.getByRole("button", { name: "More for this response" }).click();
    await page.getByRole("menuitem", { name: "Delete response" }).click();
    await expect(page.getByText("Response moved to Trash.")).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await page.waitForTimeout(6000);
    const { count } = await adminClient()
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("id", anita);
    expect(count).toBe(1);

    // Deleted for real once the five seconds pass.
    await list.getByRole("link", { name: /Anita Kulkarni/ }).click();
    await page.getByRole("button", { name: "More for this response" }).click();
    await page.getByRole("menuitem", { name: "Delete response" }).click();
    await expect(list.getByRole("link", { name: /Anita Kulkarni/ })).toHaveCount(0);
    await expect
      .poll(
        async () => {
          const { count: left } = await adminClient()
            .from("responses")
            .select("id", { count: "exact", head: true })
            .eq("id", anita);
          return left;
        },
        { timeout: 12_000 },
      )
      .toBe(0);
  });
});
