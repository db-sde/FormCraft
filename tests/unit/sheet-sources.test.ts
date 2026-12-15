import { describe, expect, it, vi } from "vitest";
import {
  buildSnapshot,
  ChoiceMapping,
  MappingError,
  optionIdFor,
} from "@/domains/sources/choices";
import { applySnapshots } from "@/domains/sources/serve";
import {
  cellAnswer,
  csvCell,
  enforceLocked,
  isPersonalQuestion,
  lockToken,
  readLockToken,
  readSignedKey,
  rowAnswers,
  sheetDate,
  signPrefillKey,
} from "@/domains/sources/prefill";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";

vi.mock("server-only", () => ({}));
const { airtableString, columnLetter, spreadsheetIdFrom } =
  await import("@/domains/sources/read");

/** Choices and prefill from a sheet (P2 spec 11): the parts with no
 * network or database. */

const SECRET = "test-app-secret-for-prefill-locks-0123456789";

describe("option ids", () => {
  it("keep id-shaped values and make the rest readable and stable", () => {
    expect(optionIdFor("PU-001")).toBe("PU-001");
    const id = optionIdFor("Dadar East, near Swaminarayan temple");
    expect(id).toMatch(/^Dadar-East-near-Swaminarayan-temple-[0-9a-f]{8}$/);
    expect(optionIdFor("Dadar East, near Swaminarayan temple")).toBe(id);
    expect(optionIdFor("पुणे")).toMatch(/^opt-[0-9a-f]{8}$/);
    expect(optionIdFor("x".repeat(65))).toMatch(/^x{40}-[0-9a-f]{8}$/);
  });
});

const table = {
  headers: ["Point name", "Point ID", "Active"],
  rows: [
    { "Point name": "Thane station", "Point ID": "PU-002", Active: "Yes" },
    { "Point name": "Dadar East", "Point ID": "PU-001", Active: " yes " },
    { "Point name": "Old depot", "Point ID": "PU-009", Active: "No" },
    { "Point name": "Dadar East again", "Point ID": "PU-001", Active: "Yes" },
    { "Point name": "", "Point ID": "PU-010", Active: "Yes" },
    { "Point name": "Vashi", "Point ID": "PU-003", Active: "Yes" },
  ],
};

