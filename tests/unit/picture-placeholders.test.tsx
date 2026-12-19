// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { RuntimeQuestionInput } from "@/components/runtime/runtime-question-input";

/** V-2: no empty picture boxes when a question has no pictures set. */

afterEach(cleanup);

const choice = (withImage: boolean) =>
  ({
    id: "q_pic",
    type: "single_select",
    order: 0,
    label: "Pick a colour",
    required: false,
    settings: {
      layout: "pictures",
      allowOther: false,
      options: [
        { id: "o_red", label: "Red", ...(withImage ? { imageUrl: "/red.png" } : {}) },
        { id: "o_blue", label: "Blue" },
      ],
    },
  }) as unknown as QuestionV1;

const menu = (withImage: boolean) =>
  ({
    id: "q_menu",
    type: "products",
    order: 0,
    label: "Order",
    required: false,
    settings: {
      currency: "USD",
      items: [
        {
          id: "i_tea",
          label: "Tea",
          price: 3,
          ...(withImage ? { imageUrl: "/tea.png" } : {}),
        },
        { id: "i_cake", label: "Cake", price: 4 },
      ],
    },
  }) as unknown as QuestionV1;

const draw = (question: QuestionV1, preview = false) =>
  render(
    <RuntimeQuestionInput
      question={question}
      value={undefined}
      onChange={() => {}}
      preview={preview}
      autoFocus={false}
    />,
  ).container;

describe("picture choice and menus without pictures (V-2)", () => {
  it("a picture choice with no pictures set shows plain options", () => {
    expect(draw(choice(false)).querySelectorAll(".fc-picture")).toHaveLength(0);
  });
  it("one picture set keeps every card the same shape", () => {
    expect(draw(choice(true)).querySelectorAll(".fc-picture")).toHaveLength(2);
  });
  it("the builder still shows where the pictures go", () => {
    expect(draw(choice(false), true).querySelectorAll(".fc-picture")).toHaveLength(2);
  });
  it("a menu with no pictures has no empty boxes", () => {
    expect(draw(menu(false)).querySelectorAll("li .lucide-image-off")).toHaveLength(0);
    expect(draw(menu(true)).querySelectorAll("li .lucide-image-off")).toHaveLength(1);
  });
});
