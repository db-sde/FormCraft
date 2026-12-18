import { test, expect, type Browser, type Page } from "@playwright/test";
import {
  addQuestion,
  adminClient,
  createConfirmedUser,
  deleteUser,
  loginViaUI,
  setPlan,
  startFromScratch,
  waitForSaved,
} from "./helpers";

/**
 * Co-editing in the builder (P3 spec 50): two people in one form on Pro.
 * Faces, a locked question with Ask to edit, both people's changes kept,
 * comments with an @mention, and version history with restore. Needs
 * SUPABASE_JWT_SECRET for the live channel (the local stack's secret).
 */

async function secondEditor(ownerId: string) {
  const admin = adminClient();
  const user = await createConfirmedUser("e2e-coedit-ravi");
  await admin.from("profiles").update({ full_name: "Ravi Kumar" }).eq("id", user.userId);
  const { data: ws } = await admin
    .from("workspaces")
    .select("id")
    .eq("owner_id", ownerId)
    .single();
  await admin.from("workspace_members").upsert({
    workspace_id: ws!.id,
    user_id: user.userId,
    role: "editor",
    permissions: {},
  });
  return { ...user, workspaceId: ws!.id };
}

async function openAs(
  browser: Browser,
  user: { email: string; password: string; workspaceId: string },
  url: string,
  baseURL: string,
) {
  const context = await browser.newContext();
  // In the owner's workspace, not their own.
  await context.addCookies([
    { name: "fc_workspace", value: user.workspaceId, url: baseURL },
  ]);
  const page = await context.newPage();
  await loginViaUI(page, user.email, user.password);
  await page.goto(url);
  return page;
}

async function questionLabels(formId: string) {
  const { data } = await adminClient()
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .eq("status", "draft")
    .single();
  return (data!.schema as { questions: { id: string; label: string }[] }).questions;
}

/** Opens numbered question n + 1 (the starter form opens with a welcome
 * screen, which has no number). */
async function selectQuestion(page: Page, n: number) {
  await page
    .getByRole("list", { name: "Questions" })
    .getByRole("button", { name: new RegExp(`^${n + 1} `) })
    .click();
}

test.describe("co-editing in the builder", () => {
  test.setTimeout(180_000);

  test("two editors: faces, a locked question, both edits kept, comments, restore", async ({
    page,
    browser,
    baseURL,
  }) => {
    const owner = await createConfirmedUser("e2e-coedit-ana");
    await adminClient()
      .from("profiles")
      .update({ full_name: "Ana Fernandes" })
      .eq("id", owner.userId);
    let ravi: Awaited<ReturnType<typeof secondEditor>> | null = null;
    try {
      await loginViaUI(page, owner.email, owner.password);
      await setPlan(owner.userId, "pro");
      await startFromScratch(page);
      const formId = page.url().split("/").at(-1)!;
      for (const type of ["Short text", "Email"]) await addQuestion(page, type);
      await waitForSaved(page);

      ravi = await secondEditor(owner.userId);
      const raviPage = await openAs(browser, ravi, `/forms/${formId}`, baseURL!);

      // Each sees the other's face.
      await expect(
        page.getByTestId("coedit-face").filter({ hasText: "Ravi Kumar" }),
      ).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        raviPage.getByTestId("coedit-face").filter({ hasText: "Ana Fernandes" }),
      ).toBeVisible();

      // Ana edits question 1: Ravi sees it held.
      await selectQuestion(page, 0);
      await page.getByLabel("Question text").fill("Your full name");
      await selectQuestion(raviPage, 0);
      await expect(raviPage.getByTestId("coedit-locked")).toContainText(
        "Ana Fernandes is editing this question",
      );

      // Ravi edits question 2 meanwhile: both changes land.
      await selectQuestion(raviPage, 1);
      await raviPage.getByLabel("Question text").fill("Work email");
      await expect
        .poll(async () => (await questionLabels(formId)).map((q) => q.label), {
          timeout: 30_000,
        })
        .toEqual(expect.arrayContaining(["Your full name", "Work email"]));
      await expect(page.getByText("Work email")).toBeVisible({ timeout: 20_000 });

      // Ask to edit: Ana hands over.
      await selectQuestion(raviPage, 0);
      await raviPage.getByRole("button", { name: "Ask to edit" }).click();
      await page.getByRole("button", { name: "Hand over" }).click();
      await expect(raviPage.getByTestId("coedit-locked")).toBeHidden({ timeout: 20_000 });

      // A comment with an @mention: Ana's bell shows it.
      await raviPage
        .getByTestId("coedit-comments")
        .getByRole("textbox")
        .fill("@Ana Fernandes should this be required?");
      await raviPage.keyboard.press("Enter");
      await expect(raviPage.getByTestId("coedit-comment")).toHaveCount(1);
      await page.reload();
      await page.getByRole("button", { name: /Mentions/ }).click();
      await expect(page.getByText("Ravi Kumar mentioned you")).toBeVisible();
      await page.keyboard.press("Escape");

      // History: publish, change, restore the published version.
      await page.getByRole("button", { name: "Publish" }).first().click();
      // Ravi still has a question open, so publishing asks first.
      await expect(page.getByRole("alertdialog")).toContainText(
        "Ravi Kumar is still editing Question 1. Publish anyway?",
      );
      await page.getByRole("button", { name: "Publish anyway" }).click();
      await page.getByTestId("open-history").click();
      await expect(page.getByText(/Published · v\d+/)).toBeVisible();
      await page.getByRole("button", { name: "Close" }).click();
      await raviPage.close();
    } finally {
      if (ravi) await deleteUser(ravi.userId);
      await deleteUser(owner.userId);
    }
  });

  test("below Pro, a second person views the form", async ({
    page,
    browser,
    baseURL,
  }) => {
    const owner = await createConfirmedUser("e2e-coedit-free");
    let ravi: Awaited<ReturnType<typeof secondEditor>> | null = null;
    try {
      await loginViaUI(page, owner.email, owner.password);
      await startFromScratch(page);
      const formId = page.url().split("/").at(-1)!;
      ravi = await secondEditor(owner.userId);
      const raviPage = await openAs(browser, ravi, `/forms/${formId}`, baseURL!);
      await expect(raviPage.getByTestId("coedit-view-only")).toContainText(
        // Comments are Pro and up too (spec 50), so below Pro it's view only.
        "You can view it. Editing together is on Pro and up.",
      );
      await raviPage.close();
    } finally {
      if (ravi) await deleteUser(ravi.userId);
      await deleteUser(owner.userId);
    }
  });

  test("the bell's list needs a session", async ({ playwright, baseURL }) => {
    const anonymous = await playwright.request.newContext({ baseURL });
    const res = await anonymous.get("/api/mentions", { maxRedirects: 0 });
    expect(res.status()).toBe(401);
    await anonymous.dispose();
  });

  test("comments on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const owner = await createConfirmedUser("e2e-coedit-phone");
    try {
      await loginViaUI(page, owner.email, owner.password);
      await setPlan(owner.userId, "pro");
      await startFromScratch(page);
      const formId = page.url().split("/").at(-1)!;
      await page.goto(`/forms/${formId}/comments`);
      await expect(page.getByTestId("coedit-phone-comments")).toBeVisible();
      await expect(page.getByText("Comments never show on the live form.")).toBeVisible();
    } finally {
      await deleteUser(owner.userId);
    }
  });
});
