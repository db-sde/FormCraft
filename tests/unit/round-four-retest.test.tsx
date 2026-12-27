// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("server-only", () => ({}));

import { RecallInput, RecallTextarea } from "@/components/builder/pipe-fields";
import { SectionNavStatus, useLiveStatus } from "@/components/integrations/live-status";
import { BuilderCanvas } from "@/components/builder/builder-canvas";
import { LocalTime } from "@/components/local-time";
import { LockedAnswer } from "@/components/runtime/locked-answer";
import { EndingExtrasView } from "@/components/runtime/ending-extras";
import { CodeFallback } from "@/components/shared/code-fallback";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { skippedOnce, type TimelineEntry } from "@/domains/approvals/pages";
import { compareWithDraft, diffCounts } from "@/domains/coedit/rules";
import { createQuestion } from "@/domains/forms/builder";
import { parseFormSchema } from "@/domains/forms/schema/validate";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { RECALL_PATTERN } from "@/domains/logic/recall-pattern";
import { buildTimeline } from "@/domains/responses/timeline";
import { applyEdit, nameCodes, snapSelection } from "@/lib/named-codes";

afterEach(cleanup);

/** Round-four retest (27 Dec 2026). */

const CODE = "{{answer:q_eVtCCllMeX}}";
const recall = [
  { token: CODE, label: "Your name" },
  { token: "{{answer:q_city}}", label: "City" },
];

