import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { createConfirmedUser, createPublishedForm, deleteUser } from "./helpers";

/**
 * Phone fixes P2-1 to P2-5: the respondent form on a phone. A picked
 * choice keeps its size, the scale's end labels sit above it, Back is a
 * left chevron, the calendar jumps by month and year, and the thank-you
 * screen is centred with a line under its title.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Phone polish", autoAdvance: false },
  theme: {
    primaryColor: "#C93A23",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks for that", isDefault: true }],
  questions: [
    {
      id: "q_batch",
      type: "single_select",
      order: 0,
      label: "Which batch suits you?",
      required: true,
      settings: {
        options: [
          { id: "o_am", label: "Morning" },
          { id: "o_pm", label: "Evening" },
        ],
      },
    },
    {
      id: "q_nps",
      type: "opinion_scale",
      order: 1,
      label: "How likely are you to recommend us?",
      required: true,
      settings: {
        min: 0,
        max: 10,
        leftLabel: "Not likely",
        rightLabel: "Extremely likely",
      },
    },
    {
      id: "q_born",
      type: "date",
      order: 2,
      label: "When were you born?",
      required: true,
      settings: { format: "DMY" },
    },
  ],
  logic: [],
} as unknown as FormSchemaV1;

for (const width of [360, 390, 430]) {
  test.describe(`the respondent form on a ${width}px phone (P2)`, () => {
    test.use({
      viewport: { width, height: 800 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: "reduce",
    });

    test("choices, scale, calendar and the thank-you screen", async ({
      page,
    }, testInfo) => {
      const shot = (name: string) =>
        page.screenshot({ path: testInfo.outputPath(`${width}-${name}.png`) });
      const user = await createConfirmedUser("e2e-phone-respond");
      try {
        const { liveLink } = await createPublishedForm(user, schema);
        await page.goto(liveLink);

        // A picked choice is the same size as the rest, in the theme colour.
        const morning = page.getByRole("radio", { name: /Morning/ });
        const evening = page.getByRole("radio", { name: /Evening/ });
        await morning.click();
        await expect(morning).toHaveAttribute("aria-checked", "true");
        // Once the tap's little pulse has played.
        await expect
          .poll(async () => {
            const picked = (await morning.boundingBox())!;
            const other = (await evening.boundingBox())!;
            return [
              Math.round(picked.width - other.width),
              Math.round(picked.x - other.x),
            ];
          })
          .toEqual([0, 0]);
        expect(await morning.evaluate((el) => getComputedStyle(el).borderColor)).toBe(
          "rgb(201, 58, 35)",
        );
        // Not much empty space above the question.
        const title = page.getByText("Which batch suits you?");
        expect((await title.boundingBox())!.y).toBeLessThan(220);
        await shot("1-choice");
        await page.getByRole("button", { name: "OK" }).click();

        // The scale: end labels above it, Back as a left chevron.
        const scale = page.getByRole("radiogroup", {
          name: "How likely are you to recommend us?",
        });
        await expect(scale).toBeVisible();
        const labels = page.getByText("Extremely likely");
        expect((await labels.boundingBox())!.y).toBeLessThan(
          (await scale.boundingBox())!.y,
        );
        await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
        await scale.getByRole("radio", { name: "9" }).click();
        await shot("2-scale");
        await page.getByRole("button", { name: "OK" }).click();

        // The calendar: the title opens months, then years.
        await page.getByRole("button", { name: "Choose a date from a calendar" }).click();
        const calendar = page.getByRole("dialog");
        await calendar.getByTitle("Choose month and year").click();
        await calendar.getByTitle("Choose year").click();
        await shot("3-years");
        while (!(await calendar.getByRole("button", { name: "1990" }).isVisible()))
          await calendar.getByRole("button", { name: "Previous years" }).click();
        await calendar.getByRole("button", { name: "1990" }).click();
        await calendar.getByRole("button", { name: "Jun 1990" }).click();
        await expect(calendar.getByText("June 1990")).toBeVisible();
        await calendar.getByRole("button", { name: "Friday, 15 June 1990" }).click();
        await calendar.getByRole("button", { name: "Use this date" }).click();
        await expect(page.getByText("Friday, 15 June 1990")).toBeVisible();
        await page.getByRole("button", { name: "Submit" }).click();

        // The thank-you screen: centred, with a line under the title.
        const thanks = page.getByRole("heading", { name: "Thanks for that" });
        await expect(thanks).toBeVisible();
        await expect(page.getByText("Your response has been sent.")).toBeVisible();
        const box = (await thanks.boundingBox())!;
        expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(24);
        await shot("4-thanks");
      } finally {
        await deleteUser(user.userId);
      }
    });
  });
}
