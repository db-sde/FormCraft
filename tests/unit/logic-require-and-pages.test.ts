import { describe, expect, it } from "vitest";
import { parseFormSchema } from "@/domains/forms/schema";
import { compileFormSchema } from "@/domains/forms/schema/compile";
import { analyzeLogic } from "@/domains/forms/schema/analyze";
import { questionReferences } from "@/domains/forms/references";
import type { Condition, RuleV1 } from "@/domains/forms/schema/logic-model";
import {
  firstQuestionId,
  nextStepFor,
  ruleStatesAt,
  walkForm,
  withRuleRequired,
  withoutHiddenPageAnswers,
} from "@/domains/logic/engine";
import { validateAnswer } from "@/domains/logic/validate-answer";

/** Logic that requires, makes optional, shows and hides pages (P1 spec 9). */

const budgetOver = (amount: number): Condition => ({
  type: "compare",
  left: { type: "answer", questionId: "budget" },
  op: "gt",
  right: { type: "literal", value: amount },
});
const typeIs = (option: string): Condition => ({
  type: "compare",
  left: { type: "answer", questionId: "kind" },
  op: "eq",
  right: { type: "literal", value: option },
});

function form(rules: RuleV1[]) {
  return compileFormSchema(
    parseFormSchema({
      schemaVersion: 1,
      meta: { title: "Property enquiry" },
      theme: {},
      endings: [{ id: "end", title: "Thanks!", isDefault: true }],
      logic: [],
      questions: [
        {
          id: "kind",
          type: "single_select",
          order: 0,
          label: "Property type",
          required: true,
          settings: {
            options: [
              { id: "home", label: "Home" },
              { id: "commercial", label: "Commercial" },
            ],
          },
        },
        {
          id: "budget",
          type: "slider",
          order: 1,
          label: "Your budget",
          settings: { min: 0, max: 50_000_000, step: 100_000 },
        },
        {
          id: "phone",
          type: "phone",
          order: 2,
          label: "Phone",
          settings: { defaultCountry: "IN" },
        },
        { id: "p3", type: "page_break", order: 3, label: "Site visit", settings: {} },
        { id: "visit", type: "short_text", order: 4, label: "Visit day", settings: {} },
        { id: "p4", type: "page_break", order: 5, label: "Office details", settings: {} },
        {
          id: "office",
          type: "short_text",
          order: 6,
          label: "Office size",
          required: true,
          settings: {},
        },
        { id: "p5", type: "page_break", order: 7, label: "Last", settings: {} },
        {
          id: "last",
          type: "short_text",
          order: 8,
          label: "Anything else?",
          settings: {},
        },
      ],
      rules,
    }),
  );
}

const requirePhone: RuleV1 = {
  id: "r_phone",
  on: { event: "question_answered", questionId: "budget" },
  when: budgetOver(2_000_000),
  then: [{ type: "require_question", questionId: "phone" }],
};
const showOffice: RuleV1 = {
  id: "r_office",
  on: { event: "question_answered", questionId: "kind" },
  when: typeIs("commercial"),
  then: [{ type: "show_page", pageId: "p4" }],
};

describe("Require and Make optional", () => {
  it("requires the phone while the budget is over 20 lakh, and not below", () => {
    const compiled = form([requirePhone]);
    const path = ["kind", "budget", "phone"];
    const over = ruleStatesAt(compiled, { kind: "home", budget: 2_500_000 }, path);
    expect(over.required.get("phone")).toBe(true);
    const under = ruleStatesAt(compiled, { kind: "home", budget: 1_500_000 }, path);
    expect(under.required.get("phone")).toBeUndefined();

    const phone = compiled.schema.questions.find((q) => q.id === "phone")!;
    expect(validateAnswer(withRuleRequired(phone, over.required), undefined).ok).toBe(
      false,
    );
    expect(validateAnswer(withRuleRequired(phone, under.required), undefined).ok).toBe(
      true,
    );
  });

  it("works it out again from the answers: lowering the budget drops it", () => {
    const compiled = form([requirePhone]);
    expect(walkForm(compiled, { kind: "home", budget: 3_000_000 }).required).toEqual({
      phone: true,
    });
    expect(walkForm(compiled, { kind: "home", budget: 100_000 }).required).toEqual({});
  });

  it("lets the later rule win when two disagree", () => {
    const optional: RuleV1 = {
      id: "r_optional",
      on: { event: "question_answered", questionId: "kind" },
      when: typeIs("home"),
      then: [{ type: "optional_question", questionId: "phone" }],
    };
    const answers = { kind: "home", budget: 3_000_000 };
    expect(walkForm(form([requirePhone, optional]), answers).required.phone).toBe(false);
    expect(walkForm(form([optional, requirePhone]), answers).required.phone).toBe(true);
  });

  it("makes a required question optional", () => {
    const compiled = form([
      showOffice,
      {
        id: "r_soft",
        on: { event: "form_started" },
        when: budgetOver(10_000_000),
        then: [{ type: "optional_question", questionId: "office" }],
      },
    ]);
    const walk = walkForm(compiled, { kind: "commercial", budget: 20_000_000 });
    expect(walk.required.office).toBe(false);
  });
});

