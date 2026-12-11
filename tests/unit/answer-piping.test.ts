import { describe, expect, it } from "vitest";
import { parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import {
  pipeQuestion,
  pipeSlots,
  pipeWarnings,
  withPipeFallback,
} from "@/domains/logic/pipes";
import {
  recallChoices,
  renderRecall,
  unknownRecallTokens,
  withFallback,
  type RecallSource,
} from "@/domains/logic/recall";
import { labelsForResponse, shownSchema } from "@/domains/responses/results";
import { summarizeAnswers } from "@/domains/responses/summary";
import { formatAnswerValue } from "@/domains/responses/format";
import { buildImportedSchema } from "@/domains/forms/import/build";
import { parseTypeform } from "@/domains/forms/import/typeform";

/** Answer piping in choices, placeholders and buttons (P1 spec 14). */

const AREA = "{{answer:area|your chosen area}}";
const raw = {
  schemaVersion: 1,
  meta: { title: "Property enquiry" },
  theme: {},
  endings: [{ id: "end", title: "Thanks!", isDefault: true }],
  logic: [],
  hiddenFields: [{ name: "utm_campaign" }],
  questions: [
    { id: "name", type: "short_text", order: 0, label: "Your name", settings: {} },
    {
      id: "budget",
      type: "slider",
      order: 1,
      label: "Your budget",
      settings: {
        min: 0,
        max: 20_000_000,
        step: 500_000,
        format: { kind: "currency", currency: "INR", decimals: 0 },
      },
    },
    {
      id: "area",
      type: "multi_select",
      order: 2,
      label: "Which area?",
      settings: {
        options: [
          { id: "baner", label: "Baner" },
          { id: "wakad", label: "Wakad" },
          { id: "aundh", label: "Aundh" },
        ],
      },
    },
    {
      id: "send",
      type: "multi_select",
      order: 3,
      label: "Thanks, {{answer:name}}. What should we send first?",
      buttonLabel: "Send me homes in {{answer:area}}",
      settings: {
        options: [
          { id: "listings", label: `New listings in ${AREA}` },
          { id: "under", label: "Homes under {{answer:budget}}" },
          { id: "loans", label: "Home loan offers" },
        ],
        allowOther: true,
        otherLabel: "Anything else about {{answer:area|the area}}?",
        otherPlaceholder: "Tell us about {{answer:area}}",
      },
    },
    {
      id: "note",
      type: "short_text",
      order: 4,
      label: "Anything else?",
      settings: { placeholder: "Notes on {{answer:area}}" },
    },
  ],
};
const schema = parseFormSchema(raw) as FormSchemaV1;
const q = (id: string) => schema.questions.find((x) => x.id === id) as QuestionV1;
const source = (answers: Record<string, unknown>): RecallSource => ({
  schema,
  answers,
  variables: {},
  hidden: {},
});
const options = (question: QuestionV1) =>
  (question.settings as { options: { id: string; label: string }[] }).options;

describe("filling pipes", () => {
  const answers = { name: "Priya", budget: 8_500_000, area: ["baner"] };

  it("fills choices, Other, placeholders and the button; ids stay", () => {
    const piped = pipeQuestion(q("send"), source(answers));
    expect(options(piped).map((o) => [o.id, o.label])).toEqual([
      ["listings", "New listings in Baner"],
      ["under", "Homes under ₹85,00,000"],
      ["loans", "Home loan offers"],
    ]);
    expect(piped.buttonLabel).toBe("Send me homes in Baner");
    const s = piped.settings as { otherLabel: string; otherPlaceholder: string };
    expect(s.otherLabel).toBe("Anything else about Baner?");
    expect(s.otherPlaceholder).toBe("Tell us about Baner");
    expect(
      (pipeQuestion(q("note"), source(answers)).settings as { placeholder: string })
        .placeholder,
    ).toBe("Notes on Baner");
  });

  it("uses the fallback, or closes up when there's none", () => {
    const piped = pipeQuestion(q("send"), source({}));
    expect(options(piped)[0].label).toBe("New listings in your chosen area");
    expect(options(piped)[1].label).toBe("Homes under");
    expect(piped.buttonLabel).toBe("Send me homes in");
    expect(renderRecall("Thanks, {{answer:name}}. What next?", source({}))).toBe(
      "Thanks. What next?",
    );
    expect(renderRecall("{{answer:name}} picked this", source({}))).toBe("picked this");
  });

  it("lists several answers with commas and “and”", () => {
    const piped = pipeQuestion(q("send"), source({ area: ["baner", "wakad", "aundh"] }));
    expect(piped.buttonLabel).toBe("Send me homes in Baner, Wakad and Aundh");
    expect(renderRecall("{{answer:area}}", source({ area: ["baner", "wakad"] }))).toBe(
      "Baner and Wakad",
    );
  });

  it("keeps what's typed as plain text", () => {
    const text = renderRecall(
      "Hi {{answer:name}}",
      source({ name: "<script>x</script>" }),
    );
    expect(text).toBe("Hi <script>x</script>");
  });

  it("cuts a long value in choices and buttons, not in titles", () => {
    const long = "A".repeat(80);
    const piped = pipeQuestion(
      { ...q("send"), buttonLabel: "Go {{answer:name}}" } as QuestionV1,
      source({ name: long }),
    );
    expect(piped.buttonLabel).toBe(`Go ${"A".repeat(59)}…`);
    expect(renderRecall("Hi {{answer:name}}", source({ name: long }))).toBe(`Hi ${long}`);
  });

  it("only offers earlier questions, and flags a later one", () => {
    const offered = recallChoices(schema, "area").map((c) => c.token);
    expect(offered).toContain("{{answer:name}}");
    expect(offered).not.toContain("{{answer:send}}");
    expect(unknownRecallTokens("In {{answer:send|x}}", schema, "area")).toEqual([
      "{{answer:send|x}}",
    ]);
    expect(unknownRecallTokens(`In ${AREA}`, schema, "send")).toEqual([]);
  });
});

describe("the builder", () => {
  it("lists each pipe and sets its fallback", () => {
    const slots = pipeSlots(q("send"));
    expect(slots.map((s) => [s.where, s.name, s.fallback])).toEqual([
      ["Title", "answer:name", ""],
      ["Choice A", "answer:area", "your chosen area"],
      ["Choice B", "answer:budget", ""],
      ["“Other”", "answer:area", "the area"],
      ["“Other” box", "answer:area", ""],
      ["Button", "answer:area", ""],
    ]);
    const next = withPipeFallback(q("send"), slots[2], "your budget");
    expect(options(next)[1].label).toBe("Homes under {{answer:budget|your budget}}");
    expect(options(withPipeFallback(next, slots[2], ""))[1].label).toBe(
      "Homes under {{answer:budget}}",
    );
    expect(withFallback("{{answer:x|a}}", "b|c{d}")).toBe("{{answer:x|bcd}}");
  });

  it("warns about a pipe with no fallback and choices that may match", () => {
    expect(pipeWarnings(q("send")).map((w) => w.message)).toEqual([
      expect.stringContaining("no fallback"),
    ]);
    const twins = {
      ...q("send"),
      buttonLabel: undefined,
      settings: {
        ...q("send").settings,
        options: [
          { id: "a", label: "Homes in {{answer:area|x}}" },
          { id: "b", label: "Homes in {{answer:name|y}}" },
        ],
      },
    } as QuestionV1;
    expect(pipeWarnings(twins).map((w) => w.message)).toEqual([
      expect.stringContaining("may read the same"),
    ]);
  });
});

describe("responses", () => {
  const answers = { name: "Priya", area: ["baner"], send: ["listings", "other:A villa"] };

  it("show the label as it was shown, from the response's own version", () => {
    const shown = shownSchema(schema, { answers, hidden: {}, completedAt: null });
    const send = shown.questions.find((x) => x.id === "send")!;
    expect(formatAnswerValue(send, answers.send)).toBe("New listings in Baner; A villa");
    expect(
      labelsForResponse({ schema: raw, answers, hidden: {}, completedAt: null }),
    ).toEqual({
      area: ["Baner"],
      send: ["New listings in Baner", "A villa"],
    });
  });

  it("chart by choice id, with the label as a template", () => {
    const summary = summarizeAnswers(schema, [
      new Map(Object.entries(answers)),
      new Map(Object.entries({ area: ["wakad"], send: ["listings"] })),
    ]);
    const send = summary.find((s) => s.questionId === "send");
    expect(send).toMatchObject({
      kind: "choice",
      bars: expect.arrayContaining([
        expect.objectContaining({ label: "New listings in [Which area?]", count: 2 }),
      ]),
    });
  });
});

describe("importing from Typeform", () => {
  it("turns recall in titles and choices into pipes to earlier answers", () => {
    const { schema: imported } = buildImportedSchema(
      parseTypeform({
        title: "Homes",
        fields: [
          { ref: "area", title: "Which area?", type: "short_text" },
          {
            ref: "send",
            title: "Homes in {{field:area}}?",
            type: "multiple_choice",
            properties: {
              choices: [
                { ref: "c1", label: "New listings in {{field:area}}" },
                { ref: "c2", label: "Loans for {{field:later}}" },
              ],
            },
          },
          { ref: "later", title: "Later", type: "short_text" },
        ],
      }),
      { kind: "typeform", url: "https://form.typeform.com/to/abc123" },
    );
    const area = imported.questions.find((x) => x.label === "Which area?")!;
    const send = imported.questions.find((x) => x.type === "single_select")!;
    expect(send.label).toBe(`Homes in {{answer:${area.id}}}?`);
    expect(options(send).map((o) => o.label)).toEqual([
      `New listings in {{answer:${area.id}}}`,
      // A later question can't be piped in.
      "Loans for",
    ]);
  });
});