describe("answers by name while a text is edited (N-1)", () => {
  const read = (raw: string) => nameCodes(raw, RECALL_PATTERN, () => "Your name");
  const text = read(`Hi ${CODE}, go`);

  it("shows the name and keeps the code through an edit around it", () => {
    expect(text.shown).toBe("Hi [Your name], go");
    expect(applyEdit(text, "Hi [Your name]!, go", 15)).toEqual({
      raw: `Hi ${CODE}!, go`,
      caret: 3 + CODE.length + 1,
    });
    // "[" typed right before the name isn't taken for the name's own.
    expect(applyEdit(text, "Hi [[Your name], go", 4).raw).toBe(`Hi [${CODE}, go`);
  });

  it("takes the whole code out when part of its name is deleted", () => {
    expect(applyEdit(text, "Hi [Your name, go", 13)).toEqual({
      raw: "Hi , go",
      caret: 3,
    });
    expect(applyEdit(text, "Hi Your name], go", 3).raw).toBe("Hi , go");
    // Everything selected and typed over.
    expect(applyEdit(text, "B", 1).raw).toBe("B");
  });

  it("tells two of the same name apart", () => {
    const two = read(`{{answer:a}}{{answer:b}}`);
    expect(applyEdit(two, "[Your name]", 0).raw).toBe("{{answer:b}}");
    expect(applyEdit(two, "[Your name]", 11).raw).toBe("{{answer:a}}");
  });

  it("keeps to the length that can be saved, never half a code", () => {
    const max = text.raw.length + 1;
    expect(applyEdit(text, "Hi [Your name], goab", 20, { max }).raw).toBe(`${text.raw}a`);
    expect(
      applyEdit(text, `Hi [Your name], go${CODE}`, 18 + CODE.length, { max }).raw,
    ).toBe(text.raw);
  });

  it("puts a code back when its name comes back by undo", () => {
    const known = new Map([["[Your name]", CODE]]);
    expect(applyEdit(read("Hi , go"), "Hi [Your name], go", 14, { known }).raw).toBe(
      text.raw,
    );
    // Typed by hand, it's just words.
    expect(applyEdit(read("Hi , go"), "Hi [Your name], go", 14).raw).toBe(
      "Hi [Your name], go",
    );
  });

  it("steps over a name as one piece, both ways", () => {
    const at = (n: number) => ({ start: n, end: n });
    expect(snapSelection(text, at(4), at(3))).toEqual(at(14));
    expect(snapSelection(text, at(13), at(14))).toEqual(at(3));
    expect(snapSelection(text, { start: 0, end: 4 }, at(3))).toEqual({
      start: 0,
      end: 14,
    });
    expect(snapSelection(text, { start: 0, end: 13 }, { start: 0, end: 14 })).toEqual({
      start: 0,
      end: 3,
    });
  });

  function Box({
    first,
    long,
    saved,
    max,
  }: {
    first: string;
    long?: boolean;
    saved: (v: string) => void;
    max?: number;
  }) {
    const [value, setValue] = useState(first);
    const props = {
      "aria-label": "Button label",
      value,
      recall,
      maxLength: max,
      onValueChange: (next: string) => {
        setValue(next);
        saved(next);
      },
    };
    return long ? <RecallTextarea {...props} /> : <RecallInput {...props} />;
  }

  for (const long of [false, true]) {
    it(`never shows the code in a ${long ? "message" : "label"} box`, async () => {
      const user = userEvent.setup();
      const saved = vi.fn();
      const { container } = render(
        <Box first={`Go, ${CODE}`} long={long} saved={saved} />,
      );
      const box = screen.getByLabelText("Button label") as HTMLInputElement;
      expect(container.innerHTML).not.toContain("{{");
      await user.click(box);
      expect(box.value).toBe("Go, [Your name]");
      expect(container.querySelector("[data-named-codes]")?.textContent).toBe(
        "Go, [Your name]",
      );
      await user.type(box, "!");
      expect(saved).toHaveBeenLastCalledWith(`Go, ${CODE}!`);
      expect(box.value).toBe("Go, [Your name]!");
      await user.type(box, "{Backspace}{Backspace}");
      expect(saved).toHaveBeenLastCalledWith("Go, ");
      expect(box.value).toBe("Go, ");
      expect(box.selectionStart).toBe(4);
    });
  }

  it("“@” puts an answer in after one that's there already", async () => {
    const user = userEvent.setup();
    const saved = vi.fn();
    render(<Box first={`${CODE} from `} saved={saved} />);
    const box = screen.getByLabelText("Button label") as HTMLInputElement;
    await user.click(box);
    await user.type(box, "@ci");
    expect(screen.getByRole("option", { name: "City" })).toBeInTheDocument();
    await user.keyboard("{Enter}");
    await act(() => new Promise((done) => requestAnimationFrame(() => done(undefined))));
    expect(saved).toHaveBeenLastCalledWith(`${CODE} from {{answer:q_city}}`);
    expect(box.value).toBe("[Your name] from [City]");
    expect(box.selectionStart).toBe(box.value.length);
    await user.keyboard(".");
    expect(saved).toHaveBeenLastCalledWith(`${CODE} from {{answer:q_city}}.`);
  });

  it("deletes a name from either side as one piece", async () => {
    const user = userEvent.setup();
    const saved = vi.fn();
    render(<Box first={`Go, ${CODE}!`} saved={saved} />);
    const box = screen.getByLabelText("Button label") as HTMLInputElement;
    await user.click(box);
    box.setSelectionRange(4, 4);
    await user.keyboard("{Delete}");
    expect(saved).toHaveBeenLastCalledWith("Go, !");
    expect(saved).toHaveBeenCalledTimes(1);
    expect(box.value).toBe("Go, !");
  });

  it("copies the code, so it can be pasted into another text", () => {
    render(<Box first={`Go, ${CODE}`} saved={vi.fn()} />);
    const box = screen.getByLabelText("Button label") as HTMLInputElement;
    box.focus();
    box.setSelectionRange(0, box.value.length);
    const setData = vi.fn();
    fireEvent.copy(box, { clipboardData: { setData } });
    expect(setData).toHaveBeenCalledWith("text/plain", `Go, ${CODE}`);
  });

  it("leaves a text without codes to the browser", async () => {
    const user = userEvent.setup();
    const saved = vi.fn();
    render(<Box first="Start" saved={saved} max={6} />);
    const box = screen.getByLabelText("Button label") as HTMLInputElement;
    expect(box.maxLength).toBe(6);
    await user.type(box, "ed");
    expect(saved).toHaveBeenLastCalledWith("Starte");
  });

  it("sets what shows when the answer is blank by its name", async () => {
    const user = userEvent.setup();
    const onFallback = vi.fn();
    render(
      <CodeFallback name="Your name" fallback="" max={60} onFallback={onFallback} />,
    );
    await user.click(screen.getByRole("button", { name: /Your name/ }));
    await user.type(screen.getByLabelText("If there's no answer, show"), 'th"ere');
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(onFallback).toHaveBeenCalledWith("there");
  });
});

