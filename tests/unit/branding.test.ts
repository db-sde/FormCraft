import { describe, expect, it } from "vitest";
import { showsMadeWith } from "@/domains/forms/branding";

const ending = (showMadeWith?: boolean) => ({
  id: "e",
  title: "Thanks",
  isDefault: true,
  ...(showMadeWith === undefined ? {} : { showMadeWith }),
});

describe("the Made with FormCraft badge (P2.1)", () => {
  it("can only be switched off on a plan that allows it", () => {
    expect(showsMadeWith(ending(false), true)).toBe(false);
    expect(showsMadeWith(ending(false), false)).toBe(true);
  });

  it("shows by default only on a plan that can't remove it (QA FC17-P14)", () => {
    expect(showsMadeWith(ending(), false)).toBe(true);
    expect(showsMadeWith(ending(), true)).toBe(false);
  });

  it("shows on a paid plan when the creator switches it on", () => {
    expect(showsMadeWith(ending(true), true)).toBe(true);
    expect(showsMadeWith(ending(true), false)).toBe(true);
  });
});
