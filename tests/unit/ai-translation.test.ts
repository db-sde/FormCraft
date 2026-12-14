// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { parseFormSchema } from "@/domains/forms/schema";
import {
  pickLanguage,
  RTL_LANGUAGES,
  translateSchema,
  uiStrings,
} from "@/domains/forms/i18n";
import { questionTextFields, withTextAt } from "@/domains/forms/translation-paths";
import {
  charactersOf,
  creditsFor,
  draftTranslation,
  languageCounts,
  lineStatus,
  linesToFill,
  pendingMachineLines,
  rowKey,
  staleCounts,
  translationUnits,
  withDraftTranslation,
  type TranslationRow,
} from "@/domains/forms/translation-units";
import { mask, unmask } from "@/domains/translation/protect";

vi.mock("server-only", () => ({}));

/** P2 spec 10: AI auto-translation. The pure parts: which lines a form
 * has, where each translation lives, statuses, credits, and the text the
 * model must not touch. */
const schema: FormSchemaV1 = parseFormSchema({
  schemaVersion: 1,
  meta: { title: "Book a site visit", description: "Takes a minute." },
  theme: {
    primaryColor: "#1f1f1f",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [
    { id: "end", title: "Thank you!", buttonLabel: "Visit our site", isDefault: true },
  ],
  questions: [
    {
      id: "name",
      type: "short_text",
      order: 0,
      label: "What's your name?",
      required: true,
      settings: { placeholder: "Your name" },
      buttonLabel: "Next step",
    },
    {
      id: "project",
      type: "single_select",
      order: 1,
      label: "Hi {{answer:name}}, which project?",
      required: false,
      settings: {
        options: [
          { id: "o1", label: "Kiran Land Projects" },
          { id: "o2", label: "Riverside" },
        ],
        allowOther: true,
        otherLabel: "Somewhere else",
      },
    },
    {
      id: "pb",
      type: "page_break",
      order: 2,
      label: "",
      required: false,
      settings: {},
    },
    {
      id: "rate",
      type: "opinion_scale",
      order: 3,
      label: "How likely are you to buy?",
      required: false,
      settings: { min: 0, max: 10, leftLabel: "Not at all", rightLabel: "Certainly" },
    },
  ],
  logic: [],
  languages: { default: "en", others: ["mr", "hi"] },
  translations: {
    mr: {
      questions: { name: { label: "तुमचे नाव काय आहे?" } },
    },
  },
});

describe("the lines of a form", () => {
  const units = translationUnits(schema, {
    subject: "Thanks",
    body: "We got it.",
    ctaLabel: null,
  });
  const keys = units.map((u) => u.key);

  it("has every respondent-facing line, keyed by ids, page breaks left out", () => {
    expect(keys).toEqual([
      "meta.title",
      "meta.description",
      "q.name.label",
      "q.name.placeholder",
      "q.name.f.buttonLabel",
      "q.project.label",
      "q.project.opt.o1",
      "q.project.opt.o2",
      "q.project.f.settings.otherLabel",
      "q.rate.label",
      "q.rate.f.settings.leftLabel",
      "q.rate.f.settings.rightLabel",
      "e.end.title",
      "e.end.buttonLabel",
      "email.subject",
      "email.body",
    ]);
    expect(units.find((u) => u.key === "q.project.opt.o1")?.group).toBe("Question 2");
    expect(units.find((u) => u.key === "q.rate.label")?.group).toBe("Question 3");
  });

  it("gives buttons 24 characters, or the original's length if longer", () => {
    const next = units.find((u) => u.key === "q.name.f.buttonLabel")!;
    expect(next).toMatchObject({ kind: "button", max: 24, hard: 60 });
    const visit = units.find((u) => u.key === "e.end.buttonLabel")!;
    expect(visit.max).toBe(24);
  });

  it("reads and writes each kind of line in the draft's translation", () => {
    let t = schema.translations?.hi;
    for (const key of keys.filter((k) => !k.startsWith("email."))) {
      t = withDraftTranslation(t, key, `hi:${key}`);
    }
    for (const key of keys.filter((k) => !k.startsWith("email."))) {
      expect(draftTranslation(t, key)).toBe(`hi:${key}`);
    }
    // And the form still parses with them in.
    const withHindi = parseFormSchema({
      ...schema,
      translations: { ...schema.translations, hi: t },
    });
    const shown = translateSchema(withHindi, "hi");
    expect(shown.questions[0].buttonLabel).toBe("hi:q.name.f.buttonLabel");
    expect((shown.questions[1].settings as { otherLabel?: string }).otherLabel).toBe(
      "hi:q.project.f.settings.otherLabel",
    );
    expect((shown.questions[3].settings as { leftLabel?: string }).leftLabel).toBe(
      "hi:q.rate.f.settings.leftLabel",
    );
    // Emptying a line takes it out.
    expect(
      draftTranslation(
        withDraftTranslation(t, "q.project.opt.o1", ""),
        "q.project.opt.o1",
      ),
    ).toBe("");
  });
});

describe("text by path", () => {
  it("finds content blocks and group fields by id, never by position", () => {
    const found = questionTextFields({
      settings: {
        fields: [
          { id: "f1", label: "Guest name", placeholder: "Full name", type: "text" },
        ],
        entryLabel: "Guest",
        versionLabel: "Privacy v3",
        min: 0,
      },
      blocks: [{ id: "b1", kind: "text", text: "Read this first" }],
    });
    expect(found.map((f) => f.path)).toEqual([
      "settings.fields.f1.label",
      "settings.fields.f1.placeholder",
      "settings.entryLabel",
      "blocks.b1.text",
    ]);
  });

  it("only ever writes text over text", () => {
    const q = { settings: { min: 0, otherLabel: "Other", link: "https://x.test" } };
    expect(withTextAt(q, "settings.min", "5")).toBe(q);
    expect(withTextAt(q, "settings.link", "evil")).toBe(q);
    expect(withTextAt(q, "id", "x")).toBe(q);
    expect(withTextAt(q, "settings.otherLabel", "अन्य").settings.otherLabel).toBe("अन्य");
    expect(q.settings.otherLabel).toBe("Other");
  });
});

describe("statuses", () => {
  const units = translationUnits(schema);
  const title = units.find((u) => u.key === "q.name.label")!;
  const row = (over: Partial<TranslationRow> = {}): TranslationRow => ({
    lang: "mr",
    key: title.key,
    text: "तुमचे नाव काय आहे?",
    source_text: title.text,
    origin: "machine",
    locked: false,
    needs_look: false,
    ...over,
  });

  it("tells machine, edited, stale, missing and needs-a-look apart", () => {
    expect(lineStatus(title, "", undefined)).toBe("missing");
    expect(lineStatus(title, "तुमचे नाव काय आहे?", row())).toBe("machine");
    expect(
      lineStatus(title, "तुमचे नाव काय आहे?", row({ origin: "human", locked: true })),
    ).toBe("edited");
    // Typed before AI translation, nothing on record: the owner's.
    expect(lineStatus(title, "नाव?", undefined)).toBe("edited");
    // The English changed since.
    expect(lineStatus(title, "तुमचे नाव काय आहे?", row({ source_text: "Name?" }))).toBe(
      "stale",
    );
    expect(lineStatus(title, "", row({ text: "", needs_look: true }))).toBe("look");
  });

  it("fills gaps, or everything but hand edits, never a locked line", () => {
    const rows = new Map<string, TranslationRow>([
      [rowKey("mr", title.key), row({ origin: "human", locked: true })],
    ]);
    const gaps = linesToFill(schema, units, "mr", rows, "gaps");
    expect(gaps.map((u) => u.key)).not.toContain(title.key);
    expect(gaps).toHaveLength(units.length - 1);

    const machine = new Map<string, TranslationRow>([[rowKey("mr", title.key), row()]]);
    expect(
      linesToFill(schema, units, "mr", machine, "gaps").map((u) => u.key),
    ).not.toContain(title.key);
    expect(linesToFill(schema, units, "mr", machine, "all").map((u) => u.key)).toContain(
      title.key,
    );
  });

  it("counts a language's lines, and the stale ones for Publish", () => {
    const rows = new Map<string, TranslationRow>([
      [rowKey("mr", title.key), row({ source_text: "Name?" })],
    ]);
    const counts = languageCounts(schema, units, "mr", rows);
    expect(counts).toMatchObject({
      total: units.length,
      stale: 1,
      missing: units.length - 1,
    });
    expect(staleCounts(schema, rows)).toEqual({ mr: 1 });
  });

  it("takes machine lines the draft hasn't got, but never over older text or hand edits", () => {
    const desc = units.find((u) => u.key === "meta.description")!;
    const rows: TranslationRow[] = [
      { ...row(), key: desc.key, source_text: desc.text, text: "एक मिनिट लागतो." },
      { ...row(), key: "meta.title", source_text: "Old title", text: "जुने" },
      {
        ...row(),
        key: "q.rate.label",
        source_text: "How likely are you to buy?",
        text: "x",
        locked: true,
      },
    ];
    expect(pendingMachineLines(schema, units, rows)).toEqual([
      { lang: "mr", key: "meta.description", text: "एक मिनिट लागतो." },
    ]);
  });
});

describe("credits", () => {
  it("1 credit per 1,000 characters, rounded up", () => {
    expect(creditsFor(0)).toBe(0);
    expect(creditsFor(1)).toBe(1);
    expect(creditsFor(1000)).toBe(1);
    expect(creditsFor(9840)).toBe(10);
    expect(charactersOf([{ text: "abc" }, { text: "de" }])).toBe(5);
  });
});

describe("text the model must not change", () => {
  it("swaps piping, links, emails and prices for tokens and back", () => {
    const text =
      "Hi {{name}}, see https://kiran.test/plans or write to sales@kiran.test. From ₹1,499.";
    const masked = mask(text);
    expect(masked.text).toBe("Hi ⟦0⟧, see ⟦1⟧ or write to ⟦2⟧. From ⟦3⟧.");
    expect(
      unmask("नमस्कार ⟦0⟧, ⟦1⟧ पाहा किंवा ⟦2⟧ ला लिहा. ⟦3⟧ पासून.", masked.tokens),
    ).toBe(
      "नमस्कार {{name}}, https://kiran.test/plans पाहा किंवा sales@kiran.test ला लिहा. ₹1,499 पासून.",
    );
  });

  it("refuses a translation that lost a token or made one up", () => {
    const { tokens } = mask("Hi {{name}}");
    expect(unmask("नमस्कार", tokens)).toBeNull();
    expect(unmask("नमस्कार ⟦0⟧ ⟦1⟧", tokens)).toBeNull();
  });
});

describe("the new languages", () => {
  it("have their own words, names and direction", () => {
    expect(uiStrings("mr").submit).toBe("सबमिट करा");
    expect(uiStrings("ta").next).toBe("அடுத்து");
    expect(uiStrings("gu").answersStay).toMatch(/જવાબો/);
    expect(RTL_LANGUAGES.has("ur")).toBe(true);
    expect(RTL_LANGUAGES.has("he")).toBe(true);
    expect(RTL_LANGUAGES.has("mr")).toBe(false);
  });

  it("a Marathi browser gets Marathi; ?lang= wins", () => {
    expect(pickLanguage(schema, null, "mr-IN,mr;q=0.9,en;q=0.8")).toBe("mr");
    expect(pickLanguage(schema, "en", "mr-IN")).toBe("en");
    expect(pickLanguage(schema, null, "ta-IN")).toBe("en");
  });
});
