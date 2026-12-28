// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Inbox } from "lucide-react";

vi.mock("server-only", () => ({}));

import { BuilderCanvas, type CanvasItem } from "@/components/builder/builder-canvas";
import { PipeField } from "@/components/builder/pipe-fields";
import { EmptyState } from "@/components/shared/empty-state";
import { createQuestion } from "@/domains/forms/builder";
import type { EndingV1, QuestionV1, ThemeV1 } from "@/domains/forms/schema/v1";
import { pipeQuestion } from "@/domains/logic/pipes";

/** Round-five retest (28 Dec 2026). */

beforeEach(() => vi.stubGlobal("CSS", { supports: () => true }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CODE = "{{answer:q_name}}";
const recall = [
  { token: CODE, label: "Your name" },
  { token: "{{calc:total}}", label: "total (calculation)" },
];
const theme = {
  primaryColor: "#17181C",
  backgroundColor: "#FFFFFF",
  fontFamily: "inter",
  buttonStyle: "rounded",
} as ThemeV1;

function question(type: Parameters<typeof createQuestion>[0], settings = {}, rest = {}) {
  const made = createQuestion(type, 1);
  return {
    ...made,
    label: "Title",
    ...rest,
    settings: { ...made.settings, ...settings },
  } as QuestionV1;
}

const canvas = (item: CanvasItem, names = recall) => (
  <BuilderCanvas
    theme={theme}
    item={item}
    onChangeQuestion={() => undefined}
    onChangeEnding={() => undefined}
    recall={names}
  />
);
const step = (q: QuestionV1, isLast = false): CanvasItem => ({
  kind: "question",
  question: q,
  number: 2,
  total: 3,
  isLast,
});

/** Everything the preview shows, its boxes' hints included. */
function shown(container: HTMLElement) {
  const hints = [...container.querySelectorAll("[placeholder]")].map((e) =>
    e.getAttribute("placeholder"),
  );
  return [container.textContent, ...hints].join(" | ");
}

describe("the builder's preview never shows a code (N-1)", () => {
  it.each(["statement", "welcome_screen"] as const)("on a %s's button", (type) => {
    const q = (buttonLabel: string) => step(question(type, { buttonLabel }));
    const { container, rerender } = render(canvas(q(`Go on ${CODE}`)));
    expect(screen.getByText("Go on [Your name]")).toBeInTheDocument();
    // With a fallback, and as it's typed on.
    rerender(canvas(q("Go on {{answer:q_name|friend}}, now")));
    expect(screen.getByText("Go on [Your name], now")).toBeInTheDocument();
    expect(shown(container)).not.toContain("{{");
    // Without an answer in it, as before.
    rerender(canvas(q("Go on")));
    expect(screen.getByText("Go on")).toBeInTheDocument();
    rerender(canvas(q("")));
    expect(
      screen.getByText(type === "statement" ? "Continue" : "Start"),
    ).toBeInTheDocument();
  });

  it("on any other question's button, box and choices", () => {
    const { container, rerender } = render(
      canvas(
        step(
          question(
            "short_text",
            { placeholder: `Hi ${CODE}` },
            { buttonLabel: `Next ${CODE} {{calc:total}}` },
          ),
        ),
      ),
    );
    expect(shown(container)).toContain("Next [Your name] [total]");
    expect(shown(container)).toContain("Hi [Your name]");
    rerender(
      canvas(
        step(
          question("single_select", {
            options: [{ id: "a", label: `For ${CODE}` }],
            allowOther: true,
            otherLabel: `Not ${CODE}`,
          }),
        ),
      ),
    );
    expect(shown(container)).toContain("For [Your name]");
    expect(shown(container)).toContain("Not [Your name]");
    expect(shown(container)).not.toContain("{{");
    rerender(canvas(step(question("short_text"), true)));
    expect(screen.getByText("Submit")).toBeInTheDocument();
  });

  it("on an ending's button", () => {
    const ending = (buttonLabel?: string): CanvasItem => ({
      kind: "ending",
      ending: {
        id: "end",
        title: "Thanks",
        isDefault: true,
        redirectUrl: "https://example.com",
        buttonLabel,
      } as EndingV1,
    });
    const { rerender } = render(canvas(ending(`See ${CODE}`)));
    expect(screen.getByText("See [Your name]")).toBeInTheDocument();
    rerender(canvas(ending()));
    expect(screen.getByText("Continue")).toBeInTheDocument();
  });

  it("reads an answer as “an answer” where there are no names", () => {
    render(canvas(step(question("statement", { buttonLabel: `Go on ${CODE}` })), []));
    expect(screen.getByText("Go on [an answer]")).toBeInTheDocument();
  });

  it("leaves the respondent's form as it was: the answer, or the fallback", () => {
    const q = question(
      "short_text",
      { placeholder: "Hi {{answer:q_name|there}}" },
      { buttonLabel: "Next {{answer:q_name|friend}}" },
    );
    const name = { ...question("short_text"), id: "q_name", label: "Your name" };
    const fill = (answers: Record<string, string>) => {
      const piped = pipeQuestion(q, {
        schema: { questions: [name, q] },
        answers,
      } as never);
      return [
        piped.buttonLabel,
        (piped.settings as { placeholder?: string }).placeholder,
      ];
    };
    expect(fill({ q_name: "Asha" })).toEqual(["Next Asha", "Hi Asha"]);
    expect(fill({})).toEqual(["Next friend", "Hi there"]);
  });
});

describe("the list of answers under a box (R5-1)", () => {
  const long = "Which of our city offices would you like to visit for your first";
  const choices = [
    { token: "{{answer:q_a}}", label: `${long} appointment?` },
    { token: "{{answer:q_b}}", label: `${long} interview?` },
  ];
  function Panel() {
    const [value, setValue] = useState<string | undefined>("");
    return (
      <>
        <PipeField
          label="Button label"
          value={value}
          recall={choices}
          onChange={setValue}
        />
        <output>{value}</output>
      </>
    );
  }

  it("is no wider than the box, with long names told apart", async () => {
    render(<Panel />);
    await userEvent.type(screen.getByLabelText("Button label"), "@");
    const list = screen.getByRole("listbox");
    expect(list).toHaveClass("max-w-full");
    const options = within(list).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(choices.map((c) => c.label));
    for (const [i, option] of options.entries()) {
      expect(option).toHaveAttribute("title", choices[i].label);
      expect(option).not.toHaveClass("truncate");
    }
  });

  it("still picks with the mouse and with the keys", async () => {
    const user = userEvent.setup();
    render(<Panel />);
    const box = screen.getByLabelText("Button label");
    await user.type(box, "@");
    await user.click(screen.getAllByRole("option")[1]);
    expect(document.querySelector("output")).toHaveTextContent("{{answer:q_b}}");
    await user.clear(box);
    await user.type(box, "@{ArrowDown}{ArrowUp}{Enter}");
    expect(document.querySelector("output")).toHaveTextContent("{{answer:q_a}}");
  });
});

describe("the icon on an empty page (R5-2)", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  /** A colour in light and in dark mode, as globals.css sets it. */
  const both = (name: string) =>
    [...css.matchAll(new RegExp(`^  --${name}: (#[0-9a-f]{6});`, "gm"))].map((m) => m[1]);
  function light(hex: string) {
    const [r, g, b] = [1, 3, 5].map((at) => {
      const c = parseInt(hex.slice(at, at + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const contrast = (a: string, b: string) => {
    const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
  };

  it("takes the page's own text colour", () => {
    const { container } = render(<EmptyState icon={Inbox} title="No lists yet" />);
    expect(container.querySelector("svg")!.parentElement).toHaveClass("text-foreground");
  });

  it.each(["accent", "chip-draft-bg", "chip-failed-bg", "chip-live-bg"])(
    "is easy to see on a tile of %s, in both modes",
    (tile) => {
      const ink = both("foreground");
      const under = both(tile);
      expect(ink).toHaveLength(2);
      expect(under).toHaveLength(2);
      // Light mode's icon as it was.
      expect(ink[0]).toBe("#17181c");
      expect(contrast(ink[0], under[0])).toBeGreaterThan(3);
      expect(contrast(ink[1], under[1])).toBeGreaterThan(3);
    },
  );
});
