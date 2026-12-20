import type {
  DependentV1,
  FormSchemaV1,
  PlacesOptionsV1,
  QuestionV1,
} from "@/domains/forms/schema/v1";

/**
 * Dependent dropdowns (P3 spec 57), the pure part: safe in the browser,
 * the builder and the server.
 *
 * A list's items are found by the values above them (`parentPath`), so
 * the same value may sit under two parents ("Other" under Bikes and
 * under Helmets) but only once under one.
 */

export const MIN_LEVELS = 2;
export const MAX_LEVELS = 4;
export const MAX_LIST_ROWS = 50_000;
export const MAX_UNDER_PARENT = 5_000;
export const MAX_LISTS = 200;
export const MAX_CSV_BYTES = 5 * 1024 * 1024;
/** Lists this small go into the served form whole. */
export const INLINE_MAX = 2_000;
/** A search box from this many choices (when searchable is automatic). */
export const SEARCH_FROM = 16;
export const MAX_CHOICES_PER_CALL = 5_000;
export const NOT_LISTED_MAX = 200;
export const MAX_VALUE = 200;
export const LIST_SAVES_PER_HOUR = 30;

export const GEONAMES_CREDIT = "Places data © GeoNames, CC BY 4.0";
export const GEONAMES_URL = "https://www.geonames.org/";
export const PLACES_LEVELS = ["Country", "State or region", "City"] as const;
export const DEFAULT_CITY_SIZE = 15000;

export type Choice = { value: string; label: string };
export type ListItem = {
  level: number;
  parentPath: string[];
  value: string;
  label: string;
  position: number;
};

// ---- Answers ----------------------------------------------------------------

/** A dependent dropdown's answer: the value and label they picked, or
 * what they typed with `notListed`. */
export type ChoicePick = { value: string; label: string; notListed?: true };

export function isChoicePick(raw: unknown): raw is ChoicePick {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const r = raw as Record<string, unknown>;
  const keys = Object.keys(r);
  return (
    typeof r.value === "string" &&
    typeof r.label === "string" &&
    (r.notListed === undefined || r.notListed === true) &&
    keys.every((k) => k === "value" || k === "label" || k === "notListed")
  );
}

/** The answer's shape, before the server checks it against the list. */
export function pickShapeError(raw: unknown, dep: DependentV1): string | null {
  if (!isChoicePick(raw)) return "Choose one of the options.";
  if (raw.notListed) {
    if (!dep.notListed) return "Choose one of the options.";
    const text = raw.label.trim();
    if (!text) return "Type it in.";
    if (text.length > NOT_LISTED_MAX) return `Keep it to ${NOT_LISTED_MAX} characters.`;
    return null;
  }
  if (!raw.value || raw.value.length > MAX_VALUE || raw.label.length > MAX_VALUE)
    return "Choose one of the options.";
  return null;
}

// ---- The chain in a form ----------------------------------------------------

export function dependentOf(q: QuestionV1 | undefined): DependentV1 | null {
  if (!q || q.type !== "dropdown") return null;
  return q.settings.dependent ?? null;
}

/** The questions above this one, top first (itself not included). Stops
 * at a loop or a missing parent. */
export function ancestorsOf(schema: Pick<FormSchemaV1, "questions">, questionId: string) {
  const byId = new Map(schema.questions.map((q) => [q.id, q]));
  const out: QuestionV1[] = [];
  const seen = new Set([questionId]);
  let dep = dependentOf(byId.get(questionId));
  while (dep?.parentQuestionId && !seen.has(dep.parentQuestionId)) {
    const parent = byId.get(dep.parentQuestionId);
    if (!parent || !dependentOf(parent)) break;
    seen.add(parent.id);
    out.unshift(parent);
    dep = dependentOf(parent);
  }
  return out;
}

/** Every question below this one in its chain. */
export function descendantsOf(
  schema: Pick<FormSchemaV1, "questions">,
  questionId: string,
): string[] {
  const out: string[] = [];
  const queue = [questionId];
  while (queue.length) {
    const id = queue.shift()!;
    for (const q of schema.questions) {
      const dep = dependentOf(q);
      if (dep?.parentQuestionId === id && !out.includes(q.id) && q.id !== questionId) {
        out.push(q.id);
        queue.push(q.id);
      }
    }
  }
  return out;
}

