import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import {
  checkValues,
  clampPage,
  DEFAULT_SETUP,
  ordered,
  parseSetup,
  quotaMessage,
  respondentSignsOnEnding,
  setupProblems,
  signerLimitProblem,
  SigningSetup,
} from "@/domains/signatures/setup";
import {
  deviceOf,
  markSignBoxes,
  markWordSignBoxes,
  TAG_HOST,
} from "@/domains/signatures/pdf";
import { auditCsv, type RequestPageData } from "@/domains/signatures/manage";

process.env.APP_SECRET ??= "unit-app-secret-for-signatures-0123456789abcdef";

const ctx = {
  questionIds: new Set(["q_name", "q_email", "q_course"]),
  emailQuestionIds: new Set(["q_email"]),
};

const setup = (patch: Partial<SigningSetup> = {}): SigningSetup =>
  SigningSetup.parse({
    enabled: true,
    title: "Offer letter",
    signers: [
      {
        slot: 1,
        position: 1,
        respondent: true,
        name: { kind: "answer", questionId: "q_name" },
        email: { kind: "answer", questionId: "q_email" },
      },
      {
        slot: 2,
        position: 2,
        name: { kind: "fixed", value: "Ananya Rao" },
        email: { kind: "fixed", value: "ananya@example.com" },
        label: "Admissions head",
      },
    ],
    fields: [
      { id: "a", slot: 1, kind: "signature", page: 1, rect: [60, 100, 170, 50] },
      { id: "b", slot: 2, kind: "signature", page: 1, rect: [60, 200, 170, 50] },
    ],
    ...patch,
  });

describe("signing setup (P3 spec 28)", () => {
  it("a complete setup has no problems", () => {
    expect(setupProblems(setup(), ctx)).toEqual([]);
    expect(respondentSignsOnEnding(setup())).toBe(true);
  });

  it("every signer needs a Signature field, unless a template tag places one", () => {
    const s = setup({
      fields: [
        {
          id: "a",
          slot: 1,
          kind: "signature",
          page: 1,
          rect: [1, 1, 50, 20],
          required: true,
        },
      ],
    });
    expect(setupProblems(s, ctx)).toContain(
      "Signer 2 needs at least one Signature field.",
    );
    expect(setupProblems(s, { ...ctx, tagSlots: new Set([2]) })).toEqual([]);
  });

  it("the respondent's email comes from an email question", () => {
    const s = setup();
    s.signers[0].email = { kind: "answer", questionId: "q_course" };
    expect(setupProblems(s, ctx)).toContain(
      "Signer 1's email must come from an email question.",
    );
    s.signers[0].email = { kind: "fixed", value: "x@example.com" };
    expect(setupProblems(s, ctx)).toContain(
      "Signer 1 is the respondent: pick the question with their email.",
    );
  });

  it("a deleted question, an empty name or a bad email is named", () => {
    const s = setup();
    s.signers[0].name = { kind: "answer", questionId: "q_gone" };
    s.signers[1].name = { kind: "fixed", value: " " };
    s.signers[1].email = { kind: "fixed", value: "not-an-email" };
    const problems = setupProblems(s, ctx);
    expect(problems).toContain(
      "Signer 1's name uses a question that's no longer on the form.",
    );
    expect(problems).toContain("Give Signer 2 a name.");
    expect(problems).toContain("Signer 2's email isn't an email address.");
  });

  it("an upload or template needs its document", () => {
    expect(
      setupProblems(setup({ source: { kind: "upload", ref: null, name: null } }), ctx),
    ).toContain("Upload the PDF to sign.");
    expect(
      setupProblems(
        setup({ source: { kind: "generated_document", ref: null, name: null } }),
        ctx,
      ),
    ).toContain("Pick the document to sign.");
  });

  it("Pro allows 5 signers; the 6th is refused with the plan", () => {
    const six = setup({
      signers: Array.from({ length: 6 }, (_, i) => ({
        slot: i + 1,
        position: i + 1,
        respondent: false,
        name: { kind: "fixed" as const, value: `Signer ${i + 1}` },
        email: { kind: "fixed" as const, value: `s${i + 1}@example.com` },
        label: "",
      })),
    });
    expect(signerLimitProblem(six, 5)).toBe("Pro allows 5 signers. Business allows 10.");
    expect(signerLimitProblem(six, 10)).toBeNull();
  });

  it("signers with the same number sign together; order is by number then slot", () => {
    expect(
      ordered([
        { position: 2, slot: 1 },
        { position: 1, slot: 3 },
        { position: 1, slot: 2 },
      ]),
    ).toEqual([
      { position: 1, slot: 2 },
      { position: 1, slot: 3 },
      { position: 2, slot: 1 },
    ]);
  });

  it("a broken stored setup falls back to the default", () => {
    expect(parseSetup({ signers: "nope" })).toEqual(DEFAULT_SETUP);
    expect(parseSetup(null).enabled).toBe(false);
  });

  it("a field past the document's last page moves to it", () => {
    expect(clampPage(9, 2)).toBe(2);
    expect(clampPage(0, 2)).toBe(1);
  });

  it("the month's limit message names the count", () => {
    expect(quotaMessage(50)).toBe("You've used 50 of 50 signing requests this month.");
  });

  it("required boxes, text and signatures are checked before finishing", () => {
    const fields = [
      { id: "s", kind: "signature" as const, required: true },
      { id: "t", kind: "text" as const, required: true },
      { id: "c", kind: "checkbox" as const, required: true },
      { id: "d", kind: "date_signed" as const, required: true },
    ];
    expect(checkValues(fields, { t: "x", c: true }, false, false)).toEqual({
      ok: false,
      message: "Add your signature.",
    });
    expect(checkValues(fields, { c: true }, true, false)).toEqual({
      ok: false,
      message: "Fill in every text box.",
    });
    expect(checkValues(fields, { t: "x" }, true, false)).toEqual({
      ok: false,
      message: "Tick every required box.",
    });
    const ok = checkValues(
      fields,
      { t: " SBI 1234 ", c: true, other: "ignored" },
      true,
      false,
    );
    expect(ok).toEqual({ ok: true, values: { t: "SBI 1234", c: true } });
  });
});

