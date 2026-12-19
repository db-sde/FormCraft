import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { createConfirmedUser, createPublishedForm, deleteUser } from "./helpers";

/**
 * Forms on phones, bug list group 7: when the keyboard opens, OK sits
 * just under the field instead of floating over it (HF-60), nothing
 * focuses itself on a touch screen (HF-61), and the keyboard's Enter key
 * says what it will do (HF-62).
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Callback" },
  theme: {
    primaryColor: "#0f172a",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_name",
      type: "short_text",
      order: 0,
      label: "What's your name?",
      required: true,
      settings: {},
    },
    {
      id: "q_note",
      type: "short_text",
      order: 1,
      label: "Anything else?",
      required: false,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("on a phone, OK moves up under the field while the keyboard is open (HF-60 to HF-62)", async ({
  page,
}) => {
  const user = await createConfirmedUser("e2e-phone");
  try {
    const { liveLink } = await createPublishedForm(user, schema);
    await page.goto(liveLink);
    const field = page.getByRole("textbox", { name: "What's your name?" });
    await expect(field).toBeVisible();

    // HF-61: nothing pops the keyboard before the question is read.
    await expect(field).not.toBeFocused();

    // HF-62: one field, not the last step: Enter says Next.
    await field.tap();
    await expect(field).toHaveAttribute("enterkeyhint", "next");

    const stage = page.locator("[data-keyboard]");
    await expect(stage).toHaveCount(0);

    // The keyboard opens: what's visible gets 380px shorter (some Android
    // browsers shrink the window itself, which a test can do too).
    await page.setViewportSize({ width: 390, height: 464 });
    await expect(page.locator('[data-keyboard="open"]')).toHaveCount(1);
    const ok = page.getByRole("button", { name: "OK" });
    // OK no longer floats: it sits in the flow, under the field, in view.
    await expect(ok).toBeInViewport();
    const [fieldBox, okBox] = await Promise.all([field.boundingBox(), ok.boundingBox()]);
    expect(okBox!.y).toBeGreaterThan(fieldBox!.y);
    expect(
      await ok.evaluate((el) => getComputedStyle(el.closest("div")!).position),
    ).not.toBe("fixed");

    // Keyboard closed: back to normal.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('[data-keyboard="open"]')).toHaveCount(0);

    // HF-62: the only field of the last step: Enter says Send.
    await field.fill("Asha");
    await ok.tap();
    const note = page.getByRole("textbox", { name: "Anything else?" });
    await expect(note).toBeVisible();
    await note.tap();
    await expect(note).toHaveAttribute("enterkeyhint", "send");
  } finally {
    await deleteUser(user.userId);
  }
});
