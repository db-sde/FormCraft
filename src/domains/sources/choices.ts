import { createHash } from "node:crypto";
import { z } from "zod";

/**
 * Choices from a sheet (P2 spec 11), the pure part: turning a tab or table
 * into a question's options. Shared by the refresh job and the builder's
 * preview, and tested on its own.
 *
 * Answers to choice questions are option ids. An option from a sheet gets
 * an id made from its value, so the same row always gives the same id:
 * the value itself when it's already id-shaped (an id column such as
 * "PU-001"), else a readable slug of it with a short hash.
 */

export const MAX_SOURCE_OPTIONS = 5000;
export const DEFAULT_SOURCE_LIMIT = 1000;
/** Above this many options a question becomes a searchable dropdown. */
export const SEARCHABLE_FROM = 300;

const Column = z.string().trim().min(1).max(100);

export const ChoiceMapping = z.object({
  labelColumn: Column,
  /** Null: the label is the value too. */
  valueColumn: Column.nullable().default(null),
  where: z
    .object({
      column: Column,
      op: z.enum(["equals", "not_empty"]),
      value: z.string().trim().max(200).default(""),
    })
    .nullable()
    .default(null),
  sort: z.enum(["sheet", "az"]).default("sheet"),
  limit: z.number().int().min(1).max(MAX_SOURCE_OPTIONS).default(DEFAULT_SOURCE_LIMIT),
});
export type ChoiceMapping = z.infer<typeof ChoiceMapping>;

export const REFRESH_MS = { "15m": 15 * 60_000, "1h": 60 * 60_000 } as const;
export type Refresh = "15m" | "1h" | "manual";

export type SourceOption = { id: string; value: string; label: string };

const ID = /^[A-Za-z0-9_-]{1,64}$/;

export function optionIdFor(value: string): string {
  if (ID.test(value)) return value;
  const hash = createHash("sha256").update(value).digest("hex").slice(0, 8);
  const slug = value
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug ? `${slug}-${hash}` : `opt-${hash}`;
}

export class MappingError extends Error {}

/** Whether a row passes "Only rows where": trimmed, ignoring case. */
export function rowMatches(row: Record<string, string>, where: ChoiceMapping["where"]) {
  if (!where) return true;
  const cell = (row[where.column] ?? "").trim();
  if (where.op === "not_empty") return cell !== "";
  return cell.toLowerCase() === where.value.trim().toLowerCase();
}

/**
 * The options a table gives: filtered, the first of each value kept
 * (duplicates counted), sorted, cut to the limit. A column the mapping
 * names that isn't in the table is an error: the header was renamed.
 */
export function buildSnapshot(
  table: { headers: string[]; rows: Record<string, string>[] },
  mapping: ChoiceMapping,
): { options: SourceOption[]; skipped: number; total: number } {
  const missing = [mapping.labelColumn, mapping.valueColumn, mapping.where?.column].find(
    (c) => c && !table.headers.includes(c),
  );
  if (missing)
    throw new MappingError(
      `The column "${missing}" isn't in the sheet any more. Pick the column again.`,
    );
  const seenValues = new Set<string>();
  const seenIds = new Set<string>();
  let skipped = 0;
  let options: SourceOption[] = [];
  for (const row of table.rows) {
    if (!rowMatches(row, mapping.where)) continue;
    const label = (row[mapping.labelColumn] ?? "").trim().slice(0, 500);
    const value = (row[mapping.valueColumn ?? mapping.labelColumn] ?? "")
      .trim()
      .slice(0, 500);
    if (!label || !value) continue;
    const id = optionIdFor(value);
    if (seenValues.has(value) || seenIds.has(id)) {
      skipped += 1;
      continue;
    }
    seenValues.add(value);
    seenIds.add(id);
    options.push({ id, value, label });
  }
  if (mapping.sort === "az")
    options = [...options].sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: "base" }),
    );
  const total = options.length;
  return { options: options.slice(0, mapping.limit), skipped, total };
}

/** The most options each question type keeps in the form itself (its
 * draft copy, which logic and the builder use); respondents get the
 * whole snapshot. */
export function draftOptionCap(type: string, layout?: string): number {
  if (type === "dropdown") return 200;
  if (type === "multi_select") return layout === "dropdown" ? 1000 : 100;
  return 100;
}

export function readSnapshot(raw: unknown): SourceOption[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (o): o is SourceOption =>
      !!o &&
      typeof o === "object" &&
      typeof (o as SourceOption).id === "string" &&
      typeof (o as SourceOption).label === "string",
  );
}
