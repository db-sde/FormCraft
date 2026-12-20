// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  questionName,
  endingName,
  numberedQuestions,
} from "@/components/builder/logic/logic-ui";
import { recallChoices } from "@/domains/logic/recall";
import { signupHref } from "@/domains/flywheel/links";
import { FormStatusBadge } from "@/components/forms/form-status-badge";

const schema = {
  schemaVersion: 1,
  meta: { title: "Fruit" },
  theme: {},
  endings: [{ id: "end", title: "Thanks, {{answer:q_name}}", isDefault: true }],
  questions: [
    {
      id: "s1",
      type: "statement",
      order: 0,
      label: "Notice screen",
      required: false,
      settings: {},
    },
    {
      id: "q_name",
      type: "short_text",
      order: 1,
      label: "Your name?",
      required: false,
      settings: {},
    },
    {
      id: "q_fruit",
      type: "short_text",
      order: 2,
      label: "Pick fruit {{answer:q_name}}",
      required: false,
      settings: {},
    },
    {
      id: "q_more",
      type: "short_text",
      order: 3,
      label: "More?",
      required: false,
      settings: {},
    },
  ],
  logic: [],
} as unknown as FormSchemaV1;

describe("retest: builder and dashboard", () => {
  it("names pipes as the questions they recall (N-1)", () => {
    expect(questionName(schema, "q_fruit")).toBe("2 · Pick fruit [Your name?]");
    expect(endingName(schema, "end")).toBe("Thanks, [Your name?]");
    const fruit = recallChoices(schema, "q_more").find(
      (c) => c.token === "{{answer:q_fruit}}",
    );
    expect(fruit?.label).toBe("Pick fruit [Your name?]");
  });

  it("gives a statement no number (N-2)", () => {
    const statement = numberedQuestions(schema).find((e) => e.question.id === "s1");
    expect(statement?.number).toBe(0);
    expect(questionName(schema, "s1")).toBe("Notice screen");
  });

  it("says Closed, Full or Scheduled for a live form that takes no responses (N-3)", () => {
    const { rerender } = render(
      createElement(FormStatusBadge, { state: "live", closed: "closed" }),
    );
    expect(screen.getByText("Closed")).toBeTruthy();
    rerender(createElement(FormStatusBadge, { state: "live", closed: "full" }));
    expect(screen.getByText("Full")).toBeTruthy();
    rerender(createElement(FormStatusBadge, { state: "live", closed: "scheduled" }));
    expect(screen.getByText("Scheduled")).toBeTruthy();
    rerender(createElement(FormStatusBadge, { state: "live", closed: null }));
    expect(screen.getByText("Live")).toBeTruthy();
  });

  it("keeps the source and UTM tags on Start free (HF-81)", () => {
    expect(
      signupHref({
        form: "f1",
        t: "events",
        src: "badge",
        utm_source: "haikuform",
        utm_campaign: "made-with",
        other: "dropped",
      }),
    ).toBe(
      "/signup?form=f1&t=events&src=badge&utm_source=haikuform&utm_campaign=made-with",
    );
    expect(signupHref({})).toBe("/signup");
  });
});
