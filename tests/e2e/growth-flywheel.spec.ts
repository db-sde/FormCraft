import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  setPlan,
  skipWelcomeDialog,
} from "./helpers";

/**
 * Growth flywheel, version 1 (P2 + Flywheel pack, 14 Dec 2026): the badge
 * on Free forms, "Make one like this" on the thank-you and closed pages,
 * the no-account builder at /make with sign-up at Publish, and the
 * creator's "Your forms are spreading the word".
 */

const schema = (over: Partial<FormSchemaV1["meta"]> = {}) =>
  ({
    schemaVersion: 1,
    meta: { title: "10K Winter Run: sign up", ...over },
    theme: {
      primaryColor: "#0f6b5c",
      backgroundColor: "#ffffff",
      fontFamily: "inter",
      buttonStyle: "rounded",
    },
    endings: [{ id: "end", title: "You're in!", isDefault: true }],
    logic: [],
    questions: [
      { id: "q_name", type: "short_text", order: 0, label: "Your name", settings: {} },
    ],
  }) as unknown as FormSchemaV1;

async function submit(page: import("@playwright/test").Page) {
  await page.getByRole("textbox").first().fill("Riya");
  await page.getByRole("button", { name: /Submit/ }).click();
  await expect(page.getByRole("heading", { name: "You're in!" })).toBeVisible();
}

