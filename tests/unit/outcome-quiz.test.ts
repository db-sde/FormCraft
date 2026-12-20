import { describe, expect, it } from "vitest";
import { compileFormSchema, parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1, OutcomesV1 } from "@/domains/forms/schema/v1";
import { analyzeLogic } from "@/domains/forms/schema/analyze";
import { walkForm } from "@/domains/logic/walk";
import { renderRecall, unknownRecallTokens } from "@/domains/logic/recall";
import { respondentSchema } from "@/domains/forms/respondent-schema";
import { translateSchema } from "@/domains/forms/i18n";
import {
  translationUnits,
  withDraftTranslation,
} from "@/domains/forms/translation-units";
import {
  decideOutcome,
  emptyTally,
  endingOutcome,
  highestPossible,
  keyFromLabel,
  outcomeFilterChoices,
  prunedPoints,
  rareOutcomeWarnings,
  savedOutcome,
  scoreBars,
  scoreOutcomes,
  scoringFingerprint,
  summarizeOutcomeCounts,
} from "@/domains/quiz/outcomes";
import {
  addOutcome,
  clampPoints,
  keptOutcomesExpired,
  moveOutcome,
  oneOutcomeEach,
  removeOutcome,
  setOutcomesOn,
  setPoints,
} from "@/domains/quiz/outcome-builder";
import { missingUsedOutcome } from "@/domains/quiz/outcome-results";
import { outcomeFields, outcomeOutput, outcomePayload } from "@/domains/quiz/outputs";
import { publishBlockedBy } from "@/domains/billing/schema-features";
import { PLAN_ENTITLEMENTS } from "@/domains/billing/catalog";
import { editsUnavailableReason } from "@/domains/responses/edit-settings";
import { isQuizForm } from "@/domains/quiz/timer";
import { marketingTags } from "@/domains/connectors/providers/marketing";
import { sourceOptions, resolveSource } from "@/domains/connectors/mapping";
import { mergePlain } from "@/domains/email-templates/render";
import { MERGE_TAG } from "@/domains/email-templates/schema";
import type { ResponseContext } from "@/domains/responses/context";

/**
 * Personality quizzes with outcomes (P3 spec 56): "What kind of
 * traveller are you?" — Explorer, Planner, Relaxer, Foodie.
 */
type Points = Record<string, Record<string, number>>;

function choice(id: string, order: number, points: Points, extra: object = {}) {
  return {
    id,
    type: "single_select",
    order,
    label: `Question ${id}`,
    outcomePoints: points,
    settings: {
      options: ["a", "b", "c", "d"].map((o) => ({
        id: `${id}${o}`,
        label: o.toUpperCase(),
      })),
    },
    ...extra,
  };
}

function traveller(outcomes: Partial<OutcomesV1> = {}, extraQuestions: object[] = []) {
  return parseFormSchema({
    schemaVersion: 1,
    meta: { title: "What kind of traveller are you?" },
    theme: {},
    endings: [
      { id: "end", title: "Thanks", isDefault: true },
      {
        id: "e_exp",
        title: "You're {{outcome}}",
        description: "{{outcome.description}}",
      },
      { id: "e_food", title: "You're {{outcome}}" },
      { id: "e_none", title: "Hard to say" },
    ],
    questions: [
      choice("q1", 1, {
        q1a: { exp: 3, plan: 1 },
        q1b: { relax: 3 },
        q1c: { plan: 2, food: 1 },
        q1d: { food: 3, exp: 1 },
      }),
      choice("q2", 2, {
        q2a: { exp: 2 },
        q2b: { food: 2 },
        q2c: { relax: 2 },
        q2d: { plan: 1 },
      }),
      choice("q5", 3, { q5a: { exp: 3 }, q5b: { food: 3 } }),
      ...extraQuestions,
    ],
    logic: [],
    outcomes: {
      on: true,
      tie: "deciding",
      list: [
        {
          id: "exp",
          key: "explorer",
          label: "The Explorer",
          emoji: "🧭",
          description: "You'd rather get lost than follow a plan.",
          endingId: "e_exp",
        },
        { id: "plan", key: "planner", label: "The Planner", emoji: "🗺️" },
        { id: "relax", key: "relaxer", label: "The Relaxer", emoji: "🌴" },
        {
          id: "food",
          key: "foodie",
          label: "The Foodie",
          emoji: "🍜",
          endingId: "e_food",
        },
      ],
      ...outcomes,
    },
  });
}