describe("buildSnapshot", () => {
  it("filters, skips duplicate values, sorts and limits", () => {
    const mapping = ChoiceMapping.parse({
      labelColumn: "Point name",
      valueColumn: "Point ID",
      where: { column: "Active", op: "equals", value: "Yes" },
      sort: "az",
      limit: 2,
    });
    const built = buildSnapshot(table, mapping);
    expect(built.skipped).toBe(1);
    expect(built.total).toBe(3);
    expect(built.options).toEqual([
      { id: "PU-001", value: "PU-001", label: "Dadar East" },
      { id: "PU-002", value: "PU-002", label: "Thane station" },
    ]);
  });

  it("uses the label as the value by default, and every row without a filter", () => {
    const built = buildSnapshot(
      table,
      ChoiceMapping.parse({ labelColumn: "Point name" }),
    );
    expect(built.options.map((o) => o.label)).toEqual([
      "Thane station",
      "Dadar East",
      "Old depot",
      "Dadar East again",
      "Vashi",
    ]);
  });

  it("says which column was renamed", () => {
    expect(() =>
      buildSnapshot(table, ChoiceMapping.parse({ labelColumn: "Pickup point" })),
    ).toThrow(MappingError);
    expect(() =>
      buildSnapshot(table, ChoiceMapping.parse({ labelColumn: "Pickup point" })),
    ).toThrow(/"Pickup point" isn't in the sheet any more/);
  });

  it("keeps 5,000 at most", () => {
    expect(() => ChoiceMapping.parse({ labelColumn: "A", limit: 5001 })).toThrow();
  });
});

describe("applySnapshots", () => {
  it("serves the sheet's options and keeps the owner's points by id", () => {
    const schema = {
      questions: [
        {
          id: "q",
          type: "dropdown",
          order: 0,
          label: "Pick-up point",
          settings: {
            fromSheet: true,
            options: [{ id: "PU-001", label: "Old label", value: 5 }],
          },
        },
        {
          id: "typed",
          type: "dropdown",
          order: 1,
          label: "Typed",
          settings: { options: [{ id: "a", label: "A" }] },
        },
      ],
    } as unknown as FormSchemaV1;
    const out = applySnapshots(
      schema,
      new Map([
        [
          "q",
          [
            { id: "PU-001", value: "PU-001", label: "Dadar East" },
            { id: "PU-002", value: "PU-002", label: "Thane" },
          ],
        ],
        ["typed", [{ id: "x", value: "x", label: "X" }]],
      ]),
    );
    const q = out.questions[0] as Extract<QuestionV1, { type: "dropdown" }>;
    expect(q.settings.options).toEqual([
      { id: "PU-001", label: "Dadar East", value: 5 },
      { id: "PU-002", label: "Thane" },
    ]);
    // A typed question never takes a snapshot.
    expect(out.questions[1]).toBe(schema.questions[1]);
  });
});

describe("signed links", () => {
  const formId = "6f3c1d2e-1111-4a5b-8c9d-000000000001";

  it("round-trip, and refuse a changed key or another form", () => {
    const pf = signPrefillKey("secret", formId, " priya.shah@example.com ");
    expect(readSignedKey("secret", formId, pf)).toBe("priya.shah@example.com");
    const [, sig] = pf.split(".");
    const other = Buffer.from("rahul@example.com").toString("base64url");
    expect(readSignedKey("secret", formId, `${other}.${sig}`)).toBeNull();
    expect(
      readSignedKey("secret", "6f3c1d2e-1111-4a5b-8c9d-000000000002", pf),
    ).toBeNull();
    expect(readSignedKey("another-secret", formId, pf)).toBeNull();
    expect(readSignedKey("secret", formId, "nonsense")).toBeNull();
  });

  it("matches the documented formula", async () => {
    const { createHmac } = await import("node:crypto");
    const key = "PU-77";
    const expected = `${Buffer.from(key).toString("base64url")}.${createHmac(
      "sha256",
      "s",
    )
      .update(`${formId}:${key}`)
      .digest("base64url")}`;
    expect(signPrefillKey("s", formId, key)).toBe(expected);
  });
});

describe("locked answers", () => {
  const formId = "6f3c1d2e-1111-4a5b-8c9d-000000000001";

  it("are put back over whatever the request says", () => {
    const now = Date.parse("2026-12-15T10:00:00Z");
    const token = lockToken(formId, { q_plan: "family" }, now, SECRET);
    expect(readLockToken(token, formId, now, SECRET)).toEqual({ q_plan: "family" });
    // A day later it no longer counts; nor for another form, nor edited.
    expect(readLockToken(token, formId, now + 25 * 3_600_000, SECRET)).toBeNull();
    expect(readLockToken(token, "other", now, SECRET)).toBeNull();
    const [body, sig] = token.split(".");
    const edited = Buffer.from(
      JSON.stringify({ f: formId, a: { q_plan: "gold" }, e: now + 1e9 }),
    ).toString("base64url");
    expect(readLockToken(`${edited}.${sig}`, formId, now, SECRET)).toBeNull();
    expect(body).toBeTruthy();
  });

  it("enforceLocked overrides only with a valid token", () => {
    vi.stubEnv("APP_SECRET", SECRET);
    const token = lockToken("f1", { q_plan: "family" });
    expect(enforceLocked({ q_plan: "gold", q_city: "Pune" }, token, "f1")).toEqual({
      q_plan: "family",
      q_city: "Pune",
    });
    expect(enforceLocked({ q_plan: "gold" }, "forged.token", "f1")).toEqual({
      q_plan: "gold",
    });
    expect(enforceLocked({ q_plan: "gold" }, undefined, "f1")).toEqual({
      q_plan: "gold",
    });
    vi.unstubAllEnvs();
  });
});

const q = (id: string, type: string, label: string, settings: object = {}) =>
  ({ id, type, label, order: 0, settings }) as unknown as QuestionV1;

describe("a row's cells as answers", () => {
  const questions = [
    q("q_name", "short_text", "Full name"),
    q("q_email", "email", "Email"),
    q("q_city", "short_text", "City"),
    q("q_plan", "dropdown", "Your care plan", {
      options: [
        { id: "family", label: "Family care, yearly" },
        { id: "solo", label: "Solo" },
      ],
    }),
    q("q_renew", "date", "Renewal date"),
    q("q_budget", "number", "Budget"),
  ];
  const fields = [
    { column: "Name", questionId: "q_name", locked: false },
    { column: "Email", questionId: "q_email", locked: false },
    { column: "City", questionId: "q_city", locked: false },
    { column: "Care plan", questionId: "q_plan", locked: true },
    { column: "Renews on", questionId: "q_renew", locked: true },
    { column: "Budget", questionId: "q_budget", locked: false },
  ];
  const row = {
    Name: "Priya Shah",
    Email: "priya.shah@example.com",
    City: "Pune",
    "Care plan": "family care, yearly",
    "Renews on": "2 Jan 2027",
    Budget: "12,00,000",
  };

  it("fills everything from a signed link, with types converted", () => {
    const { answers, locked } = rowAnswers(questions, fields, row, { signed: true });
    expect(answers).toEqual({
      q_name: "Priya Shah",
      q_email: "priya.shah@example.com",
      q_city: "Pune",
      q_plan: "family",
      q_renew: "2027-01-02",
      q_budget: 1200000,
    });
    expect(locked).toEqual({ q_plan: "family", q_renew: "2027-01-02" });
  });

  it("never fills personal answers from a plain link", () => {
    const { answers } = rowAnswers(questions, fields, row, { signed: false });
    expect(Object.keys(answers).sort()).toEqual([
      "q_budget",
      "q_city",
      "q_plan",
      "q_renew",
    ]);
    expect(isPersonalQuestion(q("x", "short_text", "WhatsApp number"))).toBe(true);
    expect(isPersonalQuestion(q("x", "short_text", "Care plan"))).toBe(false);
  });

  it("reads dates the way sheets write them", () => {
    expect(sheetDate("2027-01-02")).toBe("2027-01-02");
    expect(sheetDate("02/01/2027")).toBe("2027-01-02");
    expect(sheetDate("2 Jan 2027")).toBe("2027-01-02");
    expect(sheetDate("31/13/2027")).toBeNull();
    expect(sheetDate("soon")).toBeNull();
    expect(cellAnswer(questions[4], "not a date")).toBeUndefined();
  });
});

describe("helpers", () => {
  it("escape what goes into Airtable formulas", () => {
    expect(airtableString("o'brien\\")).toBe("'o\\'brien\\\\'");
  });
  it("name columns like Sheets does", () => {
    expect([0, 25, 26, 51, 52, 701].map(columnLetter)).toEqual([
      "A",
      "Z",
      "AA",
      "AZ",
      "BA",
      "ZZ",
    ]);
  });
  it("find the id in a pasted link", () => {
    expect(
      spreadsheetIdFrom(
        "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit#gid=0",
      ),
    ).toBe("1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789");
    expect(spreadsheetIdFrom("https://example.com/sheet")).toBeNull();
  });
  it("keep a CSV safe from spreadsheet formulas", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe(`"'=HYPERLINK(1)"`);
    expect(csvCell('say "hi"')).toBe(`"say ""hi"""`);
  });
});