describe("Show page and Hide page", () => {
  it("starts a shown-by-rule page hidden and shows it only for Commercial", () => {
    const compiled = form([showOffice]);
    const home = walkForm(compiled, { kind: "home", budget: 0 });
    expect(home.visitedQuestionIds).not.toContain("office");
    expect(home.hiddenPages).toEqual(["p4"]);
    expect(home.trace).toContainEqual({
      kind: "question_skipped",
      questionId: "office",
      reason: "page",
    });
    const commercial = walkForm(compiled, { kind: "commercial", budget: 0 });
    expect(commercial.visitedQuestionIds).toContain("office");
    expect(commercial.hiddenPages).toEqual([]);
  });

  it("keeps a page shown when a rule can also hide it", () => {
    const hideVisit: RuleV1 = {
      id: "r_hide",
      on: { event: "form_started" },
      when: typeIs("home"),
      then: [{ type: "hide_page", pageId: "p3" }],
    };
    const showVisit: RuleV1 = {
      id: "r_show",
      on: { event: "form_started" },
      when: typeIs("commercial"),
      then: [{ type: "show_page", pageId: "p3" }],
    };
    const compiled = form([showVisit, hideVisit]);
    // Neither matches: shown, as a hide rule targets it.
    expect(walkForm(compiled, {}).visitedQuestionIds).toContain("visit");
    expect(walkForm(compiled, { kind: "home" }).visitedQuestionIds).not.toContain(
      "visit",
    );
  });

  it("skips the hidden page's required questions", () => {
    const compiled = form([showOffice]);
    const walk = walkForm(compiled, { kind: "home", budget: 0 });
    // "office" is required, but its page is hidden, so it isn't on the path.
    expect(walk.visitedQuestionIds).not.toContain("office");
  });

  it("doesn't send answers on a page that's hidden at submit", () => {
    const compiled = form([showOffice]);
    const answers = { kind: "home", budget: 0, office: "40 seats", last: "No" };
    expect(withoutHiddenPageAnswers(compiled, answers)).toEqual({
      kind: "home",
      budget: 0,
      last: "No",
    });
    // Back to Commercial: the kept answer goes again.
    expect(
      withoutHiddenPageAnswers(compiled, { ...answers, kind: "commercial" }).office,
    ).toBe("40 seats");
  });

  it("sends a jump into a hidden page on to the next shown page", () => {
    const jump: RuleV1 = {
      id: "r_jump",
      on: { event: "question_answered", questionId: "phone" },
      then: [{ type: "jump_to_question", questionId: "office" }],
    };
    const compiled = form([showOffice, jump]);
    const { next } = nextStepFor(compiled, { kind: "home" }, ["kind", "budget", "phone"]);
    expect(next).toEqual({ type: "question", questionId: "last" });
    const shown = nextStepFor(compiled, { kind: "commercial" }, [
      "kind",
      "budget",
      "phone",
    ]);
    expect(shown.next).toEqual({ type: "question", questionId: "office" });
  });

  it("changes nothing for a form without these rules", () => {
    const compiled = form([]);
    expect(ruleStatesAt(compiled, {}, []).hiddenPages.size).toBe(0);
    expect(firstQuestionId(compiled)).toBe("kind");
    const answers = { kind: "home", office: "x" };
    expect(withoutHiddenPageAnswers(compiled, answers)).toBe(answers);
  });
});

describe("Saving", () => {
  const many = (n: number): RuleV1[] =>
    Array.from({ length: n }, (_, i) => ({
      id: `r_${i}`,
      on: { event: "form_started" as const },
      when: budgetOver(i),
      then: [{ type: "require_question" as const, questionId: "phone" }],
    }));

  it("allows 100 rules and refuses the 101st", () => {
    const codes = (n: number) => analyzeLogic(form(many(n)).schema).map((i) => i.code);
    expect(codes(100)).not.toContain("too_many_rules");
    expect(codes(101)).toContain("too_many_rules");
  });

  it("refuses a rule with 21 conditions", () => {
    const rule = (n: number): RuleV1 => ({
      id: "r_big",
      on: { event: "form_started" },
      when: {
        type: "all",
        conditions: Array.from({ length: n }, (_, i) => budgetOver(i)),
      },
      then: [{ type: "require_question", questionId: "phone" }],
    });
    const codes = (n: number) => analyzeLogic(form([rule(n)]).schema).map((i) => i.code);
    expect(codes(20)).not.toContain("too_many_conditions");
    expect(codes(21)).toContain("too_many_conditions");
  });

  it("refuses a missing page or a question nobody answers", () => {
    const issues = analyzeLogic(
      form([
        {
          id: "r_bad",
          on: { event: "form_started" },
          then: [
            { type: "show_page", pageId: "visit" },
            { type: "require_question", questionId: "p3" },
          ],
        },
      ]).schema,
    );
    expect(issues.filter((i) => i.severity === "error").map((i) => i.code)).toEqual([
      "missing_target",
      "not_answerable",
    ]);
  });

  it("warns about a jump into a page a rule can hide", () => {
    const issues = analyzeLogic(
      form([
        showOffice,
        {
          id: "r_jump",
          on: { event: "question_answered", questionId: "phone" },
          then: [{ type: "jump_to_question", questionId: "office" }],
        },
      ]).schema,
    );
    expect(issues.map((i) => i.code)).toContain("jump_to_hidable_page");
  });

  it("counts a rule that shows a page as using that page break", () => {
    const schema = form([showOffice]).schema;
    expect(questionReferences(schema, "p4").ruleIds).toEqual(["r_office"]);
  });
});