function walk(schema: FormSchemaV1, answers: Record<string, unknown>, seed = "seed-1") {
  return walkForm(compileFormSchema(schema), answers, { seed });
}

describe("scoring", () => {
  it("gives the outcome with the most points, and its own ending (check 1)", () => {
    const result = walk(traveller(), { q1: "q1a", q2: "q2a", q5: "q5a" });
    expect(result.outcome).toMatchObject({
      key: "explorer",
      label: "The Explorer",
      points: { explorer: 8, planner: 1, relaxer: 0, foodie: 0 },
      tie: false,
    });
    expect(result.endingId).toBe("e_exp");
  });

  it("multiplies a question's points by its weight (check 2)", () => {
    const schema = traveller();
    const heavy = {
      ...schema,
      questions: schema.questions.map((q) => (q.id === "q2" ? { ...q, weight: 2 } : q)),
    } as FormSchemaV1;
    expect(walk(schema, { q2: "q2b" }).outcome?.points.foodie).toBe(2);
    expect(walk(heavy, { q2: "q2b" }).outcome?.points.foodie).toBe(4);
  });

  it("only counts questions on the respondent's path", () => {
    const schema = traveller();
    expect(scoreOutcomes(schema, { q1: "q1a", q2: "q2b" }, ["q2"], "s")?.points).toEqual({
      explorer: 0,
      planner: 0,
      relaxer: 0,
      foodie: 2,
    });
  });

  it("adds every ticked option on a multiple-choice question; Other gives nothing", () => {
    const multi = {
      id: "m",
      type: "multi_select",
      order: 4,
      label: "Bring home",
      outcomePoints: { ma: { food: 2 }, mb: { food: 1, exp: 1 } },
      settings: {
        options: [
          { id: "ma", label: "Spices" },
          { id: "mb", label: "Maps" },
        ],
        allowOther: true,
      },
    };
    const schema = traveller({}, [multi]);
    expect(
      scoreOutcomes(schema, { m: ["ma", "mb", "Other: a rock"] }, ["m"], "s")?.points,
    ).toMatchObject({ foodie: 3, explorer: 1 });
  });

  it("breaks a tie with the deciding question, then list order (check 3)", () => {
    // q1d: food 3, exp 1 · q2a: exp 2 → explorer 3, foodie 3; q5b: food 3.
    const deciding = traveller({ decidingQuestionId: "q5" });
    const tied = { q1: "q1d", q2: "q2a" };
    expect(walk(deciding, tied).outcome).toMatchObject({ key: "explorer", tie: true });
    // The deciding question was answered but gave both the same: list order.
    const withDeciding = scoreOutcomes(
      deciding,
      { q1: "q1d", q2: "q2a", q5: "q5c" },
      ["q1", "q2", "q5"],
      "s",
    );
    expect(withDeciding).toMatchObject({ key: "explorer", how: "first" });
    // q1: food 3 exp 1; q2: exp 2; q5b: food 3 → foodie 6 vs explorer 3: no tie.
    // A real tie the deciding question settles: q1a (exp 3, plan 1),
    // q2b (food 2), q5b (food 3): explorer 3, foodie 5. Make it tie:
    const settle = traveller({ decidingQuestionId: "q2" });
    const result = scoreOutcomes(settle, { q1: "q1d", q2: "q2a" }, ["q1", "q2"], "s");
    // explorer 1+2 = 3, foodie 3: tied; q2 gave explorer 2, foodie 0.
    expect(result).toMatchObject({ key: "explorer", tie: true, how: "deciding" });
    const settleFood = traveller({ decidingQuestionId: "q1" });
    expect(
      scoreOutcomes(settleFood, { q1: "q1d", q2: "q2a" }, ["q1", "q2"], "s"),
    ).toMatchObject({ key: "foodie", how: "deciding" });
  });

  it("follows the other tie-breaks", () => {
    const tied = { q1: "q1d", q2: "q2a" };
    const visited = ["q1", "q2"];
    expect(scoreOutcomes(traveller({ tie: "first" }), tied, visited, "s")).toMatchObject({
      key: "explorer",
      how: "first",
    });
    const all = scoreOutcomes(traveller({ tie: "all" }), tied, visited, "s")!;
    expect(all).toMatchObject({ key: "explorer", how: "all", alsoIds: ["food"] });
    // Random: the same seed always gives the same outcome (check 4).
    const random = traveller({ tie: "random" });
    const picks = new Set<string | null>();
    for (let i = 0; i < 40; i += 1) {
      const a = scoreOutcomes(random, tied, visited, `resp-${i}`)!;
      const b = scoreOutcomes(random, tied, visited, `resp-${i}`)!;
      expect(a.key).toBe(b.key);
      picks.add(a.key);
    }
    expect(picks).toEqual(new Set(["explorer", "foodie"]));
  });

  it("everything ties when no answer gives points", () => {
    const result = scoreOutcomes(traveller({ tie: "first" }), {}, [], "s")!;
    expect(result).toMatchObject({ key: "explorer", tie: true });
  });

  it("opens the fallback ending under the minimum", () => {
    const schema = traveller({ minimum: { total: 5, endingId: "e_none" } });
    const low = walk(schema, { q2: "q2a" });
    expect(low.outcome).toMatchObject({ key: null, label: "No clear outcome" });
    expect(low.endingId).toBe("e_none");
    expect(walk(schema, { q1: "q1a", q2: "q2a" }).outcome?.key).toBe("explorer");
  });

  it("leaves hidden outcomes out of scoring", () => {
    const schema = traveller();
    const hidden = {
      ...schema,
      outcomes: {
        ...schema.outcomes!,
        list: schema.outcomes!.list.map((o) =>
          o.id === "exp" ? { ...o, hidden: true } : o,
        ),
      },
    };
    const result = walk(hidden, { q1: "q1a", q2: "q2a" })!.outcome!;
    expect(result.key).not.toBe("explorer");
    expect(Object.keys(result.points)).not.toContain("explorer");
  });

  it("lets an ending rule route on the outcome, before the outcome's own ending", () => {
    const schema = {
      ...traveller(),
      logic: [],
      rules: [
        {
          id: "r1",
          on: { event: "form_completed" },
          when: {
            type: "compare",
            left: { type: "outcome" },
            op: "eq",
            right: { type: "literal", value: "food" },
          },
          then: [{ type: "jump_to_ending", endingId: "end" }],
        },
      ],
    };
    const parsed = parseFormSchema(schema);
    expect(analyzeLogic(parsed).filter((i) => i.severity === "error")).toEqual([]);
    expect(walk(parsed, { q1: "q1d", q2: "q2b" }).endingId).toBe("end");
    expect(walk(parsed, { q1: "q1a" }).endingId).toBe("e_exp");
  });
});

