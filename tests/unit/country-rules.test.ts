import { describe, expect, it } from "vitest";
import {
  COUNTRY_CODES,
  countryName,
  flag,
  headerCountry,
  isCountryCode,
} from "@/domains/geo/countries";
import {
  GeoRule,
  NO_COUNTRIES,
  UNKNOWN_COUNTRY,
  isBlocked,
  phoneMessage,
  phoneRefused,
  readGeoRule,
  textFor,
} from "@/domains/geo/rule";
import { blockedPageHtml } from "@/domains/geo/blocked-page";
import { deviceOf, visitorHash } from "@/domains/geo/visit";

/** Restrict by country (P3 spec 54): the rule, the list and the page. */
const rule = (over: Partial<GeoRule> = {}): GeoRule => ({
  mode: "allow",
  countries: ["IN", "AE", "GB", "US", "SG"],
  unknown: "allow",
  message: { en: "Sorry, this form is for buyers in India and NRIs." },
  show_country: true,
  check_phone: true,
  phone_message: {
    en: "Please use a phone number from one of these countries: {countries}.",
  },
  ...over,
});

describe("countries", () => {
  it("knows the ISO list as Vercel sends it, with Kosovo", () => {
    expect(COUNTRY_CODES).toHaveLength(250);
    expect(new Set(COUNTRY_CODES).size).toBe(250);
    expect(isCountryCode("BR")).toBe(true);
    expect(isCountryCode("XK")).toBe(true);
    expect(isCountryCode("ZZ")).toBe(false);
    expect(isCountryCode("br")).toBe(false);
  });

  it("reads the header: two letters, upper-cased, else unknown", () => {
    expect(headerCountry("br")).toBe("BR");
    expect(headerCountry(" IN ")).toBe("IN");
    expect(headerCountry(null)).toBeNull();
    expect(headerCountry("")).toBeNull();
    expect(headerCountry("BRA")).toBeNull();
    expect(headerCountry("B1")).toBeNull();
  });

  it("names and flags a country", () => {
    expect(countryName("BR")).toBe("Brazil");
    expect(flag("IN")).toBe("🇮🇳");
    expect(flag("x")).toBe("");
  });
});

describe("the rule", () => {
  it("only allow: the listed countries in, the rest out", () => {
    expect(isBlocked(rule(), "IN")).toBe(false);
    expect(isBlocked(rule(), "BR")).toBe(true);
  });

  it("block: the listed countries out", () => {
    const blocking = rule({ mode: "block", countries: ["RU", "VN"] });
    expect(isBlocked(blocking, "RU")).toBe(true);
    expect(isBlocked(blocking, "IN")).toBe(false);
  });

  it("an unknown country follows the owner's choice", () => {
    expect(isBlocked(rule({ unknown: "allow" }), null)).toBe(false);
    expect(isBlocked(rule({ unknown: "block" }), null)).toBe(true);
  });

  it("refuses an empty list and unknown codes", () => {
    const empty = GeoRule.safeParse({ ...rule(), countries: [] });
    expect(empty.success).toBe(false);
    expect(empty.error?.issues[0]?.message).toBe(NO_COUNTRIES);
    const unknown = GeoRule.safeParse({ ...rule(), countries: ["IN", "ZZ"] });
    expect(unknown.error?.issues[0]?.message).toBe(UNKNOWN_COUNTRY);
  });

  it("keeps messages to 200 characters of plain text", () => {
    expect(
      GeoRule.safeParse({ ...rule(), message: { en: "x".repeat(201) } }).success,
    ).toBe(false);
    expect(GeoRule.safeParse({ ...rule(), message: { en: "<b>hi</b>" } }).success).toBe(
      false,
    );
    expect(GeoRule.safeParse({ ...rule(), message: {} }).success).toBe(false);
    expect(GeoRule.safeParse(rule()).success).toBe(true);
  });

  it("reads a stored rule, and nothing else, as on", () => {
    expect(readGeoRule(rule())?.mode).toBe("allow");
    expect(readGeoRule(null)).toBeNull();
    expect(readGeoRule({ mode: "allow" })).toBeNull();
  });

  it("picks the message for the language, else the form's own", () => {
    const map = { en: "Sorry", hi: "क्षमा करें" };
    expect(textFor(map, "hi", "en", "x")).toBe("क्षमा करें");
    expect(textFor(map, "fr", "en", "x")).toBe("Sorry");
    expect(textFor(undefined, "fr", "en", "x")).toBe("x");
  });
});

