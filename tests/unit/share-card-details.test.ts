// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/** The link preview's details line (growth flywheel v1, part 3). */
describe("shareCardDetails", () => {
  it("is the close date, the questions and a rough time", async () => {
    const { shareCardDetails } = await import("@/domains/forms/share-card");
    expect(shareCardDetails({ closesAt: "2027-01-18T10:00:00Z", answerable: 4 })).toBe(
      "18 January · 4 questions · about 1 minute",
    );
    expect(shareCardDetails({ closesAt: null, answerable: 1 })).toBe(
      "1 question · about 1 minute",
    );
    expect(shareCardDetails({ closesAt: null, answerable: 12 })).toBe(
      "12 questions · about 3 minutes",
    );
    expect(shareCardDetails({ closesAt: "not a date", answerable: 0 })).toBeNull();
  });

  it("only takes images from this app's own storage", async () => {
    const { cardImage } = await import("@/domains/forms/share-card");
    expect(await cardImage("https://evil.example/logo.png")).toBeNull();
    expect(await cardImage(null)).toBeNull();
  });
});
