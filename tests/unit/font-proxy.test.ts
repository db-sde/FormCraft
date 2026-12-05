import { describe, expect, it } from "vitest";
import { gstaticUrlFor, rewriteFontCss } from "@/domains/themes/font-proxy";

const face = (src: string) =>
  `/* latin */\n@font-face {\n  font-family: 'Fraunces';\n  src: url(${src}) format('woff2');\n}\n`;

describe("font proxy", () => {
  it("moves plain and kit font URLs to our own domain", () => {
    const css =
      face("https://fonts.gstatic.com/s/fraunces/v38/AbC_d-1.woff2") +
      face(
        "https://fonts.gstatic.com/l/font?kit=6NVU8Fy_L-Q&skey=2eca4ab215eafb9c&v=v38",
      );
    const out = rewriteFontCss(css)!;
    expect(out).toContain("url(/fonts/file/s/fraunces/v38/AbC_d-1.woff2)");
    expect(out).toContain("url(/fonts/file/l/6NVU8Fy_L-Q/2eca4ab215eafb9c/v38.woff2)");
    expect(out).not.toMatch(/gstatic/);
  });

  it("moves the numbered slices large (CJK) families come in", () => {
    // Zen Kaku Gothic New, Haikuform's default font, is served this way.
    const out = rewriteFontCss(
      face(
        "https://fonts.gstatic.com/s/zenkakugothicnew/v19/gNMVW2drQpDw0GjzrVNFf_valaDBcznOqs7r1hrlwP4.10.woff2",
      ),
    );
    expect(out).toContain(
      "url(/fonts/file/s/zenkakugothicnew/v19/gNMVW2drQpDw0GjzrVNFf_valaDBcznOqs7r1hrlwP4.10.woff2)",
    );
    expect(gstaticUrlFor("s/zenkakugothicnew/v19/AbC.104.woff2")).toBe(
      "https://fonts.gstatic.com/s/zenkakugothicnew/v19/AbC.104.woff2",
    );
    expect(gstaticUrlFor("s/x/v1/AbC.1.2.woff2")).toBeNull();
  });

  it("refuses a stylesheet that would still load something from elsewhere", () => {
    expect(rewriteFontCss(face("https://evil.example/x.woff2"))).toBeNull();
    expect(rewriteFontCss(face("https://fonts.gstatic.com/s/a/v1/x.ttf"))).toBeNull();
    // Comments may mention addresses; they load nothing.
    expect(rewriteFontCss("/* see https://fonts.google.com */")).not.toBeNull();
  });

  it("maps only the two path forms back to Google", () => {
    expect(gstaticUrlFor("s/fraunces/v38/AbC.woff2")).toBe(
      "https://fonts.gstatic.com/s/fraunces/v38/AbC.woff2",
    );
    expect(gstaticUrlFor("l/AbC_-9/2eca4ab215eafb9c/v38.woff2")).toBe(
      "https://fonts.gstatic.com/l/font?kit=AbC_-9&skey=2eca4ab215eafb9c&v=v38",
    );
    for (const bad of [
      "s/x/v1/../../secret.woff2",
      "l/AbC/notHEX!/v38.woff2",
      "l/AbC/2eca/v38.woff2?x=1",
      "l/AbC&evil=1/2eca/v38.woff2",
      "x.woff2",
    ]) {
      expect(gstaticUrlFor(bad), bad).toBeNull();
    }
  });
});