describe("checks in the builder", () => {
  it("works out the highest totals and warns about a rare outcome", () => {
    const schema = traveller();
    expect(highestPossible(schema)).toEqual({ exp: 8, plan: 3, relax: 5, food: 8 });
    expect(rareOutcomeWarnings(schema)).toEqual([
      {
        outcomeId: "plan",
        message: "Planner can only reach 3 points. Respondents will rarely get it.",
      },
    ]);
  });

  it("finds problems before publishing", () => {
    const one = traveller({ list: [traveller().outcomes!.list[0]] });
    expect(analyzeLogic(one).map((i) => i.code)).toContain("too_few_outcomes");
    const badEnding = traveller({
      list: traveller().outcomes!.list.map((o, i) =>
        i === 0 ? { ...o, endingId: "gone" } : o,
      ),
    });
    expect(analyzeLogic(badEnding).map((i) => i.code)).toContain("missing_ending");
    const heavy = {
      ...traveller(),
      questions: traveller().questions.map((q) =>
        q.id === "q1" ? { ...q, weight: 5 } : q,
      ),
    } as FormSchemaV1;
    expect(analyzeLogic(heavy).map((i) => i.code)).toContain("outcome_weight");
    const reserved = parseFormSchema({
      ...traveller(),
      hiddenFields: [{ name: "outcome" }],
    });
    expect(analyzeLogic(reserved).map((i) => i.code)).toContain("reserved_name");
    // The outcome can only be checked when the form ends.
    const early = parseFormSchema({
      ...traveller(),
      rules: [
        {
          id: "r1",
          on: { event: "question_answered", questionId: "q1" },
          when: {
            type: "compare",
            left: { type: "outcome" },
            op: "eq",
            right: { type: "literal", value: "exp" },
          },
          then: [{ type: "jump_to_ending", endingId: "end" }],
        },
      ],
    });
    expect(analyzeLogic(early).map((i) => i.code)).toContain("outcome_too_early");
  });

  it("refuses bad keys and points", () => {
    expect(() =>
      traveller({ list: [{ id: "x", key: "Has Space", label: "X" }] }),
    ).toThrow();
    expect(() => traveller({ list: [{ id: "x", key: "none", label: "X" }] })).toThrow();
    expect(() => traveller({}, [choice("bad", 9, { bada: { exp: 11 } })])).toThrow();
    expect(() => traveller({}, [choice("bad", 9, { bada: { exp: -6 } })])).toThrow();
  });

  it("makes keys from names", () => {
    expect(keyFromLabel("The Explorer")).toBe("explorer");
    expect(keyFromLabel("Café Hopper!")).toBe("cafe_hopper");
    expect(keyFromLabel("Explorer", new Set(["explorer"]))).toBe("explorer_2");
    expect(keyFromLabel("None")).toBe("none_1");
  });

  it("drops a deleted option's points", () => {
    const q = traveller().questions[0];
    const fewer = {
      ...q,
      settings: {
        options: (q.settings as { options: { id: string }[] }).options.slice(1),
      },
    } as typeof q;
    expect(
      Object.keys(prunedPoints(fewer, new Set(["exp", "plan", "relax", "food"]))!),
    ).toEqual(["q1b", "q1c", "q1d"]);
  });

  it("notices when points change", () => {
    const schema = traveller();
    const changed = {
      ...schema,
      questions: schema.questions.map((q) =>
        q.id === "q2" ? { ...q, outcomePoints: { q2a: { exp: 3 } } } : q,
      ),
    } as FormSchemaV1;
    expect(scoringFingerprint(schema)).toBe(scoringFingerprint(traveller()));
    expect(scoringFingerprint(changed)).not.toBe(scoringFingerprint(schema));
    // Wording isn't scoring.
    const renamed = {
      ...schema,
      meta: { ...schema.meta, title: "Another title" },
    };
    expect(scoringFingerprint(renamed)).toBe(scoringFingerprint(schema));
  });
});

