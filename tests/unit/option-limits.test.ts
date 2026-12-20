import { describe, expect, it } from "vitest";
import {
  activeLimits,
  closedByLimits,
  everyOptionFull,
  filledMessage,
  limitRows,
  optionState,
  placesFrom,
  placesWanted,
} from "@/domains/forms/option-limits";
import { OptionLimitsV1, type QuestionV1 } from "@/domains/forms/schema/v1";

// Limits per option (P2 spec 12): the rules the form, builder and server share.

function choice(
  id: string,
  limits: Partial<OptionLimitsV1> | undefined,
  extra: Record<string, unknown> = {},
  type: "single_select" | "multi_select" | "dropdown" = "single_select",
): QuestionV1 {
  return {
    id,
    type,
    label: `Question ${id}`,
    required: false,
    settings: {
      options: [
        { id: "opt_a", label: "Morning" },
        { id: "opt_b", label: "Evening" },
      ],
      ...(limits ? { limits: { enabled: true, max: {}, ...limits } } : {}),
      ...extra,
    },
  } as unknown as QuestionV1;
}

const number = {
  id: "q_people",
  type: "number",
  label: "How many?",
} as unknown as QuestionV1;

describe("activeLimits", () => {
  it("is on only when enabled and set for one of the question's own options", () => {
    expect(activeLimits(choice("q1", undefined))).toBeNull();
    expect(activeLimits(choice("q1", { enabled: false, max: { opt_a: 5 } }))).toBeNull();
    expect(activeLimits(choice("q1", { max: { gone: 5 } }))).toBeNull();
    expect(activeLimits(choice("q1", { max: { opt_a: 5 } }))).not.toBeNull();
    expect(activeLimits(number)).toBeNull();
  });

  it("takes 0 to 1,000,000 (0 closes an option, retest HF-89)", () => {
    expect(OptionLimitsV1.safeParse({ enabled: true, max: { opt_a: 0 } }).success).toBe(
      true,
    );
    expect(OptionLimitsV1.safeParse({ enabled: true, max: { opt_a: -1 } }).success).toBe(
      false,
    );
    expect(
      OptionLimitsV1.safeParse({ enabled: true, max: { opt_a: 1_000_001 } }).success,
    ).toBe(false);
    expect(OptionLimitsV1.safeParse({ enabled: true, max: { opt_a: 20 } }).success).toBe(
      true,
    );
  });
});

describe("limitRows", () => {
  it("lists each limited option with its question's count source, skipping deleted options", () => {
    const schema = {
      questions: [
        number,
        choice("q1", { max: { opt_a: 20, gone: 3 }, countFrom: "q_people" }),
        choice("q2", undefined),
      ],
    };
    expect(limitRows(schema)).toEqual([
      { q: "q1", o: "opt_a", max: 20, count_from: "q_people" },
    ]);
  });
});

describe("placesFrom", () => {
  const limits = { enabled: true, max: {}, countFrom: "q_people" } as OptionLimitsV1;
  it("uses the number answer, and 1 when it's skipped or not a positive number", () => {
    expect(placesFrom(limits, { q_people: 3 })).toBe(3);
    expect(placesFrom(limits, { q_people: "4" })).toBe(4);
    expect(placesFrom(limits, { q_people: 2.7 })).toBe(2);
    expect(placesFrom(limits, {})).toBe(1);
    expect(placesFrom(limits, { q_people: 0 })).toBe(1);
    expect(placesFrom(limits, { q_people: -2 })).toBe(1);
    expect(placesFrom({ ...limits, countFrom: undefined }, { q_people: 3 })).toBe(1);
  });
});

