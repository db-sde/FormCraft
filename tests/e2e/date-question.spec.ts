import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
} from "./helpers";

/**
 * The date question (question types §6): typed boxes in the creator's
 * order, a read-back in words, plain errors, a themed calendar, and an
 * ISO answer whatever is shown.
 */
const schema: FormSchemaV1 = {
  schemaVersion: 1,
  meta: { title: "Date form" },
  theme: {
    primaryColor: "#F2B233",
    backgroundColor: "#F6EFE4",
    textColor: "#1E1A16",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks!", isDefault: true }],
  questions: [
    {
      id: "q_typed",
      type: "date",
      order: 0,
      label: "When were you born?",
      required: true,
      settings: { format: "MDY", separator: "." },
    },
    {
      id: "q_picked",
      type: "date",
      order: 1,
      label: "When would you like to start?",
      required: true,
      settings: { format: "DMY", allowedDays: [1, 2, 3, 4, 5], minDate: "2030-01-01" },
    },
  ],
  logic: [],
};

test("typed in the form's order, read back in words, saved as ISO", async ({
  page,
  isMobile,
}) => {
  const user = await createConfirmedUser("e2e-date");
  try {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    await page.goto(liveLink);

    if (isMobile) {
      // Phones and tablets: the device's own date picker (bug list HF-66),
      // still read back in words, checked, and saved as ISO.
      const first = page.getByLabel("When were you born?");
      await expect(first).toHaveAttribute("type", "date");
      await first.fill("2026-02-14");
      await expect(page.getByText("Saturday, February 14, 2026")).toBeVisible();
      await page.getByRole("button", { name: "OK" }).click();
      await expect(page.getByRole("heading", { name: /like to start/ })).toBeVisible();
      const second = page.getByLabel("When would you like to start?");
      await expect(second).toHaveAttribute("min", "2030-01-01");
      await second.fill("2030-01-05");
      await page.getByRole("button", { name: "Submit" }).click({ force: true });
      await expect(page.getByText("Weekends aren't available.")).toBeVisible();
      await second.fill("2030-01-04");
      await expect(page.getByText("Friday, 4 January 2030")).toBeVisible();
      await page.getByRole("button", { name: "Submit" }).click();
    } else {
      // US order: month, day, year — and a pasted or typed date jumps along.
      const group = page.getByRole("group", { name: "When were you born?" });
      const boxes = group.getByRole("textbox");
      await expect(boxes.nth(0)).toHaveAttribute("placeholder", "MM");
      await expect(boxes.nth(1)).toHaveAttribute("placeholder", "DD");
      await boxes.nth(0).click();
      await page.keyboard.type("2");
      // "2" can't start a longer month: it's 02, on to the day.
      await expect(boxes.nth(0)).toHaveValue("02");
      await page.keyboard.type("312026");
      await expect(boxes.nth(2)).toHaveValue("2026");
      // OK looks dimmed until the answer is good, but still says why.
      await page.getByRole("button", { name: "OK" }).click({ force: true });
      await expect(page.getByText("That date doesn't exist.")).toBeVisible();

      // Backspace in an empty box goes back.
      await boxes.nth(1).fill("");
      await page.keyboard.press("Backspace");
      await expect(boxes.nth(0)).toBeFocused();
      await boxes.nth(1).fill("14");
      await expect(page.getByText("Saturday, February 14, 2026")).toBeVisible();
      await page.keyboard.press("Enter");

      // The calendar: weekdays only, from 2030; arrows skip what can't be picked.
      await expect(page.getByRole("heading", { name: /like to start/ })).toBeVisible();
      await page.waitForTimeout(200);
      const second = page.getByRole("group", { name: "When would you like to start?" });
      await second.getByRole("textbox").nth(0).fill("05");
      await second.getByRole("textbox").nth(1).fill("01");
      await second.getByRole("textbox").nth(2).fill("2030");
      await page.getByRole("button", { name: "Submit" }).click({ force: true });
      await expect(page.getByText("Weekends aren't available.")).toBeVisible();

      await page.getByRole("button", { name: "Choose a date from a calendar" }).click();
      const calendar = page.getByRole("dialog");
      await expect(calendar.getByText("January 2030")).toBeVisible();
      await expect(
        calendar.getByRole("button", { name: "Sunday, 6 January 2030" }),
      ).toBeDisabled();
      // Focus starts on the first day that can be picked from the one
      // typed; arrows skip the weekend.
      await expect(
        calendar.getByRole("button", { name: "Monday, 7 January 2030" }),
      ).toBeFocused();
      await page.keyboard.press("ArrowLeft");
      await expect(
        calendar.getByRole("button", { name: "Friday, 4 January 2030" }),
      ).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(calendar).toBeHidden();
      await expect(
        page.getByRole("button", { name: "Choose a date from a calendar" }),
      ).toBeFocused();
      await expect(page.getByText("Friday, 4 January 2030")).toBeVisible();
      await page.getByRole("button", { name: "Submit" }).click();
    }
    await expect(page.getByText("Thanks!")).toBeVisible();

    const { data } = await adminClient()
      .from("answers")
      .select("question_id, value, responses!inner(form_id)")
      .eq("responses.form_id", formId);
    const value = (id: string) => data?.find((a) => a.question_id === id)?.value;
    expect([value("q_typed"), value("q_picked")]).toEqual(["2026-02-14", "2030-01-04"]);
  } finally {
    await deleteUser(user.userId);
  }
});
