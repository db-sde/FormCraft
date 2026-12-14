import { describe, expect, it } from "vitest";
import { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { respondentSchema } from "@/domains/forms/respondent-schema";
import {
  START_ID,
  answersWithoutRule,
  buildFlowGraph,
  isForward,
  nowhereId,
  shortCondition,
  type MapEdge,
} from "@/components/builder/flow/graph";
import {
  addJump,
  withPositions,
  withoutPositions,
} from "@/components/builder/flow/edits";
import { layoutGraph } from "@/components/builder/flow/layout";
import { describeRule } from "@/components/builder/logic/logic-ui";
import { COURSE_ENQUIRY } from "../fixtures/course-enquiry";

/** Formflow features, stage 4: the visual flow map. */

const full = () => FormSchemaV1.parse(structuredClone(COURSE_ENQUIRY));

/** The pack's example as drawn in flow-01: no question 7. */
function example() {
  const s = full();
  return {
    ...s,
    questions: s.questions.filter((q) => q.id !== "q_budget"),
    rules: s.rules!.filter((r) => r.id !== "r_gt5"),
  };
}

const lines = (edges: MapEdge[]) =>
  edges.map((e) =>
    e.kind === "next"
      ? `${e.from} -> ${e.to}`
      : `${e.from} ~${e.label}${e.always ? " (always)" : ""}${e.broken ? " (broken)" : ""}~> ${e.to}`,
  );

describe("the graph", () => {
  it("draws the Course enquiry example as in flow-01", () => {
    const graph = buildFlowGraph(example());
    const questions = graph.nodes.filter((n) => n.kind === "question");
    const endings = graph.nodes.filter((n) => n.kind === "ending");
    expect(questions.map((n) => n.kind === "question" && n.number)).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
    expect(endings).toHaveLength(4);
    const rules = Object.fromEntries(
      questions.map((n) => [n.id, n.kind === "question" ? n.ruleCount : 0]),
    );
    expect(rules.q_goal).toBe(3);
    expect(rules.q_exp).toBe(1);
    expect(lines(graph.edges)).toEqual([
      `${START_ID} -> q_name`,
      "q_name -> q_email",
      "q_email -> q_goal",
      // Every answer of 3 has a rule, so it has no next line.
      "q_goal ~Online MBA~> q_exp",
      "q_goal ~Certificate~> q_topic",
      "q_goal ~Just browsing~> e_thanks",
      "q_exp -> q_start",
      "q_exp ~Less than 2~> e_not",
      "q_start ~Any answer (always)~> e_call",
      "q_topic ~Any answer (always)~> e_list",
    ]);
    expect(graph.issues).toEqual([]);
  });

  it("keeps the next line when an optional question can be skipped", () => {
    const s = example();
    const optional = {
      ...s,
      questions: s.questions.map((q) =>
        q.id === "q_goal" ? { ...q, required: false } : q,
      ),
    };
    expect(lines(buildFlowGraph(optional).edges)).toContain("q_goal -> q_exp");
  });

  it("marks questions with a show condition", () => {
    const s = example();
    const graph = buildFlowGraph({
      ...s,
      questions: s.questions.map((q) =>
        q.id === "q_start"
          ? {
              ...q,
              visibleIf: {
                type: "compare",
                left: { type: "answer", questionId: "q_exp" },
                op: "eq",
                right: { type: "literal", value: "gt5" },
              },
            }
          : q,
      ),
    });
    const node = graph.nodes.find((n) => n.id === "q_start");
    expect(node).toMatchObject({ shownSometimes: true });
  });

  it("changes shape only when a line or node does, not on text edits", () => {
    const s = example();
    const before = buildFlowGraph(s).shapeKey;
    const renamed = {
      ...s,
      questions: s.questions.map((q) =>
        q.id === "q_goal" ? { ...q, label: "What brings you here?" } : q,
      ),
    };
    expect(buildFlowGraph(renamed).shapeKey).toBe(before);
    const retargeted = {
      ...s,
      rules: s.rules!.map((r) =>
        r.id === "r_cert"
          ? { ...r, then: [{ type: "jump_to_question" as const, questionId: "q_start" }] }
          : r,
      ),
    };
    expect(buildFlowGraph(retargeted).shapeKey).not.toBe(before);
  });
});

describe("issues", () => {
  it("none when every path works", () => {
    expect(buildFlowGraph(full()).issues).toEqual([]);
  });

  it("can't be reached: 7 loses its only way in", () => {
    const s = full();
    const graph = buildFlowGraph({
      ...s,
      rules: s.rules!.filter((r) => r.id !== "r_gt5"),
    });
    expect(graph.issues).toEqual([
      {
        kind: "unreachable",
        questionId: "q_budget",
        number: 7,
        title: "Monthly budget?",
        // 5 and 6 always end the form; 4 still has a next line.
        moveAfter: { questionId: "q_exp", number: 4 },
      },
    ]);
    expect(graph.nodes.find((n) => n.id === "q_budget")).toMatchObject({
      unreachable: true,
    });
  });

  it("a jump to a deleted question goes nowhere, and people carry on", () => {
    const s = full();
    const graph = buildFlowGraph({
      ...s,
      rules: s.rules!.map((r) =>
        r.id === "r_lt2"
          ? { ...r, then: [{ type: "jump_unset" as const, was: "Notice period" }] }
          : r,
      ),
    });
    expect(graph.issues).toEqual([
      {
        kind: "broken",
        ruleId: "r_lt2",
        questionId: "q_exp",
        number: 4,
        label: "Less than 2",
        was: "Notice period",
        fallsTo: "5",
      },
      // Nothing ends with "Not eligible yet" any more.
      { kind: "unused_ending", endingId: "e_not", title: "Not eligible yet" },
    ]);
    expect(graph.nodes.find((n) => n.id === nowhereId("r_lt2"))).toBeTruthy();
    expect(lines(graph.edges)).toContain(
      `q_exp ~Less than 2 (broken)~> ${nowhereId("r_lt2")}`,
    );
    expect(graph.nodes.find((n) => n.id === "q_exp")).toMatchObject({ broken: 1 });
  });

  it("an ending no rule uses", () => {
    const s = full();
    const graph = buildFlowGraph({
      ...s,
      endings: [...s.endings, { id: "e_spare", title: "Spare", isDefault: false }],
    });
    expect(graph.issues).toEqual([
      { kind: "unused_ending", endingId: "e_spare", title: "Spare" },
    ]);
  });

  it("disabled rules don't count as paths", () => {
    const s = full();
    const graph = buildFlowGraph({
      ...s,
      rules: s.rules!.map((r) => (r.id === "r_gt5" ? { ...r, disabled: true } : r)),
    });
    expect(graph.issues.map((i) => i.kind)).toEqual(["unreachable"]);
  });

  it("end-of-form rules pick the ending after the last question", () => {
    const s = example();
    const graph = buildFlowGraph({
      ...s,
      rules: [
        ...s.rules!.filter((r) => r.id !== "r_list"),
        {
          id: "r_end",
          on: { event: "form_completed" },
          when: {
            type: "compare",
            left: { type: "answer", questionId: "q_topic" },
            op: "eq",
            right: { type: "literal", value: "data" },
          },
          then: [{ type: "jump_to_ending", endingId: "e_call" }],
        },
      ],
    });
    expect(lines(graph.edges)).toEqual(
      expect.arrayContaining(["q_topic -> e_list", "q_topic ~6: Data~> e_call"]),
    );
  });
});

describe("labels", () => {
  const s = full();
  const cond = (questionId: string, op: string, value?: unknown) =>
    ({
      type: "compare",
      left: { type: "answer", questionId },
      op,
      ...(value === undefined ? {} : { right: { type: "literal", value } }),
    }) as Parameters<typeof shortCondition>[0];

  it("are the answer, or a short comparison", () => {
    expect(shortCondition(cond("q_goal", "eq", "mba"), s, "q_goal")).toBe("Online MBA");
    expect(shortCondition(cond("q_goal", "any_of", ["mba", "cert"]), s, "q_goal")).toBe(
      "Online MBA or Certificate",
    );
    expect(shortCondition(cond("q_goal", "neq", "mba"), s, "q_goal")).toBe(
      "Not Online MBA",
    );
    expect(shortCondition(cond("q_budget", "lt", 2), s, "q_budget")).toBe("Less than 2");
    expect(shortCondition(cond("q_budget", "gte", 500), s, "q_budget")).toBe(
      "500 or more",
    );
    expect(shortCondition(cond("q_name", "is_empty"), s, "q_name")).toBe("No answer");
    expect(shortCondition(undefined, s, "q_name")).toBe("Any answer");
  });

  it("look through the rule panel's group of one (QA NF26-13)", () => {
    const group = (type: "all" | "any", ...conditions: unknown[]) =>
      ({ type, conditions }) as Parameters<typeof shortCondition>[0];
    expect(shortCondition(group("all", cond("q_goal", "eq", "cert")), s, "q_goal")).toBe(
      "Certificate",
    );
    expect(
      shortCondition(
        group("all", cond("q_goal", "any_of", ["mba", "cert"])),
        s,
        "q_goal",
      ),
    ).toBe("Online MBA or Certificate");
    expect(shortCondition(group("any", cond("q_exp", "eq", "lt2")), s, "q_exp")).toBe(
      shortCondition(cond("q_exp", "eq", "lt2"), s, "q_exp"),
    );
    expect(shortCondition(group("all", cond("q_budget", "lt", 2)), s, "q_budget")).toBe(
      "Less than 2",
    );
    expect(
      shortCondition(
        group("any", cond("q_goal", "eq", "mba"), cond("q_goal", "eq", "cert")),
        s,
        "q_goal",
      ),
    ).toBe("Online MBA or Certificate");
    expect(shortCondition(group("all"), s, "q_goal")).toBe("Any answer");
    expect(shortCondition(cond("q_goal", "eq", "other:"), s, "q_goal")).toBe("Other");
  });

  it("say a rule with no condition is for any answer (QA NF26-21)", () => {
    const rule = full().rules!.find((r) => r.id === "r_call")!;
    expect(describeRule({ ...rule, when: undefined }, full())).toMatch(
      /: if any answer, end with “We'll call you”/,
    );
  });

  it("name another question's number", () => {
    expect(shortCondition(cond("q_goal", "eq", "cert"), s, "q_exp")).toBe(
      "3: Certificate",
    );
  });

  it("are clipped", () => {
    const long = shortCondition(
      cond("q_name", "starts_with", "x".repeat(60)),
      s,
      "q_name",
    );
    expect(long.length).toBeLessThanOrEqual(28);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("drag to connect", () => {
  it("adds a jump for one answer, or for any answer", () => {
    const s = full();
    const one = addJump(
      s,
      "q_topic",
      { kind: "ending", id: "e_thanks" },
      { value: "data" },
    );
    const rule = one.schema.rules!.find((r) => r.id === one.ruleId)!;
    expect(rule).toMatchObject({
      on: { event: "question_answered", questionId: "q_topic" },
      when: {
        type: "compare",
        left: { type: "answer", questionId: "q_topic" },
        op: "eq",
        right: { type: "literal", value: "data" },
      },
      then: [{ type: "jump_to_ending", endingId: "e_thanks" }],
    });
    // It goes last, after the rules already there.
    expect(one.schema.rules!.at(-1)!.id).toBe(one.ruleId);
    expect(FormSchemaV1.safeParse(one.schema).success).toBe(true);

    const any = addJump(s, "q_name", { kind: "question", id: "q_start" }, null);
    const anyRule = any.schema.rules!.find((r) => r.id === any.ruleId)!;
    expect(anyRule.when).toBeUndefined();
    expect(anyRule.then).toEqual([{ type: "jump_to_question", questionId: "q_start" }]);
  });

  it("jumps only go forward", () => {
    const s = full();
    expect(isForward(s, "q_topic", "q_budget")).toBe(true);
    expect(isForward(s, "q_topic", "q_goal")).toBe(false);
    expect(isForward(s, "q_topic", "q_topic")).toBe(false);
  });

  it("asks only about answers without a rule", () => {
    const s = full();
    expect(answersWithoutRule(s, "q_goal")).toEqual([]);
    expect(answersWithoutRule(s, "q_exp").map((a) => a.label)).toEqual(["2 to 5"]);
    expect(answersWithoutRule(s, "q_topic").map((a) => a.label)).toEqual([
      "Data",
      "Design",
      "Marketing",
    ]);
  });
});

describe("saved positions", () => {
  it("are kept for nodes the form still has, and Tidy up clears them", () => {
    const s = full();
    const moved = withPositions(
      { ...s, mapLayout: { positions: { gone: { x: 1, y: 1 } }, updatedAt: "x" } },
      { q_goal: { x: 120.4, y: -33.6 }, nope: { x: 0, y: 0 } },
    );
    expect(moved.mapLayout!.positions).toEqual({ q_goal: { x: 120, y: -34 } });
    expect(FormSchemaV1.safeParse(moved).success).toBe(true);
    expect(withoutPositions(moved).mapLayout).toBeUndefined();
  });

  it("stay in the builder, never reach respondents", () => {
    const s = withPositions(full(), { q_goal: { x: 1, y: 2 } });
    expect("mapLayout" in respondentSchema(s)).toBe(false);
  });

  it("are refused when they aren't numbers", () => {
    const bad = {
      ...full(),
      mapLayout: { positions: { q_goal: { x: "1", y: 2 } }, updatedAt: "x" },
    };
    expect(FormSchemaV1.safeParse(bad).success).toBe(false);
  });
});

describe("auto layout", () => {
  it("runs left to right on a computer and top down on a phone", async () => {
    const graph = buildFlowGraph(full());
    const right = await layoutGraph(graph, "RIGHT");
    for (const n of graph.nodes) expect(right[n.id]).toBeDefined();
    // Start first, and each question after the one before it.
    expect(right[START_ID].x).toBeLessThan(right.q_name.x);
    expect(right.q_name.x).toBeLessThan(right.q_email.x);
    expect(right.q_goal.x).toBeLessThan(right.q_exp.x);
    // An ending sits after its source.
    expect(right.e_thanks.x).toBeGreaterThan(right.q_goal.x);

    const down = await layoutGraph(graph, "DOWN");
    expect(down[START_ID].y).toBeLessThan(down.q_name.y);
    expect(down.q_goal.y).toBeLessThan(down.q_exp.y);
  });

  it("keeps an unused ending with the others, and an unreachable question in order (QA NF26-20)", async () => {
    const s = example();
    const withUnused = {
      ...s,
      endings: [
        ...s.endings,
        { id: "e_unused", title: "Unused ending", isDefault: false },
      ],
    };
    // 1 always goes to 3, so 2 can't be reached.
    const skipping = addJump(
      withUnused,
      "q_name",
      { kind: "question", id: "q_goal" },
      null,
    );
    const graph = buildFlowGraph(FormSchemaV1.parse(skipping.schema));
    const at = await layoutGraph(graph, "RIGHT");
    const questions = graph.nodes.filter((n) => n.kind === "question");
    const furthestQuestion = Math.max(...questions.map((n) => at[n.id].x));
    expect(at.e_unused.x).toBeGreaterThan(furthestQuestion);
    expect(at.q_email.x).toBeGreaterThan(at.q_name.x);
  });
});
