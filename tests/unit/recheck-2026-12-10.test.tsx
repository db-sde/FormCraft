import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render, renderHook } from "@testing-library/react";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { SummaryCard } from "@/components/runtime/summary-card";
import { rangeForSpan } from "@/components/builder/formula-input";
import {
  pendingFormCount,
  usePendingFormDeletes,
} from "@/components/dashboard/pending-form-count";

/** The 10 Dec 2026 design and tech rechecks. */

afterEach(cleanup);

describe("the summary screen (QA NF26-18)", () => {
  const calc = (id: string, name: string, kind: "number" | "currency") => ({
    id,
    name,
    expr: { type: "literal", value: 0 },
    store: false,
    format:
      kind === "currency"
        ? { kind, currency: "INR", decimals: 0 }
        : { kind, decimals: 0 },
  });
  const schema = {
    calculations: [
      calc("c_fee", "fee", "number"),
      calc("c_gst", "gst", "number"),
      calc("c_total", "total", "currency"),
    ],
  } as unknown as FormSchemaV1;
  const summary = {
    lines: [
      { id: "l1", label: "Workshop fee", calcId: "c_fee" },
      { id: "l2", label: "GST", calcId: "c_gst" },
    ],
    total: { id: "l3", label: "Total", calcId: "c_total" },
  };

  it("shows plain-number lines in the total's currency", () => {
    const { container } = render(
      <SummaryCard
        summary={summary}
        schema={schema}
        values={{ c_fee: 21000, c_gst: 3780, c_total: 24780 }}
        recall={(t) => t}
      />,
    );
    const amounts = [...container.querySelectorAll("dd")].map((d) => d.textContent);
    expect(amounts).toEqual(["₹21,000", "₹3,780", "₹24,780"]);
  });

  it("leaves them as numbers when the total isn't money", () => {
    const plain = {
      calculations: schema.calculations!.map((c) => ({
        ...c,
        format: { kind: "number", decimals: 0 },
      })),
    } as unknown as FormSchemaV1;
    const { container } = render(
      <SummaryCard
        summary={summary}
        schema={plain}
        values={{ c_fee: 21000, c_gst: 3780, c_total: 24780 }}
        recall={(t) => t}
      />,
    );
    expect(container.querySelector("dd")?.textContent).toBe("21,000");
  });
});

describe("a formula's problem, underlined (QA NF26-19)", () => {
  it("finds the characters the parser counted, through chips", () => {
    const root = document.createElement("div");
    const chip = document.createElement("span");
    chip.dataset.token = "q1";
    chip.textContent = "1 · Seats";
    root.append(
      document.createTextNode("  price  + "),
      chip,
      document.createTextNode(" * q9"),
    );
    // The parser reads "price + q1 * q9".
    expect(rangeForSpan(root, 0, 5)?.toString()).toBe("price");
    expect(rangeForSpan(root, 13, 15)?.toString()).toBe("q9");
    // The chip is marked whole.
    expect(rangeForSpan(root, 8, 10)?.toString()).toBe("1 · Seats");
    expect(rangeForSpan(root, 40, 42)).toBeNull();
  });
});

describe("the sidebar's form count after a delete (QA NF26-28)", () => {
  it("drops while the Undo runs, and stays down until the server's count does", () => {
    const { result, rerender } = renderHook(({ count }) => usePendingFormDeletes(count), {
      initialProps: { count: 5 },
    });
    expect(result.current).toBe(0);
    act(() => pendingFormCount.hide("f1"));
    expect(result.current).toBe(1);
    act(() => pendingFormCount.show("f1"));
    expect(result.current).toBe(0);

    act(() => pendingFormCount.hide("f2"));
    act(() => pendingFormCount.sending("f2"));
    expect(result.current).toBe(1);
    // The refreshed page brings the server's new count.
    rerender({ count: 4 });
    expect(result.current).toBe(0);
  });
});
