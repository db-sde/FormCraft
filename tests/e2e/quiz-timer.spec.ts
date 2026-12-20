import { test, expect, type Page } from "@playwright/test";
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
 * Quiz timer (P3 spec 49) through the running app: Start quiz on the
 * welcome screen, the countdown on the server's clock (a refresh keeps
 * the time left), the warnings, submitting at zero, a question's own
 * clock moving on and hiding Back, one window at a time, and an
 * extra-time link made on Share. Time passing is simulated by moving
 * the attempt's times on the server, then reloading.
 */
function quiz(timer: Record<string, unknown>, first: "choice" | "text" = "choice") {
  return {
    schemaVersion: 1,
    meta: { title: "Biology quiz: Cell structure", quizTimer: timer },
    theme: {
      primaryColor: "#2f5d50",
      backgroundColor: "#f7f5ef",
      fontFamily: "inter",
      buttonStyle: "rounded",
    },
    endings: [{ id: "end", title: "Your score", isDefault: true }],
    logic: [],
    questions: [
      {
        id: "w",
        type: "welcome_screen",
        order: 0,
        label: "Biology quiz",
        settings: { buttonLabel: "Start quiz" },
      },
      first === "text"
        ? {
            id: "q1",
            type: "short_text",
            order: 1,
            label: "Name the jelly inside the cell",
            settings: {},
          }
        : {
            id: "q1",
            type: "single_select",
            order: 1,
            label: "Which organelle makes ATP?",
            settings: {
              options: [
                { id: "q1a", label: "Ribosome" },
                { id: "q1b", label: "Mitochondrion", correct: true },
              ],
            },
          },
      {
        id: "q2",
        type: "single_select",
        order: 2,
        label: "Where are proteins made?",
        settings: {
          options: [
            { id: "q2a", label: "Ribosome", correct: true },
            { id: "q2b", label: "Vacuole" },
          ],
        },
      },
    ],
  } as unknown as FormSchemaV1;
}

async function attemptOf(formId: string) {
  const admin = adminClient();
  const { data } = await admin
    .from("quiz_attempts")
    .select("response_id, deadline_at, started_at, status, finalized_by, extra_factor")
    .eq("form_id", formId)
    .order("started_at", { ascending: false })
    .limit(1)
    .single();
  return data!;
}

/** The server's deadline moved to `secondsLeft` from now. */
async function leaveSeconds(formId: string, secondsLeft: number) {
  const attempt = await attemptOf(formId);
  const shift = Date.parse(attempt.deadline_at!) - (Date.now() + secondsLeft * 1000);
  const { error } = await adminClient()
    .from("quiz_attempts")
    .update({
      started_at: new Date(Date.parse(attempt.started_at) - shift).toISOString(),
      deadline_at: new Date(Date.now() + secondsLeft * 1000).toISOString(),
    })
    .eq("response_id", attempt.response_id);
  if (error) throw error;
}

const countdown = (page: Page) => page.locator('[data-fc="quiz-timer"]');

