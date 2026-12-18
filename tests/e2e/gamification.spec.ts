import { test, expect } from "@playwright/test";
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
 * Gamification (P3 spec 58) through the running app: points and badges
 * while answering, the wheel at the end with its code, the owner's
 * Rewards settings (Setup, Prizes and plays) and the CSV export, the
 * prize terms page and the reward retry route.
 */
const survey = {
  schemaVersion: 1,
  meta: { title: "Coffee survey" },
  theme: {},
  endings: [
    {
      id: "end",
      title: "Thanks!",
      description: "You won {{reward.prize}}. Code: {{reward.code}}",
      isDefault: true,
    },
  ],
  logic: [],
  questions: [
    {
      id: "q1",
      type: "short_text",
      order: 1,
      label: "Favourite drink?",
      required: true,
      settings: {},
    },
    { id: "q2", type: "long_text", order: 2, label: "Anything else?", settings: {} },
    {
      id: "q3",
      type: "email",
      order: 3,
      label: "Your email",
      required: true,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

async function addGame(formId: string, workspaceId: string) {
  const admin = adminClient();
  const { data: game } = await admin
    .from("reward_games")
    .insert({
      workspace_id: workspaceId,
      form_id: formId,
      kind: "wheel",
      limit_by: "email",
      points: {
        on: true,
        perAnswer: 10,
        optionalBonus: 5,
        finish: 20,
        badges: [
          {
            id: "first",
            name: "First sip",
            emoji: "🌱",
            milestone: "first_answer",
            on: true,
          },
          { id: "done", name: "Done", emoji: "🏁", milestone: "finished", on: true },
        ],
      },
      promoter_name: "Brew & Co Ltd",
      promoter_address: "12 High Street, Leeds",
      legal_ack_at: new Date().toISOString(),
      legal_ack_name: "Owner",
      live_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  await admin.from("reward_prizes").insert(
    [
      {
        workspace_id: workspaceId,
        game_id: game!.id,
        label: "15% off",
        chance_bp: 10_000,
        code_mode: "fixed",
        fixed_code: "BREW15",
        position: 0,
      },
      {
        workspace_id: workspaceId,
        game_id: game!.id,
        label: "No prize this time",
        chance_bp: 0,
        is_no_prize: true,
        position: 1,
      },
      // Rows leave out different columns: let each take its default.
    ],
    { defaultToNull: false },
  );
}

test.describe("gamification", () => {
  test("points while answering, the wheel at the end, and the owner's plays", async ({
    page,
    browser,
  }) => {
    const user = await createConfirmedUser("gamification");
    try {
      const { formId, liveLink } = await createPublishedForm(user, survey);
      await setPlan(user.userId, "pro");
      const { data: form } = await adminClient()
        .from("forms")
        .select("workspace_id")
        .eq("id", formId)
        .single();
      await addGame(formId, form!.workspace_id);

      const respondent = await browser.newPage();
      await respondent.emulateMedia({ reducedMotion: "reduce" });
      await respondent.goto(liveLink);
      await respondent.getByRole("textbox").first().fill("Flat white");
      await respondent.keyboard.press("Enter");
      await expect(respondent.getByTestId("points-counter")).toHaveText(/10 pts/);
      await expect(respondent.getByTestId("badge-toast")).toContainText("First sip");
      await respondent.getByRole("textbox").first().fill("More oat milk");
      await respondent.keyboard.press("Enter");
      await expect(respondent.getByTestId("points-counter")).toHaveText(/25 pts/);
      await respondent.getByRole("textbox").first().fill("ana@example.com");
      const submit = respondent.getByRole("button", { name: /submit/i });
      await submit.click();

      // The wheel: spin, then (reduced motion) the result fades in.
      await expect(respondent.getByTestId("reward-game")).toBeVisible({
        timeout: 15_000,
      });
      await respondent.getByTestId("reward-spin").click();
      await expect(respondent.getByTestId("reward-result")).toContainText("15% off");
      await expect(respondent.getByTestId("reward-code")).toContainText("BREW15");
      await expect(respondent.getByTestId("game-earned")).toContainText("55");
      await expect(respondent.getByText("Code: BREW15")).toBeVisible();
      // The terms open in a new tab, so the prize stays on screen.
      const [terms] = await Promise.all([
        respondent.context().waitForEvent("page"),
        respondent.getByRole("link", { name: "Prize terms and chances" }).click(),
      ]);
      await expect(
        terms.getByRole("heading", { name: "Prize terms and chances" }),
      ).toBeVisible();
      await expect(terms.getByTestId("prize-terms")).toContainText("Brew & Co Ltd");

      const { data: saved } = await adminClient()
        .from("responses")
        .select("id, game_points, badges")
        .eq("form_id", formId)
        .eq("status", "completed")
        .single();
      expect(saved).toMatchObject({ game_points: 55, badges: ["first", "done"] });

      // The retry route (only the browser that answered) returns the same play.
      const retry = await respondent.request.post(`/api/responses/${saved!.id}/reward`, {
        data: {},
      });
      expect(retry.ok()).toBe(true);
      expect((await retry.json()).reward).toMatchObject({
        status: "played",
        code: "BREW15",
      });
      await respondent.close();

      // A second play with the same email is refused.
      const again = await browser.newPage();
      await again.goto(liveLink);
      await again.getByRole("textbox").first().fill("Latte");
      await again.keyboard.press("Enter");
      await again.keyboard.press("Enter");
      await again.getByRole("textbox").first().fill("ana@example.com");
      await again.getByRole("button", { name: /submit/i }).click();
      await expect(again.getByTestId("reward-message")).toHaveText(
        "You've already played with this email.",
      );
      await again.close();

      // The owner: Setup with the wheel preview, then Prizes and plays.
      await loginViaUI(page, user.email, user.password);
      await page.goto(`/forms/${formId}/settings?section=rewards`);
      await expect(page.getByTestId("rewards-panel")).toBeVisible();
      await expect(page.getByTestId("chance-total")).toHaveText("Total 100%");
      await page.getByTestId("prize-chance").first().fill("96.5");
      await expect(page.getByTestId("chance-total")).toContainText("add 3.5%");
      await page.goto(`/forms/${formId}/settings?section=rewards&tab=prizes`);
      await expect(page.getByTestId("reward-plays")).toContainText("ana@example.com");
      await expect(page.getByTestId("legal-tick")).toBeChecked();
      const csv = await page.request.get(`/api/forms/${formId}/reward-plays.csv`);
      expect(csv.ok()).toBe(true);
      expect(await csv.text()).toContain("15% off,BREW15");
    } finally {
      await deleteUser(user.userId);
    }
  });
});
