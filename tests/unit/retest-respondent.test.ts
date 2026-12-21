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

  it("takes a city alone, any spacing, or a country (round two)", async () => {
    const { zoneFromText, countryOfZone } = await import("@/lib/time/zone-search");
    const zones = ["America/New_York", "Asia/Calcutta", "Asia/Kolkata", "Europe/London"];
    expect(zoneFromText(zones, "Asia / Kolkata")).toBe("Asia/Kolkata");
    expect(zoneFromText(zones, "kolkata")).toBe("Asia/Kolkata");
    expect(zoneFromText(zones, "new york")).toBe("America/New_York");
    expect(zoneFromText(zones, "India")).toBe("Asia/Kolkata");
    expect(zoneFromText(["Asia/Calcutta"], "india")).toBe("Asia/Kolkata");
    expect(zoneFromText(zones, "United Kingdom")).toBe("Europe/London");
    // Several zones (the US): a city is needed.
    expect(zoneFromText(zones, "United States")).toBeNull();
    expect(zoneFromText(zones, "Kol")).toBeNull();
    expect(countryOfZone("Asia/Kolkata")).toBe("India");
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

describe("phone box's first country (round two)", () => {
  it("stays inside the question's countries and the form's rule", async () => {
    const { phoneFallback } = await import("@/components/runtime/lead-inputs");
    // India only, browser in the US: India, not "type the code yourself".
    expect(phoneFallback(undefined, ["IN"], "US")).toBe("IN");
    expect(phoneFallback(undefined, ["IN", "AE"], "AE")).toBe("AE");
    expect(phoneFallback("GB", ["IN"], "US")).toBe("IN");
    expect(phoneFallback("in", [], "US")).toBe("IN");
    expect(phoneFallback(undefined, [], "US")).toBe("US");
    // Only the form's country rule (checking phones too).
    const india = { mode: "allow" as const, countries: ["IN"] };
    expect(phoneFallback(undefined, [], "US", india)).toBe("IN");
    expect(phoneFallback("US", [], undefined, india)).toBe("IN");
    expect(
      phoneFallback(undefined, [], "BR", { mode: "block", countries: ["BR"] }),
    ).toBeUndefined();
  });
});

describe("places left on an edit link (round two)", () => {
  it("counts the response's own places as free for it", async () => {
    const { countsForEdit } = await import("@/domains/forms/option-limits");
    const schema = {
      questions: [
        {
          id: "slot",
          type: "single_select",
          order: 0,
          label: "Slot",
          required: true,
          settings: {
            options: [
              { id: "am", label: "Morning" },
              { id: "pm", label: "Evening" },
            ],
            limits: { enabled: true, max: { am: 10, pm: 10 } },
          },
        },
      ],
    } as never;
    expect(countsForEdit(schema, { slot: { am: 0, pm: 3 } }, { slot: "am" })).toEqual({
      slot: { am: 1, pm: 3 },
    });
    expect(countsForEdit(schema, { slot: { am: 0 } }, {})).toEqual({ slot: { am: 0 } });
  });
});
