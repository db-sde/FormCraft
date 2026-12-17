import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import {
  consentFor,
  consentText,
  DEFAULT_MESSAGE,
  DEFAULT_SUBJECT,
  DEFAULT_TICKBOX,
  defaultNotice,
  EMAIL_PATTERN,
  emailQuestions,
  fillRecovery,
  neverSaved,
  progressText,
  RECOVERY_DEFAULTS,
  RecoverySettingsInput,
  shortDay,
  SKIP_REASONS,
  TICKBOX_COUNTRIES,
} from "@/domains/recovery/model";
import {
  emailHash,
  optOutToken,
  progressFor,
  readOptOutToken,
  recoveryEmail,
  type RecoveryEmailParts,
} from "@/domains/recovery/server";
import { compileFormSchema, parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";

/** Abandoned-form recovery emails (P3 spec 62): the pure rules. */

const SECRET = "unit-test-secret-for-recovery-links";

describe("how we ask (consent)", () => {
  it("shows a tickbox to the EU, the EEA and the UK under Automatic", () => {
    for (const c of ["DE", "FR", "IE", "PL", "GB", "NO", "IS", "LI"]) {
      expect(consentFor("auto", c)).toBe("tickbox");
    }
    // The 27 EU countries, Iceland, Liechtenstein, Norway and the UK.
    expect(TICKBOX_COUNTRIES.size).toBe(31);
  });

  it("shows a notice everywhere else", () => {
    for (const c of ["US", "IN", "AU", "BR", "CH", "SG"]) {
      expect(consentFor("auto", c)).toBe("notice");
    }
  });

  it("shows the tickbox when there is no country header (or a bad one)", () => {
    expect(consentFor("auto", null)).toBe("tickbox");
    expect(consentFor("auto", "")).toBe("tickbox");
    expect(consentFor("auto", "XX1")).toBe("tickbox");
    expect(consentFor("auto", "de")).toBe("tickbox");
  });

  it("follows the owner's choice of notice or tickbox for everyone", () => {
    expect(consentFor("notice", "DE")).toBe("notice");
    expect(consentFor("notice", null)).toBe("notice");
    expect(consentFor("tickbox", "US")).toBe("tickbox");
  });

  it("says once, or up to twice with a second reminder", () => {
    expect(defaultNotice(false)).toBe(
      "We save your answers as you go. If you don't finish, we'll email you once with a link to pick up where you left off.",
    );
    expect(defaultNotice(true)).toBe(
      "We save your answers as you go. If you don't finish, we'll email you up to twice with a link to pick up where you left off.",
    );
    const base = { noticeText: null, tickboxText: null, secondAfterHours: null };
    expect(consentText(base, "notice")).toBe(defaultNotice(false));
    expect(consentText({ ...base, secondAfterHours: 24 }, "notice")).toBe(
      defaultNotice(true),
    );
    expect(consentText(base, "tickbox")).toBe(DEFAULT_TICKBOX);
    expect(DEFAULT_TICKBOX).toBe(
      "Email me a link to finish later if I don't complete this form.",
    );
  });

  it("uses the owner's own wording when set, ignoring blank text", () => {
    const own = {
      noticeText: "  We keep your answers.  ",
      tickboxText: "Remind me",
      secondAfterHours: 48 as const,
    };
    expect(consentText(own, "notice")).toBe("We keep your answers.");
    expect(consentText(own, "tickbox")).toBe("Remind me");
    expect(
      consentText(
        { noticeText: "   ", tickboxText: "", secondAfterHours: null },
        "notice",
      ),
    ).toBe(defaultNotice(false));
  });
});

describe("piping in the subject and message", () => {
  it("fills the form title, start date and answers, ignoring case", () => {
    expect(
      fillRecovery(DEFAULT_MESSAGE, {
        "First name": "Meera",
        "form title": "Lotus Fibre signup",
        "start date": "15 Dec",
      }),
    ).toBe(
      "Hi Meera, you started Lotus Fibre signup on 15 Dec but didn't get to the end. Your answers are saved, so it takes a minute to finish.",
    );
    expect(fillRecovery(DEFAULT_SUBJECT, { "form title": "Lotus Fibre signup" })).toBe(
      "You didn't finish Lotus Fibre signup",
    );
    expect(fillRecovery("{ FORM TITLE }!", { "form title": "Survey" })).toBe("Survey!");
  });

  it('drops an empty pipe with its space: "Hi ," becomes "Hi,"', () => {
    expect(fillRecovery("Hi {First name},", {})).toBe("Hi,");
    expect(fillRecovery("Hi {First name}, welcome", { "first name": "  " })).toBe(
      "Hi, welcome",
    );
    expect(
      fillRecovery(DEFAULT_MESSAGE, { "form title": "Signup", "start date": "1 Jan" }),
    ).toBe(
      "Hi, you started Signup on 1 Jan but didn't get to the end. Your answers are saved, so it takes a minute to finish.",
    );
    expect(fillRecovery("{Unknown} thanks", {})).toBe("thanks");
  });

  it("leaves text without pipes alone", () => {
    expect(fillRecovery("  Plain text.  ", { a: "b" })).toBe("Plain text.");
  });
});

describe("settings", () => {
  const valid = { ...RECOVERY_DEFAULTS, enabled: true, emailQuestionId: "q_email" };

  it("defaults to off, 1 hour, no second reminder, 7-day links, 30 days kept, automatic", () => {
    expect(RECOVERY_DEFAULTS).toMatchObject({
      enabled: false,
      delayMinutes: 60,
      secondAfterHours: null,
      linkDays: 7,
      keepDays: 30,
      consentMode: "auto",
      excludedQuestionIds: [],
    });
    expect(RecoverySettingsInput.safeParse(valid).success).toBe(true);
  });

  it("accepts only the listed choices", () => {
    for (const delayMinutes of [30, 60, 180, 360, 1440]) {
      expect(RecoverySettingsInput.safeParse({ ...valid, delayMinutes }).success).toBe(
        true,
      );
    }
    const bad: Partial<Record<keyof typeof valid, unknown>>[] = [
      { delayMinutes: 45 },
      { delayMinutes: 120 },
      { secondAfterHours: 12 },
      { secondAfterHours: 72 },
      { linkDays: 5 },
      { linkDays: 30 },
      { keepDays: 14 },
      { keepDays: 365 },
      { consentMode: "sometimes" },
    ];
    for (const over of bad) {
      expect(RecoverySettingsInput.safeParse({ ...valid, ...over }).success).toBe(false);
    }
    expect(
      RecoverySettingsInput.safeParse({ ...valid, secondAfterHours: 48 }).success,
    ).toBe(true);
  });

  it("caps the subject at 120, the message at 1,000 and the wording at 200 characters", () => {
    const ok = (over: object) => RecoverySettingsInput.safeParse({ ...valid, ...over });
    expect(ok({ subject: "s".repeat(120) }).success).toBe(true);
    expect(ok({ subject: "s".repeat(121) }).success).toBe(false);
    expect(ok({ message: "m".repeat(1000) }).success).toBe(true);
    expect(ok({ message: "m".repeat(1001) }).success).toBe(false);
    expect(ok({ noticeText: "n".repeat(200) }).success).toBe(true);
    expect(ok({ noticeText: "n".repeat(201) }).success).toBe(false);
    expect(ok({ tickboxText: "t".repeat(201) }).success).toBe(false);
    expect(
      ok({ excludedQuestionIds: Array.from({ length: 101 }, (_, i) => `q${i}`) }).success,
    ).toBe(false);
  });
});

describe("questions", () => {
  const q = (over: Partial<QuestionV1> & { type: string }) =>
    ({ id: "q", order: 0, label: "Q", settings: {}, ...over }) as unknown as QuestionV1;

  it("never saves payment or signature answers", () => {
    expect(neverSaved(q({ type: "products" }))).toBe(true);
    expect(neverSaved(q({ type: "signature" }))).toBe(true);
    expect(neverSaved(q({ type: "short_text" }))).toBe(false);
    expect(neverSaved(q({ type: "email" }))).toBe(false);
  });

  it("offers only visible email questions", () => {
    const schema = {
      questions: [
        q({ id: "q_name", type: "short_text", label: "Name" }),
        q({ id: "q_work", type: "email", label: " Work email " }),
        q({ id: "q_blank", type: "email", label: "  " }),
        q({
          id: "q_shown",
          type: "email",
          label: "Other email",
          visibleIf: {
            type: "compare",
            left: { type: "answer", questionId: "q_name" },
            op: "eq",
            right: { type: "literal", value: "x" },
          },
        } as never),
      ],
    } as unknown as FormSchemaV1;
    expect(emailQuestions(schema)).toEqual([
      { id: "q_work", label: "Work email" },
      { id: "q_blank", label: "Email" },
    ]);
  });

  it("knows a valid email address", () => {
    for (const ok of ["meera@lotusfibre.in", "a.b+c@mail.example.com"]) {
      expect(EMAIL_PATTERN.test(ok)).toBe(true);
    }
    for (const bad of ["meera@", "meera", "me era@x.com", "a@b.c", "<a@b.com>", ""]) {
      expect(EMAIL_PATTERN.test(bad)).toBe(false);
    }
  });

  it("hashes an address trimmed and lower-cased", () => {
    const want = createHash("sha256").update("meera@lotusfibre.in").digest("hex");
    expect(emailHash("  Meera@LotusFibre.in ")).toBe(want);
  });
});

describe("progress", () => {
  it("reads like the email", () => {
    expect(progressText(3, 5, "page")).toBe("You're 3 of 5 pages in");
    expect(progressText(1, 4, "question")).toBe("You're 1 of 4 questions in");
  });

  it("counts pages on a classic form", () => {
    const compiled = compileFormSchema(
      parseFormSchema({
        schemaVersion: 1,
        meta: { title: "Pages", layout: "classic" },
        theme: {},
        endings: [{ id: "end", title: "Done", isDefault: true }],
        logic: [],
        questions: [
          { id: "q1", type: "short_text", order: 0, label: "A", settings: {} },
          { id: "pb1", type: "page_break", order: 1, label: "Two", settings: {} },
          { id: "q2", type: "short_text", order: 2, label: "B", settings: {} },
          { id: "q3", type: "short_text", order: 3, label: "C", settings: {} },
          { id: "pb2", type: "page_break", order: 4, label: "Three", settings: {} },
          { id: "q4", type: "short_text", order: 5, label: "D", settings: {} },
        ],
      }),
    );
    expect(progressFor(compiled, "q3")).toEqual({ reached: 2, total: 3, unit: "page" });
    expect(progressFor(compiled, "q4")).toEqual({ reached: 3, total: 3, unit: "page" });
    expect(progressFor(compiled, null)).toEqual({ reached: 1, total: 3, unit: "page" });
  });

  it("counts questions, not statements, on a one-at-a-time form", () => {
    const compiled = compileFormSchema(
      parseFormSchema({
        schemaVersion: 1,
        meta: { title: "Questions" },
        theme: {},
        endings: [{ id: "end", title: "Done", isDefault: true }],
        logic: [],
        questions: [
          { id: "s1", type: "statement", order: 0, label: "Hello", settings: {} },
          { id: "q1", type: "short_text", order: 1, label: "A", settings: {} },
          { id: "q2", type: "email", order: 2, label: "B", settings: {} },
          { id: "q3", type: "short_text", order: 3, label: "C", settings: {} },
        ],
      }),
    );
    expect(progressFor(compiled, "q2")).toEqual({
      reached: 2,
      total: 3,
      unit: "question",
    });
    expect(progressFor(compiled, "s1").reached).toBe(1);
  });
});

describe("opt-out links", () => {
  const id = "7d3c2a51-2f0e-4c4b-9f0a-0d7c1b2a3e4f";

  it("round-trips a signed email id", () => {
    const token = optOutToken(id, SECRET);
    expect(token.startsWith(`${id}.`)).toBe(true);
    expect(readOptOutToken(token, SECRET)).toBe(id);
  });

  it("refuses a forged, edited or foreign token", () => {
    const token = optOutToken(id, SECRET);
    expect(readOptOutToken(token, "another-secret")).toBeNull();
    const other = "8d3c2a51-2f0e-4c4b-9f0a-0d7c1b2a3e4f";
    expect(readOptOutToken(`${other}.${token.split(".")[1]}`, SECRET)).toBeNull();
    expect(readOptOutToken(`${id}.AAAA`, SECRET)).toBeNull();
    expect(readOptOutToken(`not-a-uuid.${token.split(".")[1]}`, SECRET)).toBeNull();
    expect(readOptOutToken(id, SECRET)).toBeNull();
    expect(readOptOutToken(`${token}${"x".repeat(80)}`, SECRET)).toBeNull();
    expect(readOptOutToken(null, SECRET)).toBeNull();
    expect(readOptOutToken(42, SECRET)).toBeNull();
  });
});

describe("the email (recover-m1)", () => {
  const parts: RecoveryEmailParts = {
    to: "meera@lotusfibre.in",
    from: "Lotus Fibre <forms@mail.haikuform.com>",
    replyTo: "owner@lotusfibre.in",
    workspaceName: "Lotus <Fibre>",
    subject: "You didn't finish Signup",
    message: "Hi Meera, you started Signup on 15 Dec.",
    progress: "You're 3 of 5 pages in",
    resumeUrl: "https://forms.lotusfibre.in/f/signup?resume=abc",
    linkUntil: "23 Dec",
    startedOn: "15 Dec",
    optOutPage: "https://forms.lotusfibre.in/u/f/tok",
    oneClick: "https://forms.lotusfibre.in/api/recovery/unsubscribe?t=tok",
  };

  it("has one-click unsubscribe headers (https and mailto)", () => {
    const email = recoveryEmail(parts);
    expect(email.to).toEqual(["meera@lotusfibre.in"]);
    expect(email.from).toBe(parts.from);
    expect(email.replyTo).toBe("owner@lotusfibre.in");
    expect(email.headers).toEqual({
      "List-Unsubscribe":
        "<https://forms.lotusfibre.in/api/recovery/unsubscribe?t=tok>, <mailto:owner@lotusfibre.in?subject=unsubscribe>",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
    const noReply = recoveryEmail({ ...parts, replyTo: null });
    expect(noReply).not.toHaveProperty("replyTo");
    expect(noReply.headers["List-Unsubscribe"]).toContain(
      "mailto:unsubscribe@haikuform.com?subject=unsubscribe",
    );
  });

  it("shows the message, progress, button, link end and footer", () => {
    const { text, html, subject } = recoveryEmail(parts);
    expect(subject).toBe("You didn't finish Signup");
    expect(text).toContain("Hi Meera, you started Signup on 15 Dec.");
    expect(text).toContain("You're 3 of 5 pages in");
    expect(text).toContain(`Pick up where you left off: ${parts.resumeUrl}`);
    expect(text).toContain("The link works until 23 Dec.");
    expect(text).toContain(
      "You're getting this because you started this form on 15 Dec and left your email.",
    );
    expect(text).toContain(`Don't email me about this form again: ${parts.optOutPage}`);
    expect(html).toContain("Pick up where you left off</a>");
    expect(html).toContain(`href="${parts.optOutPage}"`);
    expect(html).toContain("Lotus &lt;Fibre&gt;");
    expect(html).not.toContain("Lotus <Fibre>");
    // It never repeats the saved answers (or the address).
    expect(html).not.toContain(parts.to);
    expect(text).not.toContain(parts.to);
  });

  it("marks a test and keeps the subject on one line", () => {
    const email = recoveryEmail({ ...parts, subject: "Line\none", test: true });
    expect(email.subject).toBe("[Test] Line one");
  });
});

describe("labels and dates", () => {
  it("names every skip reason from the spec", () => {
    expect(SKIP_REASONS).toMatchObject({
      submitted: "Submitted",
      opted_out: "Opted out",
      suppressed: "Suppressed",
      already_emailed: "Already emailed",
      form_closed: "Form not taking responses",
      test: "Test response",
      daily_cap: "Daily cap reached",
      turned_off: "Turned off",
    });
  });

  it("writes days like 15 Dec in the workspace's zone", () => {
    expect(shortDay("2026-12-15T10:00:00Z", "UTC")).toBe("15 Dec");
    expect(shortDay("2026-12-15T20:00:00Z", "Asia/Kolkata")).toBe("16 Dec");
  });
});
