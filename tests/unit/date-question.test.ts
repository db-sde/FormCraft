import { describe, expect, it } from "vitest";
import {
  dateBounds,
  dateProblem,
  formatForLocale,
  isPickable,
  monthGrid,
  parsePastedDate,
  readBack,
  shortDate,
  startOfNextWeek,
} from "@/domains/forms/date-question";

// Friday, 4 December 2026.
const TODAY = "2026-12-04";

describe("date question (question types §6)", () => {
  it("picks the box order from the region", () => {
    expect(formatForLocale("en-US")).toBe("MDY");
    expect(formatForLocale("en-GB")).toBe("DMY");
    expect(formatForLocale("en-IN")).toBe("DMY");
    expect(formatForLocale("ja-JP")).toBe("YMD");
    expect(formatForLocale("zh")).toBe("YMD");
    expect(formatForLocale(undefined)).toBe("DMY");
    expect(formatForLocale("not a locale!")).toBe("DMY");
  });

  it("says what's wrong in plain words", () => {
    expect(dateProblem("2027--14", {}, TODAY)).toBe("Enter the day, month and year.");
    expect(dateProblem("2027-02-31", {}, TODAY)).toBe("That date doesn't exist.");
    expect(dateProblem("2027-02-28", {}, TODAY)).toBeNull();
    expect(dateProblem("2026-12-01", { minDate: "2026-12-08" }, TODAY)).toBe(
      "Pick a date on or after 8 Dec 2026.",
    );
    expect(
      dateProblem("2027-01-01", { maxDate: "2026-12-31", format: "MDY" }, TODAY),
    ).toBe("Pick a date on or before Dec 31, 2026.");
    const weekdays = { allowedDays: [1, 2, 3, 4, 5] };
    expect(dateProblem("2026-12-12", weekdays, TODAY)).toBe("Weekends aren't available.");
    expect(dateProblem("2026-12-14", weekdays, TODAY)).toBeNull();
    expect(dateProblem("2026-12-13", { allowedDays: [1, 2, 3, 4, 5, 6] }, TODAY)).toBe(
      "Sundays aren't available.",
    );
  });

  it("counts relative limits from today, by the week's first day", () => {
    expect(startOfNextWeek(TODAY, "mon")).toBe("2026-12-07");
    expect(startOfNextWeek(TODAY, "sun")).toBe("2026-12-06");
    expect(dateBounds({ minRelative: "today", maxInDays: 90 }, TODAY)).toEqual({
      min: TODAY,
      max: "2027-03-04",
    });
    expect(isPickable("2026-12-06", { minRelative: "next_week" }, TODAY)).toBe(false);
    expect(isPickable("2026-12-07", { minRelative: "next_week" }, TODAY)).toBe(true);
  });

  it("gives the server a day's leeway on relative limits only", () => {
    // A respondent a day behind UTC picks their "today".
    expect(dateProblem("2026-12-03", { minRelative: "today" }, TODAY, 1)).toBeNull();
    expect(dateProblem("2026-12-02", { minRelative: "today" }, TODAY, 1)).toBe(
      "Pick a date on or after 4 Dec 2026.",
    );
    // A set date is the same day everywhere.
    expect(dateProblem("2026-12-03", { minDate: TODAY }, TODAY, 1)).not.toBeNull();
  });

  it("reads a pasted date in the form's order", () => {
    expect(parsePastedDate("14/03/2027", "DMY")).toEqual({ d: "14", m: "03", y: "2027" });
    expect(parsePastedDate("03.14.2027", "MDY")).toEqual({ d: "14", m: "03", y: "2027" });
    expect(parsePastedDate(" 2027-3-4 ", "DMY")).toEqual({ d: "04", m: "03", y: "2027" });
    expect(parsePastedDate("next tuesday", "DMY")).toBeNull();
  });

  it("reads the date back in words", () => {
    expect(readBack("2026-12-14")).toBe("Monday, 14 December 2026");
    expect(readBack("2026-12-14", "MDY")).toBe("Monday, December 14, 2026");
    expect(shortDate("2026-12-08")).toBe("8 Dec 2026");
  });

  it("lays out a month from the week's first day", () => {
    const mon = monthGrid("2026-12-14", "mon");
    // 1 December 2026 is a Tuesday.
    expect(mon[0]).toEqual([
      null,
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect(mon.at(-1)?.filter(Boolean).at(-1)).toBe("2026-12-31");
    expect(monthGrid("2026-12-14", "sun")[0].slice(0, 3)).toEqual([
      null,
      null,
      "2026-12-01",
    ]);
  });
});
