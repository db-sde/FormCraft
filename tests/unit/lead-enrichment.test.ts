import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  csvCells,
  DEFAULT_SETTINGS,
  EnrichmentSettings,
  enrichmentPayload,
  fillGaps,
  joinLocation,
  keepDetails,
  linkedinUrl,
  monthKey,
  normaliseSize,
  pausedText,
  readSettings,
  resetDay,
  settingsProblem,
  sizeFromCount,
  skipText,
  companyValue,
  type CompanyData,
} from "@/domains/enrichment/settings";
import {
  emailDomain,
  isBuiltInFree,
  kindFromRows,
  registrableDomain,
} from "@/domains/enrichment/domains";
import {
  keyEnding,
  keyProblem,
  lookupRequest,
  mapApollo,
  mapHunter,
  mapPeopleDataLabs,
  readReply,
} from "@/domains/enrichment/providers";
import {
  assertPublicHost,
  readCompanyHtml,
  readWebsite,
  RefusedHostError,
  robotsAllowsHome,
  sanitiseSvg,
} from "@/domains/enrichment/website";
import { bySize } from "@/domains/enrichment/list";
import { contactProperties } from "@/domains/integrations/hubspot";
import type { FormSchemaV1 } from "@/domains/forms/schema";

const BRIGHTLOOM: CompanyData = {
  name: "Brightloom Analytics",
  size: "51 to 200",
  industry: "Software",
  location: "Bengaluru, India",
  linkedin: "https://www.linkedin.com/company/brightloom",
  website: "brightloom.io",
  description: null,
};

describe("settings", () => {
  it("defaults to off with the free reader and a 500 limit", () => {
    expect(readSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.on).toBe(false);
    expect(DEFAULT_SETTINGS.source).toBe("website");
    expect(DEFAULT_SETTINGS.monthlyLimit).toBe(500);
  });

  it("keeps the limit between 0 and 100,000 and the wait between 5 and 60", () => {
    const ok = { ...DEFAULT_SETTINGS, monthlyLimit: 0 };
    expect(EnrichmentSettings.safeParse(ok).success).toBe(true);
    expect(EnrichmentSettings.safeParse({ ...ok, monthlyLimit: 100_001 }).success).toBe(
      false,
    );
    expect(EnrichmentSettings.safeParse({ ...ok, monthlyLimit: -1 }).success).toBe(false);
    expect(EnrichmentSettings.safeParse({ ...ok, waitSeconds: 4 }).success).toBe(false);
    expect(EnrichmentSettings.safeParse({ ...ok, waitSeconds: 61 }).success).toBe(false);
  });

  it("needs an email question to turn on", () => {
    const schema = {
      questions: [
        { id: "q1", type: "short_text", label: "Name", order: 0, settings: {} },
      ],
    } as unknown as FormSchemaV1;
    expect(settingsProblem({ ...DEFAULT_SETTINGS, on: true }, schema)).toMatch(
      /email question/,
    );
    const withEmail = {
      questions: [
        { id: "e1", type: "email", label: "Work email", order: 0, settings: {} },
      ],
    } as unknown as FormSchemaV1;
    expect(
      settingsProblem({ ...DEFAULT_SETTINGS, on: true, questionId: "e1" }, withEmail),
    ).toBeNull();
    expect(settingsProblem({ ...DEFAULT_SETTINGS, on: false }, schema)).toBeNull();
  });

  it("says when the month's limit pauses it and when it resets", () => {
    const dec = Date.UTC(2026, 11, 18);
    expect(resetDay(dec)).toBe("1 Jan");
    expect(pausedText(500, dec)).toBe(
      "Paused: monthly limit of 500 reached. Resets on 1 Jan.",
    );
    expect(monthKey(dec)).toBe("2026-12-01");
  });

  it("explains a skipped free domain", () => {
    expect(skipText("free_domain", "gmail.com")).toBe(
      "Skipped: gmail.com is a free email provider",
    );
  });
});