describe("a skipped approval step", () => {
  const skippedAt = (step: number, round = 1): TimelineEntry => ({
    at: "2026-12-27T10:00:00Z",
    step,
    round,
    text: "Skipped: its condition wasn't met",
    stepSkipped: true,
  });
  const steps = [
    { position: 1, name: "Manager" },
    { position: 2, name: "Finance" },
    { position: 3, name: "Director" },
  ];

  it("is listed once: in the history once it's reached, by name", () => {
    const { history, skippedSteps } = skippedOnce(
      [skippedAt(2)],
      steps,
      new Set([2, 3]),
      1,
    );
    expect(history.map((h) => h.text)).toEqual([
      "Finance · Skipped: its condition wasn't met",
    ]);
    expect(skippedSteps).toEqual(["Director"]);
  });

  it("is still to come in a new round", () => {
    expect(skippedOnce([skippedAt(2, 1)], steps, new Set([2]), 2).skippedSteps).toEqual([
      "Finance",
    ]);
  });

  it("reads as skipped, not waiting, on the response's timeline", () => {
    const at = (n: number) => `2026-12-27T10:0${n}:00Z`;
    const entries = buildTimeline({
      response: {
        startedAt: at(0),
        lastActiveAt: at(1),
        completedAt: at(1),
        status: "completed",
      },
      deliveries: [],
      sheets: [],
      events: [],
      approvals: [
        { at: at(2), step: 1, text: "Asked for changes by Neha" },
        { at: at(3), step: 1, text: "Updated after the comment" },
        { at: at(4), step: 2, text: "Skipped: its condition wasn't met" },
        { at: at(5), step: 3, text: "Asked for changes by Kabir" },
      ],
    } as unknown as Parameters<typeof buildTimeline>[0]);
    const outcomes = entries
      .filter((e) => e.title.startsWith("Approval:"))
      .map((e) => e.outcome);
    // Only the last still waits for something.
    expect(outcomes).toEqual(["ok", "ok", "skipped", "pending"]);
  });
});

describe("version history", () => {
  it("finds no change right after a question is added and published", () => {
    const draft = {
      schemaVersion: 1,
      meta: { title: "Fruit" },
      theme: {},
      endings: [{ id: "end", title: "Thanks", isDefault: true }],
      questions: [{ ...createQuestion("single_select", 0), label: "Pick fruit" }],
      logic: [],
    } as unknown as FormSchemaV1;
    const published = parseFormSchema(draft);
    expect(diffCounts(compareWithDraft(published, draft))).toEqual({
      added: 0,
      changed: 0,
      removed: 0,
    });
    const renamed = {
      ...draft,
      questions: [{ ...draft.questions[0], label: "Pick a fruit" }],
    } as FormSchemaV1;
    expect(diffCounts(compareWithDraft(published, renamed)).changed).toBe(1);
  });
});

describe("the ending's signing box", () => {
  const box = (signingAlone?: boolean) =>
    render(
      <EndingExtrasView
        extras={{ signing: "https://x.test/s/a?from=ending", signingAlone }}
        schema={{ questions: [] } as unknown as FormSchemaV1}
        answers={{}}
      />,
    ).container.textContent;

  it("speaks of others only when others sign", () => {
    expect(box(true)).not.toContain("others");
    cleanup();
    expect(box()).toContain("The others sign after you");
  });
});

describe("the integrations menu", () => {
  const off = { text: null, tone: "off", active: false } as const;
  const on = { text: "On", tone: "ok", active: true } as const;
  let save: ReturnType<typeof useLiveStatus>;
  function Panel() {
    const show = useLiveStatus("approvals");
    return <button onClick={() => (save = show)}>panel</button>;
  }
  const menu = (server: typeof off | typeof on, panel = true) => (
    <>
      <SectionNavStatus section="approvals" part="text" server={server} current />
      <SectionNavStatus section="sheets" part="text" server={off} current={false} />
      {panel && <Panel />}
    </>
  );

  it("says a section is on or off as soon as it's saved (R4-2)", () => {
    const { rerender } = render(menu(off));
    fireEvent.click(screen.getByText("panel"));
    expect(screen.queryByText("On")).toBeNull();
    act(() => save(true));
    // Its own entry only.
    expect(screen.getAllByText("On")).toHaveLength(1);
    act(() => save(false));
    expect(screen.queryByText("On")).toBeNull();
    // Turned off while the server's older answer still says on.
    rerender(menu(on));
    expect(screen.queryByText("On")).toBeNull();
    // Another section opened: the server's own word again.
    rerender(menu(on, false));
    expect(screen.getByText("On")).toBeInTheDocument();
  });

  it("uses the server's words once it agrees a section is on", () => {
    const { rerender } = render(menu(off));
    fireEvent.click(screen.getByText("panel"));
    act(() => save(true));
    rerender(
      <>
        <SectionNavStatus
          section="approvals"
          part="text"
          server={{ text: "Failing", tone: "err", active: true }}
          current
        />
        <Panel />
      </>,
    );
    expect(screen.getByText("Failing")).toBeInTheDocument();
  });
});

