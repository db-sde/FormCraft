import { describe, expect, it, vi } from "vitest";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  changedQuestions,
  editExpiry,
  editsUnavailableReason,
  EditSettings,
  lockedQuestions,
  readEditSettings,
  sameAnswer,
} from "@/domains/responses/edit-settings";
import type { PaymentConfig } from "@/domains/payments/config";

vi.mock("server-only", () => ({}));

/** P2 spec 6: the rules the settings page, the edit page and the server
 * share. */
const form = (questions: unknown[], extra: Record<string, unknown> = {}) =>
  ({
    schemaVersion: 1,
    meta: { title: "Trek" },
    theme: {},
    endings: [{ id: "end", title: "Thanks", isDefault: true }],
    logic: [],
    questions,
    ...extra,
  }) as unknown as FormSchemaV1;

const q = (id: string, type: string, settings: Record<string, unknown> = {}) => ({
  id,
  type,
  order: 0,
  label: id,
  required: false,
  settings,
});

const settings = (patch: Partial<EditSettings> = {}): EditSettings =>
  EditSettings.parse({ enabled: true, ...patch });

describe("edit settings", () => {
  it("defaults to a 7-day window, both ways of getting the link, alerts on", () => {
    expect(settings()).toMatchObject({
      window: "7d",
      viaEnding: true,
      viaEmail: true,
      notify: true,
      integrations: true,
      locked: [],
    });
    expect(readEditSettings({ enabled: false })).toBeNull();
    expect(readEditSettings(null)).toBeNull();
    expect(readEditSettings({ enabled: true, maxEdits: 21 })).toBeNull();
    expect(readEditSettings({ enabled: true, maxEdits: 20 })?.maxEdits).toBe(20);
  });

  it("works out when a link stops working", () => {
    const sent = new Date("2026-12-14T13:39:00Z");
    expect(editExpiry(settings({ window: "1h" }), sent)?.toISOString()).toBe(
      "2026-12-14T14:39:00.000Z",
    );
    expect(editExpiry(settings(), sent)?.toISOString()).toBe("2026-12-21T13:39:00.000Z");
    expect(editExpiry(settings({ window: "30d" }), sent)?.toISOString()).toBe(
      "2027-01-13T13:39:00.000Z",
    );
    expect(
      editExpiry(settings({ window: "date", until: "2026-12-31T18:30:00Z" }), sent),
    ).toEqual(new Date("2026-12-31T18:30:00Z"));
    expect(editExpiry(settings({ window: "close" }), sent)).toBeNull();
  });
});

describe("locked questions", () => {
  const schema = form(
    [
      q("name", "short_text"),
      q("mail", "email", { verify: true }),
      q("photo", "file_upload"),
      q("sign", "signature"),
      q("agree", "consent"),
      q("slot", "booking"),
      q("people", "number"),
      q("note", "long_text"),
      q("intro", "statement"),
    ],
    {
      calculations: [
        {
          id: "c_total",
          name: "total",
          expr: {
            type: "binary",
            op: "*",
            left: { type: "answer", questionId: "people" },
            right: { type: "literal", value: 2500 },
          },
          format: { kind: "number", decimals: 0 },
        },
      ],
    },
  );
  const pay = {
    provider: "stripe",
    amount: null,
    amountVariableId: "c_total",
    fromOrder: false,
    currency: "inr",
    description: "Deposit",
  } as PaymentConfig;

  it("locks evidence, the price's inputs, confirmed emails and the owner's picks", () => {
    const locked = lockedQuestions(schema, { locked: ["note"] }, pay);
    expect(Object.fromEntries(locked)).toEqual({
      mail: "verified",
      photo: "type",
      sign: "type",
      agree: "type",
      slot: "type",
      people: "payment",
      note: "owner",
    });
  });

  it("without a payment the price's inputs are free", () => {
    const locked = lockedQuestions(schema, { locked: [] }, null);
    expect(locked.has("people")).toBe(false);
    expect(locked.has("name")).toBe(false);
    expect(locked.has("intro")).toBe(false);
  });

  it("locks consent questions when there's a consent certificate (P2 spec 5)", () => {
    const plain = form([
      q("name", "short_text"),
      q("calls", "checkbox", { consent: true, text: "Call me" }),
      q("news", "yes_no", { display: "switch", consent: true }),
      q("box", "checkbox", { text: "Not a consent" }),
    ]);
    expect(
      Object.fromEntries(
        lockedQuestions(plain, { locked: [] }, null, { consentCertificates: true }),
      ),
    ).toEqual({ calls: "consent", news: "consent" });
    expect(lockedQuestions(plain, { locked: [] }, null).size).toBe(0);
  });

  it("locks the question the confirmation email goes to", () => {
    const plain = form([q("name", "short_text"), q("mail", "email")]);
    expect(
      Object.fromEntries(
        lockedQuestions(plain, { locked: [] }, null, { recipient: "mail" }),
      ),
    ).toEqual({ mail: "recipient" });
  });
});

describe("quiz and score forms", () => {
  it("are greyed out, with the reason", () => {
    const quiz = form([
      q("q1", "single_select", {
        options: [
          { id: "a", label: "4", correct: true },
          { id: "b", label: "5" },
        ],
      }),
    ]);
    expect(editsUnavailableReason(quiz)).toMatch(/quiz and score forms/);
    expect(
      editsUnavailableReason(form([q("q1", "rating")], { variables: [{ id: "v" }] })),
    ).not.toBeNull();
    expect(editsUnavailableReason(form([q("q1", "short_text")]))).toBeNull();
  });
});

describe("comparing answers", () => {
  it("treats empty as empty and ignores key order", () => {
    expect(sameAnswer(undefined, "")).toBe(true);
    expect(sameAnswer([], null)).toBe(true);
    expect(sameAnswer({ a: 1, b: "x" }, { b: "x", a: 1, c: "" })).toBe(true);
    expect(sameAnswer(["a", "b"], ["b", "a"])).toBe(false);
    expect(sameAnswer("a@example.com", "b@example.com")).toBe(false);
    expect(sameAnswer(5, "5")).toBe(false);
  });

  it("lists the questions that changed", () => {
    expect(
      changedQuestions(
        { name: "Asha", diet: "veg", note: "" },
        { name: "Asha", diet: "any", extra: "yes" },
      ).sort(),
    ).toEqual(["diet", "extra"]);
  });
});

describe("the confirmation email's link", () => {
  it("is added to the text and the HTML, escaped", async () => {
    const { withEditLink } = await import("@/domains/notifications/confirmation");
    const email = withEditLink(
      { subject: "Thanks", html: "<html><body><p>Hi</p></body></html>", text: "Hi" },
      "https://forms.example.com/e/abc_DEF-123",
    );
    expect(email.text).toBe(
      "Hi\n\nKeep this link to change your answers: https://forms.example.com/e/abc_DEF-123",
    );
    expect(email.html).toContain('href="https://forms.example.com/e/abc_DEF-123"');
    expect(email.html.indexOf("Keep this link")).toBeLessThan(
      email.html.indexOf("</body>"),
    );
    const odd = withEditLink({ html: "<p>x</p>", text: "x" }, 'https://a.example/e/"x');
    expect(odd.html).not.toContain('"x"');
  });
});
