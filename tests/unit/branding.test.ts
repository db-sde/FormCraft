import { describe, expect, it } from "vitest";
import {
  badgeSwitchOn,
  showHaikuformBranding,
  showMakeCard,
} from "@/domains/flywheel/branding";

const schema = (showBadge?: boolean, endingOn?: boolean) => ({
  meta: showBadge === undefined ? {} : { showBadge },
  endings: [
    { showMadeWith: endingOn },
    { showMadeWith: undefined as boolean | undefined },
  ],
});

const free = (s = schema()) => ({
  brandingRemovable: false,
  whiteLabel: false,
  schema: s,
});
const paid = (s = schema()) => ({
  brandingRemovable: true,
  whiteLabel: false,
  schema: s,
});
const agency = (s = schema(true)) => ({
  brandingRemovable: true,
  whiteLabel: true,
  schema: s,
});

describe("showHaikuformBranding (growth flywheel v1, one place)", () => {
  it("is always on for Free, whatever the form says", () => {
    expect(showHaikuformBranding(free())).toBe(true);
    expect(showHaikuformBranding(free(schema(false)))).toBe(true);
  });

  it("is off by default on Starter and up, on with the form's own switch", () => {
    expect(showHaikuformBranding(paid())).toBe(false);
    expect(showHaikuformBranding(paid(schema(true)))).toBe(true);
    expect(showHaikuformBranding(paid(schema(false)))).toBe(false);
  });

  it("counts an ending switched on the older way until the form's switch is set", () => {
    expect(badgeSwitchOn(schema(undefined, true))).toBe(true);
    expect(badgeSwitchOn(schema(false, true))).toBe(false);
    expect(showHaikuformBranding(paid(schema(undefined, true)))).toBe(true);
  });

  it("is never on for an agency's white-label, even switched on", () => {
    expect(showHaikuformBranding(agency())).toBe(false);
    expect(
      showHaikuformBranding({
        brandingRemovable: false,
        whiteLabel: true,
        schema: schema(),
      }),
    ).toBe(false);
  });
});

describe("showMakeCard", () => {
  it("is Free forms only in version 1", () => {
    expect(showMakeCard(free())).toBe(true);
    expect(showMakeCard(paid(schema(true)))).toBe(false);
    expect(showMakeCard(agency())).toBe(false);
  });
});