test.describe("quiz timer", () => {
  test("Start quiz, a refresh keeps the time, a warning, and submitting at zero", async ({
    page,
  }) => {
    const user = await createConfirmedUser("quiz-timer");
    try {
      const { formId, liveLink } = await createPublishedForm(
        user,
        quiz({ mode: "quiz", quizMinutes: 20, extra: { ask: true, factor: 1.5 } }),
      );
      await setPlan(user.userId, "starter");

      await page.goto(liveLink);
      await expect(
        page.getByText(
          "You have 20 minutes. The timer starts when you press Start quiz.",
        ),
      ).toBeVisible();
      await page.getByLabel("I need extra time (1.5x)").check();
      await expect(page.getByText("You have 30 minutes.")).toBeVisible();
      await page.getByRole("button", { name: "Start quiz" }).click();
      await expect(page.getByText("Which organelle makes ATP?")).toBeVisible();
      await expect(countdown(page)).toContainText(/(29:5\d|30:00)/);
      expect(await attemptOf(formId)).toMatchObject({ extra_factor: 1.5 });

      await page.getByText("Mitochondrion").click();
      await expect(page.getByText("Where are proteins made?")).toBeVisible();

      // 17 and a half minutes later, a refresh: the same question, about
      // 12:30 left.
      await leaveSeconds(formId, 12 * 60 + 30);
      await page.reload();
      await expect(page.getByText("Where are proteins made?")).toBeVisible();
      await expect(countdown(page)).toContainText(/12:(2\d|30)/);

      // Into the last minute: the warning, once.
      await leaveSeconds(formId, 63);
      await page.reload();
      await expect(page.getByText("1 minute left").first()).toBeVisible({
        timeout: 8_000,
      });

      // At zero what they have is submitted.
      await leaveSeconds(formId, 3);
      await page.reload();
      await expect(page.getByText("Time's up. Your answers were submitted.")).toBeVisible(
        {
          timeout: 15_000,
        },
      );
      const attempt = await attemptOf(formId);
      expect(attempt).toMatchObject({
        status: "submitted",
        finalized_by: "auto_browser",
      });
      const { data: response } = await adminClient()
        .from("responses")
        .select("status, timed_out")
        .eq("id", attempt.response_id)
        .single();
      expect(response).toEqual({ status: "completed", timed_out: true });
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("a question's own time moves on, keeps the answer and hides Back; one window at a time", async ({
    page,
    context,
  }) => {
    const user = await createConfirmedUser("quiz-question");
    try {
      const { formId, liveLink } = await createPublishedForm(
        user,
        quiz({ mode: "question", questionSeconds: 6, graceSeconds: 2 }, "text"),
      );
      await setPlan(user.userId, "starter");

      await page.goto(liveLink);
      await expect(page.getByText("Each question has 6 seconds.")).toBeVisible();
      await page.getByRole("button", { name: "Start quiz" }).click();
      await expect(page.getByText("Name the jelly inside the cell")).toBeVisible();
      await expect(page.locator('[data-fc="question-timer"]')).toBeVisible();
      await page.getByRole("textbox").fill("Cytoplasm");

      // Left at zero: on to the next one, with the answer kept.
      await expect(page.getByText("Where are proteins made?")).toBeVisible({
        timeout: 12_000,
      });
      await expect(
        page.getByText("Time's up on question 1. Your answer was saved."),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Back" })).toHaveCount(0);
      const { response_id } = await attemptOf(formId);
      await expect
        .poll(async () => {
          const { data } = await adminClient()
            .from("answers")
            .select("value")
            .eq("response_id", response_id)
            .eq("question_id", "q1")
            .maybeSingle();
          return data?.value;
        })
        .toBe("Cytoplasm");

      // A second tab of the same browser.
      const other = await context.newPage();
      await other.goto(liveLink);
      await expect(
        other.getByText("This quiz is already in progress in another window."),
      ).toBeVisible();
      await other.getByRole("button", { name: "Continue here" }).click();
      await expect(other.getByText("Where are proteins made?")).toBeVisible();
      await expect(page.getByText("This quiz moved to another window.")).toBeVisible();
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("the owner turns the timer on in the builder and makes an extra-time link", async ({
    page,
    browser,
  }) => {
    const user = await createConfirmedUser("quiz-links");
    try {
      const { formId, liveLink } = await createPublishedForm(
        user,
        quiz({ mode: "quiz", quizMinutes: 20, extra: { links: true, factor: 1.5 } }),
      );
      await setPlan(user.userId, "pro");
      await loginViaUI(page, user.email, user.password);

      // The builder's panel describes the timer.
      await page.goto(`/forms/${formId}?question=q1`);
      const panel = page.getByRole("region", { name: "Quiz timer" });
      await expect(panel.getByRole("radio", { name: "Whole quiz" })).toHaveAttribute(
        "aria-checked",
        "true",
      );
      await expect(panel.getByText("2 questions · 20 min for the quiz")).toBeVisible();

      // Share → Extra-time links.
      await page.goto(`/forms/${formId}/share`);
      const links = page.getByTestId("extra-time-links");
      await links.getByLabel("Person's name").fill("Farah Qureshi");
      await links.getByRole("combobox", { name: "Extra time" }).click();
      await page.getByRole("option", { name: "2x" }).click();
      await links.getByRole("button", { name: "Make link" }).click();
      const shown = await page.getByTestId("extra-time-link-url").textContent();
      expect(shown).toContain(`${liveLink}?xt=`);
      // On this server, whatever the app's own address is set to.
      const url = `${liveLink}?xt=${new URL(shown!).searchParams.get("xt")}`;

      // Farah gets 40 minutes.
      const farah = await browser.newContext();
      const farahPage = await farah.newPage();
      await farahPage.goto(url);
      await farahPage.getByRole("button", { name: "Start quiz" }).click();
      await expect(countdown(farahPage)).toContainText(/(39:5\d|40:00)/);
      expect(new URL(farahPage.url()).searchParams.has("xt")).toBe(false);
      await farahPage.getByText("Mitochondrion").click();
      await farahPage.getByText("Ribosome").click();
      await farahPage.getByRole("button", { name: "Submit" }).click();
      await expect(farahPage.getByText("Your score")).toBeVisible();
      await farah.close();

      const { response_id } = await attemptOf(formId);
      await page.goto(`/forms/${formId}/responses/${response_id}`);
      await expect(
        page.getByText("Extra time: 2x (link for Farah Qureshi)"),
      ).toBeVisible();

      // The same link can't start a second attempt.
      const again = await browser.newContext();
      const againPage = await again.newPage();
      await againPage.goto(url);
      // Said on the start screen, before Start (HF-116); Start then goes
      // ahead at the normal time.
      await expect(
        againPage.getByText("This extra-time link was already used or turned off."),
      ).toBeVisible();
      await againPage.getByRole("button", { name: "Start quiz" }).click();
      await expect(countdown(againPage)).toContainText(/(19:5\d|20:00)/);
      await again.close();
    } finally {
      await deleteUser(user.userId);
    }
  });
});
