import { describe, expect, it } from "vitest";
import { parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  besideProblem,
  builderPages,
  canShareRow,
  fullRows,
  gridColumns,
  groupIntoRows,
  moveToGap,
  moveToOwnRow,
  normalizeRows,
  putBeside,
  questionAbove,
  rowTags,
  sideBySideFromPx,
  splitRow,
  updateRow,
} from "@/domains/forms/rows";
import { withFreshIds } from "@/domains/forms/fresh-ids";
import { draftChangeCount } from "@/domains/forms/changes";

/** Multi-column layouts (P1 spec 7). */

const text = (id: string, order: number, label = id) => ({
  id,
  type: "short_text",
  order,
  label,
  settings: {},
});

function form(extra: Partial<FormSchemaV1> = {}, questions?: unknown[]): FormSchemaV1 {
  return parseFormSchema({
    schemaVersion: 1,
    meta: { title: "Book a visit", layout: "classic" },
    theme: {},
    endings: [{ id: "end", title: "Thanks", isDefault: true }],
    questions: questions ?? [
      text("first", 0, "First name"),
      text("last", 1, "Last name"),
      { id: "phone", type: "phone", order: 2, label: "WhatsApp number", settings: {} },
      { id: "email", type: "email", order: 3, label: "Email", settings: {} },
      text("city", 4, "City"),
      text("pin", 5, "Pincode"),
      {
        id: "branch",
        type: "dropdown",
        order: 6,
        label: "Preferred branch",
        settings: { options: [{ id: "o1", label: "Kothrud" }] },
      },
      { id: "reason", type: "long_text", order: 7, label: "Reason", settings: {} },
      { id: "pb", type: "page_break", order: 8, label: "Pick a time", settings: {} },
      { id: "date", type: "date", order: 9, label: "Preferred date", settings: {} },
    ],
    logic: [],
    ...extra,
  });
}

const ids = (s: FormSchemaV1) =>
  [...s.questions].sort((a, b) => a.order - b.order).map((q) => q.id);

describe("which questions share a row", () => {
  it("short answers, small lists and switches can; long ones can't", () => {
    const s = form();
    const q = (id: string) => s.questions.find((x) => x.id === id)!;
    expect(canShareRow(q("first"))).toBe(true);
    expect(canShareRow(q("branch"))).toBe(true);
    expect(canShareRow(q("reason"))).toBe(false);
    expect(canShareRow(q("pb"))).toBe(false);
    const list = (n: number, layout?: string) =>
      ({
        id: "c",
        type: "single_select",
        order: 0,
        label: "c",
        settings: {
          options: Array.from({ length: n }, (_, i) => ({ id: `o${i}`, label: `${i}` })),
          layout,
        },
      }) as never;
    expect(canShareRow(list(6))).toBe(true);
    expect(canShareRow(list(7))).toBe(false);
    expect(canShareRow(list(3, "pictures"))).toBe(false);
    const upload = { id: "f", type: "file_upload", order: 0, label: "f", settings: {} };
    expect(canShareRow(upload as never)).toBe(false);
  });
});

