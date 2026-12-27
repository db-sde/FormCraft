import { readableTitle } from "@/domains/logic/recall-pattern";
import type { FormSchemaV1, QuestionV1, RowV1 } from "./schema/v1";

/**
 * Questions side by side in the classic layout (P1 spec 7).
 *
 * A page's questions read as rows. Only rows of two or three questions
 * are stored (`schema.rows`); every other question is a row of its own,
 * so forms made before rows look exactly as they did. A row's questions
 * are next to each other in the form's order, on one page, so the form's
 * order stays the reading order (left to right, then down) for the
 * one-at-a-time layout, screen readers, exports and the API.
 */

export const MAX_ROW_ITEMS = 3;
export const ROW_GAP_PX = 16;
export const DEFAULT_MIN_COLUMN_PX = 140;
export const MIN_COLUMN_PX = { min: 100, max: 240 } as const;
/** Below this card width a row set to "Always stack" stacks: phones. */
export const PHONE_MAX_PX = 560;
/** Choice lists longer than this need the full width. */
export const MAX_ROW_CHOICES = 6;

export type RowWidths = RowV1["widths"];
export type RowPhone = RowV1["phone"];

/** Whether a question may share a row: short single-line answers, small
 * dropdowns and choice lists. Long answers, uploads, signatures, grids,
 * rankings, addresses, payments and screens need a full row. */
export function canShareRow(question: QuestionV1): boolean {
  switch (question.type) {
    case "short_text":
    case "email":
    case "phone":
    case "number":
    case "date":
    case "time":
    case "dropdown":
    case "slider":
      return true;
    case "yes_no":
      return question.settings.display === "switch";
    case "multi_select":
      if (question.settings.layout === "dropdown") return true;
      return (
        question.settings.layout !== "pictures" &&
        question.settings.options.length <= MAX_ROW_CHOICES
      );
    case "single_select":
      return (
        question.settings.layout !== "pictures" &&
        question.settings.options.length <= MAX_ROW_CHOICES
      );
    default:
      return false;
  }
}

/** Why a question can't join a row, for the builder's tooltip. */
export const FULL_ROW_MESSAGE = "Long answers need a full row";

function ordered(questions: readonly QuestionV1[]): QuestionV1[] {
  return [...questions].sort((a, b) => a.order - b.order);
}

/**
 * Rows as they can stand: each keeps the questions that still exist, can
 * share a row, belong to no earlier row and sit next to the row's first
 * question in the form's order on the same page. Rows left with fewer
 * than two are dropped. Moving a question to another page, between
 * other questions or deleting it therefore takes it out of its row, and
 * the server stores only rows that hold.
 */
export function normalizeRows(
  questions: readonly QuestionV1[],
  rows: readonly RowV1[] | undefined,
): RowV1[] {
  if (!rows || rows.length === 0) return [];
  const list = ordered(questions);
  const position = new Map(list.map((q, i) => [q.id, i]));
  const taken = new Set<string>();
  const rowIds = new Set<string>();
  const out: RowV1[] = [];
  for (const row of rows) {
    if (rowIds.has(row.id)) continue;
    const items = row.items
      .filter((id) => position.has(id) && !taken.has(id))
      .sort((a, b) => position.get(a)! - position.get(b)!);
    if (items.length < 2) continue;
    // The run of questions that follow the first, without a gap.
    const run = [items[0]];
    for (const id of items.slice(1)) {
      if (position.get(id) === position.get(run[run.length - 1])! + 1) run.push(id);
      else break;
    }
    const kept = run
      .filter((id) => canShareRow(list[position.get(id)!]))
      .slice(0, MAX_ROW_ITEMS);
    // A question that can't share a row splits it where it stands.
    const firstRun: string[] = [];
    for (const id of run) {
      if (!kept.includes(id)) break;
      firstRun.push(id);
    }
    if (firstRun.length < 2) continue;
    for (const id of firstRun) taken.add(id);
    rowIds.add(row.id);
    out.push({
      ...row,
      items: firstRun,
      widths: firstRun.length === 3 ? "equal" : row.widths,
    });
  }
  return out;
}

