import { describe, expect, it } from "vitest";
import {
  daysLeft,
  MAX_TRASH_RESPONSES,
  TRASH_DAYS,
  trashSummary,
  type TrashItem,
} from "@/domains/trash/shared";
import { WEBHOOK_EVENTS } from "@/domains/webhooks/payload";
import { API_SCOPES } from "@/domains/api/keys";

/** Trash's plain rules (P1 spec 11). */
const DAY = 86_400_000;
const now = new Date("2026-12-12T10:14:00Z");
const ago = (days: number) => new Date(now.getTime() - days * DAY).toISOString();

function item(kind: TrashItem["kind"], responses: number, forms = 0): TrashItem {
  return {
    id: crypto.randomUUID(),
    kind,
    formId: null,
    folderId: null,
    name: "x",
    responseCount: responses,
    unfinishedCount: 0,
    formCount: forms,
    deletedBy: null,
    deletedByName: null,
    deletedAt: now.toISOString(),
    daysLeft: 30,
  };
}

describe("days left", () => {
  it("counts down from 30 on the day it's deleted", () => {
    expect(TRASH_DAYS).toBe(30);
    expect(daysLeft(ago(0), now)).toBe(30);
    expect(daysLeft(ago(0.9), now)).toBe(30);
    expect(daysLeft(ago(4), now)).toBe(26);
    expect(daysLeft(ago(29.5), now)).toBe(1);
  });

  it("is 0 once the job is due, never negative", () => {
    expect(daysLeft(ago(30), now)).toBe(0);
    expect(daysLeft(ago(45), now)).toBe(0);
  });

  it("isn't thrown by a clock that's slightly behind", () => {
    expect(daysLeft(new Date(now.getTime() + 60_000).toISOString(), now)).toBe(30);
  });
});

describe("what a confirmation names", () => {
  it("counts forms, folders' forms and responses", () => {
    expect(
      trashSummary([
        item("form", 10),
        item("form", 0),
        item("form", 0),
        item("responses", 4),
      ]),
    ).toBe("3 forms and 14 responses");
    expect(trashSummary([item("folder", 7, 2), item("form", 1)])).toBe(
      "1 folder, 3 forms and 8 responses",
    );
    expect(trashSummary([item("responses", 1)])).toBe("1 response");
    expect(trashSummary([])).toBe("nothing");
  });

  it("groups big numbers as the rest of the app does (round-two retest)", () => {
    expect(trashSummary([item("responses", 120_400)])).toBe("120,400 responses");
  });
});

describe("Trash's limits and names", () => {
  it("takes up to 10,000 responses at a time", () => {
    expect(MAX_TRASH_RESPONSES).toBe(10_000);
  });

  it("offers its webhook events and an API scope to delete responses", () => {
    for (const event of [
      "form.deleted",
      "form.restored",
      "response.deleted",
      "response.restored",
    ])
      expect(WEBHOOK_EVENTS).toContain(event);
    expect(API_SCOPES).toContain("responses:write");
  });
});
