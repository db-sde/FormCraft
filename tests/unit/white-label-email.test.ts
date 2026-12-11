import { afterEach, describe, expect, it, vi } from "vitest";
import {
  missingMessage,
  nextCheckAt,
  normalizeEmailDomain,
  recordsFrom,
  resendDomains,
  senderDomain,
  statusFrom,
  ProviderError,
} from "@/domains/white-label/email-domains";
import { fromHeader, whiteLabelFrom } from "@/domains/notifications/mailer";
import { readEmailEvent } from "@/domains/notifications/email-events";
import { renderTemplate, type MergeContext } from "@/domains/email-templates/render";
import { EmailTemplate, defaultTemplate } from "@/domains/email-templates/schema";
import { renderEmailHtml } from "@/domains/notifications/email-layout";

// White-label phase B (P1 spec 3): emails from the agency's own domain,
// the parts that need no database. The provider is always a stand-in.

afterEach(() => vi.unstubAllEnvs());

describe("the sending domain an agency enters", () => {
  it("is cleaned up and must be a real domain of theirs", () => {
    vi.stubEnv("EMAIL_FROM", "Haikuform <notifications@send.haikuform.com>");
    expect(normalizeEmailDomain(" Mail.Acme.Agency. ")).toBe("mail.acme.agency");
    expect(normalizeEmailDomain("forms@mail.acme.agency")).toBe("mail.acme.agency");
    expect(() => normalizeEmailDomain("send.haikuform.com")).toThrow(/Haikuform/);
    expect(() => normalizeEmailDomain("x.send.haikuform.com")).toThrow(/Haikuform/);
    expect(() => normalizeEmailDomain("mail.localhost")).toThrow();
    expect(() => normalizeEmailDomain("10.0.0.1")).toThrow();
  });
});

describe("the provider's DNS records", () => {
  const provider = [
    {
      record: "SPF",
      name: "send",
      type: "MX",
      value: "feedback-smtp.us-east-1.amazonses.com",
      priority: 10,
      status: "verified",
    },
    {
      record: "SPF",
      name: "send",
      type: "TXT",
      value: "v=spf1 include:amazonses.com ~all",
      status: "pending",
    },
    {
      record: "DKIM",
      name: "resend._domainkey",
      type: "TXT",
      value: "p=MIG",
      status: "temporary_failure",
    },
    {
      record: "Tracking",
      name: "links",
      type: "CNAME",
      value: "links1.resend-dns.com",
      status: "not_started",
    },
  ];

  it("keep each record's status and add an optional DMARC record", () => {
    const records = recordsFrom(provider, false, "mail.acme.agency");
    expect(records.map((r) => r.status)).toEqual([
      "found",
      "missing",
      "failed",
      "missing",
      "missing",
    ]);
    expect(records[0]).toMatchObject({ priority: 10, purpose: "SPF" });
    expect(records.at(-1)).toMatchObject({
      purpose: "DMARC",
      name: "_dmarc.mail.acme.agency",
      optional: true,
    });
    // Tracking and DMARC aren't required, so they're not "missing".
    expect(missingMessage(records)).toBe(
      "Not found yet: SPF TXT send, DKIM TXT resend._domainkey.",
    );
    const all = recordsFrom(
      provider.map((r) => ({ ...r, status: "verified" })),
      false,
      "mail.acme.agency",
    );
    expect(missingMessage(all)).toBeNull();
  });

  it("sends from the domain only once the provider says verified", () => {
    expect(statusFrom("verified")).toBe("verified");
    expect(statusFrom("failed")).toBe("failed");
    for (const s of ["not_started", "pending", "partially_verified", "temporary_failure"])
      expect(statusFrom(s)).toBe("pending");
  });

  it("are checked every 10 minutes for 72 hours, then every 6 hours", () => {
    const created = new Date("2026-12-11T00:00:00Z");
    const soon = new Date("2026-12-12T00:00:00Z");
    const later = new Date("2026-12-14T01:00:00Z");
    const minutes = (from: Date, at: Date) => (at.getTime() - from.getTime()) / 60_000;
    expect(minutes(soon, nextCheckAt(created, "pending", soon))).toBe(10);
    expect(minutes(later, nextCheckAt(created, "pending", later))).toBe(360);
    expect(minutes(soon, nextCheckAt(created, "verified", soon))).toBe(360);
  });
});

