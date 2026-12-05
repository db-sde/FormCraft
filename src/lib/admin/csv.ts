/** CSV for staff exports. A cell that starts like a formula is quoted
 * with a leading apostrophe, so spreadsheets show it instead of running it. */
export function csvCell(v: unknown): string {
  let text = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv<T>(
  columns: readonly (readonly [string, (row: T) => unknown])[],
  rows: T[],
): string {
  return [
    columns.map(([title]) => csvCell(title)).join(","),
    ...rows.map((row) => columns.map(([, get]) => csvCell(get(row))).join(",")),
  ].join("\n");
}
