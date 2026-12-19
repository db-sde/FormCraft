import { describe, expect, it } from "vitest";
import { endDateProblem } from "@/domains/gamification/game";

/** Bug list section 13 (verify first): V-5, a past end date. */

const now = Date.parse("2026-12-19T12:00:00Z");

describe("a reward game's end date (V-5)", () => {
  it("refuses a new end date that has passed", () => {
    expect(endDateProblem("2026-12-18T12:00:00Z", null, now)).toBe(true);
  });
  it("refuses moving it to another past date", () => {
    expect(endDateProblem("2026-12-17T12:00:00Z", "2026-12-18T12:00:00Z", now)).toBe(
      true,
    );
  });
  it("keeps one already saved, even once it has passed", () => {
    expect(
      endDateProblem("2026-12-18T12:00:00.000Z", "2026-12-18T12:00:00+00:00", now),
    ).toBe(false);
  });
  it("accepts a future date", () => {
    expect(endDateProblem("2026-12-20T12:00:00Z", null, now)).toBe(false);
  });
});
