import { z } from "zod";
import { buildItems, type ParsedList, type Row } from "./model";

/** A sheet list's columns (P3 spec 57): one per level, each with an
 * optional value column. Pure, for the refresh job and tests. */
export const SheetColumns = z.object({
  levels: z
    .array(
      z.object({
        label: z.string().min(1).max(100),
        value: z.string().min(1).max(100).optional(),
      }),
    )
    .min(2)
    .max(4),
});
export type SheetColumns = z.infer<typeof SheetColumns>;

/** A sheet's rows into a list's items. Repeats merge quietly. */
export function itemsFromTable(
  rows: Record<string, string>[],
  columns: SheetColumns,
  levels: string[],
): ParsedList {
  const asRows: Row[] = rows.map((r, i) => ({
    cells: columns.levels.map((c) => (r[c.label] ?? "").trim()),
    values: columns.levels.map((c) =>
      c.value ? (r[c.value] ?? "").trim() || undefined : undefined,
    ),
    number: i + 2,
  }));
  const parsed = buildItems(asRows, levels);
  return {
    ...parsed,
    problems: parsed.problems.filter((p) => !p.includes("appears twice")),
  };
}
