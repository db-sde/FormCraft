import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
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
 * Encrypted forms (P3 spec 38) through the running app: a Business
 * owner sets up a key (recovery code and file), turns encryption on for
 * Medical history, a respondent on a phone sees the notice and submits,
 * the database holds only ciphertext, the table shows locked cells
 * until the owner unlocks with the passphrase (a wrong one is refused),
 * and a Free workspace sees the setting with a Business badge.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Patient intake" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_name",
      type: "short_text",
      order: 1,
      label: "Full name",
      required: true,
      settings: {},
    },
    {
      id: "q_history",
      type: "long_text",
      order: 2,
      label: "Medical history",
      required: true,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

const PASSPHRASE = "river candle orange window";

test("answers to an encrypted question are stored as ciphertext and read after unlocking", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const owner = await createConfirmedUser("encrypt");
  try {
    const { formId, liveLink } = await createPublishedForm(owner, schema);
    await setPlan(owner.userId, "business");
    await loginViaUI(page, owner.email, owner.password);

    // Set up a key: passphrase, then the recovery code and file.
    await page.goto(`/forms/${formId}/settings?section=encryption`);
    const panel = page.getByTestId("encryption-panel");
    await page.getByTestId("set-up-key").click();
    await page.getByLabel("Passphrase", { exact: true }).fill(PASSPHRASE);
    await page.getByLabel("Type it again").fill(PASSPHRASE);
    await page.getByText("This is not my Haikuform password").click();
    await page.getByRole("button", { name: "Make my key" }).click();
    const code = await page.getByTestId("recovery-code").innerText();
    expect(code).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){5}$/);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: /^Download haikuform-key-/ }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/\.hkkey$/);
    expect(await readFile((await file.path())!, "utf8")).not.toContain(PASSPHRASE);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByTestId("my-fingerprint")).toHaveText(
      /^[0-9A-F]{4}( [0-9A-F]{4}){3}$/,
    );

    // Turn it on for Medical history.
    await panel.getByRole("switch", { name: "Encrypt answers" }).click();
    await panel.getByLabel("Encrypt Medical history").check();
    await panel.getByText("I understand").click();
    await page.getByTestId("save-encryption").click();
    await expect(
      page.getByText("Encryption is on. New answers are encrypted."),
    ).toBeVisible();

    // A respondent on a phone.
    const phone = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const respondent = await phone.newPage();
    // HF-106: no partial save ever carries an encrypted answer.
    const saves: string[] = [];
    respondent.on("request", (r) => {
      if (r.method() === "PATCH" && r.url().includes("/answers"))
        saves.push(r.postData() ?? "");
    });
    await respondent.goto(liveLink);
    await expect(
      respondent.getByText(
        "Your answers to marked questions are encrypted on this device before they're sent.",
      ),
    ).toBeVisible();
    await respondent.getByRole("textbox").first().fill("Meera Iyer");
    await respondent.keyboard.press("Enter");
    await expect(
      respondent.getByText("Encrypted. Only the form's team can read this answer."),
    ).toBeVisible();
    // Encrypted answers aren't saved as you go, so it doesn't say so.
    await expect(respondent.getByText("Your answers are saved as you go.")).toHaveCount(
      0,
    );
    await respondent.getByRole("textbox").first().fill("Asthma since childhood");
    await respondent.getByRole("button", { name: /submit/i }).click();
    await expect(respondent.getByText("Thanks")).toBeVisible();
    await phone.close();
    expect(saves.length).toBeGreaterThan(0);
    for (const body of saves) expect(body).not.toContain("Asthma");

    // Only ciphertext in the database.
    const admin = adminClient();
    const { data: rows } = await admin
      .from("responses")
      .select("id, encrypted_payload, encrypted_question_ids")
      .eq("form_id", formId)
      .eq("status", "completed");
    expect(rows).toHaveLength(1);
    expect(rows![0]!.encrypted_question_ids).toEqual(["q_history"]);
    expect(JSON.stringify(rows![0]!.encrypted_payload)).not.toContain("Asthma");
    const { data: answers } = await admin
      .from("answers")
      .select("question_id")
      .eq("response_id", rows![0]!.id);
    expect(answers!.map((a) => a.question_id)).toEqual(["q_name"]);

    // Locked until unlocked; a wrong passphrase is refused.
    await page.goto(`/forms/${formId}/responses`);
    await expect(page.locator("tbody").getByText("Meera Iyer")).toBeVisible();
    await expect(page.getByText("Asthma since childhood")).toHaveCount(0);
    await page.getByRole("button", { name: "Unlock", exact: true }).first().click();
    const dialog = page.getByTestId("unlock-dialog");
    await dialog.getByLabel("Passphrase").fill("not the passphrase");
    await dialog.getByRole("button", { name: "Unlock" }).click();
    await expect(
      dialog.getByText("That passphrase didn't unlock your key."),
    ).toBeVisible();
    await dialog.getByLabel("Passphrase").fill(PASSPHRASE);
    await dialog.getByRole("button", { name: "Unlock" }).click();
    await expect(page.getByText("Unlocked on this device.")).toBeVisible();
    // Long answers start as a hidden column; the response shows it.
    await page.locator("tbody").getByRole("link", { name: "Meera Iyer" }).click();
    await expect(page.getByText("Asthma since childhood")).toBeVisible();

    // HF-106: a reload stays unlocked on this device...
    await page.reload();
    await expect(page.getByText("Asthma since childhood")).toBeVisible();
    // ...until the idle time has passed (moved on here, not waited for).
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open("haikuform-vault", 1);
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const tx = open.result.transaction("unlocked", "readwrite");
            const store = tx.objectStore("unlocked");
            const all = store.openCursor();
            all.onsuccess = () => {
              const cursor = all.result;
              if (!cursor) return;
              cursor.update({ ...cursor.value, expiresAt: Date.now() - 1 });
              cursor.continue();
            };
            tx.oncomplete = () => resolve();
          };
        }),
    );
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Unlock", exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText("Asthma since childhood")).toHaveCount(0);
  } finally {
    await deleteUser(owner.userId);
  }
});

test("a Free workspace sees the setting with a Business badge", async ({ page }) => {
  const owner = await createConfirmedUser(`encrypt-free-${randomUUID().slice(0, 4)}`);
  try {
    const { formId } = await createPublishedForm(owner, schema);
    await loginViaUI(page, owner.email, owner.password);
    await page.goto(`/forms/${formId}/settings?section=encryption`);
    const panel = page.getByTestId("encryption-panel");
    // The shared lock note (HF-110).
    const lock = panel.getByTestId("plan-lock-encrypted_forms");
    await expect(lock.getByText("Needs Business plan.")).toBeVisible();
    await expect(lock.getByText("Available on Business and up.")).toBeVisible();
    await expect(panel.getByRole("switch", { name: "Encrypt answers" })).toBeDisabled();
  } finally {
    await deleteUser(owner.userId);
  }
});
