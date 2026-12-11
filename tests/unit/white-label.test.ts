import { describe, expect, it, vi } from "vitest";
import {
  canManageWhiteLabel,
  contrastRatio,
  isOwnImage,
  MIN_CONTRAST,
  nearestPassing,
  parseWhiteLabel,
  WhiteLabelInput,
} from "@/domains/white-label";
import {
  buildSdkSnippet,
  EMBED_SDK_SOURCE,
  NEUTRAL_EMBED_SDK_SOURCE,
} from "@/domains/forms/embed-sdk";
import { buildEmbedSnippet } from "@/domains/forms/embed";
import { trackFunction } from "@/app/f/[slug]/pixels";
import { respondentMetadata } from "@/app/f/[slug]/respondent-metadata";

// Full white-label (P1 spec 3), the parts that need no database.

describe("button colour contrast", () => {
  it("measures WCAG contrast", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
    expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 5);
    // The spec's example: #0F6E6A with white text passes at about 5.9 : 1.
    expect(contrastRatio("#0F6E6A", "#FFFFFF")).toBeGreaterThan(5.5);
  });

  it("suggests the nearest darker colour that passes", () => {
    const light = "#F2C94C";
    expect(contrastRatio(light, "#FFFFFF")).toBeLessThan(MIN_CONTRAST);
    const fixed = nearestPassing(light);
    expect(fixed).toMatch(/^#[0-9A-F]{6}$/);
    expect(contrastRatio(fixed, "#FFFFFF")).toBeGreaterThanOrEqual(MIN_CONTRAST);
  });

  it("leaves a colour that already passes alone", () => {
    expect(nearestPassing("#0F6E6A").toUpperCase()).toBe("#0F6E6A");
  });
});

describe("the settings a workspace may save", () => {
  const base = {
    enabled: true,
    productName: "Acme Forms",
    colours: { primary: "#0F6E6A", primaryText: "#FFFFFF" },
  };

  it("takes a product name of 2 to 40 characters", () => {
    expect(WhiteLabelInput.safeParse(base).success).toBe(true);
    expect(WhiteLabelInput.safeParse({ ...base, productName: "A" }).success).toBe(false);
    expect(
      WhiteLabelInput.safeParse({ ...base, productName: "x".repeat(41) }).success,
    ).toBe(false);
  });

  it("takes only https links and a real email", () => {
    expect(
      WhiteLabelInput.safeParse({ ...base, helpUrl: "http://acme.example/help" }).success,
    ).toBe(false);
    expect(
      WhiteLabelInput.safeParse({ ...base, helpUrl: "javascript:alert(1)" }).success,
    ).toBe(false);
    expect(
      WhiteLabelInput.safeParse({ ...base, helpUrl: "https://acme.example/help" })
        .success,
    ).toBe(true);
    expect(WhiteLabelInput.safeParse({ ...base, supportEmail: "nope" }).success).toBe(
      false,
    );
  });

  it("takes only #rrggbb colours", () => {
    expect(
      WhiteLabelInput.safeParse({
        ...base,
        colours: { primary: "red", primaryText: "#FFF" },
      }).success,
    ).toBe(false);
  });

  it("reads back stored settings, and nothing from junk", () => {
    expect(parseWhiteLabel(base)?.productName).toBe("Acme Forms");
    expect(parseWhiteLabel(null)).toBeNull();
    expect(parseWhiteLabel({ enabled: "yes" })).toBeNull();
  });

  it("accepts images only from the workspace's own uploads", () => {
    const ws = "6f1c2c1e-1111-4222-8333-444455556666";
    const base = "https://project.supabase.example";
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", base);
    expect(
      isOwnImage(
        `${base}/storage/v1/object/public/theme-assets/${ws}/white-label/a.png`,
        ws,
      ),
    ).toBe(true);
    expect(
      isOwnImage(
        `${base}/storage/v1/object/public/theme-assets/00000000-0000-0000-0000-000000000000/x.png`,
        ws,
      ),
    ).toBe(false);
    expect(isOwnImage("https://evil.example/x.png", ws)).toBe(false);
    vi.unstubAllEnvs();
  });
});

