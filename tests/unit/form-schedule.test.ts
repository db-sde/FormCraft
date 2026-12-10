import { describe, expect, it } from "vitest";
import {
  canonicalZone,
  countdown,
  zoneList,
  describeInZone,
  fillOpensAt,
  isTimeZone,
  openFor,
  opensAtForVisitor,
  opensIn,
  opensLater,
  scheduleProblem,
  utcToZoned,
  zonedToUtc,
  zoneOffsetLabel,
} from "@/domains/forms/schedule";

describe("open on a set date (P1 spec 5)", () => {
  it("knows IANA zones", () => {
    expect(isTimeZone("Asia/Kolkata")).toBe(true);
    expect(isTimeZone("Mars/Olympus")).toBe(false);
    expect(isTimeZone("")).toBe(false);
    expect(isTimeZone(42)).toBe(false);
  });

  it("reads a wall-clock time in the owner's zone as UTC", () => {
    // 12 Jan 2027 10:00 IST is 04:30 UTC.
    expect(zonedToUtc("2027-01-12", "10:00", "Asia/Kolkata")?.toISOString()).toBe(
      "2027-01-12T04:30:00.000Z",
    );
    expect(utcToZoned("2027-01-12T04:30:00.000Z", "Asia/Kolkata")).toEqual({
      date: "2027-01-12",
      time: "10:00",
    });
  });

  it("follows daylight saving by wall clock", () => {
    // New York: EST (−5) in January, EDT (−4) in July.
    expect(zonedToUtc("2027-01-12", "09:00", "America/New_York")?.toISOString()).toBe(
      "2027-01-12T14:00:00.000Z",
    );
    expect(zonedToUtc("2027-07-12", "09:00", "America/New_York")?.toISOString()).toBe(
      "2027-07-12T13:00:00.000Z",
    );
    // The morning the clocks go forward in London.
    expect(zonedToUtc("2027-03-28", "10:00", "Europe/London")?.toISOString()).toBe(
      "2027-03-28T09:00:00.000Z",
    );
    expect(zonedToUtc("2027-01-12", "nope", "Asia/Kolkata")).toBeNull();
  });

  it("labels offsets", () => {
    expect(zoneOffsetLabel(new Date("2027-01-12T00:00:00Z"), "Asia/Kolkata")).toBe(
      "UTC+5:30",
    );
    expect(zoneOffsetLabel(new Date("2027-01-12T00:00:00Z"), "America/New_York")).toBe(
      "UTC−5",
    );
  });

  it("says the opening in words", () => {
    expect(describeInZone("2027-01-12T04:30:00Z", "Asia/Kolkata")).toBe(
      "Tuesday 12 January 2027, 10:00 AM IST",
    );
  });

  it("gives visitors their own time with the owner's in brackets", () => {
    const iso = "2027-01-12T04:30:00Z";
    expect(opensAtForVisitor(iso, "Asia/Kolkata", "Asia/Kolkata")).toBe(
      "Tue 12 Jan, 10:00 AM IST",
    );
    const abroad = opensAtForVisitor(iso, "Asia/Kolkata", "Europe/London");
    expect(abroad).toMatch(
      /^Tue 12 Jan, 4:30 AM your time \(Tue 12 Jan, 10:00 AM IST\)$/,
    );
    expect(opensAtForVisitor(iso, "Asia/Kolkata", "Not/AZone")).toBe(
      "Tue 12 Jan, 10:00 AM IST",
    );
  });

  it("fills {opens_at} everywhere it appears", () => {
    expect(fillOpensAt("Opens {opens_at}. Again: {opens_at}", "Mon")).toBe(
      "Opens Mon. Again: Mon",
    );
  });

  it("says how long the form is open", () => {
    expect(openFor("2027-01-12T04:30:00Z", "2027-01-17T12:30:00Z")).toBe(
      "5 days, 8 hours",
    );
    expect(openFor("2027-01-12T04:30:00Z", "2027-01-12T06:15:00Z")).toBe(
      "1 hour, 45 minutes",
    );
    expect(openFor("2027-01-12T04:30:00Z", "2027-01-12T04:30:00Z")).toBe("");
  });

  it("says when it opens, for the pill and the list", () => {
    const now = Date.parse("2027-01-09T04:30:00Z");
    expect(opensIn("2027-01-12T04:30:00Z", now)).toBe("Opens in 3 days");
    expect(opensIn("2027-01-09T06:30:00Z", now)).toBe("Opens in 2 hours");
    expect(opensIn("2027-01-09T04:45:00Z", now)).toBe("Opens in 15 min");
    expect(opensLater("2027-01-12T04:30:00Z", now)).toBe(true);
    expect(opensLater("2027-01-01T04:30:00Z", now)).toBe(false);
    expect(opensLater(null, now)).toBe(false);
  });

  it("counts down in days, hours and minutes, then minutes and seconds", () => {
    expect(countdown((2 * 1440 + 3 * 60 + 4) * 60_000)).toEqual({
      unit: "long",
      days: 2,
      hours: 3,
      minutes: 4,
    });
    expect(countdown(59 * 60_000 + 30_000)).toEqual({
      unit: "short",
      minutes: 59,
      seconds: 30,
    });
    expect(countdown(-5000)).toEqual({ unit: "short", minutes: 0, seconds: 0 });
  });

  it("refuses an opening in the past or after the close", () => {
    const now = Date.parse("2027-01-01T00:00:00Z");
    expect(scheduleProblem(null, null, null, now)).toBeNull();
    expect(scheduleProblem("2026-12-31T00:00:00Z", null, null, now)).toBe(
      "Pick an opening time in the future.",
    );
    // Already saved and now passed: may stay.
    expect(
      scheduleProblem("2026-12-31T00:00:00Z", null, "2026-12-31T00:00:00.000Z", now),
    ).toBeNull();
    expect(
      scheduleProblem("2027-01-05T00:00:00Z", "2027-01-04T00:00:00Z", null, now),
    ).toBe("It has to open before it closes.");
    expect(
      scheduleProblem("2027-01-05T00:00:00Z", "2027-01-06T00:00:00Z", null, now),
    ).toBeNull();
  });

  it("uses today's zone names, as some browsers still report old ones", () => {
    expect(canonicalZone("Asia/Calcutta")).toBe("Asia/Kolkata");
    expect(canonicalZone("Europe/London")).toBe("Europe/London");
    const list = zoneList("Asia/Kolkata");
    expect(list).toContain("Asia/Kolkata");
    expect(list).not.toContain("Asia/Calcutta");
    expect(new Set(list).size).toBe(list.length);
  });
});