/** The schema with its rows normalized (and none stored when empty). */
export function withNormalizedRows<T extends Pick<FormSchemaV1, "questions" | "rows">>(
  schema: T,
): T {
  if (schema.rows === undefined) return schema;
  const rows = normalizeRows(schema.questions, schema.rows);
  // Unchanged: the same object, so an edit that doesn't touch rows
  // isn't a new state.
  if (rows.length > 0 && JSON.stringify(rows) === JSON.stringify(schema.rows)) {
    return schema;
  }
  if (rows.length === 0) {
    const { rows: _drop, ...rest } = schema;
    void _drop;
    return rest as T;
  }
  return { ...schema, rows };
}

export function rowOf(rows: readonly RowV1[] | undefined, questionId: string) {
  return rows?.find((row) => row.items.includes(questionId)) ?? null;
}

/**
 * The questions shown on a page, as rows: each stored row's questions that
 * are shown and next to each other make one row; everything else is a
 * row of its own. Hidden questions leave their row, and the others take
 * the space; a row with nothing shown isn't there at all.
 */
export type ShownRow = { row: RowV1 | null; ids: string[] };

export function groupIntoRows(
  shownIds: readonly string[],
  rows: readonly RowV1[] | undefined,
): ShownRow[] {
  const out: ShownRow[] = [];
  for (const id of shownIds) {
    const row = rowOf(rows, id);
    const last = out[out.length - 1];
    if (row && last?.row?.id === row.id && last.ids.length < MAX_ROW_ITEMS) {
      last.ids.push(id);
    } else {
      out.push({ row, ids: [id] });
    }
  }
  return out.map((r) => (r.ids.length < 2 ? { row: null, ids: r.ids } : r));
}

/** Every page's rows, rows of one included, in reading order: the API's
 * `layout.rows`. Page breaks and screens are rows of their own. */
export type ApiRow = {
  id: string;
  items: string[];
  widths: RowWidths;
  phone: RowPhone;
  minColumnPx: number;
};

export function fullRows(schema: Pick<FormSchemaV1, "questions" | "rows">): ApiRow[] {
  const rows = normalizeRows(schema.questions, schema.rows);
  const out: ApiRow[] = [];
  const seen = new Set<string>();
  for (const question of ordered(schema.questions)) {
    if (seen.has(question.id)) continue;
    const row = rowOf(rows, question.id);
    if (row) {
      for (const id of row.items) seen.add(id);
      out.push({ ...row, items: [...row.items] });
    } else {
      seen.add(question.id);
      out.push({
        id: `row-${question.id}`,
        items: [question.id],
        widths: "equal",
        phone: "fit",
        minColumnPx: DEFAULT_MIN_COLUMN_PX,
      });
    }
  }
  return out;
}

// --- the grid --------------------------------------------------------------

/** Column fractions for `count` shown questions. Three are always equal;
 * a row with one shown is a full row. */
export function rowFractions(widths: RowWidths, count: number): number[] {
  if (count === 2 && widths === "wide-left") return [2, 1];
  if (count === 2 && widths === "wide-right") return [1, 2];
  return Array.from({ length: count }, () => 1);
}

/** The card width from which the row's `count` questions sit side by
 * side: each column at least its smallest width, and for "Always stack"
 * wider than a phone. */
export function sideBySideFromPx(row: RowV1, count: number): number {
  const fractions = rowFractions(row.widths, count);
  const total = fractions.reduce((a, b) => a + b, 0);
  const narrowest = Math.min(...fractions);
  const gaps = ROW_GAP_PX * (count - 1);
  // The narrowest column gets narrowest/total of what's left after gaps.
  const fit = Math.ceil((row.minColumnPx * total) / narrowest + gaps);
  return row.phone === "stack" ? Math.max(fit, PHONE_MAX_PX) : fit;
}

export function gridColumns(widths: RowWidths, count: number): string {
  return rowFractions(widths, count)
    .map((f) => `minmax(0,${f}fr)`)
    .join(" ");
}

// --- builder operations ----------------------------------------------------