/** The chain's Places settings, from its first level. */
export function placesOptionsOf(
  schema: Pick<FormSchemaV1, "questions">,
  questionId: string,
): PlacesOptionsV1 {
  const top = ancestorsOf(schema, questionId)[0];
  const dep =
    dependentOf(top) ?? dependentOf(schema.questions.find((q) => q.id === questionId));
  return dep?.places ?? {};
}

/** The values picked above this question, top first; null when one of
 * them is missing or was typed in ("not listed"). */
export function parentPathFor(
  schema: Pick<FormSchemaV1, "questions">,
  questionId: string,
  answers: Record<string, unknown>,
): string[] | null {
  const path: string[] = [];
  for (const q of ancestorsOf(schema, questionId)) {
    const a = answers[q.id];
    if (!isChoicePick(a) || a.notListed) return null;
    path.push(a.value);
  }
  return path;
}

/** A level above was typed in: this one can only be typed in too. */
export function parentNotListed(
  schema: Pick<FormSchemaV1, "questions">,
  questionId: string,
  answers: Record<string, unknown>,
): boolean {
  return ancestorsOf(schema, questionId).some((q) => {
    const a = answers[q.id];
    return isChoicePick(a) && a.notListed === true;
  });
}

/** "Required" for a level: not while the level above has no pick to
 * choose under (left blank, or typed in when this level takes no text). */
export function withDependentRequired<Q extends QuestionV1>(
  _schema: Pick<FormSchemaV1, "questions">,
  question: Q,
  answers: Record<string, unknown>,
  /** Levels with nothing to choose under the pick above (HF-118):
   * "There are no states to choose for Antarctica", and they move on. */
  empty?: ReadonlySet<string>,
): Q {
  const dep = dependentOf(question);
  if (!question.required || !dep?.parentQuestionId) return question;
  if (empty?.has(question.id) && !isChoicePick(answers[question.id]))
    return { ...question, required: false };
  const above = answers[dep.parentQuestionId];
  const usable = isChoicePick(above) && (!above.notListed || dep.notListed === true);
  return usable ? question : { ...question, required: false };
}

/** A parent's answer changed: the answers below it are cleared (null,
 * which saving treats as "no answer" and removes). */
export function clearDependents(
  schema: Pick<FormSchemaV1, "questions">,
  answers: Record<string, unknown>,
  changedId: string,
  before: unknown,
): { answers: Record<string, unknown>; cleared: string[] } {
  const now = answers[changedId];
  const same =
    isChoicePick(before) && isChoicePick(now)
      ? before.value === now.value && !!before.notListed === !!now.notListed
      : before === now;
  if (same) return { answers, cleared: [] };
  const below = descendantsOf(schema, changedId).filter(
    (id) => answers[id] !== undefined && answers[id] !== null,
  );
  if (!below.length) return { answers, cleared: [] };
  const next = { ...answers };
  for (const id of below) next[id] = null;
  return { answers: next, cleared: below };
}

/** The level's name, for messages ("the state"): the question's title. */
export function levelWord(q: Pick<QuestionV1, "label"> | undefined, fallback = "option") {
  const text = (q?.label ?? "").trim().replace(/[?:.!]+$/, "");
  return text ? text.toLowerCase() : fallback;
}

// ---- Places ------------------------------------------------------------------

export function placesLevelNames(options: PlacesOptionsV1): string[] {
  return [
    PLACES_LEVELS[0],
    options.regionLabel?.trim() || PLACES_LEVELS[1],
    PLACES_LEVELS[2],
  ];
}

/** The form's overrides on place choices: hidden ones out, renamed
 * ones relabelled. */
export function applyPlaceOverrides(
  choices: Choice[],
  options: PlacesOptionsV1,
): Choice[] {
  const hidden = new Set(options.hidden ?? []);
  const renamed = options.renamed ?? {};
  return choices
    .filter((c) => !hidden.has(c.value))
    .map((c) => (renamed[c.value] ? { ...c, label: renamed[c.value] } : c));
}

