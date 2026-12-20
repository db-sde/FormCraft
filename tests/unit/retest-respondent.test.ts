// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { createQuestion } from "@/domains/forms/builder";

describe("retest: the respondent's form", () => {
  it("a new date question saves no format, so each region gets its own (HF-66)", () => {
    // jsdom's navigator says en-US, the case that used to save MM DD YYYY.
    expect(navigator.language).toMatch(/^en/);
    const date = createQuestion("date", 0);
    expect(date.settings).not.toHaveProperty("format");
  });
});

describe("time zone box (HF-67)", () => {
  it("finds a zone however it's typed, and nothing half typed", async () => {
    const { zoneFromText } = await import("@/components/runtime/time-inputs");
    const zones = ["America/New_York", "Asia/Kolkata", "Europe/London"];
    expect(zoneFromText(zones, "asia/kolkata")).toBe("Asia/Kolkata");
    expect(zoneFromText(zones, "America/New York")).toBe("America/New_York");
    expect(zoneFromText(zones, "Asia/Kol")).toBeNull();
    expect(zoneFromText(zones, "  ")).toBeNull();
  });
});

describe("slider on a narrow track (N-7)", () => {
  it("keeps the bubble over the handle and inside the track", async () => {
    const { bubblePosition } = await import("@/components/runtime/slider-input");
    // 328px track, 28px handle: at 50% the handle's centre is at 164.
    expect(bubblePosition(328, 60, 50)).toBe(164 - 30);
    // At the ends it stays inside rather than centred off the edge.
    expect(bubblePosition(328, 60, 0)).toBe(0);
    expect(bubblePosition(328, 60, 100)).toBe(328 - 60);
  });

  it("labels only the ticks that fit, ends always", async () => {
    const { labelledTicks } = await import("@/components/runtime/slider-input");
    const labels = Array.from({ length: 11 }, (_, i) =>
      (i * 1000).toLocaleString("en-US"),
    );
    const narrow = labelledTicks(labels, 320);
    expect(narrow.has(0)).toBe(true);
    expect(narrow.has(10)).toBe(true);
    expect(narrow.size).toBeLessThan(11);
    // Neighbours never both labelled at that width.
    for (const i of narrow) expect(narrow.has(i + 1)).toBe(false);
    // Wide enough, or not measured yet: every one.
    expect(labelledTicks(labels, 2000).size).toBe(11);
    expect(labelledTicks(labels, 0).size).toBe(11);
  });
});