describe("editing", () => {
  const blank = () =>
    parseFormSchema({
      schemaVersion: 1,
      meta: { title: "Quiz" },
      theme: {},
      endings: [{ id: "end", title: "Thanks", isDefault: true }],
      questions: [
        {
          id: "q1",
          type: "yes_no",
          order: 1,
          label: "Mountains?",
          settings: {},
        },
      ],
      logic: [],
    });

  it("switches to outcomes with two, each with its own ending", () => {
    const on = setOutcomesOn(blank(), true);
    expect(on.outcomes?.on).toBe(true);
    expect(on.outcomes?.list).toHaveLength(2);
    expect(on.endings).toHaveLength(3);
    const ending = on.endings.find((e) => e.id === on.outcomes!.list[0].endingId)!;
    expect(ending.title).toBe("You're {{outcome}}");
    expect(analyzeLogic(on).filter((i) => i.severity === "error")).toEqual([]);
  });

  it("keeps the outcomes 30 days after switching back", () => {
    const on = addOutcome(setOutcomesOn(blank(), true), "The Foodie");
    const off = setOutcomesOn(on, false, new Date("2026-12-01T00:00:00Z"));
    expect(off.outcomes).toMatchObject({
      on: false,
      offSince: "2026-12-01T00:00:00.000Z",
    });
    expect(isQuizForm(off)).toBe(false);
    const back = setOutcomesOn(off, true, new Date("2026-12-20T00:00:00Z"));
    expect(back.outcomes?.list.map((o) => o.label)).toContain("The Foodie");
    expect(keptOutcomesExpired(off.outcomes!, new Date("2027-01-15T00:00:00Z"))).toBe(
      true,
    );
    const fresh = setOutcomesOn(off, true, new Date("2027-01-15T00:00:00Z"));
    expect(fresh.outcomes?.list.map((o) => o.label)).not.toContain("The Foodie");
  });

  it("HF-117: switching back removes the endings it made; switching on makes them again", () => {
    const on = setOutcomesOn(blank(), true);
    const off = setOutcomesOn(on, false, new Date("2026-12-01T00:00:00Z"));
    expect(off.endings).toHaveLength(1);
    expect(off.endings.some((e) => e.title.includes("{{outcome"))).toBe(false);
    const back = setOutcomesOn(off, true, new Date("2026-12-10T00:00:00Z"));
    expect(back.endings).toHaveLength(3);
    for (const o of back.outcomes!.list)
      expect(back.endings.some((e) => e.id === o.endingId)).toBe(true);
  });

  it("HF-117: deleting an outcome deletes its ending, or keeps it with the name written in", () => {
    const schema = setOutcomesOn(blank(), true);
    const [a] = schema.outcomes!.list;
    const gone = removeOutcome(schema, a.id, "delete");
    expect(gone.endings.some((e) => e.id === a.endingId)).toBe(false);
    const kept = removeOutcome(schema, a.id, "keep");
    const ending = kept.endings.find((e) => e.id === a.endingId)!;
    expect(ending.title).toBe(`You're ${a.label}`);
    expect(ending.title).not.toContain("{{");
  });

  it("sets points, gives each option to one outcome, reorders and removes", () => {
    const schema = setOutcomesOn(blank(), true);
    const [a, b] = schema.outcomes!.list;
    let q = schema.questions[0];
    q = setPoints(q, "yes", a.id, 12);
    expect(q.outcomePoints).toEqual({ yes: { [a.id]: 10 } });
    q = setPoints(q, "yes", a.id, 0);
    expect(q.outcomePoints).toBeUndefined();
    expect(clampPoints(-9)).toBe(-5);
    expect(oneOutcomeEach(q, schema.outcomes!).outcomePoints).toEqual({
      yes: { [a.id]: 1 },
      no: { [b.id]: 1 },
    });
    const moved = moveOutcome(schema, b.id, -1);
    expect(moved.outcomes!.list.map((o) => o.id)).toEqual([b.id, a.id]);
    const withPoints = {
      ...schema,
      questions: [oneOutcomeEach(schema.questions[0], schema.outcomes!)],
    };
    const removed = removeOutcome(withPoints, b.id);
    expect(removed.outcomes!.list).toHaveLength(1);
    expect(removed.questions[0].outcomePoints).toEqual({ yes: { [a.id]: 1 } });
  });

  it("keeps outcomes that responses have", () => {
    const schema = traveller();
    expect(missingUsedOutcome(schema, ["explorer"])).toBeNull();
    expect(missingUsedOutcome(schema, ["wanderer"])).toMatch(/Hide it instead/);
  });
});

