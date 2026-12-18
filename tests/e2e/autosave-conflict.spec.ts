import { test, expect, type Page } from "@playwright/test";
import {
  addQuestion,
  adminClient,
  createConfirmedUser,
  deleteUser,
  loginViaUI,
  startFromScratch,
  waitForSaved,
} from "./helpers";

/**
 * QA FC17-B01 / B02: the builder's autosave on a slow or flaky network.
 * Adding questions quickly once showed "Edited elsewhere" (a save whose
 * reply was lost, retried with the old revision, was refused as someone
 * else's edit) or stuck on "Still saving…" (saves queued behind the
 * page's other server actions). Every question must be kept, and a real
 * edit from another tab must still be caught.
 */
const TYPES = ["Long text", "Email", "Number", "Date"];

async function draftQuestions(formId: string) {
  const { data } = await adminClient()
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .eq("status", "draft")
    .single();
  return (data!.schema as { questions: { type: string }[] }).questions;
}

async function openNewForm(page: Page, prefix: string) {
  const user = await createConfirmedUser(prefix);
  await loginViaUI(page, user.email, user.password);
  await startFromScratch(page);
  const formId = page.url().split("/").at(-1)!;
  // A new form has nothing to save yet: its pill is "idle" until an edit.
  await expect(page.getByRole("button", { name: "Add question" })).toBeVisible();
  return { user, formId, before: (await draftQuestions(formId)).length };
}

/** Waits until the draft in the database has this many questions. */
async function expectSavedCount(formId: string, count: number, timeout = 45_000) {
  await expect
    .poll(async () => (await draftQuestions(formId)).length, { timeout })
    .toBe(count);
}

