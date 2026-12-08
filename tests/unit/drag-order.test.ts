import { describe, expect, it } from "vitest";
import { passesMiddle, previewOrder } from "@/components/builder/drag-order";

// Drag highlight (8 Dec 2026): the list is drawn in its would-be order.
describe("previewOrder", () => {
  it("is the list as it is until something moves", () => {
    expect(previewOrder(4, null, null)).toEqual([0, 1, 2, 3]);
    expect(previewOrder(4, 2, 2)).toEqual([0, 1, 2, 3]);
  });
  it("puts the dragged question where it would land", () => {
    expect(previewOrder(4, 3, 1)).toEqual([0, 3, 1, 2]);
    expect(previewOrder(4, 0, 2)).toEqual([1, 2, 0, 3]);
  });
});

describe("passesMiddle", () => {
  const row = { top: 100, height: 60 }; // middle at 130
  it("moves down only past a row's middle", () => {
    expect(passesMiddle(120, row, 1, 2)).toBe(false);
    expect(passesMiddle(130, row, 1, 2)).toBe(true);
  });
  it("moves up only above a row's middle", () => {
    expect(passesMiddle(140, row, 3, 2)).toBe(false);
    expect(passesMiddle(110, row, 3, 2)).toBe(true);
  });
  it("never moves onto itself", () => {
    expect(passesMiddle(110, row, 2, 2)).toBe(false);
  });
});