// ---- Search -----------------------------------------------------------------

/** Lower case, no accents: "Thāne" → "thane". */
export function foldText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase();
}

/** Matches from the start of any word, ignoring accents and case:
 * "pun" finds "Pune", "chinch" finds "Pimpri-Chinchwad". */
export function matchesSearch(label: string, query: string): boolean {
  const q = foldText(query).trim();
  if (!q) return true;
  const text = foldText(label);
  for (let i = 0; i < text.length; i += 1) {
    const startsWord = i === 0 || !/[\p{L}\p{N}]/u.test(text[i - 1]);
    if (startsWord && text.startsWith(q, i)) return true;
  }
  return false;
}

export function showsSearch(dep: DependentV1, count: number): boolean {
  if (dep.searchable === "always") return true;
  if (dep.searchable === "never") return false;
  return count >= SEARCH_FROM;
}

// ---- Reading pasted rows and CSV files -------------------------------------

export type ParsedList = {
  items: ListItem[];
  /** Problems found; their rows were skipped. */
  problems: string[];
  skipped: number;
  /** Refused as a whole ("This list has more than 50,000 rows."). */
  error: string | null;
};

/** CSV text into rows of cells (quotes, doubled quotes, CRLF). */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const body = text.replace(/^﻿/, "");
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (quoted) {
      if (ch === '"') {
        if (body[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && body[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** One row per path, levels separated by tabs, or commas when the row
 * has no tab. */
export function pastedRows(text: string): string[][] {
  return text
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .map((line) => (line.includes("\t") ? line.split("\t") : line.split(",")));
}

/** A CSV header's levels: every column not named "{Level} value". */
export function levelsFromHeader(header: string[]): string[] {
  const cells = header.map((h) => h.trim());
  return cells.filter((h) => h && !/\svalue$/i.test(h)).slice(0, MAX_LEVELS);
}

export type Row = { cells: string[]; values?: (string | undefined)[]; number: number };

function rowsFromCsv(
  rows: string[][],
  levels: string[],
): { rows: Row[]; error?: string } {
  const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const index = levels.map((name) => {
    const at = header.indexOf(name.trim().toLowerCase());
    return at >= 0 ? at : null;
  });
  // Columns not named after the levels: the first ones, in order.
  const plain = header
    .map((h, i) => ({ h, i }))
    .filter(({ h }) => h && !/\svalue$/.test(h))
    .map(({ i }) => i);
  const cols = index.map((at, i) => at ?? plain[i] ?? null);
  if (cols.some((c) => c === null)) {
    return {
      rows: [],
      error: `The CSV needs a header row with a column for each level: ${levels.join(", ")}.`,
    };
  }
  const valueCols = levels.map((name) => {
    const at = header.indexOf(`${name.trim().toLowerCase()} value`);
    return at >= 0 ? at : null;
  });
  const extra = header.filter((h) => h && !/\svalue$/.test(h)).length > levels.length;
  return {
    rows: rows.slice(1).map((r, i) => ({
      cells: [
        ...cols.map((c) => r[c!] ?? ""),
        ...(extra ? extraCells(r, cols, valueCols) : []),
      ],
      values: valueCols.map((c) => (c === null ? undefined : r[c]?.trim() || undefined)),
      number: i + 2,
    })),
  };
}

/** Filled cells in columns that aren't a level or a value (too many). */
function extraCells(r: string[], cols: (number | null)[], valueCols: (number | null)[]) {
  const used = new Set([...cols, ...valueCols].filter((c): c is number => c !== null));
  return r.filter((cell, i) => !used.has(i) && cell.trim() !== "");
}

export const plural = (word: string, n: number) => {
  const w = word.trim().toLowerCase();
  if (n === 1) return w;
  if (/[^aeiou]y$/.test(w)) return `${w.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/.test(w)) return `${w}es`;
  return `${w}s`;
};

const fmt = (n: number) => n.toLocaleString("en-US");

/**
 * Pasted rows or a CSV file into a list's items, with the problems the
 * preview lists. Empty cells end a row at its last filled level; a row
 * with more values than levels, and a repeat under the same parent, are
 * skipped and reported.
 */
export function parseList(
  text: string,
  levels: string[],
  format: "paste" | "csv",
): ParsedList {
  let rows: Row[];
  if (format === "csv") {
    const parsed = rowsFromCsv(csvRows(text), levels);
    if (parsed.error) return { items: [], problems: [], skipped: 0, error: parsed.error };
    rows = parsed.rows;
  } else {
    rows = pastedRows(text).map((cells, i) => ({ cells, number: i + 1 }));
    // A pasted header row naming the levels isn't a choice (HF-118).
    const first = rows[0]?.cells.map((c) => c.trim().toLowerCase());
    if (
      first &&
      first.length >= levels.length &&
      levels.every((name, i) => first[i] === name.trim().toLowerCase())
    )
      rows = rows.slice(1);
  }
  return buildItems(rows, levels);
}

/** Rows of cells (and optional values) into items: see parseList. */
export function buildItems(rows: Row[], levels: string[]): ParsedList {
  const problems: string[] = [];
  let skipped = 0;
  const filled = rows.filter((r) => r.cells.some((c) => c.trim() !== ""));
  if (filled.length > MAX_LIST_ROWS) {
    return {
      items: [],
      problems: [],
      skipped: 0,
      error: `This list has more than ${fmt(MAX_LIST_ROWS)} rows.`,
    };
  }

  const items: ListItem[] = [];
  const known = new Map<string, ListItem>();
  const children = new Map<string, number>();
  // "sales" and "Sales" are the same parent (HF-118): matched without
  // case; the first spelling is kept.
  const keyOf = (path: string[], value: string) =>
    JSON.stringify([...path, value].map((v) => v.toLocaleLowerCase()));
  let position = 0;

  for (const row of filled) {
    const cells = row.cells.map((c) => c.trim());
    let last = cells.length - 1;
    while (last >= 0 && cells[last] === "") last -= 1;
    const used = cells.slice(0, last + 1);
    if (used.length > levels.length) {
      problems.push(
        `Row ${row.number} has ${used.length} values but this list has ${levels.length} levels.`,
      );
      skipped += 1;
      continue;
    }
    const gap = used.findIndex((c) => c === "");
    const path = gap === -1 ? used : used.slice(0, gap);
    // A choice with nothing above it: said, not dropped quietly (HF-118).
    if (gap !== -1) {
      problems.push(
        `Row ${row.number}: no ${(levels[gap] ?? "parent").trim().toLowerCase()}, skipped.`,
      );
      skipped += 1;
      continue;
    }
    if (!path.length) continue;
    if (path.some((c) => c.length > MAX_VALUE)) {
      problems.push(`Row ${row.number} has a value over ${MAX_VALUE} characters.`);
      skipped += 1;
      continue;
    }
    const values = path.map((label, i) => {
      const v = row.values?.[i];
      return v && v.length <= MAX_VALUE ? v : label;
    });
    // Under a parent already seen in another spelling: its own value.
    for (let i = 0; i < values.length - 1; i += 1) {
      const seen = known.get(keyOf(values.slice(0, i), values[i]));
      if (seen) values[i] = seen.value;
    }
    const leafKey = keyOf(values.slice(0, -1), values[values.length - 1]);
    if (known.has(leafKey) && path.length === levels.length) {
      const under = path.length > 1 ? ` under ${path[path.length - 2]}` : "";
      problems.push(
        `'${path[path.length - 1]}' appears twice${under}. The second was skipped.`,
      );
      skipped += 1;
      continue;
    }
    for (let i = 0; i < path.length; i += 1) {
      const parentPath = values.slice(0, i);
      const key = keyOf(parentPath, values[i]);
      if (known.has(key)) continue;
      const parentKey = JSON.stringify(parentPath);
      const count = (children.get(parentKey) ?? 0) + 1;
      if (count > MAX_UNDER_PARENT) {
        const where = i ? `under ${path[i - 1]}` : "at the top level";
        return {
          items: [],
          problems: [],
          skipped: 0,
          error: `More than ${fmt(MAX_UNDER_PARENT)} choices ${where}.`,
        };
      }
      children.set(parentKey, count);
      const item: ListItem = {
        level: i + 1,
        parentPath,
        value: values[i],
        label: path[i],
        position: position++,
      };
      known.set(key, item);
      items.push(item);
    }
  }
  // A choice above the last level with nothing under it (HF-118):
  // "Ops has no teams." It's kept; the form lets people move on.
  for (const it of items) {
    if (it.level >= levels.length) continue;
    const path = JSON.stringify([...it.parentPath, it.value]);
    if (
      !items.some(
        (c) => c.level === it.level + 1 && JSON.stringify(c.parentPath) === path,
      )
    )
      problems.push(`${it.label} has no ${plural(levels[it.level] ?? "choice", 2)}.`);
  }
  return { items, problems, skipped, error: null };
}

/** "3 products · 21 models" */
export function listCounts(items: Pick<ListItem, "level">[], levels: string[]): string {
  return levels
    .map((name, i) => {
      const n = items.filter((it) => it.level === i + 1).length;
      return `${fmt(n)} ${plural(name, n)}`;
    })
    .join(" · ");
}

export type PreviewNode = { label: string; count: number; first: string[]; more: number };

/** The preview's tree: each top-level choice, how many are under it and
 * the first few. */
export function previewTree(items: ListItem[], show = 4): PreviewNode[] {
  const top = items.filter((it) => it.level === 1);
  return top.map((t) => {
    const under = items.filter((it) => it.level === 2 && it.parentPath[0] === t.value);
    return {
      label: t.label,
      count: under.length,
      first: under.slice(0, show).map((u) => u.label),
      more: Math.max(0, under.length - show),
    };
  });
}

/** The list as a CSV: one row per path to a last choice (or to a choice
 * with nothing under it), plus "{Level} value" columns when values differ
 * from labels. Cells that a spreadsheet would run get a leading '. */
export function listToCsv(levels: string[], items: ListItem[]): string {
  const withValues = items.some((it) => it.value !== it.label);
  const byParent = new Map<string, ListItem[]>();
  for (const it of [...items].sort((a, b) => a.position - b.position)) {
    const key = JSON.stringify(it.parentPath);
    byParent.set(key, [...(byParent.get(key) ?? []), it]);
  }
  const lines: string[][] = [];
  const walk = (path: ListItem[]) => {
    const kids = byParent.get(JSON.stringify(path.map((p) => p.value))) ?? [];
    if (!kids.length && path.length) {
      lines.push([
        ...levels.map((_, i) => path[i]?.label ?? ""),
        ...(withValues ? levels.map((_, i) => path[i]?.value ?? "") : []),
      ]);
      return;
    }
    for (const kid of kids) walk([...path, kid]);
  };
  walk([]);
  const header = [...levels, ...(withValues ? levels.map((l) => `${l} value`) : [])];
  return [header, ...lines].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

// ---- Reports -------------------------------------------------------------------

export const TOP_CHOICES = 20;

/** A level's answers counted by label: the 20 most picked, then
 * "Others" (and typed-in answers as "Not listed"). */
export function topPicks(values: unknown[]): { label: string; count: number }[] {
  const counts = new Map<string, number>();
  let notListed = 0;
  for (const v of values) {
    if (!isChoicePick(v)) continue;
    if (v.notListed) notListed += 1;
    else counts.set(v.label, (counts.get(v.label) ?? 0) + 1);
  }
  const sorted = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const out = sorted.slice(0, TOP_CHOICES).map(([label, count]) => ({ label, count }));
  const rest = sorted.slice(TOP_CHOICES).reduce((n, [, c]) => n + c, 0);
  if (rest > 0) out.push({ label: "Others", count: rest });
  if (notListed > 0) out.push({ label: "Not listed", count: notListed });
  return out;
}

/** How a pick goes out to webhooks and integrations: `{value, label}`,
 * plus `not_listed: true` when it was typed in. Other answers as stored. */
export function outgoingAnswer(raw: unknown): unknown {
  if (!isChoicePick(raw)) return raw;
  return raw.notListed
    ? { value: raw.value, label: raw.label, not_listed: true }
    : { value: raw.value, label: raw.label };
}
