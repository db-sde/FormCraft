import { test, expect, type Locator } from "@playwright/test";
import {
  addQuestion,
  createConfirmedUser,
  deleteUser,
  loginViaUI,
  startFromScratch,
  waitForSaved,
} from "./helpers";

/**
 * The question title on the desktop canvas (bug report, 7 Dec 2026):
 * it used to shrink to its text beside the required "*", so every title
 * wrapped once. It fills the column, wraps at the column's edge, grows
 * taller with no inner scrollbar, and never runs past the column.
 */
async function measure(title: Locator) {
  return title.evaluate((el) => {
    const area = el as HTMLTextAreaElement;
    const style = getComputedStyle(area);
    const line = parseFloat(style.lineHeight);
    const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const row = area.closest(".items-start")!.getBoundingClientRect();
    const box = area.getBoundingClientRect();
    const star = area.closest(".items-start")!.querySelector("span[aria-hidden]");
    return {
      lines: Math.round((area.clientHeight - padding) / line),
      scrolls: area.scrollHeight > area.clientHeight + 1,
      // The textarea reaches 6px past its wrapper on each side (-mx-1.5),
      // so its text lines up with the answer below.
      pastColumn: box.right - row.right,
      widthShare: box.width / row.width,
      starAfter: star ? star.getBoundingClientRect().left >= box.right - 7 : null,
    };
  });
}

for (const fieldSizing of [true, false]) {
  test(`a question title fills the canvas column and grows without scrolling${fieldSizing ? "" : " (no field-sizing, as in Firefox)"}`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    if (!fieldSizing) {
      // The browser can't size a field to its text: the builder fits the
      // height from script instead.
      await page.addInitScript(() => {
        const supports = CSS.supports.bind(CSS);
        CSS.supports = ((...args: [string, string?]) =>
          /field-sizing/.test(args[0])
            ? false
            : supports(...(args as [string, string]))) as typeof CSS.supports;
        document.addEventListener("DOMContentLoaded", () => {
          const style = document.createElement("style");
          style.textContent = "textarea { field-sizing: fixed !important; }";
          document.head.append(style);
        });
      });
    }
    const user = await createConfirmedUser("e2e-title");
    try {
      await loginViaUI(page, user.email, user.password);
      await startFromScratch(page);
      await addQuestion(page, "Short text");
      // Required, so the "*" sits beside the title.
      const required = page.getByRole("switch", { name: /^Required/ });
      if (!(await required.isChecked())) await required.click();
      const title = page.getByRole("textbox", { name: "Question text" });

      await title.fill("how are you doing?");
      let m = await measure(title);
      expect(m.lines).toBe(1);
      expect(m.scrolls).toBe(false);
      expect(m.widthShare).toBeGreaterThan(0.85);
      expect(m.starAfter).toBe(true);

      await title.fill(
        "If you could change one thing about the way our team runs its weekly planning meeting, what would it be and why?",
      );
      m = await measure(title);
      expect(m.lines).toBeGreaterThanOrEqual(2);
      expect(m.scrolls).toBe(false);
      expect(m.pastColumn).toBeLessThanOrEqual(1);

      await title.fill("Short");
      m = await measure(title);
      expect(m.lines).toBe(1);
      expect(m.scrolls).toBe(false);
      await waitForSaved(page);
    } finally {
      await deleteUser(user.userId);
    }
  });
}