describe("what respondents get", () => {
  it("never sends the points to the browser", () => {
    const shown = respondentSchema(traveller());
    expect(JSON.stringify(shown)).not.toContain("outcomePoints");
    expect(shown.outcomes?.list).toHaveLength(4);
  });

  it("fills in {{outcome}} recall (check 5)", () => {
    const schema = traveller();
    const result = walk(schema, { q1: "q1a", q2: "q2a" }).outcome!;
    const source = {
      schema,
      answers: {},
      variables: {},
      hidden: {},
      outcome: savedOutcome(result),
    };
    expect(renderRecall("You're {{outcome}}", source)).toBe("You're The Explorer");
    expect(renderRecall("{{outcome.description}}", source)).toBe(
      "You'd rather get lost than follow a plan.",
    );
    expect(renderRecall("{{outcome.points.explorer}} points", source)).toBe("5 points");
    expect(unknownRecallTokens("{{outcome}} {{outcome.points.foodie}}", schema)).toEqual(
      [],
    );
    expect(unknownRecallTokens("{{outcome}}", schema, "q1")).toEqual(["{{outcome}}"]);
  });

  it("draws score bars as shares of the respondent's points", () => {
    const schema = traveller();
    const bars = scoreBars(schema.outcomes!, {
      explorer: 6,
      planner: 2,
      relaxer: -1,
      foodie: 0,
    });
    expect(bars.map((b) => [b.outcome.key, b.percent])).toEqual([
      ["explorer", 75],
      ["planner", 25],
      ["relaxer", 0],
      ["foodie", 0],
    ]);
  });

  it("names every tied outcome when all are shown", () => {
    const schema = traveller({ tie: "all" });
    const result = walk(schema, { q1: "q1d", q2: "q2a" }).outcome!;
    expect(endingOutcome(schema, result)).toMatchObject({
      key: "explorer",
      alsoKeys: ["foodie"],
      tie: true,
    });
  });

  it("is translated", () => {
    let schema = traveller();
    schema = {
      ...schema,
      languages: { default: "en", others: ["fr"] },
      translations: {
        fr: withDraftTranslation(undefined, "o.exp.label", "L'Explorateur"),
      },
    } as FormSchemaV1;
    expect(translationUnits(schema).map((u) => u.key)).toEqual(
      expect.arrayContaining(["o.exp.label", "o.exp.description", "o.food.label"]),
    );
    expect(translateSchema(schema, "fr").outcomes!.list[0].label).toBe("L'Explorateur");
  });
});