function nextRowId(rows: readonly RowV1[], seed: string): string {
  const base = `row-${seed}`.slice(0, 60);
  let id = base;
  let n = 2;
  const used = new Set(rows.map((r) => r.id));
  while (used.has(id)) id = `${base}-${n++}`.slice(0, 64);
  return id;
}

export type RowProblem = "full" | "cant_share" | "same_row" | "other_page";

/** Where `questionId` would land beside `targetId`, or why it can't. */
export function besideProblem(
  schema: Pick<FormSchemaV1, "questions" | "rows">,
  questionId: string,
  targetId: string,
): RowProblem | null {
  const byId = new Map(schema.questions.map((q) => [q.id, q]));
  const question = byId.get(questionId);
  const target = byId.get(targetId);
  if (!question || !target || questionId === targetId) return "same_row";
  if (!canShareRow(question) || !canShareRow(target)) return "cant_share";
  const rows = normalizeRows(schema.questions, schema.rows);
  const targetRow = rowOf(rows, targetId);
  if (targetRow?.items.includes(questionId)) return null;
  if (targetRow && targetRow.items.length >= MAX_ROW_ITEMS) return "full";
  return null;
}

/**
 * Puts `questionId` on `side` of `targetId`: moves it next to the target
 * in the form's order (onto the target's page) and into the target's
 * row, making one if the target had none. Returns null when it can't.
 */
export function putBeside<T extends Pick<FormSchemaV1, "questions" | "rows">>(
  schema: T,
  questionId: string,
  targetId: string,
  side: "left" | "right",
): T | null {
  if (besideProblem(schema, questionId, targetId)) return null;
  const rows = normalizeRows(schema.questions, schema.rows);
  // Out of its own row first.
  const without = rows
    .map((r) => ({ ...r, items: r.items.filter((id) => id !== questionId) }))
    .filter((r) => r.items.length > 0);
  const list = ordered(schema.questions).filter((q) => q.id !== questionId);
  const moving = schema.questions.find((q) => q.id === questionId)!;
  const targetRow = rowOf(without, targetId);
  const rowItems = targetRow ? [...targetRow.items] : [targetId];
  const at = rowItems.indexOf(targetId) + (side === "right" ? 1 : 0);
  rowItems.splice(at, 0, questionId);
  // In the form's order: right after the question before it in the row,
  // or right before the row's first.
  const before = at > 0 ? rowItems[at - 1] : null;
  const index = before
    ? list.findIndex((q) => q.id === before) + 1
    : list.findIndex((q) => q.id === rowItems[1]);
  list.splice(index, 0, moving);
  const questions = list.map((q, i) => (q.order === i ? q : { ...q, order: i }));
  const nextRows = targetRow
    ? without.map((r) =>
        r.id === targetRow.id
          ? {
              ...r,
              items: rowItems,
              widths: rowItems.length === 3 ? ("equal" as const) : r.widths,
            }
          : r,
      )
    : [
        ...without,
        {
          id: nextRowId(without, targetId),
          items: rowItems,
          widths: "equal" as const,
          phone: "fit" as const,
          minColumnPx: DEFAULT_MIN_COLUMN_PX,
        },
      ];
  return withNormalizedRows({ ...schema, questions, rows: nextRows });
}

/** The question above `questionId` on its page that it could sit beside
 * ("Put beside the question above"), or null. */
export function questionAbove(
  schema: Pick<FormSchemaV1, "questions" | "rows">,
  questionId: string,
): string | null {
  const list = ordered(schema.questions);
  const index = list.findIndex((q) => q.id === questionId);
  if (index <= 0) return null;
  const above = list[index - 1];
  if (above.type === "page_break") return null;
  const rows = normalizeRows(schema.questions, schema.rows);
  if (rowOf(rows, questionId)?.items.includes(above.id)) return null;
  return besideProblem(schema, questionId, above.id) ? null : above.id;
}

/** Takes `questionId` out of its row, onto a row of its own below the
 * rest of the row (the form's order is unchanged when it's last). */