describe("company details", () => {
  it("normalises sizes into bands", () => {
    expect(sizeFromCount(120)).toBe("51 to 200");
    expect(normaliseSize("51-200")).toBe("51 to 200");
    expect(bySize("11 to 50", "51 to 200")).toBeLessThan(0);
    expect(bySize("1,001 to 5,000", "201 to 500")).toBeGreaterThan(0);
  });

  it("builds LinkedIn links and locations", () => {
    expect(linkedinUrl("linkedin.com/company/brightloom")).toBe(
      "https://www.linkedin.com/company/brightloom",
    );
    expect(linkedinUrl("https://evil.example/company/x")).toBeNull();
    expect(joinLocation("Bengaluru", "India")).toBe("Bengaluru, India");
  });

  it("keeps only the chosen details and fills gaps from the website", () => {
    const kept = keepDetails(BRIGHTLOOM, ["name", "size"]);
    expect(kept.name).toBe("Brightloom Analytics");
    expect(kept.industry ?? null).toBeNull();
    const filled = fillGaps(
      { name: "Brightloom Analytics", size: "51 to 200" },
      { name: "Brightloom", linkedin: "https://www.linkedin.com/company/brightloom" },
    );
    expect(filled.name).toBe("Brightloom Analytics");
    expect(filled.linkedin).toBe("https://www.linkedin.com/company/brightloom");
    expect(filled.fromWebsite).toContain("linkedin");
  });

  it("feeds CSV columns, webhooks and mappings", () => {
    const row = {
      status: "enriched",
      source: "peopledatalabs",
      domain: "brightloom.io",
      data: BRIGHTLOOM,
    };
    expect(csvCells(row).company_name).toBe("Brightloom Analytics");
    expect(csvCells(null).company_name).toBe("");
    expect(enrichmentPayload(row).company?.size).toBe("51 to 200");
    expect(companyValue(BRIGHTLOOM, "industry")).toBe("Software");
    expect(companyValue(BRIGHTLOOM, "secret")).toBeNull();
  });

  it("maps 'Company name' into a HubSpot contact", () => {
    const props = contactProperties(
      {
        questions: [{ id: "e1", type: "email", label: "Email", order: 0, settings: {} }],
      } as never,
      { e1: "meera@brightloom.io" },
      { email: "e1", company: "company:name" },
      enrichmentPayload({
        status: "enriched",
        domain: "brightloom.io",
        source: "peopledatalabs",
        data: BRIGHTLOOM,
      }).company,
    );
    expect(props.email).toBe("meera@brightloom.io");
    expect(props.company).toBe("Brightloom Analytics");
  });
});

describe("domains", () => {
  it("reads the domain from an email", () => {
    expect(emailDomain("Meera@Brightloom.io")).toBe("brightloom.io");
    expect(emailDomain("nope")).toBeNull();
  });

  it("knows free mailbox providers, including subdomains", () => {
    expect(isBuiltInFree("gmail.com")).toBe(true);
    expect(isBuiltInFree("rediffmail.com")).toBe(true);
    expect(isBuiltInFree("brightloom.io")).toBe(false);
    expect(
      kindFromRows("mail.mailinator.com", [
        { domain: "mailinator.com", kind: "disposable" },
      ]),
    ).toBe("disposable");
  });
});

describe("providers", () => {
  it("sends only the domain, with the key in a header", () => {
    for (const p of ["apollo", "peopledatalabs", "hunter"] as const) {
      const r = lookupRequest(p, "sk_secret", "brightloom.io");
      expect(r.url).toContain("brightloom.io");
      expect(r.url).not.toContain("sk_secret");
      expect(Object.values(r.headers)).toContain("sk_secret");
    }
  });

  it("maps each provider's company", () => {
    expect(
      mapPeopleDataLabs(
        {
          display_name: "Brightloom Analytics",
          size: "51-200",
          industry: "computer software",
          location: { locality: "bengaluru", country: "india" },
          linkedin_url: "linkedin.com/company/brightloom",
        },
        "brightloom.io",
      ),
    ).toMatchObject({ name: "Brightloom Analytics", size: "51 to 200" });
    expect(
      mapApollo(
        { organization: { name: "Brightloom", estimated_num_employees: 120 } },
        "brightloom.io",
      ),
    ).toMatchObject({ name: "Brightloom", size: "51 to 200", website: "brightloom.io" });
    expect(
      mapHunter(
        { data: { name: "Brightloom", linkedin: { handle: "company/brightloom" } } },
        "brightloom.io",
      )?.linkedin,
    ).toBe("https://www.linkedin.com/company/brightloom");
    expect(mapPeopleDataLabs({}, "x.io")).toBeNull();
  });

  it("reads replies: auth, credits, rate limits, not found", async () => {
    const res = (status: number, body = "{}", headers: Record<string, string> = {}) =>
      new Response(body, { status, headers });
    expect((await readReply("peopledatalabs", res(401), "a.io")).kind).toBe("auth");
    expect((await readReply("peopledatalabs", res(402), "a.io")).kind).toBe("credits");
    expect(
      (
        await readReply(
          "hunter",
          res(429, '{"errors":[{"details":"no credits left"}]}'),
          "a.io",
        )
      ).kind,
    ).toBe("credits");
    expect((await readReply("hunter", res(429, "slow down"), "a.io")).kind).toBe(
      "network",
    );
    expect((await readReply("peopledatalabs", res(404), "a.io")).kind).toBe("not_found");
    expect((await readReply("apollo", res(503), "a.io")).kind).toBe("network");
  });

  it("shows only a key's last four characters", () => {
    expect(keyEnding("abcdef1234")).toBe("1234");
    expect(keyProblem("")).not.toBeNull();
  });
});

