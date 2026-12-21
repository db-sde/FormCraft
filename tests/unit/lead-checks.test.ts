import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { suggestEmail, editDistance } from "@/domains/leads/email-typos";
import { checkPhone, displayPhone, looksFake } from "@/domains/leads/phone-checks";
import {
  checkCount,
  domainAndParents,
  emailBlockedMessage,
  emailChecksOf,
  emailDomainOf,
  inAllowedDomains,
  isConsentQuestion,
  phoneChecksOf,
  DEFAULT_BLOCKED_MESSAGE,
} from "@/domains/leads/checks";
import {
  CERTIFICATE_ID,
  browserLabel,
  canonicalJson,
  certificateConsents,
  certificateId,
  certificateJson,
  certificateRows,
  cleanPageUrl,
  contentHashOf,
  maskIp,
  sealCertificate,
  type CertificateBody,
} from "@/domains/leads/certificates";
import { createQuestion } from "@/domains/forms/builder";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";

process.env.APP_SECRET ??= "unit-test-app-secret-unit-test-app-secret";

describe("email typo suggestions (P2 spec 5)", () => {
  it.each([
    ["priya@gmial.com", "priya@gmail.com"],
    ["a@yaho.com", "a@yahoo.com"],
    ["a@hotmial.com", "a@hotmail.com"],
    ["a@gmail.con", "a@gmail.com"],
    ["a@outlook.co", "a@outlook.com"],
  ])("%s → %s", (typed, expected) => {
    expect(suggestEmail(typed)).toBe(expected);
  });

  it.each([
    "a@gmail.com",
    "a@kiranrealty.in",
    "not an email",
    "a@",
    "a@mail.example.org",
  ])("no suggestion for %s", (typed) => {
    expect(suggestEmail(typed)).toBeNull();
  });

  it("counts a swap as one edit", () => {
    expect(editDistance("gmial", "gmail")).toBe(1);
  });
});

describe("phone checks (P2 spec 5)", () => {
  const all = { valid: true, blockFake: true, mobileOnly: false, allowedCountries: [] };

  it("refuses repeated digits and test numbers", () => {
    expect(checkPhone("+91 9999999999", "IN", all, { pro: false })).toMatchObject({
      ok: false,
      reason: "fake",
    });
    expect(checkPhone("+91 12345 67890", "IN", all, { pro: false })).toMatchObject({
      ok: false,
      reason: "fake",
    });
    expect(looksFake("0000000000")).toBe(true);
  });

  it("stores a real number in E.164, typed either way", () => {
    expect(checkPhone("+91 98220 12345", "IN", all, { pro: false })).toEqual({
      ok: true,
      e164: "+919822012345",
    });
    expect(checkPhone("098220 12345", "IN", all, { pro: false })).toEqual({
      ok: true,
      e164: "+919822012345",
    });
  });

  it("mobile only refuses an Indian landline, on Pro", () => {
    const mobile = { ...all, mobileOnly: true };
    expect(checkPhone("020 2553 0000", "IN", mobile, { pro: true })).toMatchObject({
      ok: false,
      reason: "landline",
    });
    // Below Pro, mobile only isn't applied.
    expect(checkPhone("020 2553 0000", "IN", mobile, { pro: false }).ok).toBe(true);
  });

  it("keeps to the allowed countries", () => {
    const uae = { ...all, allowedCountries: ["AE"] };
    expect(checkPhone("+91 98220 12345", "IN", uae, { pro: false })).toMatchObject({
      ok: false,
      reason: "country",
      message: "Please enter a number from United Arab Emirates.",
    });
  });

  it("does nothing for a question without checks", () => {
    expect(checkPhone("123", "IN", null, { pro: true })).toEqual({ ok: true });
  });

  it("shows stored numbers in international format", () => {
    expect(displayPhone("+919822012345")).toBe("+91 98220 12345");
    expect(displayPhone("call me")).toBe("call me");
  });
});