test.describe("growth flywheel v1", () => {
  test("Free: the badge on every page, the card after submitting, × hides it", async ({
    page,
  }) => {
    const owner = await createConfirmedUser("fly-free");
    try {
      const { formId, liveLink } = await createPublishedForm(owner, schema());
      await adminClient().from("forms").update({ category: "events" }).eq("id", formId);

      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(liveLink);
      const badge = page.getByRole("link", {
        name: "Made with Haikuform, opens in a new tab",
      });
      await expect(badge).toBeVisible();
      await expect(badge).toHaveAttribute(
        "href",
        new RegExp(`/made-with\\?form=${formId}&t=events&src=badge$`),
      );
      await expect(badge).toHaveAttribute("target", "_blank");
      // Desktop: fixed, 20 px from the bottom right.
      const box = (await badge.boundingBox())!;
      expect(Math.round(1280 - (box.x + box.width))).toBe(20);
      expect(Math.round(800 - (box.y + box.height))).toBe(20);
      expect(Math.round(box.height)).toBe(32);

      await submit(page);
      await expect(badge).toBeVisible();
      const card = page.getByTestId("make-one-card");
      await expect(card).toBeVisible();
      await expect(card.getByText("This form was made with Haikuform")).toBeVisible();
      await expect(card.getByText("Need a race or event sign-up form?")).toBeVisible();
      await expect(
        card.getByRole("link", { name: /Make one like this/ }),
      ).toHaveAttribute(
        "href",
        new RegExp(`/make/[a-z0-9-]+\\?from=${formId}&src=endcard$`),
      );
      await card.getByRole("button", { name: "Hide this" }).click();
      await expect(card).toHaveCount(0);

      // Phones: in the page, not fixed over the answer bar.
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(liveLink);
      await expect(badge).toBeVisible();
      const position = await page
        .getByTestId("made-with-badge")
        .evaluate((el) => getComputedStyle(el).position);
      expect(position).toBe("static");
    } finally {
      await deleteUser(owner.userId);
    }
  });

  test("paid plans: no badge unless switched on, and never the card", async ({
    page,
  }) => {
    const owner = await createConfirmedUser("fly-paid");
    try {
      const off = await createPublishedForm(owner, schema());
      const on = await createPublishedForm(owner, schema({ showBadge: true }));
      await setPlan(owner.userId, "pro");

      await page.goto(off.liveLink);
      await expect(page.getByRole("textbox").first()).toBeVisible();
      await expect(page.getByTestId("made-with-badge")).toHaveCount(0);
      await submit(page);
      await expect(page.getByTestId("made-with-badge")).toHaveCount(0);
      await expect(page.getByTestId("make-one-card")).toHaveCount(0);

      await page.goto(on.liveLink);
      await expect(page.getByTestId("made-with-badge")).toBeVisible();
      await submit(page);
      await page.waitForTimeout(800);
      await expect(page.getByTestId("make-one-card")).toHaveCount(0);
    } finally {
      await deleteUser(owner.userId);
    }
  });

  test("closed and full pages carry the card; a staff pause doesn't", async ({
    page,
  }) => {
    const owner = await createConfirmedUser("fly-closed");
    try {
      const { formId, liveLink } = await createPublishedForm(owner, schema());
      await adminClient()
        .from("forms")
        .update({ category: "events", closes_at: "2026-01-01T00:00:00Z" })
        .eq("id", formId);
      await page.goto(liveLink);
      await expect(page.getByTestId("form-closed")).toBeVisible();
      const card = page.getByTestId("make-one-card");
      await expect(card.getByText("Running your own event?")).toBeVisible();
      await expect(card.getByRole("link", { name: /Make one free/ })).toHaveAttribute(
        "href",
        /src=closed$/,
      );
      await expect(page.getByTestId("made-with-badge")).toBeVisible();

      await adminClient()
        .from("forms")
        .update({ closes_at: null, staff_paused_at: new Date().toISOString() })
        .eq("id", formId);
      await page.goto(liveLink);
      await expect(page.getByTestId("form-closed")).toBeVisible();
      await expect(page.getByTestId("make-one-card")).toHaveCount(0);
    } finally {
      await deleteUser(owner.userId);
    }
  });

  test("the badge's landing keeps the source; events are counted, junk refused", async ({
    request,
  }) => {
    const owner = await createConfirmedUser("fly-land");
    try {
      const { formId } = await createPublishedForm(owner, schema());
      const landing = await request.get(
        `/made-with?form=${formId}&t=events&src=badge&ref=club.example.org`,
        { maxRedirects: 0 },
      );
      expect(landing.status()).toBe(303);
      // The "Made with Haikuform" page, with the link's values (HF-81).
      const to = new URL(landing.headers().location, "http://x");
      expect(to.pathname).toBe("/made-with/welcome");
      expect(Object.fromEntries(to.searchParams)).toEqual({
        form: formId,
        t: "events",
        src: "badge",
        utm_source: "haikuform",
        utm_medium: "badge",
        utm_campaign: "made-with",
      });
      const cookie = landing.headers()["set-cookie"] ?? "";
      expect(cookie).toContain("hk_from=");
      expect(cookie).toContain(`form%3D${formId}`);
      expect(cookie.toLowerCase()).toContain("httponly");

      const event = await request.post("/api/flywheel/event", {
        data: { event: "endcard_view", formId, src: "endcard" },
      });
      expect(event.status()).toBe(204);
      const junk = await request.post("/api/flywheel/event", {
        data: { event: "steal_cookies", formId, src: "badge" },
      });
      expect(junk.status()).toBe(400);
    } finally {
      await deleteUser(owner.userId);
    }
  });

  test("Make one like this: no account until Publish, then live and counted for the creator", async ({
    browser,
    page,
  }) => {
    test.setTimeout(120_000);
    const owner = await createConfirmedUser("fly-owner");
    const visitorEmail = `fly-new-${crypto.randomUUID().slice(0, 8)}@example.com`;
    let newUserId: string | null = null;
    try {
      const { formId, liveLink } = await createPublishedForm(owner, schema());
      await adminClient().from("forms").update({ category: "events" }).eq("id", formId);

      // A respondent, in their own browser.
      const visitor = await browser.newContext();
      const respondent = await visitor.newPage();
      await respondent.goto(liveLink);
      await submit(respondent);
      const opened = visitor.waitForEvent("page");
      await respondent.getByRole("link", { name: /Make one like this/ }).click();
      const make = await opened;
      await make.waitForLoadState();
      await expect(make).toHaveURL(
        new RegExp(`/make/[a-z0-9-]+\\?from=${formId}&src=endcard`),
      );
      await expect(make.getByTestId("make-tip")).toContainText(
        "like the form you just filled in.",
      );
      await expect(make.getByTestId("make-not-saved")).toHaveText("Not saved yet");

      // Their own words; kept in this browser across a reload.
      const name = make.getByLabel("Form name");
      await name.fill("Pune 5K: sign up");
      await make.reload();
      await expect(make.getByLabel("Form name")).toHaveValue("Pune 5K: sign up");

      await make.getByRole("button", { name: "Publish", exact: true }).click();
      const dialog = make.getByRole("dialog");
      await expect(
        dialog.getByRole("heading", { name: "Save and publish your form" }),
      ).toBeVisible();
      await expect(dialog).toContainText(
        "Create a free account to put “Pune 5K: sign up” live.",
      );
      await expect(dialog).toContainText("your draft stays in this browser for 7 days");
      await dialog.getByLabel("Work or personal email").fill(visitorEmail);
      await dialog.getByRole("button", { name: "Email me a code" }).click();
      await expect(dialog.getByLabel("Code from the email")).toBeVisible();

      const latestCode = async () => {
        const sent = (await (
          await fetch(`${process.env.RESEND_BASE_URL}/sent`)
        ).json()) as {
          to: string[];
          subject: string;
        }[];
        const mail = sent.reverse().find((m) => m.to.includes(visitorEmail))!;
        // 6 to 10 digits: the length is the Supabase project's (HF-02).
        return /^(\d{6,10}) is your Haikuform code$/.exec(mail.subject)![1];
      };
      const first = await latestCode();
      const wrong = first.startsWith("0")
        ? "1".repeat(first.length)
        : "0".repeat(first.length);
      // Five wrong tries lock that code, and the fifth says so (HF-02);
      // even the right code is refused after; a new code works at once.
      for (let i = 0; i < 4; i++) {
        await dialog.getByLabel("Code from the email").fill(wrong);
        await dialog.getByRole("button", { name: "Publish my form" }).click();
        await expect(dialog.getByRole("alert")).toContainText("That code didn't work.");
      }
      await dialog.getByLabel("Code from the email").fill(wrong);
      await dialog.getByRole("button", { name: "Publish my form" }).click();
      await expect(dialog.getByRole("alert")).toContainText(
        "Too many tries. Ask for a new code.",
      );
      await dialog.getByLabel("Code from the email").fill(first);
      await dialog.getByRole("button", { name: "Publish my form" }).click();
      await expect(dialog.getByRole("alert")).toContainText(
        "Too many tries. Ask for a new code.",
      );
      await dialog.getByRole("button", { name: "Send a new code" }).click();
      await expect(dialog.getByRole("button", { name: "New code sent" })).toBeVisible();
      const code = await latestCode();
      await dialog.getByLabel("Code from the email").fill(code);
      await dialog.getByRole("button", { name: "Publish my form" }).click();

      await expect(make).toHaveURL(/\/forms\/[0-9a-f-]+\/live$/, { timeout: 30_000 });
      await expect(
        make.getByRole("heading", { name: "Your form is live" }),
      ).toBeVisible();
      await expect(make.getByTestId("live-badge-note")).toContainText(
        "Free forms show this small badge. Starter removes it.",
      );
      await expect(make.getByRole("heading", { name: "Pune 5K: sign up" })).toBeVisible();

      // The new account remembers where it came from, and counts once live.
      const { data: profile } = await adminClient()
        .from("profiles")
        .select("id")
        .eq("email", visitorEmail)
        .single();
      newUserId = profile!.id;
      const { data: source } = await adminClient()
        .from("signup_sources")
        .select(
          "signup_source_form_id, signup_source_owner_id, signup_src, signup_template_slug, first_published_at",
        )
        .eq("user_id", newUserId)
        .single();
      expect(source).toMatchObject({
        signup_source_form_id: formId,
        signup_source_owner_id: owner.userId,
        signup_src: "endcard",
      });
      expect(source!.signup_template_slug).toMatch(/^[a-z0-9-]+$/);
      expect(source!.first_published_at).not.toBeNull();
      // The draft left this browser once it was saved to the account.
      expect(
        await make.evaluate(() => localStorage.getItem("haikuform:make-draft")),
      ).toBeNull();
      await visitor.close();

      // The creator sees it on their dashboard.
      await loginViaUI(page, owner.email, owner.password);
      await skipWelcomeDialog(page);
      const note = page.getByTestId("referrals-note");
      await expect(note).toContainText("Your forms are spreading the word");
      await expect(note).toContainText(
        /1\s*person started their own Haikuform this month after filling in one of yours/,
      );
      await expect(
        note.getByRole("link", { name: "10K Winter Run: sign up" }),
      ).toBeVisible();
    } finally {
      if (newUserId) await deleteUser(newUserId);
      await deleteUser(owner.userId);
    }
  });
});
