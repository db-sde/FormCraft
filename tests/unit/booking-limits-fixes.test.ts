import { describe, expect, it } from "vitest";
import { bookingLengths } from "@/domains/bookings/availability";
import { validateAnswer } from "@/domains/logic/validate-answer";
import { formatBookingAnswer } from "@/domains/responses/format";
import {
  blankForPlaces,
  nothingToPick,
  optionState,
} from "@/domains/forms/option-limits";
import { availabilityOf, isFormOpen } from "@/domains/forms/availability";
import type { QuestionV1 } from "@/domains/forms/schema/v1";

/** Bug list group 11: option limits, bookings, opening and closing. */

describe("meeting lengths (HF-90)", () => {
  it("lists every length once, shortest first, the default included", () => {
    expect(bookingLengths(30, [60, 15, 30])).toEqual([15, 30, 60]);
    expect(bookingLengths(30, [])).toEqual([30]);
    expect(bookingLengths(30, [2, 999])).toEqual([30]);
  });

  it("checks a chosen length is whole minutes, and shows it", () => {
    const q = {
      id: "q",
      type: "booking",
      order: 0,
      label: "Time",
      required: true,
      settings: {},
    } as unknown as QuestionV1;
    const start = "2026-12-21T10:00:00Z";
    expect(validateAnswer(q, { start, durationMinutes: 60 }).ok).toBe(true);
    expect(validateAnswer(q, { start }).ok).toBe(true);
    expect(validateAnswer(q, { start, durationMinutes: 7.5 }).ok).toBe(false);
    expect(
      formatBookingAnswer({ start, timeZone: "UTC", durationMinutes: 60 }),
    ).toContain("(UTC, 60 min)");
  });
});

const limited = (extra: Record<string, unknown> = {}, required = true) =>
  ({
    id: "q_slot",
    type: "single_select",
    order: 0,
    label: "Session",
    required,
    settings: {
      options: [
        { id: "a", label: "Morning" },
        { id: "b", label: "Evening" },
      ],
      limits: { enabled: true, max: { a: 5, b: 5 }, ...extra },
    },
  }) as unknown as QuestionV1;

describe("limits per option (HF-89)", () => {
  it("says how many are left when a response needs more, never Full", () => {
    const counts = { q_slot: { a: 2, b: 0 } };
    expect(optionState(limited(), "a", counts, 3)).toEqual({
      full: true,
      hidden: false,
      leftLabel: "Only 2 left",
    });
    expect(optionState(limited({ whenFull: "hide" }), "b", counts, 1)).toMatchObject({
      full: true,
      hidden: true,
    });
  });

  it("lets a question with nothing left be skipped only when the form stays open", () => {
    const full = { q_slot: { a: 0, b: 0 } };
    expect(nothingToPick(limited(), full)).toBe(true);
    expect(blankForPlaces(limited({ allFull: "open" }), full, {})).toBe(true);
    expect(blankForPlaces(limited({ allFull: "close" }), full, {})).toBe(false);
    expect(
      blankForPlaces(limited({ allFull: "open" }), { q_slot: { a: 1, b: 0 } }, {}),
    ).toBe(false);
  });
});

describe("opening and closing (HF-91)", () => {
  const base = {
    closesAt: null,
    closedMessage: null,
    responseCap: null,
    fullMessage: null,
  };
  const now = new Date("2026-12-19T12:00:00Z");

  it("a form closed now stays closed even with an opening date still to come", () => {
    const settings = {
      ...base,
      closesAt: "2026-12-19T11:59:00Z",
      opensAt: "2026-12-25T09:00:00Z",
    };
    expect(availabilityOf(settings, 0, now)).toMatchObject({
      open: false,
      reason: "closed",
    });
    expect(isFormOpen(settings, 0, now)).toBe(false);
  });

  it("is open only when nothing closes it", () => {
    expect(isFormOpen(base, 0, now)).toBe(true);
    expect(isFormOpen({ ...base, opensAt: "2026-12-25T09:00:00Z" }, 0, now)).toBe(false);
    expect(isFormOpen({ ...base, responseCap: 3 }, 3, now)).toBe(false);
  });
});