describe("placesWanted", () => {
  it("asks for each limited option picked on a reached question, in a fixed order", () => {
    const schema = {
      questions: [
        number,
        choice(
          "q2",
          { max: { opt_a: 5, opt_b: 5 }, countFrom: "q_people" },
          {},
          "multi_select",
        ),
        choice("q1", { max: { opt_b: 5 } }),
        choice("q3", { max: { opt_a: 5 } }),
      ],
    };
    const answers = {
      q_people: 2,
      q1: "opt_b",
      q2: ["opt_b", "opt_a", "opt_b", "other:x"],
      q3: "opt_a",
    };
    expect(placesWanted(schema, answers, new Set(["q1", "q2"]))).toEqual([
      { q: "q1", o: "opt_b", n: 1 },
      { q: "q2", o: "opt_a", n: 2 },
      { q: "q2", o: "opt_b", n: 2 },
    ]);
  });

  it("asks nothing for an unlimited option", () => {
    const schema = { questions: [choice("q1", { max: { opt_a: 5 } })] };
    expect(placesWanted(schema, { q1: "opt_b" }, new Set(["q1"]))).toEqual([]);
  });
});

describe("optionState", () => {
  const q = choice("q1", { max: { opt_a: 20, opt_b: 20 } });

  it("shows what's left at 10 or fewer by default", () => {
    expect(optionState(q, "opt_a", { q1: { opt_a: 11 } })).toEqual({
      full: false,
      hidden: false,
      leftLabel: null,
    });
    expect(optionState(q, "opt_a", { q1: { opt_a: 3 } }).leftLabel).toBe("3 left");
  });

  it("follows Always and Never", () => {
    const always = choice("q1", { max: { opt_a: 20 }, showLeft: "always" });
    const never = choice("q1", { max: { opt_a: 20 }, showLeft: "never" });
    expect(optionState(always, "opt_a", { q1: { opt_a: 17 } }).leftLabel).toBe("17 left");
    expect(optionState(never, "opt_a", { q1: { opt_a: 2 } }).leftLabel).toBeNull();
  });

  it("is full with nothing left, or fewer than this response needs", () => {
    expect(optionState(q, "opt_a", { q1: { opt_a: 0 } }).full).toBe(true);
    expect(optionState(q, "opt_a", { q1: { opt_a: 2 } }, 3).full).toBe(true);
    expect(optionState(q, "opt_a", { q1: { opt_a: 3 } }, 3).full).toBe(false);
  });

  it("hides full options only when set to", () => {
    const hide = choice("q1", { max: { opt_a: 20 }, whenFull: "hide" });
    expect(optionState(hide, "opt_a", { q1: { opt_a: 0 } }).hidden).toBe(true);
    expect(optionState(q, "opt_a", { q1: { opt_a: 0 } }).hidden).toBe(false);
  });

  it("is free without counts or a limit", () => {
    expect(optionState(q, "opt_a", null).full).toBe(false);
    const partly = choice("q1", { max: { opt_a: 20 } });
    expect(optionState(partly, "opt_b", { q1: { opt_a: 0, opt_b: 0 } }).full).toBe(false);
  });
});

describe("everyOptionFull and closedByLimits", () => {
  const counts = { q1: { opt_a: 0, opt_b: 0 } };

  it("closes the form when every option of a closing question is full", () => {
    const q = choice("q1", { max: { opt_a: 5, opt_b: 5 } });
    expect(everyOptionFull(q, counts)).toBe(true);
    expect(closedByLimits({ questions: [q] }, counts)).toBe(true);
    expect(closedByLimits({ questions: [q] }, { q1: { opt_a: 0, opt_b: 1 } })).toBe(
      false,
    );
  });

  it("stays open when set to, or when something can still be picked", () => {
    const open = choice("q1", { max: { opt_a: 5, opt_b: 5 }, allFull: "open" });
    expect(closedByLimits({ questions: [open] }, counts)).toBe(false);
    const unlimited = choice("q1", { max: { opt_a: 5 } });
    expect(everyOptionFull(unlimited, { q1: { opt_a: 0 } })).toBe(false);
    const other = choice("q1", { max: { opt_a: 5, opt_b: 5 } }, { allowOther: true });
    expect(everyOptionFull(other, counts)).toBe(false);
  });
});

describe("filledMessage", () => {
  it("says which option filled, or how few places are left", () => {
    expect(filledMessage("Morning", 0, 1)).toBe(
      "Morning just filled up. Please pick another. Your other answers are kept.",
    );
    expect(filledMessage("Morning", 2, 3)).toBe(
      "Only 2 places left for Morning. Please pick another, or fewer places.",
    );
    expect(filledMessage("Morning", 1, 3)).toContain("Only 1 place left");
  });
});
