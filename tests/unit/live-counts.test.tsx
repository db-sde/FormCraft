import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { countOf } from "@/lib/format/count";
import { useLiveList } from "@/components/shared/use-live-list";

/** Bug list HF-123: counts change with the action's answer, and say
 * "1 response", never "1 responses". */

describe("countOf", () => {
  it("says one and many", () => {
    expect(countOf(1, "response")).toBe("1 response");
    expect(countOf(2, "response")).toBe("2 responses");
    expect(countOf(1200, "choice")).toBe("1,200 choices");
    expect(countOf(0, "test response")).toBe("0 test responses");
  });
});

describe("useLiveList", () => {
  it("shows a made or removed item at once, then the server's list", () => {
    const server = [{ id: "a" }];
    const { result, rerender } = renderHook(({ list }) => useLiveList(list), {
      initialProps: { list: server },
    });
    expect(result.current.list).toHaveLength(1);
    act(() => result.current.add({ id: "b" }));
    expect(result.current.list.map((x) => x.id)).toEqual(["b", "a"]);
    act(() => result.current.remove("a"));
    expect(result.current.list.map((x) => x.id)).toEqual(["b"]);
    rerender({ list: [{ id: "b" }] });
    expect(result.current.list.map((x) => x.id)).toEqual(["b"]);
  });
});