describe("template sign boxes become fields", () => {
  it("an HTML tag's box becomes a link to the marker host", () => {
    const html =
      '<p><span class="hk-sign hk-sign-sign" data-signer="signer2" data-role="sign">Signature · signer 2</span></p>';
    expect(markSignBoxes(html)).toContain(`href="https://${TAG_HOST}/signer2/sign"`);
  });

  it("a Word template's box text becomes a link too", () => {
    expect(markWordSignBoxes("Accepted: [Date signed · signer 1]")).toContain(
      `href="https://${TAG_HOST}/signer1/date_signed"`,
    );
  });

  it("the device column names the browser and system", () => {
    expect(
      deviceOf("Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36"),
    ).toBe("Chrome, Android");
    expect(
      deviceOf(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("Safari, iPhone");
    expect(
      deviceOf(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36 Edg/131.0",
      ),
    ).toBe("Edge, Windows");
    expect(deviceOf(null)).toBe("");
  });
});

describe("audit trail CSV", () => {
  it("has UTC and IST times, and a leading = can't run as a formula", () => {
    const page = {
      events: [
        {
          id: 1,
          at: "2026-12-14T13:41:05Z",
          who: '=HYPERLINK("x")',
          event: "signed",
          detail: "Signed (drawn), 3 fields",
          ip: "49.36.112.18",
          device: "Chrome, Android",
        },
      ],
    } as unknown as RequestPageData;
    const csv = auditCsv(page);
    const [head, row] = csv.trim().split("\n");
    expect(head).toBe("Time (UTC),Time (Asia/Kolkata),Who,Event,IP address,Device");
    expect(row).toContain("2026-12-14T13:41:05.000Z");
    expect(row).toContain("19:11:05");
    expect(row).toContain(`"'=HYPERLINK(""x"")"`);
    expect(row).toContain('"Signed (drawn), 3 fields"');
  });
});