describe("making and breaking rows", () => {
  it("Last name onto First name's right edge makes a two-column row", () => {
    const next = putBeside(form(), "last", "first", "right")!;
    expect(next.rows).toEqual([
      expect.objectContaining({
        items: ["first", "last"],
        widths: "equal",
        phone: "fit",
      }),
    ]);
    expect(ids(next).slice(0, 2)).toEqual(["first", "last"]);
  });

  it("a fourth question can't join a row of three", () => {
    let s = putBeside(form(), "pin", "city", "right")!;
    s = putBeside(s, "branch", "pin", "right")!;
    expect(s.rows?.[0].items).toEqual(["city", "pin", "branch"]);
    expect(besideProblem(s, "email", "pin")).toBe("full");
    expect(putBeside(s, "email", "pin", "left")).toBeNull();
  });

  it("long answers can't join, and can't be joined", () => {
    expect(besideProblem(form(), "reason", "city")).toBe("cant_share");
    expect(besideProblem(form(), "city", "reason")).toBe("cant_share");
  });

  it("dropping on a question on another page moves it onto that page", () => {
    const s = putBeside(form(), "date", "email", "left")!;
    expect(ids(s)).toEqual([
      "first",
      "last",
      "phone",
      "date",
      "email",
      "city",
      "pin",
      "branch",
      "reason",
      "pb",
    ]);
    expect(s.rows?.[0].items).toEqual(["date", "email"]);
  });

  it("the keyboard way: beside the question above, and back to its own row", () => {
    const s = form();
    expect(questionAbove(s, "last")).toBe("first");
    expect(questionAbove(s, "first")).toBeNull();
    // Nothing above it on its page: the page break.
    expect(questionAbove(s, "date")).toBeNull();
    // Long text can't go beside anything.
    expect(questionAbove(s, "reason")).toBeNull();
    let next = putBeside(s, "last", "first", "right")!;
    expect(questionAbove(next, "last")).toBeNull();
    next = putBeside(next, "phone", "last", "right")!;
    expect(next.rows?.[0].items).toEqual(["first", "last", "phone"]);
    next = moveToOwnRow(next, "first");
    expect(next.rows?.[0].items).toEqual(["last", "phone"]);
    // Below the rest of its row.
    expect(ids(next).slice(0, 3)).toEqual(["last", "phone", "first"]);
  });

  it("a gap between rows gives it a row of its own", () => {
    let s = putBeside(form(), "last", "first", "right")!;
    s = moveToGap(s, "last", { afterId: "first" });
    expect(s.rows).toBeUndefined();
    s = putBeside(s, "last", "first", "right")!;
    s = moveToGap(s, "first", { beforeId: "reason" });
    expect(s.rows).toBeUndefined();
    expect(ids(s).indexOf("first")).toBe(ids(s).indexOf("reason") - 1);
  });

  it("split, widths and phones", () => {
    let s = putBeside(form(), "last", "first", "right")!;
    const id = s.rows![0].id;
    s = updateRow(s, id, { widths: "wide-left", phone: "stack", minColumnPx: 180 });
    expect(s.rows![0]).toMatchObject({
      widths: "wide-left",
      phone: "stack",
      minColumnPx: 180,
    });
    // Three are always equal.
    s = putBeside(s, "phone", "last", "right")!;
    expect(s.rows![0].widths).toBe("equal");
    expect(splitRow(s, id).rows).toBeUndefined();
  });
});

describe("rows that no longer hold", () => {
  const row = (items: string[], id = "r1") => ({
    id,
    items,
    widths: "equal" as const,
    phone: "fit" as const,
    minColumnPx: 140,
  });

  it("existing forms have no rows: nothing changes", () => {
    const s = form();
    expect(s.rows).toBeUndefined();
    expect(fullRows(s).every((r) => r.items.length === 1)).toBe(true);
    expect(fullRows(s).flatMap((r) => r.items)).toEqual(ids(s));
  });

  it("the server keeps only rows next to each other, on one page, of shareable questions", () => {
    const s = form({
      rows: [
        row(["first", "last"]),
        // Across the page break.
        row(["date", "branch"], "r2"),
        // Long text in it.
        row(["reason", "pin"], "r3"),
        // A question already in a row.
        row(["last", "phone"], "r4"),
        // Not next to each other.
        row(["phone", "pin"], "r5"),
        // Gone.
        row(["nope", "city"], "r6"),
      ],
    });
    expect(s.rows).toEqual([row(["first", "last"])]);
  });

  it("more than three in a row is refused", () => {
    expect(() => form({ rows: [row(["first", "last", "phone", "email"])] })).toThrow(
      /rows/,
    );
  });

  it("a deleted question, or one moved away, leaves its row", () => {
    const s = form({ rows: [row(["city", "pin", "branch"])] });
    const without = parseFormSchema({
      ...s,
      questions: s.questions.filter((q) => q.id !== "pin"),
    });
    // The two left are next to each other: still a row.
    expect(without.rows?.[0].items).toEqual(["city", "branch"]);
    const moved = parseFormSchema({
      ...s,
      questions: s.questions.map((q) => (q.id === "branch" ? { ...q, order: 20 } : q)),
    });
    expect(moved.rows?.[0].items).toEqual(["city", "pin"]);
  });

  it("a long text change takes it out", () => {
    const s = form({ rows: [row(["first", "last"])] });
    const changed = parseFormSchema({
      ...s,
      questions: s.questions.map((q) =>
        q.id === "last" ? { ...q, type: "long_text", settings: {} } : q,
      ),
    });
    expect(changed.rows).toBeUndefined();
  });

  it("a copy (template, duplicate) keeps its rows on the new ids", () => {
    const s = form({ rows: [row(["first", "last"])] });
    const { schema: copy, ids: map } = withFreshIds(s);
    const reparsed = parseFormSchema(copy);
    expect(reparsed.rows?.[0].items).toEqual([map.get("first"), map.get("last")]);
  });

  it("a row change is a change to publish", () => {
    const live = form();
    const draft = putBeside(live, "last", "first", "right")!;
    expect(draftChangeCount(live, draft)).toBeGreaterThan(0);
  });
});