describe("phone numbers", () => {
  it("refuses a country outside the list, only when the check is on", () => {
    expect(phoneRefused(rule(), "ID")).toBe(true);
    expect(phoneRefused(rule(), "IN")).toBe(false);
    expect(phoneRefused(rule({ check_phone: false }), "ID")).toBe(false);
    expect(phoneRefused(rule(), undefined)).toBe(false);
    expect(phoneRefused(rule({ mode: "block", countries: ["ID"] }), "ID")).toBe(true);
  });

  it("fills the country list in", () => {
    expect(phoneMessage(rule(), "en", "en")).toBe(
      "Please use a phone number from one of these countries: India, UAE, UK, US, Singapore.",
    );
  });
});

describe("the blocked page", () => {
  const page = (over: Partial<Parameters<typeof blockedPageHtml>[0]> = {}) =>
    blockedPageHtml({
      title: "Property enquiry",
      message: "Sorry, this form is for buyers in India.",
      countryLine: "We think you're in Brazil.",
      theme: { backgroundColor: "#101820", primaryColor: "#c43c26" },
      lang: "en",
      ...over,
    });

  it("shows the name, the message and the country, in the form's colours", () => {
    const html = page();
    expect(html).toContain("<title>Property enquiry</title>");
    expect(html).toContain("Sorry, this form is for buyers in India.");
    expect(html).toContain("We think you&#39;re in Brazil.");
    expect(html).toContain("background:#101820");
    // Light text on a dark background.
    expect(html).toContain("color:#ffffff");
    expect(html).toContain('content="noindex, nofollow"');
    expect(html).not.toContain("<script");
  });

  it("escapes what the owner wrote and ignores bad theme values", () => {
    const html = page({
      title: '<img src=x onerror="alert(1)">',
      message: "</h1><script>alert(1)</script>",
      theme: {
        backgroundColor: "red;background:url(x)",
        logoUrl: "javascript:alert(1)",
      },
    });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("background:#ffffff");
  });

  it("right to left for Arabic, Hebrew and Urdu", () => {
    expect(page({ lang: "ar" })).toContain('lang="ar" dir="rtl"');
    expect(page({ lang: "<x>" })).toContain('lang="en"');
  });
});

describe("the log", () => {
  it("tells phones from computers", () => {
    expect(
      deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148"),
    ).toBe("phone");
    expect(deviceOf("Mozilla/5.0 (Linux; Android 14; Pixel 7) Mobile Safari")).toBe(
      "phone",
    );
    expect(deviceOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605")).toBe(
      "computer",
    );
    expect(deviceOf("curl/8.4.0")).toBe("other");
    expect(deviceOf(null)).toBe("other");
  });

  it("hashes a visitor the same all day and differently the next", async () => {
    const day = new Date("2026-12-16T09:00:00Z");
    const later = new Date("2026-12-16T22:00:00Z");
    const next = new Date("2026-12-17T09:00:00Z");
    const a = await visitorHash("203.0.113.9", "UA", day);
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(await visitorHash("203.0.113.9", "UA", later)).toBe(a);
    expect(await visitorHash("203.0.113.9", "UA", next)).not.toBe(a);
    expect(await visitorHash("203.0.113.10", "UA", day)).not.toBe(a);
  });
});
