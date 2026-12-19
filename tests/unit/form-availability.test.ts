import { describe, expect, it } from "vitest";
import {
  availabilityOf,
  DEFAULT_CLOSED_MESSAGE,
  DEFAULT_FULL_MESSAGE,
  refusalMessage,
  type AvailabilitySettings,
} from "@/domains/forms/availability";

const open: AvailabilitySettings = {
  closesAt: null,
  closedMessage: null,
  responseCap: null,
  fullMessage: null,
};
const now = new Date("2026-10-28T12:00:00Z");

describe("form availability (F-46 close date, F-47 response cap)", () => {
  it("is open with no date and no cap, however many responses there are", () => {
    expect(availabilityOf(open, 1_000_000, now)).toEqual({ open: true });
  });

  it("closes at the exact closing instant, not a moment later", () => {
    const settings = { ...open, closesAt: "2026-10-28T12:00:00Z" };
    expect(availabilityOf(settings, 0, new Date("2026-10-28T11:59:59.999Z")).open).toBe(
      true,
    );
    expect(availabilityOf(settings, 0, now)).toEqual({
      open: false,
      reason: "closed",
      message: DEFAULT_CLOSED_MESSAGE,
      title: null,
      button: null,
    });
  });

  it("carries the creator's closed-screen title and button", () => {
    const settings = {
      ...open,
      closesAt: "2026-10-28T12:00:00Z",
      closedTitle: "  Registration has closed ",
      closedButton: { label: "Visit our site", url: "https://example.com" },
    };
    expect(availabilityOf(settings, 0, now)).toMatchObject({
      title: "Registration has closed",
      button: { label: "Visit our site", url: "https://example.com" },
    });
  });

  it("compares instants, so the closing time's offset doesn't matter", () => {
    // 17:30 in India is 12:00 UTC.
    const settings = { ...open, closesAt: "2026-10-28T17:30:00+05:30" };
    expect(availabilityOf(settings, 0, now).open).toBe(false);
    expect(availabilityOf(settings, 0, new Date("2026-10-28T11:59:00Z")).open).toBe(true);
  });

  it("fills up when accepted responses reach the cap", () => {
    const settings = { ...open, responseCap: 3 };
    expect(availabilityOf(settings, 2, now).open).toBe(true);
    expect(availabilityOf(settings, 3, now)).toEqual({
      open: false,
      reason: "full",
      message: DEFAULT_FULL_MESSAGE,
    });
  });

  it("gives the deadline as the reason when the form is both closed and full", () => {
    const settings = { ...open, closesAt: "2026-10-01T00:00:00Z", responseCap: 1 };
    expect(availabilityOf(settings, 5, now)).toMatchObject({ reason: "closed" });
  });

  it("uses the creator's own message, trimmed, and the default for a blank one", () => {
    expect(
      availabilityOf(
        { ...open, responseCap: 1, fullMessage: "  All seats taken.  " },
        1,
        now,
      ),
    ).toMatchObject({ message: "All seats taken." });
    expect(
      availabilityOf(
        { ...open, closesAt: now.toISOString(), closedMessage: "   " },
        0,
        now,
      ),
    ).toMatchObject({ message: DEFAULT_CLOSED_MESSAGE });
    expect(refusalMessage("full", { closedMessage: null, fullMessage: "Sold out" })).toBe(
      "Sold out",
    );
    expect(refusalMessage("closed", { closedMessage: null, fullMessage: "x" })).toBe(
      DEFAULT_CLOSED_MESSAGE,
    );
  });

  describe("open on a set date (P1 spec 5)", () => {
    const scheduled = {
      ...open,
      opensAt: "2026-10-29T04:30:00Z",
      scheduleTz: "Asia/Kolkata",
    };

    it("isn't open before the opening, and is from the exact instant", () => {
      expect(availabilityOf(scheduled, 0, now)).toEqual({
        open: false,
        reason: "scheduled",
        opensAt: "2026-10-29T04:30:00Z",
        scheduleTz: "Asia/Kolkata",
        screen: { title: null, message: null, button: null, showCountdown: true },
      });
      expect(availabilityOf(scheduled, 0, new Date("2026-10-29T04:30:00Z"))).toEqual({
        open: true,
      });
    });

    it("puts taken-down forms first, then closed, then scheduled, then full", () => {
      expect(availabilityOf({ ...scheduled, archived: true }, 0, now)).toMatchObject({
        reason: "closed",
        unavailable: true,
      });
      // A passed close date wins (bug list HF-91: "Close now" on a
      // scheduled form closes it).
      expect(
        availabilityOf(
          { ...scheduled, closesAt: "2026-10-28T00:00:00Z", responseCap: 0 },
          5,
          now,
        ),
      ).toMatchObject({ reason: "closed" });
      expect(availabilityOf({ ...scheduled, responseCap: 0 }, 5, now)).toMatchObject({
        reason: "scheduled",
      });
    });
  });
});