describe("the respondent's page", () => {
  const r = {
    id: "r1",
    items: ["city", "pin", "branch"],
    widths: "equal" as const,
    phone: "fit" as const,
    minColumnPx: 140,
  };

  it("groups shown questions; a hidden one leaves, an all-hidden row is gone", () => {
    expect(groupIntoRows(["first", "city", "pin", "branch", "reason"], [r])).toEqual([
      { row: null, ids: ["first"] },
      { row: r, ids: ["city", "pin", "branch"] },
      { row: null, ids: ["reason"] },
    ]);
    expect(groupIntoRows(["city", "branch"], [r])).toEqual([
      { row: r, ids: ["city", "branch"] },
    ]);
    expect(groupIntoRows(["city", "reason"], [r])).toEqual([
      { row: null, ids: ["city"] },
      { row: null, ids: ["reason"] },
    ]);
    expect(groupIntoRows(["reason"], [r])).toEqual([{ row: null, ids: ["reason"] }]);
  });

  it("on a 390 px phone (342 px card), two fit side by side and three stack", () => {
    const card = 390 - 2 * 24;
    expect(sideBySideFromPx(r, 2)).toBeLessThanOrEqual(card);
    expect(sideBySideFromPx(r, 3)).toBeGreaterThan(card);
    // "Always stack" stacks two.
    expect(sideBySideFromPx({ ...r, phone: "stack" }, 2)).toBeGreaterThan(card);
    // But side by side on a desktop card.
    expect(sideBySideFromPx({ ...r, phone: "stack" }, 3)).toBeLessThanOrEqual(720);
  });

  it("wide left and right: 2:1 and 1:2, the narrow column at its smallest width", () => {
    expect(gridColumns("wide-left", 2)).toBe("minmax(0,2fr) minmax(0,1fr)");
    expect(gridColumns("wide-right", 2)).toBe("minmax(0,1fr) minmax(0,2fr)");
    expect(gridColumns("wide-left", 3)).toBe("minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)");
    // 140 px narrow column + 16 px gap: 3 × 140 + 16.
    expect(sideBySideFromPx({ ...r, widths: "wide-left" }, 2)).toBe(436);
    expect(sideBySideFromPx(r, 2)).toBe(296);
  });
});

describe("the builder", () => {
  it("numbers rows on each page and tags shared ones", () => {
    let s = putBeside(form(), "last", "first", "right")!;
    s = putBeside(s, "pin", "city", "right")!;
    s = putBeside(s, "branch", "pin", "right")!;
    const pages = builderPages(s);
    expect(pages).toHaveLength(2);
    expect(pages[0].rows.map((r) => r.ids)).toEqual([
      ["first", "last"],
      ["phone"],
      ["email"],
      ["city", "pin", "branch"],
      ["reason"],
    ]);
    expect(pages[1].rows.map((r) => r.ids)).toEqual([["date"]]);
    expect(Object.fromEntries(rowTags(s))).toEqual({
      first: "row 1",
      last: "row 1",
      city: "row 4",
      pin: "row 4",
      branch: "row 4",
    });
  });

  it("normalizing an unchanged schema keeps the same object", () => {
    const s = putBeside(form(), "last", "first", "right")!;
    expect(normalizeRows(s.questions, s.rows)).toEqual(s.rows);
  });
});