describe("outputs", () => {
  const schema = traveller();
  const row = {
    outcome_key: "explorer",
    outcome_points: { explorer: 11, planner: 2, relaxer: 0, foodie: 7 },
  };

  it("gives integrations the outcome, its key and the points (checks 6, 7)", () => {
    const output = outcomeOutput(row, schema)!;
    expect(outcomeFields(output, schema)).toMatchObject({
      Outcome: "The Explorer",
      "Outcome key": "explorer",
      "Points: The Explorer": 11,
      "Points: The Foodie": 7,
    });
    expect(outcomePayload(output)).toEqual({
      key: "explorer",
      label: "The Explorer",
      points: { explorer: 11, planner: 2, relaxer: 0, foodie: 7 },
      tie: false,
    });
    expect(sourceOptions(schema).map((s) => s.label)).toEqual(
      expect.arrayContaining(["Outcome", "Outcome key", "Points: The Explorer"]),
    );
    const ctx = { schema, outcome: output } as unknown as ResponseContext;
    expect(resolveSource(ctx, "meta:outcome")).toBe("The Explorer");
    expect(resolveSource(ctx, "meta:outcome_points:foodie")).toBe(7);
  });

  it("tags email-marketing contacts with the outcome key", () => {
    const ctx = {
      schema,
      answers: {},
      path: [],
      outcome: outcomeOutput(row, schema),
    } as unknown as ResponseContext;
    expect(marketingTags(ctx, { tags: ["quiz"], tagWithOutcome: true })).toEqual([
      "quiz",
      "explorer",
    ]);
    expect(marketingTags(ctx, { tags: ["quiz"] })).toEqual(["quiz"]);
  });

  it("has merge tags for emails", () => {
    expect(
      "{{outcome}} {{outcome.points.foodie}}".match(new RegExp(MERGE_TAG.source, "g")),
    ).toHaveLength(2);
    const ctx = {
      formTitle: "Quiz",
      answers: {},
      hidden: {},
      answerLines: [],
      outcome: { label: "The Explorer", description: "Lost.", points: { foodie: 7 } },
    };
    expect(
      mergePlain("{{outcome}}: {{outcome.description}} ({{outcome.points.foodie}})", ctx),
    ).toBe("The Explorer: Lost. (7)");
  });

  it("counts outcomes for the chart and the filter", () => {
    const chart = summarizeOutcomeCounts(schema, [
      { outcome_key: "explorer", outcome_points: {} },
      { outcome_key: "explorer", outcome_points: {} },
      { outcome_key: "foodie", outcome_points: {} },
      { outcome_key: null, outcome_points: {} },
      { outcome_key: null, outcome_points: null },
    ])!;
    expect(chart.total).toBe(4);
    expect(chart.bars.slice(0, 3).map((b) => [b.label, b.count, b.percent])).toEqual([
      ["The Explorer", 2, 50],
      ["The Foodie", 1, 25],
      ["No clear outcome", 1, 25],
    ]);
    expect(outcomeFilterChoices(schema).map((c) => c.key)).toEqual([
      "explorer",
      "planner",
      "relaxer",
      "foodie",
    ]);
    expect(
      outcomeFilterChoices(traveller({ minimum: { total: 3, endingId: "e_none" } })).at(
        -1,
      ),
    ).toEqual({ key: "none", label: "No clear outcome" });
  });
});

describe("plans and edits", () => {
  it("can't be published on Free (check 10)", () => {
    expect(publishBlockedBy(traveller(), PLAN_ENTITLEMENTS.free)).toBe(
      "This form uses Outcome quizzes, which aren't included in your plan. Available on Starter and up. Remove it or upgrade to publish.",
    );
    expect(publishBlockedBy(traveller(), PLAN_ENTITLEMENTS.starter)).toBeNull();
  });

  it("turns off edit-after-submit", () => {
    expect(isQuizForm(traveller())).toBe(true);
    expect(editsUnavailableReason(traveller())).toMatch(/quiz/);
  });

  it("starts with a tally of nothing", () => {
    expect(decideOutcome(traveller().outcomes!, emptyTally(), "s")?.tie).toBe(true);
  });
});
