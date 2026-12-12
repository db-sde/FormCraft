import { describe, expect, it } from "vitest";
import {
  fileTitle,
  guessMediaKind,
  itemMeta,
  usageLine,
  type KitItem,
} from "@/domains/brand-kit/shared";
import { ThemeV1 } from "@/domains/forms/schema/v1";
import { applyPreset, THEME_PRESETS } from "@/domains/themes/presets";

const base = {
  id: "i",
  refId: "r",
  name: "Acme logo",
  scope: "all" as const,
  sharedWith: [],
  usage: { forms: 0, workspaces: [] },
};

describe("the brand kit (P1 spec 12)", () => {
  it("says where an item is used, naming three workspaces at most", () => {
    expect(usageLine({ forms: 0, workspaces: [] })).toBe("Not used in any form yet.");
    expect(usageLine({ forms: 1, workspaces: ["Lotus Dental"] })).toBe(
      "Used in 1 form across Lotus Dental.",
    );
    expect(usageLine({ forms: 3, workspaces: ["Kiran Realty", "Lotus Dental"] })).toBe(
      "Used in 3 forms across Kiran Realty and Lotus Dental.",
    );
    expect(
      usageLine({
        forms: 14,
        workspaces: ["Kiran Realty", "Lotus Dental", "Sahyadri Treks", "A", "B"],
      }),
    ).toBe(
      "Used in 14 forms across Kiran Realty, Lotus Dental, Sahyadri Treks and 2 more.",
    );
  });

  it("writes each card's second line", () => {
    const file = {
      id: "f",
      name: "Acme logo",
      kind: "logo" as const,
      url: "https://x.test/a.png",
      mimeType: "image/png",
      sizeBytes: 10,
      width: 1920,
      height: 1080,
    };
    const items: KitItem[] = [
      { ...base, kind: "file", file },
      { ...base, kind: "file", file, usage: { forms: 14, workspaces: [] } },
      {
        ...base,
        kind: "theme",
        theme: ThemeV1.parse({}),
        usage: { forms: 31, workspaces: [] },
      },
      {
        ...base,
        kind: "template",
        questionCount: 4,
        usage: { forms: 1, workspaces: [] },
      },
    ];
    expect(items.map(itemMeta)).toEqual([
      "PNG · 1920 × 1080",
      "PNG · used in 14 forms",
      "Theme · 31 forms",
      "Template · 1 use",
    ]);
  });

  it("guesses what a picture is, and names it after its file", () => {
    expect(guessMediaKind("image/png", 180, 180)).toBe("favicon");
    expect(guessMediaKind("image/jpeg", 1920, 1080)).toBe("background");
    expect(guessMediaKind("image/png", 600, 200)).toBe("logo");
    expect(fileTitle("acme_logo-white.png")).toBe("acme logo white");
    expect(fileTitle(".png")).toBe("Picture");
  });

  it("remembers the brand theme a look came from until a preset replaces it", () => {
    const id = "0b9c8f0e-1c1a-4f7e-9a51-6a0f8d1c2b3a";
    const theme = ThemeV1.parse({ brandThemeId: id });
    expect(theme.brandThemeId).toBe(id);
    expect(applyPreset(theme, THEME_PRESETS[0]).brandThemeId).toBeUndefined();
    expect(ThemeV1.safeParse({ brandThemeId: "not-an-id" }).success).toBe(false);
  });
});
