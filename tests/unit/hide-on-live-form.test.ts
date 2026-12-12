import { describe, expect, it } from "vitest";
import { parseFormSchema } from "@/domains/forms/schema";
import { compileFormSchema } from "@/domains/forms/schema/compile";
import { validateForPublish } from "@/domains/forms/schema/validate";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  hiddenChanges,
  hiddenQuestionIds,
  hiddenQuestionUses,
  hiddenSince,
  hidingLeavesNothing,
  storableAnswers,
} from "@/domains/forms/hidden";
import { draftChangeCount } from "@/domains/forms/changes";
import { firstQuestionId, walkForm } from "@/domains/logic/engine";
import { renderRecall } from "@/domains/logic/recall";

/** Hiding a question or page on the live form (P1 spec 10). */

const raw = {
  schemaVersion: 1,
  meta: { title: "Property enquiry" },
  theme: {},
  endings: [
    { id: "end", title: "Thanks!", isDefault: true },
    { id: "visit", title: "See you at the site" },
  ],
  logic: [],
  questions: [
    { id: "name", type: "short_text", order: 0, label: "Your name", settings: {} },
    {
      id: "area",
      type: "single_select",
      order: 1,
      label: "Which area?",
      required: true,
      prefillKey: "area",
      hiddenFromRespondents: true,
      settings: {
        options: [
          { id: "baner", label: "Baner", value: 5 },
          { id: "wakad", label: "Wakad", value: 3 },
        ],
        optionValues: true,
      },
    },
    {
      id: "note",
      type: "short_text",
      order: 2,
      label: "Anything about {{answer:area|your chosen area}}?",
      settings: {},
    },
    { id: "brk", type: "page_break", order: 3, label: "Visit", settings: {} },
    { id: "day", type: "date", order: 4, label: "Best day", settings: {} },
    { id: "last", type: "short_text", order: 5, label: "Last", settings: {} },
  ],
  rules: [
    {
      id: "r_baner",
      on: { event: "question_answered", questionId: "name" },
      when: {
        type: "compare",
        left: { type: "answer", questionId: "area" },
        op: "eq",
        right: { type: "literal", value: "baner" },
      },
      then: [{ type: "jump_to_ending", endingId: "visit" }],
    },
    {
      id: "r_jump",
      on: { event: "question_answered", questionId: "name" },
      then: [{ type: "jump_to_question", questionId: "area" }],
    },
  ],
  calculations: [
    {
      id: "c_pts",
      name: "points",
      expr: { type: "answer", questionId: "area" },
      format: { kind: "number", decimals: 0 },
      store: true,
    },
  ],
};
const schema = parseFormSchema(raw) as FormSchemaV1;
const compiled = compileFormSchema(schema);

describe("the respondent's path", () => {
  it("never shows a hidden question, nor reads its answer", () => {
    // Even with a link value for it, "Baner" can't send anyone to the
    // site-visit ending: rule 1 reads a hidden question, so it's skipped.
    const walk = walkForm(compiled, { name: "Priya", area: "baner" }, {});
    expect(walk.visitedQuestionIds).toEqual(["name", "note", "day", "last"]);
    expect(walk.endingId).toBe("end");
    // The jump to the hidden question lands on the next one shown.
    expect(walk.trace).toContainEqual({
      kind: "question_skipped",
      questionId: "area",
      reason: "hidden",
    });
    // A calculation counts it as unanswered.
    expect(walk.calculations.c_pts ?? 0).toBe(0);
  });

  it("skips a hidden first question and a whole hidden page", () => {
    const first = parseFormSchema({
      ...raw,
      questions: raw.questions.map((q) =>
        q.id === "name" || q.id === "brk" ? { ...q, hiddenFromRespondents: true } : q,
      ),
    }) as FormSchemaV1;
    const c = compileFormSchema(first);
    expect(firstQuestionId(c)).toBe("note");
    expect([...hiddenQuestionIds(first)].sort()).toEqual(
      ["area", "brk", "day", "last", "name"].sort(),
    );
    expect(walkForm(c, {}, {}).visitedQuestionIds).toEqual(["note"]);
  });

  it("shows the pipe's fallback, even when a link value was saved", () => {
    const text = schema.questions.find((q) => q.id === "note")!.label;
    expect(
      renderRecall(text, {
        schema,
        answers: { area: "baner" },
        variables: {},
        hidden: {},
      }),
    ).toBe("Anything about your chosen area?");
  });
});

describe("the server", () => {
  it("keeps a link value for a hidden question, and nothing else sent for it", () => {
    expect(storableAnswers(schema, { name: "Priya", area: "wakad" })).toEqual({
      name: "Priya",
      area: "wakad",
    });
    // Not one of its options: dropped.
    expect(storableAnswers(schema, { name: "Priya", area: "pune" })).toEqual({
      name: "Priya",
    });
    // No link key: a value for it can't have come from a link.
    const noKey = parseFormSchema({
      ...raw,
      questions: raw.questions.map((q) =>
        q.id === "area" ? { ...q, prefillKey: undefined } : q,
      ),
    }) as FormSchemaV1;
    expect(storableAnswers(noKey, { area: "wakad" })).toEqual({});
  });

  it("keeps at least one question shown", () => {
    const all = parseFormSchema({
      ...raw,
      questions: raw.questions.map((q) => ({ ...q, hiddenFromRespondents: true })),
    }) as FormSchemaV1;
    expect(() => validateForPublish(all)).toThrow(
      expect.objectContaining({ code: "all_hidden" }),
    );
    expect(hidingLeavesNothing(schema, ["name", "note", "brk"])).toBe(true);
    expect(hidingLeavesNothing(schema, ["name"])).toBe(false);
  });
});

describe("the builder", () => {
  it("lists what a hidden question affects", () => {
    expect(hiddenQuestionUses(schema, "area", (id) => id).map((u) => u.kind)).toEqual([
      "rule",
      "rule",
      "calculation",
      "pipe",
      "prefill",
      "required",
    ]);
    expect(hiddenQuestionUses(schema, "area")[1]).toMatchObject({
      name: "Rule 2",
      jumps: true,
    });
    expect(hiddenQuestionUses(schema, "area")[3]).toMatchObject({
      kind: "pipe",
      fallback: "your chosen area",
    });
  });

  it("counts the changes to publish", () => {
    const shown = parseFormSchema({
      ...raw,
      questions: raw.questions.map((q) =>
        q.id === "area" ? { ...q, hiddenFromRespondents: undefined } : q,
      ),
    }) as FormSchemaV1;
    expect(draftChangeCount(shown, schema)).toBe(1);
    expect(draftChangeCount(schema, schema)).toBe(0);
    expect(hiddenChanges(shown, schema)).toEqual([
      { questionId: "area", label: "Which area?", hidden: true },
    ]);
    expect(hiddenChanges(schema, shown)).toEqual([
      { questionId: "area", label: "Which area?", hidden: false },
    ]);
  });

  it("dates hiding from the first version of the run that hides it", () => {
    const shown = {
      ...schema,
      questions: schema.questions.map((q) => ({
        ...q,
        hiddenFromRespondents: undefined,
      })),
    };
    expect(
      hiddenSince([
        { publishedAt: "2026-12-12T10:00:00Z", questions: schema.questions },
        { publishedAt: "2026-12-10T10:00:00Z", questions: schema.questions },
        { publishedAt: "2026-12-01T10:00:00Z", questions: shown.questions },
      ]),
    ).toEqual(new Map([["area", "2026-12-10T10:00:00Z"]]));
  });
});
