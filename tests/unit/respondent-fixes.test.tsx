// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { validateAnswer } from "@/domains/logic/validate-answer";
import { askedQuestion } from "@/domains/logic/pipes";
import { withoutRecall } from "@/domains/logic/recall-pattern";
import type { RecallSource } from "@/domains/logic/recall";
import { questionNumbers } from "@/domains/forms/question-numbers";
import { START_LIMITS } from "@/domains/abuse/start-limits";
import { NoticeText } from "@/components/runtime/range-consent-inputs";

/** Bug list group 6: the pure parts of the respondent form fixes. */

afterEach(cleanup);

const group = (required: boolean) =>
  ({
    id: "q_guests",
    type: "repeat_group",
    order: 0,
    label: "Anyone coming with you?",
    required,
    settings: {
      entryLabel: "Guest",
      minEntries: 1,
      maxEntries: 5,
      fields: [{ id: "f_name", type: "short_text", label: "Name", required: true }],
    },
  }) as unknown as QuestionV1;

describe("an optional repeating group (HF-54)", () => {
  it("can be left empty whatever its minimum", () => {
    expect(validateAnswer(group(false), undefined).ok).toBe(true);
    expect(validateAnswer(group(false), [{ id: "e1", values: {} }]).ok).toBe(true);
  });
  it("a required one still needs an entry", () => {
    expect(validateAnswer(group(true), [{ id: "e1", values: {} }]).ok).toBe(false);
  });
});

describe("a multi-select maximum (HF-51)", () => {
  const multi = {
    id: "q_multi",
    type: "multi_select",
    order: 0,
    label: "Which sites?",
    required: true,
    settings: {
      allowOther: false,
      maxSelections: 2,
      options: [
        { id: "a", label: "A" },
        { id: "b", label: "B" },
        { id: "c", label: "C" },
      ],
    },
  } as unknown as QuestionV1;
  it("refuses a third pick on the server", () => {
    expect(validateAnswer(multi, ["a", "b"]).ok).toBe(true);
    expect(validateAnswer(multi, ["a", "b", "c"]).ok).toBe(false);
  });
});

describe("recall in labels (HF-56)", () => {
  const name = {
    id: "q_name",
    type: "short_text",
    order: 0,
    label: "Your name?",
    settings: {},
  } as unknown as QuestionV1;
  const age = {
    id: "q_age",
    type: "number",
    order: 1,
    label: "How old are you, {{answer:q_name}}?",
    description: "Thanks, {{answer:q_name}}.",
    settings: {},
  } as unknown as QuestionV1;
  const source: RecallSource = {
    schema: { questions: [name, age] } as unknown as FormSchemaV1,
    answers: { q_name: "Asha" },
    variables: {},
    hidden: {},
  };

  it("fills the label and description the input is named with", () => {
    const asked = askedQuestion(age, source);
    expect(asked.label).toBe("How old are you, Asha?");
    expect(asked.description).toBe("Thanks, Asha.");
    expect(asked.id).toBe("q_age");
  });
  it("leaves a question without pipes as it is", () => {
    expect(askedQuestion(name, source)).toBe(name);
  });
  it("takes pipes out of the tab title, keeping fallbacks", () => {
    expect(withoutRecall("Hi {{name|there}}, welcome")).toBe("Hi there, welcome");
    expect(withoutRecall("Booking for {{answer:q_name}}!")).toBe("Booking for!");
    expect(withoutRecall("Plain title")).toBe("Plain title");
  });
});

describe("question numbers (HF-59)", () => {
  it("number only what takes an answer", () => {
    const numbers = questionNumbers([
      { id: "w", type: "welcome_screen" },
      { id: "q1", type: "short_text" },
      { id: "s", type: "statement" },
      { id: "p", type: "page_break" },
      { id: "q2", type: "email" },
    ]);
    expect([...numbers]).toEqual([
      ["q1", 1],
      ["q2", 2],
    ]);
  });
});

describe("start limits (D-15)", () => {
  it("let a group on one Wi-Fi start together", () => {
    expect(START_LIMITS.ipBurst).toBeGreaterThanOrEqual(60);
    expect(START_LIMITS.ipTenMinutes).toBeGreaterThanOrEqual(60);
    expect(START_LIMITS.visitorTenMinutes).toBeGreaterThan(10);
  });
});

describe("notice formatting (HF-58)", () => {
  it("renders a heading straight above text, a list and bold, never raw", () => {
    const { container } = render(
      <NoticeText
        text={"## Just a demo\nNothing is **sent**.\n- one\n- two\n\nLast <b>line</b>"}
      />,
    );
    expect(container.textContent).not.toContain("##");
    expect(container.textContent).not.toContain("**");
    expect(container.querySelector("p.font-semibold")?.textContent).toBe("Just a demo");
    expect(container.querySelector("strong, b")?.textContent).toBe("sent");
    expect(container.querySelectorAll("li")).toHaveLength(2);
    // HTML is text, never markup.
    expect(container.innerHTML).toContain("&lt;b&gt;line&lt;/b&gt;");
  });
});