describe("who manages white-label", () => {
  const agency = "a1";
  it("is the agency's team admins", () => {
    expect(
      canManageWhiteLabel({
        role: "owner",
        kind: "agency_home",
        viaAgency: false,
        agencyId: agency,
      }),
    ).toBe(true);
    expect(
      canManageWhiteLabel({
        role: "admin",
        kind: "client",
        viaAgency: true,
        agencyId: agency,
      }),
    ).toBe(true);
  });

  it("is never a client's own user, an editor, or a workspace outside an agency", () => {
    expect(
      canManageWhiteLabel({
        role: "owner",
        kind: "client",
        viaAgency: false,
        agencyId: agency,
      }),
    ).toBe(false);
    expect(
      canManageWhiteLabel({
        role: "editor",
        kind: "client",
        viaAgency: true,
        agencyId: agency,
      }),
    ).toBe(false);
    expect(
      canManageWhiteLabel({
        role: "owner",
        kind: "standard",
        viaAgency: false,
        agencyId: null,
      }),
    ).toBe(false);
  });
});

describe("embedding without the brand", () => {
  const BRAND = /haikuform|formcraft/i;

  it("serves an embed script with no brand in it", () => {
    expect(EMBED_SDK_SOURCE).toMatch(BRAND);
    expect(NEUTRAL_EMBED_SDK_SOURCE).not.toMatch(BRAND);
    expect(NEUTRAL_EMBED_SDK_SOURCE).toContain("window.__forms");
    expect(NEUTRAL_EMBED_SDK_SOURCE).toContain("data-form");
  });

  it("builds snippets with no brand in them", () => {
    const sdk = buildSdkSnippet({
      origin: "https://leads.acme.example",
      slug: "site-visit",
      mode: "popup",
      neutral: true,
    });
    expect(sdk).not.toMatch(BRAND);
    expect(sdk).toContain('data-form="site-visit"');
    expect(sdk).toContain("https://leads.acme.example/embed.js");

    const iframe = buildEmbedSnippet({
      formUrl: "https://leads.acme.example/site-visit",
      formId: "f1",
      title: "Site visit",
      neutral: true,
    });
    expect(iframe).not.toMatch(BRAND);
    expect(iframe).toContain('"form:height"');
  });

  it("keeps the usual snippets as they were", () => {
    expect(
      buildSdkSnippet({ origin: "https://haikuform.com", slug: "x", mode: "inline" }),
    ).toContain("data-haikuform");
  });

  it("names no brand in the tracking function", () => {
    const neutral = trackFunction({ metaPixelId: "123" } as never, true);
    expect(neutral).not.toMatch(BRAND);
    expect(neutral).toContain("__formsTrack");
  });
});

describe("tags on a white-label page", () => {
  it("drops the app's name, icon and preview image", () => {
    const meta = respondentMetadata("Payment", {
      enabled: true,
      productName: "Acme Forms",
      colours: { primary: "#0F6E6A", primaryText: "#FFFFFF" },
    });
    expect(meta.title).toEqual({ absolute: "Payment" });
    expect(meta.openGraph?.siteName).toBe("Acme Forms");
    expect(JSON.stringify(meta)).not.toMatch(/haikuform/i);
    expect(meta.icons).toBeTruthy();
  });

  it("leaves other pages as they were", () => {
    expect(respondentMetadata("Payment", null)).toEqual({ title: "Payment" });
  });
});

describe("PDFs for a white-label workspace", () => {
  it("name the agency's product, not Haikuform", async () => {
    const { renderDocumentPdf } = await import("@/domains/documents/pdf");
    const { PDFDocument } = await import("pdf-lib");
    const base = {
      kind: "summary" as const,
      heading: "Response summary",
      color: "#0F6E6A",
      formTitle: "Site visit",
      numberLabel: "R-0001",
      issuedAt: "11 December 2026",
      rows: [{ label: "Name", value: "Ada" }],
    };
    const keep = { updateMetadata: false };
    const branded = await PDFDocument.load(await renderDocumentPdf(base), keep);
    expect(branded.getProducer()).toBe("Haikuform");
    const labelled = await PDFDocument.load(
      await renderDocumentPdf({ ...base, producer: "Acme Forms" }),
      keep,
    );
    expect(labelled.getProducer()).toBe("Acme Forms");
    expect(labelled.getCreator()).toBe("Acme Forms");
  });
});