describe("Resend's Domains API", () => {
  it("is called with the key, at the configured base URL", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test_fake");
    vi.stubEnv("RESEND_BASE_URL", "http://fake.invalid");
    const calls: { url: string; method: string; auth: string | null }[] = [];
    const fake = (async (url: string, init?: RequestInit) => {
      calls.push({
        url,
        method: init?.method ?? "GET",
        auth: new Headers(init?.headers).get("authorization"),
      });
      if (url.endsWith("/domains/missing"))
        return new Response(JSON.stringify({ message: "Domain not found" }), {
          status: 404,
        });
      return new Response(
        JSON.stringify({
          id: "dom_1",
          status: "not_started",
          records: [
            { record: "DKIM", name: "resend._domainkey", type: "TXT", value: "p=x" },
          ],
        }),
      );
    }) as typeof fetch;
    const api = resendDomains(fake)!;
    const created = await api.create("mail.acme.agency");
    expect(created).toMatchObject({ id: "dom_1", status: "not_started" });
    expect(created.records[0]).toMatchObject({ record: "DKIM", type: "TXT" });
    await api.verify("dom_1");
    await expect(api.get("missing")).rejects.toBeInstanceOf(ProviderError);
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "POST http://fake.invalid/domains",
      "POST http://fake.invalid/domains/dom_1/verify",
      "GET http://fake.invalid/domains/missing",
    ]);
    expect(calls.every((c) => c.auth === "Bearer re_test_fake")).toBe(true);
  });

  it("is off without a key", () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect(resendDomains()).toBeNull();
  });
});

describe("the From header", () => {
  it("names the agency, with no 'via Haikuform'", () => {
    expect(whiteLabelFrom("Acme Forms", "forms@mail.acme.agency")).toBe(
      "Acme Forms <forms@mail.acme.agency>",
    );
    // Header injection is stripped, as for any sender name.
    expect(whiteLabelFrom('Acme <x@y>"\r\nBcc: a@b', "forms@mail.acme.agency")).toBe(
      "Acme xyBcc: ab <forms@mail.acme.agency>",
    );
    vi.stubEnv("EMAIL_FROM", "Haikuform <notifications@send.haikuform.com>");
    expect(fromHeader("Acme Forms")).toBe(
      "Acme Forms via Haikuform <notifications@send.haikuform.com>",
    );
  });

  it("tells delivery events apart by the domain they were sent from", () => {
    expect(senderDomain("Acme Forms <forms@Mail.Acme.Agency>")).toBe("mail.acme.agency");
    expect(senderDomain("forms@mail.acme.agency")).toBe("mail.acme.agency");
    expect(senderDomain("nobody")).toBeNull();
    expect(senderDomain(42)).toBeNull();
    const event = readEmailEvent({
      type: "email.bounced",
      data: {
        email_id: "e1",
        from: "Acme Forms <forms@mail.acme.agency>",
        to: ["a@b.test"],
        bounce: { type: "Permanent" },
      },
    });
    expect(event).toMatchObject({
      kind: "hard_bounce",
      from: "Acme Forms <forms@mail.acme.agency>",
    });
    expect(
      readEmailEvent({
        type: "email.delivered",
        data: { email_id: "e2", from: "x@mail.acme.agency" },
      }),
    ).toMatchObject({ kind: "delivered", from: "x@mail.acme.agency" });
  });
});

describe("email bodies with white-label on", () => {
  const ctx: MergeContext = {
    formTitle: "Site visit",
    responseId: "r1",
    submittedAt: "2026-12-11T10:00:00.000Z",
    answers: {},
    hidden: {},
    answerLines: [],
  };
  const tpl = EmailTemplate.parse(defaultTemplate("confirmation"));

  it("drop 'Sent with Haikuform' from custom templates", () => {
    const opts = {
      accent: "#0F6E6A",
      ownerName: "Kiran Realty",
      footerReason: "Because.",
    };
    const plain = renderTemplate(tpl, ctx, opts);
    expect(plain.text).toContain("via Haikuform");
    const labelled = renderTemplate(tpl, ctx, { ...opts, whiteLabel: true });
    expect(labelled.html).not.toMatch(/haikuform/i);
    expect(labelled.text).toContain("Sent by Kiran Realty. Because.");
  });

  it("carry the agency's name in the standard layout", () => {
    const html = renderEmailHtml({
      tag: "Receipt",
      tagColor: "#e3eaf3",
      title: "Thanks",
      body: "Got it.",
      fine: "Small print.",
      brand: { name: "Acme Forms", accent: "#0F6E6A", footer: "Acme Forms" },
    });
    expect(html).not.toMatch(/haikuform/i);
    expect(html).toContain("Acme Forms");
  });
});