describe("free website reader", () => {
  it("refuses hosts that resolve to private addresses", async () => {
    await expect(
      assertPublicHost("evil.example", async () => ["10.0.0.5"]),
    ).rejects.toBeInstanceOf(RefusedHostError);
    await expect(assertPublicHost("127.0.0.1")).rejects.toBeInstanceOf(RefusedHostError);
    await expect(
      assertPublicHost("ok.example", async () => ["93.184.216.34"]),
    ).resolves.toBeUndefined();
  });

  it("returns refused for a domain at 10.0.0.5 without fetching it", async () => {
    const fetcher = vi.fn();
    const outcome = await readWebsite("intranet.example", {
      resolve: async () => ["10.0.0.5"],
      fetch: fetcher,
    });
    expect(outcome.kind).toBe("refused");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("refuses a redirect to a private address", async () => {
    const fetcher = vi.fn(async (url: string) =>
      url.endsWith("robots.txt")
        ? new Response("", { status: 404 })
        : new Response(null, {
            status: 302,
            headers: { location: "http://inside.example/" },
          }),
    );
    const outcome = await readWebsite("brightloom.io", {
      resolve: async (h) =>
        h === "inside.example" ? ["192.168.1.2"] : ["93.184.216.34"],
      fetch: fetcher,
    });
    expect(outcome.kind).toBe("refused");
  });

  it("respects robots.txt", () => {
    expect(robotsAllowsHome("User-agent: *\nDisallow: /")).toBe(false);
    expect(robotsAllowsHome("User-agent: *\nDisallow: /admin")).toBe(true);
    expect(
      robotsAllowsHome(
        "User-agent: HaikuformBot\nDisallow: /\n\nUser-agent: *\nAllow: /",
      ),
    ).toBe(false);
    expect(robotsAllowsHome("User-agent: *\nDisallow: /\nAllow: /$")).toBe(true);
    expect(robotsAllowsHome("")).toBe(true);
  });

  it("reads the company from a home page", () => {
    const html = `<html><head><title>Brightloom — analytics</title>
      <meta property="og:site_name" content="Brightloom Analytics">
      <link rel="apple-touch-icon" href="/icon.png">
      <script type="application/ld+json">{"@type":"Organization","name":"Brightloom Analytics","sameAs":["https://www.linkedin.com/company/brightloom"],"address":{"addressLocality":"Bengaluru","addressCountry":"India"}}</script>
      </head><body></body></html>`;
    const r = readCompanyHtml(html, "https://brightloom.io/", "brightloom.io");
    expect(r.data.name).toBe("Brightloom Analytics");
    expect(r.data.linkedin).toBe("https://www.linkedin.com/company/brightloom");
    expect(r.data.location).toBe("Bengaluru, India");
    expect(r.logoUrl).toBe("https://brightloom.io/icon.png");
  });

  it("strips scripts, handlers and outside references from SVG logos", () => {
    const svg = sanitiseSvg(
      '<svg onload="x()"><script>alert(1)</script><image href="http://169.254.169.254/"/><a href="https://x"><path d="M0"/></a></svg>',
    );
    expect(svg).not.toMatch(/script|onload|image|https:\/\/x/);
    expect(svg).toContain("<path");
  });
});

describe("HF-121: the company domain, not a mail subdomain", () => {
  it("keeps one label under the public suffix", () => {
    expect(registrableDomain("mail.example.com")).toBe("example.com");
    expect(registrableDomain("team.example.co.uk")).toBe("example.co.uk");
    expect(registrableDomain("hr.infosys.co.in")).toBe("infosys.co.in");
    expect(registrableDomain("a.b.example.com.au")).toBe("example.com.au");
    expect(registrableDomain("example.com")).toBe("example.com");
    expect(registrableDomain("example.co.uk")).toBe("example.co.uk");
    expect(registrableDomain("eu.mail.acme.io")).toBe("acme.io");
  });
});