describe("check settings", () => {
  it("new email and phone questions get the default checks", () => {
    const email = createQuestion("email", 0) as Extract<QuestionV1, { type: "email" }>;
    // The mail-server check is Pro's: the builder adds it there (HF-12).
    expect(emailChecksOf(email)).toMatchObject({
      typos: true,
      mx: false,
      workOnly: false,
    });
    const phone = createQuestion("phone", 0) as Extract<QuestionV1, { type: "phone" }>;
    expect(phoneChecksOf(phone)).toMatchObject({ valid: true, blockFake: true });
    expect(checkCount(phone)).toBe(2);
  });

  it("older questions keep their old behaviour: typo hints only", () => {
    const email = {
      ...createQuestion("email", 0),
      settings: {},
    } as Extract<QuestionV1, { type: "email" }>;
    expect(emailChecksOf(email)).toMatchObject({
      typos: true,
      mx: false,
      disposable: false,
    });
    const phone = { ...createQuestion("phone", 0), settings: {} } as Extract<
      QuestionV1,
      { type: "phone" }
    >;
    expect(phoneChecksOf(phone)).toBeNull();
  });

  it("matches allowed domains and their subdomains", () => {
    expect(emailDomainOf("Priya@Sales.KiranRealty.in")).toBe("sales.kiranrealty.in");
    expect(domainAndParents("a.b.example.com")).toEqual([
      "a.b.example.com",
      "b.example.com",
      "example.com",
    ]);
    expect(inAllowedDomains("sales.kiranrealty.in", ["kiranrealty.in"])).toBe(true);
    expect(inAllowedDomains("notkiranrealty.in", ["kiranrealty.in"])).toBe(false);
  });

  it("uses the owner's message, else one for the reason", () => {
    const checks = emailChecksOf({
      ...createQuestion("email", 0),
      settings: { checks: { workOnly: true, message: "Work email, please" } },
    } as Extract<QuestionV1, { type: "email" }>);
    expect(emailBlockedMessage(checks, "free")).toBe("Work email, please");
    const plain = { ...checks, message: null };
    expect(emailBlockedMessage(plain, "free")).toBe(DEFAULT_BLOCKED_MESSAGE);
    expect(emailBlockedMessage(plain, "no_mail")).toBe(
      "We couldn't find a mail server for that domain. Check the address.",
    );
  });

  it("knows a consent question", () => {
    const box = createQuestion("checkbox", 0) as Extract<
      QuestionV1,
      { type: "checkbox" }
    >;
    expect(isConsentQuestion(box)).toBe(false);
    expect(
      isConsentQuestion({ ...box, settings: { ...box.settings, consent: true } }),
    ).toBe(true);
  });
});