describe("tick boxes and radio buttons", () => {
  it("hide the unnamed control that comes with each", () => {
    // Radix measures the control; jsdom has no ResizeObserver.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    const { container } = render(
      <form>
        <Checkbox aria-label="Agree" />
        <RadioGroup>
          <RadioGroupItem value="a" aria-label="A" />
        </RadioGroup>
      </form>,
    );
    const extras = container.querySelectorAll("input[tabindex='-1']");
    expect(extras).toHaveLength(2);
    for (const extra of extras)
      expect(extra.previousElementSibling?.className).toContain(
        `[&+input[type=${extra.getAttribute("type")}][tabindex='-1']]:invisible`,
      );
  });
});

describe("titles on the canvas (N-1)", () => {
  function Canvas({ start, names = recall }: { start: string; names?: typeof recall }) {
    const [question, setQuestion] = useState({
      ...createQuestion("statement", 1),
      label: start,
    });
    return (
      <>
        <BuilderCanvas
          theme={theme}
          item={{ kind: "question", question, number: 2, total: 2, isLast: true }}
          onChangeQuestion={(next) => setQuestion(next as typeof question)}
          onChangeEnding={() => undefined}
          recall={names}
        />
        <output>{question.label}</output>
      </>
    );
  }
  const theme = parseFormSchema({
    schemaVersion: 1,
    meta: { title: "T" },
    theme: {
      primaryColor: "#17181C",
      backgroundColor: "#FFFFFF",
      fontFamily: "inter",
      buttonStyle: "rounded",
    },
    questions: [createQuestion("short_text", 0)],
    endings: [{ id: "end", title: "Thanks", isDefault: true }],
    logic: [],
    variables: [],
    hiddenFields: [],
  }).theme;

  it("show a picked answer by name while they're typed in, and save its code", async () => {
    vi.stubGlobal("CSS", { supports: () => true });
    const user = userEvent.setup();
    render(<Canvas start="" />);
    const title = screen.getByLabelText("Question text");
    await user.click(title);
    await user.type(title, "Go on @you{Enter}");
    expect(title).toHaveFocus();
    expect(title).toHaveValue("Go on [Your name]");
    expect(document.querySelector("output")).toHaveTextContent(`Go on ${CODE}`);
    // One Backspace takes the whole name out.
    await new Promise((r) => requestAnimationFrame(r));
    await user.keyboard("{Backspace}");
    expect(title).toHaveValue("Go on ");
  });

  it("read an answer without a list of names as before", () => {
    vi.stubGlobal("CSS", { supports: () => true });
    render(<Canvas start={`Hi ${CODE}`} names={[]} />);
    expect(screen.getByLabelText("Question text")).toHaveValue("Hi [an answer]");
  });
});

describe("one clock in one browser (HF-38)", () => {
  const consent = {
    ...createQuestion("consent", 0),
    id: "q_consent",
  };
  const at = "2026-12-27T16:14:00Z";
  const answer = { acknowledged: true, version: "ab12", acceptedAt: at };

  // A browser whose language and date settings disagree, as Chrome on a
  // Mac can: British English pages, American dates.
  function browser(dates: string, language: string) {
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(
      function (this: Intl.DateTimeFormat) {
        return { ...original.call(this), locale: dates };
      },
    );
    vi.spyOn(navigator, "language", "get").mockReturnValue(language);
  }
  const original = Intl.DateTimeFormat.prototype.resolvedOptions;
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ["en-US", "en-GB", /, \d{1,2}:\d{2} PM$/],
    ["en-GB", "en-US", /, \d{2}:\d{2}$/],
  ])("the consent step and the Responses page agree (%s)", (dates, language, shape) => {
    browser(dates, language);
    const { container } = render(
      <>
        <LocalTime iso={at} />
        <LockedAnswer question={consent} value={answer} />
      </>,
    );
    const shown = container.querySelector("time")!.textContent!;
    expect(shown).toMatch(shape);
    expect(container.querySelector("[data-locked-answer]")).toHaveTextContent(shown);
  });
});
