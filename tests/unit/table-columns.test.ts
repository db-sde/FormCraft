import { describe, expect, it } from "vitest";
import { resolveColumns, type TableColumn } from "@/components/responses/table-columns";

const cols = (keys: string[], hidden: string[] = []): TableColumn[] =>
  keys.map((key) => ({
    key,
    label: key,
    width: 100,
    hiddenByDefault: hidden.includes(key),
  }));

describe("responses table columns (other screens §1)", () => {
  it("starts from the form's order, with long and late columns hidden", () => {
    const { order, hidden } = resolveColumns(cols(["q1", "q2", "time"], ["time"]), null);
    expect(order).toEqual(["q1", "q2", "time"]);
    expect([...hidden]).toEqual(["time"]);
  });

  it("keeps a saved order and choice, with the first column pinned", () => {
    const saved = JSON.stringify({
      order: ["submitted", "q1", "q2"],
      hidden: ["q1", "q2"],
    });
    const { order, hidden } = resolveColumns(cols(["q1", "q2", "submitted"]), saved);
    expect(order).toEqual(["q1", "submitted", "q2"]);
    // The pinned column can't be hidden.
    expect([...hidden]).toEqual(["q2"]);
  });

  it("fits a saved choice to the form as it is now", () => {
    const saved = JSON.stringify({
      order: ["q1", "submitted", "gone"],
      hidden: ["gone"],
    });
    const { order, hidden } = resolveColumns(
      cols(["q1", "q_new", "submitted", "time"], ["time"]),
      saved,
    );
    // A new question sits after the column before it; a removed one goes.
    expect(order).toEqual(["q1", "q_new", "submitted", "time"]);
    expect([...hidden]).toEqual(["time"]);
  });

  it("ignores a broken saved value", () => {
    expect(resolveColumns(cols(["q1", "q2"]), "{nope").order).toEqual(["q1", "q2"]);
  });
});