describe("consent certificates", () => {
  const body: CertificateBody = {
    id: "HKC-7Q2M-91XA-4D8E",
    responseId: "00000000-0000-4000-8000-000000000001",
    formId: "00000000-0000-4000-8000-000000000002",
    formVersion: 3,
    createdAt: "2026-12-14T09:30:00.000Z",
    consents: [
      {
        questionId: "q_consent",
        text: "I agree to be contacted",
        language: "en",
        checked: true,
        checkedAt: "2026-12-14T09:29:40.000Z",
      },
    ],
    pageUrl: "https://kiranrealty.in/contact",
    ipAddress: "49.36.112.18",
    userAgent:
      "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36",
  };

  it("makes ids in the HKC format", () => {
    for (let i = 0; i < 20; i++) expect(certificateId()).toMatch(CERTIFICATE_ID);
  });

  it("canonical JSON ignores key order", () => {
    expect(canonicalJson({ b: 1, a: { d: [2, 1], c: null } })).toBe(
      '{"a":{"c":null,"d":[2,1]},"b":1}',
    );
  });

  it("any change to the body changes the hash", () => {
    const hash = contentHashOf(body);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(contentHashOf({ ...body, ipAddress: "49.36.112.19" })).not.toBe(hash);
  });

  it("seals and downloads the same bytes every time", () => {
    const sealed = sealCertificate(body, "ws");
    const row = {
      body: sealed.body as never,
      content_hash: sealed.content_hash,
      signature: sealed.signature,
    };
    expect(certificateJson(row)).toBe(certificateJson(row));
    expect(JSON.parse(certificateJson(row))).toMatchObject({
      id: body.id,
      contentHash: sealed.content_hash,
    });
  });

  it("masks addresses and strips page queries", () => {
    expect(maskIp("49.36.112.18")).toBe("49.36.112.•••");
    expect(maskIp("2405:201:a:b:c:d:e:f")).toBe("2405:201:a:b:•••");
    expect(cleanPageUrl("https://kiranrealty.in/contact?email=a@b.c#top")).toBe(
      "https://kiranrealty.in/contact",
    );
    expect(cleanPageUrl("javascript:alert(1)")).toBe("");
  });

  it("lists what the certificate shows, the address masked", () => {
    const rows = certificateRows(body, { formTitle: "Site visit" });
    expect(rows).toEqual(
      expect.arrayContaining([
        { label: "Consent", value: "I agree to be contacted" },
        { label: "Box", value: "Ticked by the respondent" },
        { label: "Ticked at", value: "14 Dec 2026, 09:29 UTC" },
        { label: "Form", value: "Site visit · version 3, the one they filled in" },
        { label: "IP address", value: "49.36.112.•••" },
        { label: "Browser", value: "Chrome 131 on Android 15" },
      ]),
    );
  });

  it("writes times the app's way in the viewer's zone (round-two retest HF-38)", () => {
    const rows = certificateRows(body, {
      formTitle: "Site visit",
      timeZone: "Asia/Kolkata",
      locale: "en-US",
    });
    expect(rows).toEqual(
      expect.arrayContaining([
        { label: "Ticked at", value: "14 Dec 2026, 2:59 PM GMT+5:30" },
      ]),
    );
  });

  it("names the browser", () => {
    expect(browserLabel(body.userAgent)).toBe("Chrome 131 on Android 15");
  });

  it("records the consent wording, the tick and when", () => {
    const consent = {
      ...createQuestion("checkbox", 0),
      id: "q_consent",
      label: "Contact",
    } as Extract<QuestionV1, { type: "checkbox" }>;
    consent.settings = { ...consent.settings, consent: true, text: "I agree to calls" };
    const schema = {
      version: 1,
      questions: [consent],
      endings: [],
      meta: {},
    } as unknown as FormSchemaV1;
    const now = new Date("2026-12-14T10:00:00Z");
    const [c] = certificateConsents(
      schema,
      new Set(["q_consent"]),
      { q_consent: { value: true } },
      {
        language: null,
        hidden: {},
        variables: {},
        ticks: { q_consent: "2026-12-14T09:59:00.000Z" },
        now,
      },
    );
    expect(c).toMatchObject({
      questionId: "q_consent",
      checked: true,
      checkedAt: "2026-12-14T09:59:00.000Z",
      language: "en",
    });
    expect(c.text).toContain("I agree to calls");
    // A tick time from the future is not believed.
    const [late] = certificateConsents(
      schema,
      new Set(["q_consent"]),
      { q_consent: { value: true } },
      {
        language: null,
        hidden: {},
        variables: {},
        ticks: { q_consent: "2026-12-14T11:00:00.000Z" },
        now,
      },
    );
    expect(late.checkedAt).toBeUndefined();
  });

  it("shows the wording once when the box repeats the title (HF-44)", () => {
    const consent = {
      ...createQuestion("checkbox", 0),
      id: "q_consent",
      label: "I agree to be contacted by Kiran Realty",
    } as Extract<QuestionV1, { type: "checkbox" }>;
    consent.settings = {
      ...consent.settings,
      consent: true,
      text: "I agree to be contacted by Kiran Realty",
    };
    const schema = {
      version: 1,
      questions: [consent],
      endings: [],
      meta: {},
    } as unknown as FormSchemaV1;
    const [c] = certificateConsents(
      schema,
      new Set(["q_consent"]),
      { q_consent: { value: true } },
      { language: null, hidden: {}, variables: {}, now: new Date() },
    );
    expect(c.text).toBe("I agree to be contacted by Kiran Realty");
    // A certificate sealed before the fix shows it once too.
    const rows = certificateRows(
      {
        ...body,
        consents: [{ ...body.consents[0], text: `${c.text}\n\n${c.text}` }],
      },
      { formTitle: "Site visit" },
    );
    expect(rows.find((r) => r.label === "Consent")?.value).toBe(c.text);
  });
});