export function moveToOwnRow<T extends Pick<FormSchemaV1, "questions" | "rows">>(
  schema: T,
  questionId: string,
): T {
  const rows = normalizeRows(schema.questions, schema.rows);
  const row = rowOf(rows, questionId);
  if (!row) return schema;
  const rest = row.items.filter((id) => id !== questionId);
  // Below its row: after the row's last question.
  const list = ordered(schema.questions).filter((q) => q.id !== questionId);
  const moving = schema.questions.find((q) => q.id === questionId)!;
  const index = list.findIndex((q) => q.id === rest[rest.length - 1]) + 1;
  list.splice(index, 0, moving);
  const questions = list.map((q, i) => (q.order === i ? q : { ...q, order: i }));
  const nextRows = rows.map((r) => (r.id === row.id ? { ...r, items: rest } : r));
  return withNormalizedRows({ ...schema, questions, rows: nextRows });
}

/** Splits a row back into single questions. */
export function splitRow<T extends Pick<FormSchemaV1, "questions" | "rows">>(
  schema: T,
  rowId: string,
): T {
  return withNormalizedRows({
    ...schema,
    rows: (schema.rows ?? []).filter((r) => r.id !== rowId),
  });
}

export function updateRow<T extends Pick<FormSchemaV1, "questions" | "rows">>(
  schema: T,
  rowId: string,
  patch: Partial<Pick<RowV1, "widths" | "phone" | "minColumnPx">>,
): T {
  return withNormalizedRows({
    ...schema,
    rows: (schema.rows ?? []).map((r) => (r.id === rowId ? { ...r, ...patch } : r)),
  });
}

/**
 * Takes `questionId` out of its row and puts it on a row of its own just
 * before `beforeId` (or after `afterId`), e.g. dropped in the gap between
 * two rows of the builder's page view.
 */
export function moveToGap<T extends Pick<FormSchemaV1, "questions" | "rows">>(
  schema: T,
  questionId: string,
  at: { beforeId: string } | { afterId: string },
): T {
  const rows = normalizeRows(schema.questions, schema.rows)
    .map((r) => ({ ...r, items: r.items.filter((id) => id !== questionId) }))
    .filter((r) => r.items.length > 0);
  const list = ordered(schema.questions).filter((q) => q.id !== questionId);
  const moving = schema.questions.find((q) => q.id === questionId);
  if (!moving) return schema;
  const index =
    "beforeId" in at
      ? list.findIndex((q) => q.id === at.beforeId)
      : list.findIndex((q) => q.id === at.afterId) + 1;
  if (index < 0) return schema;
  list.splice(index, 0, moving);
  const questions = list.map((q, i) => (q.order === i ? q : { ...q, order: i }));
  return withNormalizedRows({ ...schema, questions, rows });
}

/** A page as the builder's page view draws it: its rows in order, each
 * numbered on the page ("Row 2"). */
export type BuilderPage = {
  breakId: string | null;
  title: string | null;
  rows: { row: RowV1 | null; ids: string[] }[];
};

export function builderPages(
  schema: Pick<FormSchemaV1, "questions" | "rows">,
): BuilderPage[] {
  const rows = normalizeRows(schema.questions, schema.rows);
  const pages: BuilderPage[] = [{ breakId: null, title: null, rows: [] }];
  for (const question of ordered(schema.questions)) {
    if (question.type === "page_break") {
      pages.push({
        breakId: question.id,
        title: readableTitle(question.label, schema.questions, "") || null,
        rows: [],
      });
      continue;
    }
    const page = pages[pages.length - 1];
    const row = rowOf(rows, question.id);
    const last = page.rows[page.rows.length - 1];
    if (row && last?.row?.id === row.id) last.ids.push(question.id);
    else page.rows.push({ row, ids: [question.id] });
  }
  return pages.filter((p, i) => i === 0 || p.rows.length > 0 || p.breakId);
}

/** "row 2" tags for the builder's question list: each question in a row
 * of two or three, numbered on its page. */
export function rowTags(schema: Pick<FormSchemaV1, "questions" | "rows">) {
  const tags = new Map<string, string>();
  for (const page of builderPages(schema)) {
    page.rows.forEach(({ row, ids }, i) => {
      if (row) for (const id of ids) tags.set(id, `row ${i + 1}`);
    });
  }
  return tags;
}
