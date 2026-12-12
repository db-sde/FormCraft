import { describe, expect, it } from "vitest";

import {
  DuplicateBlockingSettings,
  matchProblem,
  matchQuestion,
  readDuplicateBlocking,
  repeatMessage,
  repeatSince,
} from "@/domains/forms/duplicate-blocking";
import {
  fingerprintOf,
  maskValue,
  normalizeForMatch,
  repeatKey,
} from "@/domains/responses/repeats";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema";

process.env.APP_SECRET ??= "test-app-secret-for-duplicate-blocking-0123456789";

const phone = {
  id: "q_phone",
  type: "phone",
  label: "WhatsApp number",
  required: true,
  order: 1,
  settings: { defaultCountry: "IN" },
} as QuestionV1;
const email = {
  id: "q_email",
  type: "email",
  label: "Email",
  required: true,
  order: 2,
  settings: {},
} as QuestionV1;
const site = {
  id: "q_site",
  type: "url",
  label: "Website",
  required: true,
  order: 3,
  settings: {},
} as QuestionV1;
const name = {
  id: "q_name",
  type: "short_text",
  label: "Name",
  required: false,
  order: 4,
  settings: {},
} as QuestionV1;
const budget = {
  id: "q_budget",
  type: "number",
  label: "Budget",
  required: true,
  order: 5,
  settings: {},
} as QuestionV1;

const schema = {
  schemaVersion: 1,
  meta: { title: "Property enquiry" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [phone, email, site, name, budget],
} as unknown as FormSchemaV1;

describe("matching (P1 spec 8)", () => {
  it("phone numbers become E.164 with the question's country", () => {
    const sent = ["98220 12345", "+91-98220-12345", "09822012345", "+91 98220 12345"];
    expect(new Set(sent.map((v) => normalizeForMatch(phone, v)))).toEqual(
      new Set(["+919822012345"]),
    );
  });

  it("emails ignore case and spaces but keep dots and +tags", () => {
    expect(normalizeForMatch(email, "  Priya@Example.com ")).toBe("priya@example.com");
    expect(normalizeForMatch(email, "p.riya+home@example.com")).not.toBe(
      normalizeForMatch(email, "priya@example.com"),
    );
  });

  it("links drop the scheme, www and a trailing slash", () => {
    const values = ["https://www.Kiran.in/", "kiran.in", "http://kiran.in//"];
    expect(new Set(values.map((v) => normalizeForMatch(site, v)))).toEqual(
      new Set(["kiran.in"]),
    );
  });

  it("short answers collapse spaces; numbers compare as numbers", () => {
    expect(normalizeForMatch(name, "  Priya   Shah ")).toBe("priya shah");
    expect(normalizeForMatch(budget, 5)).toBe(normalizeForMatch(budget, "5.0"));
    expect(normalizeForMatch(budget, "")).toBeNull();
  });

  it("keeps a keyed hash per form, never the value", () => {
    const a = fingerprintOf("form-a", "q:q_phone", "+919822012345");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toContain("9822012345");
    expect(fingerprintOf("form-b", "q:q_phone", "+919822012345")).not.toBe(a);
    expect(fingerprintOf("form-a", "q:q_phone", "+919822012345")).toBe(a);
  });

  it("masks what it shows", () => {
    expect(maskValue(phone, "+919822012345")).toBe("+91 98•••••345");
    expect(maskValue(email, "priya@gmail.com")).toBe("pr•••••@gmail.com");
    expect(maskValue(site, "kiran.in")).toBe("ki•••••in");
  });
});

describe("settings", () => {
  it("only required Email, Phone, Short answer, Link or Number questions match", () => {
    expect(matchProblem(phone)).toBeNull();
    expect(matchProblem(name)).toMatch(/not required/i);
    expect(
      matchProblem({ ...email, type: "long_text" } as unknown as QuestionV1),
    ).toMatch(/not an email/i);
    expect(matchProblem({ ...phone, hiddenFromRespondents: true })).toMatch(/hidden/i);
  });

  it("a hidden or deleted question matches nothing", () => {
    const settings = readDuplicateBlocking({ method: "answer", questionId: "q_phone" })!;
    expect(matchQuestion(schema, settings)?.id).toBe("q_phone");
    expect(
      matchQuestion(
        { ...schema, questions: [{ ...phone, hiddenFromRespondents: true }] },
        settings,
      ),
    ).toBeNull();
    expect(matchQuestion({ ...schema, questions: [] }, settings)).toBeNull();
  });

  it("reads the stored setting, defaulting the window and message", () => {
    expect(readDuplicateBlocking(null)).toBeNull();
    expect(readDuplicateBlocking({ method: "nope" })).toBeNull();
    const browser = readDuplicateBlocking({ method: "browser" })!;
    expect(browser.window).toBe("all");
    expect(repeatMessage(browser)).toBe("We already have your response. Thank you!");
    expect(
      DuplicateBlockingSettings.safeParse({ method: "ip", message: "x".repeat(301) })
        .success,
    ).toBe(false);
  });

  it("looks back over the chosen window", () => {
    const now = new Date("2026-12-12T12:00:00Z");
    expect(repeatSince("all", now)).toBeNull();
    expect(repeatSince("24h", now)).toBe("2026-12-11T12:00:00.000Z");
    expect(repeatSince("7d", now)).toBe("2026-12-05T12:00:00.000Z");
  });

  it("builds the key for the method in use", () => {
    const answer = readDuplicateBlocking({ method: "answer", questionId: "q_phone" })!;
    const key = repeatKey("form-a", schema, answer, {
      answers: { q_phone: "098220 12345" },
    });
    expect(key).toMatchObject({
      method: "answer",
      kind: "q:q_phone",
      masked: "+91 98•••••345",
    });
    expect(repeatKey("form-a", schema, answer, { answers: {} })).toBeNull();
    const ip = readDuplicateBlocking({ method: "ip" })!;
    expect(repeatKey("form-a", schema, ip, { ip: "203.0.113.7" })).toMatchObject({
      kind: "ip",
      masked: null,
    });
    expect(repeatKey("form-a", schema, ip, { ip: "unknown" })).toBeNull();
    expect(
      repeatKey("form-a", schema, readDuplicateBlocking({ method: "browser" })!, {}),
    ).toBeNull();
  });
});
