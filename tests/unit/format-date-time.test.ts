import { describe, expect, it } from "vitest";
import { formatDateTime, usesTwelveHours, zonedStamp, zoneName } from "@/lib/time/format";

/**
 * One date style everywhere, in the viewer's own zone (bug list HF-38,
 * decision D-7).
 */
const iso = "2026-12-17T09:00:00Z";
const kolkata = { timeZone: "Asia/Kolkata" };

describe("formatDateTime", () => {
  it("writes the day first and the month short, in the viewer's zone", () => {
    expect(formatDateTime(iso, { ...kolkata, locale: "en-GB" })).toBe(
      "17 Dec 2026, 14:30",
    );
    expect(formatDateTime(iso, { ...kolkata, style: "date" })).toBe("17 Dec 2026");
    expect(formatDateTime(iso, { ...kolkata, style: "dayMonth" })).toBe("17 Dec");
    expect(formatDateTime(iso, { ...kolkata, style: "month" })).toBe("December 2026");
    // The same moment in UTC.
    expect(formatDateTime(iso, { timeZone: "UTC", locale: "en-GB" })).toBe(
      "17 Dec 2026, 09:00",
    );
  });

  it("counts hours the way the viewer's locale does, the date unchanged", () => {
    expect(usesTwelveHours("en-GB")).toBe(false);
    expect(usesTwelveHours("en-US")).toBe(true);
    expect(formatDateTime(iso, { ...kolkata, locale: "en-US" })).toBe(
      "17 Dec 2026, 2:30 PM",
    );
    expect(formatDateTime(iso, { ...kolkata, locale: "de-DE", style: "time" })).toBe(
      "14:30",
    );
  });

  it("names the zone for the hover text", () => {
    expect(zoneName(iso, { ...kolkata, locale: "en-GB" })).toBe("GMT+5:30");
    expect(zonedStamp(iso, { ...kolkata, locale: "en-GB" })).toBe(
      "17 Dec 2026, 14:30 GMT+5:30",
    );
    expect(zonedStamp(iso, { timeZone: "UTC", locale: "en-GB" })).toBe(
      "17 Dec 2026, 09:00 UTC",
    );
  });

  it("leaves a bad value empty rather than writing Invalid Date", () => {
    expect(formatDateTime("not a date", kolkata)).toBe("");
  });
});
