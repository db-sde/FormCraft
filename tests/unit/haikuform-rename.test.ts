import { describe, expect, it } from "vitest";
import {
  HAIKUFORM_DEFAULT,
  findPreset,
  upgradeDefaultTheme,
} from "@/domains/themes/presets";
import { signatureHeaders, verifySignature } from "@/domains/webhooks/signing";
import { customHeaderProblem } from "@/domains/webhooks/headers";
import { buildSdkSnippet } from "@/domains/forms/embed-sdk";
import { buildEmbedSnippet } from "@/domains/forms/embed";
import type { ThemeV1 } from "@/domains/forms/schema/v1";

const CLASSIC: ThemeV1 = {
  primaryColor: "#F2B233",
  backgroundColor: "#F6EFE4",
  textColor: "#1E1A16",
  fontFamily: "library",
  libraryFont: "DM Sans",
  headingFont: "DM Sans",
  headingWeight: 700,
  buttonStyle: "rounded",
  cornerRadius: 10,
  spacing: "comfortable",
  preset: "formcraft",
};
const FIRST: ThemeV1 = {
  primaryColor: "#0f172a",
  backgroundColor: "#ffffff",
  fontFamily: "inter",
  buttonStyle: "rounded",
};

describe("old default themes become Haikuform's", () => {
  it("switches the untouched Classic and first defaults", () => {
    for (const theme of [CLASSIC, FIRST]) {
      expect(upgradeDefaultTheme(theme)).toEqual({
        ...HAIKUFORM_DEFAULT,
        preset: "haikuform",
      });
    }
  });

  it("keeps the logo, progress and custom CSS", () => {
    const out = upgradeDefaultTheme({
      ...FIRST,
      logoUrl: "https://x.test/l.png",
      showProgress: false,
      customCss: ".a{}",
    });
    expect(out.primaryColor).toBe("#C93A23");
    expect(out.logoUrl).toBe("https://x.test/l.png");
    expect(out.showProgress).toBe(false);
    expect(out.customCss).toBe(".a{}");
  });

  it("leaves a look the creator changed, even slightly", () => {
    const tweaked = { ...CLASSIC, cornerRadius: 16 };
    expect(upgradeDefaultTheme(tweaked)).toBe(tweaked);
    const navy = { ...FIRST, textColor: "#111111" };
    expect(upgradeDefaultTheme(navy)).toBe(navy);
    const picked = { ...FIRST, preset: "white_navy" };
    expect(upgradeDefaultTheme(picked)).toBe(picked);
  });

  it("sends ?theme=formcraft links to the new default", () => {
    expect(findPreset("formcraft")?.id).toBe("haikuform");
  });
});

describe("names customers already use keep working", () => {
  it("signs under both header names", () => {
    const h = signatureHeaders("s", "{}", new Date(1_793_031_457_000));
    expect(h["X-FormCraft-Signature"]).toBe(h["X-Haikuform-Signature"]);
    expect(h["X-FormCraft-Timestamp"]).toBe(h["X-Haikuform-Timestamp"]);
    expect(
      verifySignature(
        "s",
        "{}",
        h["X-Haikuform-Signature"]!,
        new Date(1_793_031_457_000),
      ),
    ).toBe(true);
  });

  it("reserves both header prefixes", () => {
    expect(customHeaderProblem({ name: "X-Haikuform-Event", value: "x" })).toMatch(
      /set by Haikuform/,
    );
    expect(customHeaderProblem({ name: "X-FormCraft-Event", value: "x" })).toMatch(
      /set by Haikuform/,
    );
  });

  it("gives new snippets the Haikuform names", () => {
    expect(
      buildSdkSnippet({ origin: "https://a.test", slug: "s", mode: "inline" }),
    ).toContain('data-haikuform="s"');
    const iframe = buildEmbedSnippet({
      formUrl: "https://a.test/f/s",
      formId: "f1",
      title: "T",
    });
    expect(iframe).toContain('data-haikuform="f1"');
    expect(iframe).toContain("haikuform:height");
  });
});
