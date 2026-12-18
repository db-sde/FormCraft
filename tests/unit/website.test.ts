import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { hasSessionCookie, siteRoute } from "@/lib/site/route";
import { isSitePage, siteFile, sitemapPages, templatePagePath } from "@/lib/site/pages";
import { siteCsp } from "@/lib/http/csp";
import { madeHere, websiteSource } from "@/domains/site/template-use";
import { SENT_PAGE, parseSiteForm, teamEmail } from "@/domains/site/submissions";
import { HONEYPOT_FIELD } from "@/domains/site/fields";

vi.mock("server-only", () => ({}));

const PUBLIC = join(__dirname, "..", "..", "public");

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

/** The marketing website inside the app (owner, 18 Dec 2026). */
describe("website pages", () => {
  it("knows every built page, and each has its file in public/site", () => {
    for (const path of [
      "/",
      "/pricing",
      "/features",
      "/templates",
      "/legal/dpa",
      "/sent/message",
    ]) {
      expect(isSitePage(path), path).toBe(true);
      expect(existsSync(join(PUBLIC, siteFile(path))), path).toBe(true);
    }
  });

  it("leaves the app's own legal pages and the design options out", () => {
    for (const path of [
      "/legal/privacy",
      "/legal/terms",
      "/legal/subprocessors",
      "/home-options/1",
    ]) {
      expect(isSitePage(path), path).toBe(false);
    }
  });

  it("finds a template's page from its slug", () => {
    expect(templatePagePath("lead-capture-form")).toBe(
      "/templates/lead-generation/lead-capture-form",
    );
    expect(templatePagePath("no-such-template")).toBeNull();
  });

  it("lists indexable pages in the sitemap, never noindex ones", () => {
    const paths = sitemapPages().map((p) => p.path);
    expect(paths).toContain("/");
    expect(paths).toContain("/templates/lead-generation/lead-capture-form");
    expect(paths).not.toContain("/sent/message");
    expect(paths.length).toBeGreaterThan(1100);
  });

  it("serves only scripts from files, with no Google Fonts and a hidden field on each form", () => {
    for (const path of ["/", "/support", "/legal/cookies", "/tools/nps-calculator"]) {
      const html = readFileSync(join(PUBLIC, siteFile(path)), "utf8");
      expect(html, path).not.toMatch(/<script>/);
      expect(html, path).not.toMatch(/fonts\.googleapis|fonts\.gstatic/);
      const forms = html.match(/<form\b[^>]*action="\/api\/[^"]*"[^>]*>/g) ?? [];
      const traps = html.match(new RegExp(`name="${HONEYPOT_FIELD}"`, "g")) ?? [];
      expect(traps.length, path).toBe(forms.length);
    }
  });
});

