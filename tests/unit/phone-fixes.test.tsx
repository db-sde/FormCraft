// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { enterKeyFor, mayAutoFocus } from "@/components/runtime/autofocus";
import { typingFields } from "@/components/runtime/form-runtime";
import { mediaWordingProblems } from "@/domains/forms/media-wording";
import { regionOfLanguage } from "@/components/runtime/lead-inputs";
import { RankingInput } from "@/components/runtime/structured-inputs";
import { DatePartInput } from "@/components/runtime/date-input";
import { analyzeLogic } from "@/domains/forms/schema/analyze";

/** Bug list group 7: forms on phones, dates, phone numbers, money. */

let coarse = false;
beforeEach(() => {
  coarse = false;
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: query.includes("coarse") ? coarse : false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const q = (type: string, settings: Record<string, unknown> = {}) =>
  ({ type, settings }) as unknown as QuestionV1;

describe("fields that focus themselves (HF-61)", () => {
  it("text fields do on a desktop", () => {
    expect(mayAutoFocus(q("short_text"))).toBe(true);
    expect(mayAutoFocus(q("email"))).toBe(true);
  });
  it("pickers and lists never do", () => {
    for (const type of ["date", "time", "datetime", "date_range", "dropdown", "booking"])
      expect(mayAutoFocus(q(type))).toBe(false);
    expect(mayAutoFocus(q("multi_select", { layout: "dropdown" }))).toBe(false);
  });
  it("nothing does on a touch screen", () => {
    coarse = true;
    expect(mayAutoFocus(q("short_text"))).toBe(false);
  });
});

describe("the keyboard's Enter key (HF-62)", () => {
  const base = { textarea: false, touch: true, lastStep: false };
  it("says Next while another field follows", () => {
    expect(enterKeyFor({ ...base, index: 0, count: 3 })).toBe("next");
  });
  it("says Done on the last of several", () => {
    expect(enterKeyFor({ ...base, index: 2, count: 3 })).toBe("done");
  });
  it("says Send for the only field of the last step", () => {
    expect(enterKeyFor({ ...base, index: 0, count: 1, lastStep: true })).toBe("send");
    expect(enterKeyFor({ ...base, index: 0, count: 1 })).toBe("next");
  });
  it("makes a new line in a long text box on a phone", () => {
    expect(enterKeyFor({ ...base, textarea: true, index: 0, count: 1 })).toBe("enter");
  });
  it("finds the question's typing fields in order, skipping ticks and hidden ones", () => {
    const box = document.createElement("div");
    box.innerHTML = `<div data-slot="question-body">
      <input id="a" /><input type="checkbox" /><input type="hidden" />
      <textarea id="b"></textarea><input id="c" disabled />
    </div><input id="outside" />`;
    expect(typingFields(box).map((f) => f.id)).toEqual(["a", "b"]);
  });
});

describe("a recording question's own words (HF-63)", () => {
  const media = (
    label: string,
    kind: "audio" | "video",
    maxSeconds: number,
    description?: string,
  ) => mediaWordingProblems({ label, description, settings: { kind, maxSeconds } });
  it("flags a length that isn't the limit", () => {
    const problems = media("Pitch your café in 30 seconds", "audio", 60);
    expect(problems[0]).toMatch(/says 30 seconds, but recordings stop at 1 minute/);
  });
  it("flags video wording on an audio question", () => {
    const problems = media(
      "Your pitch",
      "audio",
      60,
      "Record a quick audio or video pitch.",
    );
    expect(problems.some((p) => /mentions video/.test(p))).toBe(true);
  });
  it("is quiet when they agree", () => {
    expect(media("Tell us in 1 minute", "video", 60, "A short video")).toEqual([]);
  });
});

describe("ranking (HF-65)", () => {
  const ranking = {
    id: "q_rank",
    type: "ranking",
    order: 0,
    label: "Rank these",
    settings: {
      options: [
        { id: "o1", label: "Price" },
        { id: "o2", label: "Speed" },
        { id: "o3", label: "Support" },
      ],
    },
  } as unknown as Extract<QuestionV1, { type: "ranking" }>;
  it("places the last option itself", () => {
    const onChange = vi.fn();
    render(
      <RankingInput question={ranking} value={["o1"]} onChange={onChange} idPrefix="r" />,
    );
    fireEvent.click(screen.getAllByRole("button", { name: /Speed/ })[0]!);
    expect(onChange).toHaveBeenLastCalledWith(["o1", "o2", "o3"]);
  });
});

describe("dates (HF-66)", () => {
  it("phones get their own date picker, saved as an ISO date", () => {
    coarse = true;
    const onChange = vi.fn();
    const { container } = render(
      <DatePartInput label="Check-in" value="" min="2027-01-01" onChange={onChange} />,
    );
    const field = container.querySelector('input[type="date"]') as HTMLInputElement;
    expect(field).not.toBeNull();
    expect(field.min).toBe("2027-01-01");
    fireEvent.change(field, { target: { value: "2027-03-10" } });
    expect(onChange).toHaveBeenLastCalledWith("2027-03-10");
  });
  it("desktops keep typed boxes", () => {
    const { container } = render(
      <DatePartInput label="Check-in" value="" onChange={() => {}} />,
    );
    expect(container.querySelector('input[type="date"]')).toBeNull();
    expect(container.querySelectorAll("input").length).toBeGreaterThanOrEqual(3);
  });
});

describe("phone numbers (HF-68)", () => {
  it("start on the respondent's own country, not the US", () => {
    expect(regionOfLanguage("en-IN")).toBe("IN");
    expect(regionOfLanguage("de")).toBe("DE");
    expect(regionOfLanguage("not a language")).toBeUndefined();
    expect(regionOfLanguage(undefined)).toBeUndefined();
  });
});

describe("one currency per form (HF-69)", () => {
  const form = (calcCurrency: string) =>
    ({
      version: 1,
      meta: { title: "Quote" },
      questions: [
        {
          id: "q_items",
          type: "products",
          order: 0,
          label: "Pick items",
          settings: {
            currency: "INR",
            items: [{ id: "i1", label: "Cake", price: 50000 }],
          },
        },
      ],
      calculations: [
        {
          id: "c_total",
          name: "total",
          format: { kind: "currency", currency: calcCurrency, decimals: 0 },
          store: true,
        },
      ],
      logic: [],
      endings: [],
      theme: {},
    }) as unknown as FormSchemaV1;
  it("warns when money is in two currencies", () => {
    const issues = analyzeLogic(form("USD")).filter(
      (i) => i.code === "mixed_form_currency",
    );
    expect(issues).toHaveLength(1);
    expect(issues[0]!.message).toMatch(
      /total is in USD, but this form's money is in INR/,
    );
  });
  it("is quiet when they match", () => {
    expect(analyzeLogic(form("INR")).some((i) => i.code === "mixed_form_currency")).toBe(
      false,
    );
  });
});