test.describe("autosave on a bad network", () => {
  test.setTimeout(120_000);

  test("every request slow: quick adds are all kept", async ({ page }) => {
    const { user, formId, before } = await openNewForm(page, "e2e-save-slow");
    try {
      await page.route("**/*", async (route) => {
        const request = route.request();
        if (request.method() === "POST" && request.url().startsWith("http://localhost")) {
          await new Promise((r) => setTimeout(r, 2000));
        }
        await route.fallback();
      });
      for (const type of TYPES) await addQuestion(page, type);
      await expectSavedCount(formId, before + TYPES.length);
      await expect(page.locator('[data-save-state="stale"]')).toHaveCount(0);
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("a save's reply is lost: the builder carries on from its own write", async ({
    page,
  }) => {
    const { user, formId, before } = await openNewForm(page, "e2e-save-lost");
    try {
      let lost = false;
      await page.route("**/api/forms/*/draft", async (route) => {
        if (lost) return route.fallback();
        lost = true;
        await route.fetch(); // stored on the server…
        await route.abort("connectionreset"); // …but the reply never arrives
      });
      await addQuestion(page, TYPES[0]);
      await page.waitForTimeout(1500); // that save goes out, its reply lost
      for (const type of TYPES.slice(1)) await addQuestion(page, type);
      await expectSavedCount(formId, before + TYPES.length);
      await expect(page.locator('[data-save-state="saved"]')).toBeVisible();
      await expect(page.locator('[data-save-state="stale"]')).toHaveCount(0);
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("a save never answers: it's given up on and retried", async ({ page }) => {
    const { user, formId, before } = await openNewForm(page, "e2e-save-hung");
    try {
      let held = false;
      // The builder's save: the plain route, or the co-editing one.
      await page.route(/\/api\/forms\/[^/]+\/draft(\/commands)?$/, async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        if (held) return route.fallback();
        held = true;
        // Arrives long after the builder stopped waiting.
        await new Promise((r) => setTimeout(r, 30_000));
        await route.fallback().catch(() => undefined);
      });
      await addQuestion(page, TYPES[0]);
      await expect(page.locator('[data-save-state="slow"]')).toBeVisible({
        timeout: 20_000,
      });
      await addQuestion(page, TYPES[1]);
      await expectSavedCount(formId, before + 2);
      await expect(page.locator('[data-save-state="saved"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator('[data-save-state="stale"]')).toHaveCount(0);
      // And Publish works straight after.
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      await expect(page.getByText("Published.", { exact: true })).toBeVisible({
        timeout: 30_000,
      });
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("an edit from another tab is merged, not refused (P3 spec 50)", async ({
    page,
    context,
  }) => {
    const { user, formId, before } = await openNewForm(page, "e2e-save-other");
    try {
      const other = await context.newPage();
      await other.goto(`/forms/${formId}`);
      await addQuestion(other, "Email");
      await waitForSaved(other);
      await addQuestion(page, "Number");
      await expectSavedCount(formId, before + 2);
      expect((await draftQuestions(formId)).map((q) => q.type)).toEqual(
        expect.arrayContaining(["email", "number"]),
      );
      await expect(page.locator('[data-save-state="stale"]')).toHaveCount(0);
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("back to the builder from another section: saving carries on (run 18)", async ({
    page,
  }) => {
    const { user, formId, before } = await openNewForm(page, "e2e-save-back");
    try {
      await addQuestion(page, "Email");
      await expectSavedCount(formId, before + 1);
      // Away to another tab of the form and back with the browser: the
      // restored page can hold an older draft than the server has.
      await page
        .getByRole("navigation", { name: "Form sections" })
        .getByRole("link", { name: "Settings" })
        .click();
      await page.waitForURL(/\/settings$/);
      await page.goBack();
      await page.waitForURL(new RegExp(`/forms/${formId}$`));
      await expect(page.getByRole("button", { name: "Add question" })).toBeVisible();
      await page.waitForTimeout(1500); // the opening check
      await addQuestion(page, "Number");
      await expectSavedCount(formId, before + 2);
      await expect(page.locator('[data-save-state="stale"]')).toHaveCount(0);
      // Publish straight after an edit waits for the save.
      await page.getByLabel("Question text").fill("How many seats?");
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      await expect(page.getByText("Published.", { exact: true })).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.locator('[data-save-state="stale"]')).toHaveCount(0);
      const { data: live } = await adminClient()
        .from("form_versions")
        .select("schema")
        .eq("form_id", formId)
        .eq("status", "published")
        .single();
      expect(JSON.stringify(live!.schema)).toContain("How many seats?");
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("after a real conflict, the unsaved edit is offered back on reload", async ({
    page,
    context,
  }) => {
    // Without co-editing (its service down), saves are whole drafts again
    // and another tab's edit is a real conflict.
    await page.route("**/api/forms/*/coedit", (route) => route.abort());
    const { user, formId } = await openNewForm(page, "e2e-save-stash");
    try {
      const other = await context.newPage();
      await other.goto(`/forms/${formId}`);
      await addQuestion(other, "Email");
      await waitForSaved(other);
      await other.close();
      await addQuestion(page, "Number");
      await page.getByLabel("Question text").fill("Kept for later");
      await expect(page.locator('[data-save-state="stale"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByText("Edited elsewhere. Reload to continue.")).toBeVisible();
      page.on("dialog", (d) => void d.accept());
      await page.reload();
      await expect(page.getByText("Restore your unsaved changes?")).toBeVisible();
      await page.getByRole("button", { name: "Restore" }).click();
      await expect
        .poll(async () => JSON.stringify(await draftQuestions(formId)), {
          timeout: 20_000,
        })
        .toContain("Kept for later");
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("the save route refuses other sites and signed-out callers", async ({
    request,
  }) => {
    const url = `/api/forms/00000000-0000-4000-8000-000000000000/draft`;
    const data = {
      draftVersionId: "00000000-0000-4000-8000-000000000000",
      revision: 0,
      schema: {},
    };
    const foreign = await request.post(url, {
      data,
      headers: { Origin: "https://evil.example" },
    });
    expect(foreign.status()).toBe(403);
    const signedOut = await request.post(url, {
      data,
      headers: {
        Origin: new URL(test.info().project.use.baseURL ?? "http://localhost:3000")
          .origin,
      },
    });
    expect(signedOut.status()).toBe(401);
  });
});