describe("siteRoute", () => {
  it("rewrites a site page to its file", () => {
    expect(siteRoute("/", false)).toEqual({ kind: "page", file: "/site/index.html" });
    expect(siteRoute("/pricing", true)).toEqual({
      kind: "page",
      file: "/site/pricing/index.html",
    });
  });

  it("drops a trailing slash", () => {
    expect(siteRoute("/pricing/", false)).toEqual({ kind: "redirect", to: "/pricing" });
  });

  it("shows signed-in creators the app's gallery at /templates", () => {
    expect(siteRoute("/templates", false)).toEqual({
      kind: "page",
      file: "/site/templates/index.html",
    });
    expect(siteRoute("/templates", true)).toBeNull();
    // Category and template pages are the site's either way.
    expect(siteRoute("/templates/lead-generation", true)?.kind).toBe("page");
  });

  it("moves the app's old template addresses to the site's", () => {
    expect(siteRoute("/templates/lead-capture-form", false)).toEqual({
      kind: "redirect",
      to: "/templates/lead-generation/lead-capture-form",
    });
  });

  it("leaves the app's routes alone", () => {
    for (const path of [
      "/dashboard",
      "/login",
      "/f/abc",
      "/legal/privacy",
      "/templates/x/use",
    ]) {
      expect(siteRoute(path, false), path).toBeNull();
    }
  });

  it("serves the site's files as they are, and hides public/site's own names", () => {
    expect(siteRoute("/assets/site.css", false)).toEqual({ kind: "static" });
    expect(siteRoute("/llms.txt", false)).toEqual({ kind: "static" });
    expect(siteRoute("/6f1c2a9e4b7d4e0f8a3c5b2d1e9f7a6c.txt", false)).toEqual({
      kind: "static",
    });
    expect(siteRoute("/site/pricing/index.html", false)).toEqual({ kind: "hidden" });
  });

  it("tells a Supabase session cookie from others", () => {
    expect(hasSessionCookie(["sb-abc-auth-token"])).toBe(true);
    expect(hasSessionCookie(["sb-abc-auth-token.0", "x"])).toBe(true);
    expect(hasSessionCookie(["hf_currency", "sb-abc-auth-token-code-verifier"])).toBe(
      false,
    );
  });

  it("gives site pages a policy with no inline scripts and no other hosts", () => {
    const csp = siteCsp(true);
    const scripts = csp.split("; ").find((d) => d.startsWith("script-src"));
    expect(scripts).toBe("script-src 'self'");
    expect(csp).not.toMatch(/https?:\/\//);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(siteCsp(false)).not.toContain("upgrade-insecure-requests");
  });
});

describe("Use this template", () => {
  it("keeps only the known src values", () => {
    expect(websiteSource("hero")).toBe("hero");
    expect(websiteSource("evil")).toBeNull();
    expect(websiteSource(null)).toBeNull();
  });

  it("makes a copy only for requests started on this site", () => {
    expect(madeHere("same-origin")).toBe(true);
    expect(madeHere("none")).toBe(true);
    expect(madeHere(null)).toBe(true);
    expect(madeHere("cross-site")).toBe(false);
    expect(madeHere("same-site")).toBe(false);
  });
});

describe("website forms", () => {
  it("accepts a support message and keeps what was written", () => {
    const parsed = parseSiteForm(
      "support",
      form({
        email: " Ana@Example.COM ",
        topic: "Responses",
        form_url: "https://haikuform.com/f/abc",
        message: "It broke\r\nyesterday",
      }),
    );
    expect(parsed).toEqual({
      ok: true,
      submission: {
        kind: "support",
        email: "ana@example.com",
        fields: {
          topic: "Responses",
          form_url: "https://haikuform.com/f/abc",
          message: "It broke\nyesterday",
        },
      },
    });
  });

  it("refuses a missing required field, a bad email, a bad link or an over-long field", () => {
    expect(parseSiteForm("newsletter", form({}))).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(parseSiteForm("newsletter", form({ email: "not an email" })).ok).toBe(false);
    expect(parseSiteForm("support", form({ email: "a@b.co", topic: "x" })).ok).toBe(
      false,
    );
    expect(
      parseSiteForm(
        "report_abuse",
        form({ form_url: "javascript:alert(1)", reason: "Scam" }),
      ).ok,
    ).toBe(false);
    expect(parseSiteForm("feature_request", form({ idea: "x".repeat(3001) })).ok).toBe(
      false,
    );
  });

  it("takes an abuse report or a suggestion without an email", () => {
    expect(
      parseSiteForm(
        "report_abuse",
        form({ form_url: "https://x.example/f/1", reason: "Phishing" }),
      ).ok,
    ).toBe(true);
    expect(parseSiteForm("feature_request", form({ idea: "Dark mode" })).ok).toBe(true);
  });

  it("quietly drops a post that filled in the hidden field", () => {
    expect(
      parseSiteForm(
        "newsletter",
        form({ email: "bot@example.com", [HONEYPOT_FIELD]: "http://spam" }),
      ),
    ).toEqual({ ok: false, reason: "bot" });
  });

  it("sends each outcome to its /sent page, and every one exists", () => {
    for (const page of Object.values(SENT_PAGE))
      expect(isSitePage(page), page).toBe(true);
  });

  it("writes the team email with the sender's words escaped", () => {
    const email = teamEmail({
      kind: "feature_request",
      email: null,
      fields: { idea: "<script>alert(1)</script>" },
    });
    expect(email.subject).toBe("[Website] Suggestion (no email given)");
    expect(email.html).not.toContain("<script>");
    expect(email.text).toContain("Idea: <script>alert(1)</script>");
  });
});
