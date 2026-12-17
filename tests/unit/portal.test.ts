import { describe, expect, it } from "vitest";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  PortalFormInput,
  PortalSettingsInput,
  answerQuestions,
  defaultHidden,
  emailQuestions,
  joinProblem,
  normaliseEmail,
} from "@/domains/portal/settings";
import {
  cleanCode,
  emailHash,
  newCode,
  newSessionToken,
  sameHash,
  sha256,
} from "@/domains/portal/tokens";

/** Respondent portals (P3 spec 31): the pure rules. */
const schema = {
  schemaVersion: 1,
  meta: { title: "Admission application" },
  theme: {},
  endings: [],
  logic: [],
  questions: [
    {
      id: "q_intro",
      type: "statement",
      order: 0,
      label: "Welcome",
      required: false,
      settings: {},
    },
    {
      id: "q_alt",
      type: "email",
      order: 3,
      label: "Second parent's email",
      required: false,
      settings: {},
    },
    {
      id: "q_parent",
      type: "email",
      order: 1,
      label: "Parent email",
      required: true,
      settings: {},
    },
    {
      id: "q_notes",
      type: "short_text",
      order: 2,
      label: "Notes",
      required: false,
      settings: {},
      hiddenFromRespondents: true,
    },
  ],
} as unknown as FormSchemaV1;

describe("portal settings", () => {
  it("lists email questions in form order, and says why a form without one can't join", () => {
    expect(emailQuestions(schema)).toEqual([
      { id: "q_parent", label: "Parent email" },
      { id: "q_alt", label: "Second parent's email" },
    ]);
    expect(joinProblem(schema)).toBeNull();
    const none = {
      ...schema,
      questions: schema.questions.filter((q) => q.type !== "email"),
    };
    expect(joinProblem(none as FormSchemaV1)).toBe(
      "Add an email question so we know whose response it is",
    );
  });

  it("leaves screens out of answers and hides what respondents never saw", () => {
    expect(answerQuestions(schema).map((q) => q.id)).toEqual([
      "q_parent",
      "q_notes",
      "q_alt",
    ]);
    expect(defaultHidden(schema)).toEqual(["q_notes"]);
  });

  it("trims and lowercases emails and nothing else", () => {
    expect(normaliseEmail("  Priya.Shah@Gmail.com ")).toBe("priya.shah@gmail.com");
    expect(emailHash("A@b.co ")).toBe(emailHash("a@b.co"));
  });

  it("checks the settings and form rows", () => {
    const base = {
      enabled: true,
      name: "Greenfield School",
      welcome: null,
      helpEmail: "",
      sessionDays: 7,
      sharedComputers: false,
    };
    expect(PortalSettingsInput.safeParse(base).success).toBe(true);
    expect(PortalSettingsInput.safeParse({ ...base, name: "GS" }).success).toBe(false);
    expect(PortalSettingsInput.safeParse({ ...base, sessionDays: 14 }).success).toBe(
      false,
    );
    expect(
      PortalSettingsInput.safeParse({ ...base, helpEmail: "not an email" }).success,
    ).toBe(false);
    expect(
      PortalSettingsInput.safeParse({ ...base, welcome: "x".repeat(301) }).success,
    ).toBe(false);
    const form = {
      formId: crypto.randomUUID(),
      identityQuestionId: "q_parent",
      showAnswers: true,
      hiddenQuestionIds: ["q_notes"],
      showStatus: true,
      showDocuments: false,
    };
    expect(PortalFormInput.safeParse(form).success).toBe(true);
    expect(PortalFormInput.safeParse({ ...form, formId: "nope" }).success).toBe(false);
  });
});

describe("portal codes and sessions", () => {
  it("makes 6-digit codes stored only as a salted hash", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const c = newCode();
      expect(c.code).toMatch(/^\d{6}$/);
      expect(c.salt).toMatch(/^[0-9a-f]{32}$/);
      expect(c.hash).toBe(sha256(c.salt + c.code));
      seen.add(c.code);
    }
    expect(seen.size).toBeGreaterThan(40);
  });

  it("accepts a code typed with spaces or a dash, and nothing else", () => {
    expect(cleanCode("123 456")).toBe("123456");
    expect(cleanCode("123-456")).toBe("123456");
    expect(cleanCode("12345")).toBeNull();
    expect(cleanCode("12345a")).toBeNull();
    expect(cleanCode(123456)).toBeNull();
  });

  it("keeps only a session token's hash", () => {
    const t = newSessionToken();
    expect(t.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(t.hash).toBe(sha256(t.token));
    expect(sameHash(t.hash, sha256(t.token))).toBe(true);
    expect(sameHash(t.hash, sha256("other"))).toBe(false);
    expect(sameHash(t.hash, "short")).toBe(false);
  });
});
