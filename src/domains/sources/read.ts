import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/lib/supabase/database.types";
import {
  getConnection,
  usableTokens,
  type Connection,
} from "@/domains/connectors/framework";
import { apiUrl } from "@/domains/connectors/providers/keyed";

type Client = SupabaseClient<Database>;

/**
 * Reading a Google Sheet tab or an Airtable table (P2 spec 11) through a
 * workspace's connection. Only the server reads; tokens never leave it.
 * Every reader returns rows keyed by the column's header text (Sheets) or
 * field name (Airtable), as text.
 */

export type SourceProvider = "google_sheets" | "airtable";

export const SheetLocator = z.object({
  spreadsheetId: z.string().regex(/^[A-Za-z0-9_-]{20,100}$/),
  sheetTitle: z.string().min(1).max(100),
});
export const AirtableLocator = z.object({
  baseId: z.string().regex(/^app[A-Za-z0-9]{14}$/),
  tableId: z.string().regex(/^tbl[A-Za-z0-9]{14}$/),
});
export type Locator = z.infer<typeof SheetLocator> | z.infer<typeof AirtableLocator>;

export function locatorFor(provider: SourceProvider, raw: unknown) {
  return provider === "google_sheets"
    ? SheetLocator.safeParse(raw)
    : AirtableLocator.safeParse(raw);
}

/** The id in a pasted Google Sheets link (or a bare id). */
export function spreadsheetIdFrom(raw: string): string | null {
  const text = raw.trim();
  const m =
    /docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{20,100})/.exec(text);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{20,100}$/.test(text) ? text : null;
}

/** Why a read failed, worded for the owner. `kind` decides what happens:
 * access problems keep the snapshot and email the owner; `slow_down`
 * just tries again later. */
export class SourceError extends Error {
  constructor(
    message: string,
    readonly kind: "access" | "missing" | "slow_down" | "failed",
    readonly retryAfterMs = 0,
  ) {
    super(message);
  }
}

export type Table = { headers: string[]; rows: Record<string, string>[] };

const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";
const AIRTABLE = "https://api.airtable.com/v0";
const TIMEOUT_MS = 15_000;

async function token(admin: Client, connectionId: string | null, fetcher: typeof fetch) {
  const connection: Connection | null = connectionId
    ? await getConnection(admin, connectionId)
    : null;
  if (!connection || connection.status !== "ok")
    throw new SourceError("The connection needs reconnecting.", "access");
  try {
    await usableTokens(admin, connection, fetcher);
  } catch {
    throw new SourceError("The connection needs reconnecting.", "access");
  }
  return connection.tokens.accessToken;
}

async function getJson(
  fetcher: typeof fetch,
  url: string,
  accessToken: string,
  options: { timeoutMs?: number; app: string },
): Promise<unknown> {
  let res: Response;
  try {
    res = await fetcher(apiUrl(url), {
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
      signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = (error as Error).name === "TimeoutError";
    throw new SourceError(
      timedOut
        ? `${options.app} took too long to answer.`
        : `Couldn't reach ${options.app}.`,
      "failed",
    );
  }
  const body = await res.text();
  let data: unknown = null;
  try {
    data = body ? JSON.parse(body) : null;
  } catch {
    data = null;
  }
  if (res.ok) return data;
  if (res.status === 401 || res.status === 403)
    throw new SourceError(
      options.app === "Airtable"
        ? "Airtable refused access. Reconnect Airtable, or check the base is shared with it."
        : "Google refused access. The sheet's sharing may have changed: reconnect, or check you can still open it.",
      "access",
    );
  if (res.status === 404)
    throw new SourceError(
      options.app === "Airtable"
        ? "The table was deleted, or Haikuform can't see it."
        : "The spreadsheet or tab was deleted, or renamed.",
      "missing",
    );
  if (res.status === 429)
    // Airtable asks for 30 seconds; Google for a short wait.
    throw new SourceError(`${options.app} asked us to slow down.`, "slow_down", 30_000);
  // Google answers 400 for a tab that doesn't exist.
  if (res.status === 400 && options.app === "Google Sheets")
    throw new SourceError("The tab was renamed or deleted. Pick it again.", "missing");
  throw new SourceError(
    `${options.app} answered ${res.status}. Trying again later.`,
    "failed",
  );
}

// ---- Google Sheets ----------------------------------------------------------

const quoteTab = (title: string) => `'${title.replace(/'/g, "''")}'`;

export async function sheetTabs(
  admin: Client,
  connectionId: string,
  spreadsheetId: string,
  fetcher: typeof fetch = fetch,
): Promise<{ title: string; spreadsheetTitle: string }[]> {
  const t = await token(admin, connectionId, fetcher);
  const data = (await getJson(
    fetcher,
    `${SHEETS}/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties.title`,
    t,
    { app: "Google Sheets" },
  )) as {
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  };
  const spreadsheetTitle = data?.properties?.title ?? "Spreadsheet";
  return (data?.sheets ?? [])
    .map((s) => s.properties?.title)
    .filter((x): x is string => Boolean(x))
    .map((title) => ({ title, spreadsheetTitle }));
}

async function sheetValues(
  fetcher: typeof fetch,
  accessToken: string,
  spreadsheetId: string,
  range: string,
  timeoutMs?: number,
): Promise<string[][]> {
  const data = (await getJson(
    fetcher,
    `${SHEETS}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE&majorDimension=ROWS`,
    accessToken,
    { app: "Google Sheets", timeoutMs },
  )) as { values?: unknown[][] };
  return (data?.values ?? []).map((row) => row.map((v) => (v == null ? "" : String(v))));
}

function toTable(values: string[][]): Table {
  const [head = [], ...rest] = values;
  const headers = head.map((h) => h.trim());
  const rows = rest.map((r) => {
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      if (h && !(h in row)) row[h] = (r[i] ?? "").trim();
    });
    return row;
  });
  return { headers: headers.filter(Boolean), rows };
}

// ---- Airtable ---------------------------------------------------------------

/** Airtable allows 5 requests a second per base: calls to one base wait
 * their turn (in this server; a 429 backs off for 30 seconds). */
const nextSlot = new Map<string, number>();
async function airtableTurn(baseId: string) {
  const now = Date.now();
  const at = Math.max(now, nextSlot.get(baseId) ?? 0);
  nextSlot.set(baseId, at + 210);
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

function airtableText(value: unknown): string {
  if (value == null) return "";
  if (Array.isArray(value)) return value.map(airtableText).filter(Boolean).join(", ");
  if (typeof value === "object") {
    const v = value as { name?: unknown; email?: unknown; url?: unknown };
    return String(v.name ?? v.email ?? v.url ?? "");
  }
  return String(value);
}

/** Text for a formula: Airtable strings are in double or single quotes,
 * with backslash escapes. */
export function airtableString(text: string): string {
  return `'${text.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

/** A field name inside a formula: {Name}, with } escaped. */
export function airtableField(name: string): string {
  return `{${name.replace(/}/g, "\\}")}}`;
}

async function airtableRecords(
  fetcher: typeof fetch,
  accessToken: string,
  locator: z.infer<typeof AirtableLocator>,
  options: { fields?: string[]; formula?: string; max: number; timeoutMs?: number },
): Promise<Record<string, string>[]> {
  const rows: Record<string, string>[] = [];
  let offset: string | undefined;
  do {
    const q = new URLSearchParams({ pageSize: String(Math.min(100, options.max)) });
    for (const f of options.fields ?? []) q.append("fields[]", f);
    if (options.formula) q.set("filterByFormula", options.formula);
    if (options.max <= 100) q.set("maxRecords", String(options.max));
    if (offset) q.set("offset", offset);
    await airtableTurn(locator.baseId);
    const data = (await getJson(
      fetcher,
      `${AIRTABLE}/${locator.baseId}/${locator.tableId}?${q}`,
      accessToken,
      { app: "Airtable", timeoutMs: options.timeoutMs },
    )) as { records?: { fields?: Record<string, unknown> }[]; offset?: string };
    for (const r of data?.records ?? []) {
      const row: Record<string, string> = {};
      for (const [k, v] of Object.entries(r.fields ?? {}))
        row[k] = airtableText(v).trim();
      rows.push(row);
    }
    offset = data?.offset;
  } while (offset && rows.length < options.max);
  return rows.slice(0, options.max);
}

/** An Airtable table's field names, in order (for the column pickers). */
export async function airtableFields(
  admin: Client,
  connectionId: string,
  locator: z.infer<typeof AirtableLocator>,
  fetcher: typeof fetch = fetch,
): Promise<string[]> {
  const t = await token(admin, connectionId, fetcher);
  const data = (await getJson(
    fetcher,
    `${AIRTABLE}/meta/bases/${locator.baseId}/tables`,
    t,
    { app: "Airtable" },
  )) as { tables?: { id: string; fields?: { name: string }[] }[] };
  const table = (data?.tables ?? []).find((x) => x.id === locator.tableId);
  if (!table)
    throw new SourceError("The table was deleted, or Haikuform can't see it.", "missing");
  return (table.fields ?? []).map((f) => f.name);
}

// ---- Both -------------------------------------------------------------------

/** The whole tab or table, up to `max` rows (choices). The condition is
 * applied by the caller, the same way for both. */
export async function readTable(
  admin: Client,
  source: { provider: SourceProvider; connection_id: string | null; locator: unknown },
  options: { max: number; fields?: string[]; formula?: string; fetcher?: typeof fetch },
): Promise<Table> {
  const fetcher = options.fetcher ?? fetch;
  const t = await token(admin, source.connection_id, fetcher);
  if (source.provider === "google_sheets") {
    const loc = SheetLocator.parse(source.locator);
    const values = await sheetValues(
      fetcher,
      t,
      loc.spreadsheetId,
      // Whole rows, every column.
      `${quoteTab(loc.sheetTitle)}!1:${options.max + 1}`,
    );
    return toTable(values);
  }
  const loc = AirtableLocator.parse(source.locator);
  const rows = await airtableRecords(fetcher, t, loc, {
    fields: options.fields,
    formula: options.formula,
    max: options.max,
  });
  const headers = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return { headers, rows };
}

/** Column headers only (the pickers): the first row of a tab, or the
 * table's field names. */
export async function readHeaders(
  admin: Client,
  source: { provider: SourceProvider; connection_id: string | null; locator: unknown },
  fetcher: typeof fetch = fetch,
): Promise<string[]> {
  if (source.provider === "airtable") {
    return airtableFields(
      admin,
      source.connection_id ?? "",
      AirtableLocator.parse(source.locator),
      fetcher,
    );
  }
  const t = await token(admin, source.connection_id, fetcher);
  const loc = SheetLocator.parse(source.locator);
  const values = await sheetValues(
    fetcher,
    t,
    loc.spreadsheetId,
    `${quoteTab(loc.sheetTitle)}!1:1`,
  );
  return (values[0] ?? []).map((h) => h.trim()).filter(Boolean);
}

/** Column letter(s) for a 0-based index: 0 → A, 26 → AA. */
export function columnLetter(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** The key column of a tab, cached 60 seconds per tab (prefill: no row
 * search in the Sheets API, so the column finds the row). */
const keyColumns = new Map<string, { at: number; headers: string[]; keys: string[] }>();

/**
 * One row whose `column` matches `key` (trimmed, ignoring case), with only
 * the `wanted` columns. Null when no row matches.
 */
export async function lookupRow(
  admin: Client,
  source: { provider: SourceProvider; connection_id: string | null; locator: unknown },
  column: string,
  key: string,
  wanted: string[],
  options: { timeoutMs: number; fetcher?: typeof fetch },
): Promise<Record<string, string> | null> {
  const fetcher = options.fetcher ?? fetch;
  const t = await token(admin, source.connection_id, fetcher);
  const needle = key.trim().toLowerCase();
  if (source.provider === "airtable") {
    const loc = AirtableLocator.parse(source.locator);
    const [row] = await airtableRecords(fetcher, t, loc, {
      fields: [...new Set([column, ...wanted])],
      formula: `LOWER(TRIM(${airtableField(column)}&''))=${airtableString(needle)}`,
      max: 1,
      timeoutMs: options.timeoutMs,
    });
    if (!row) return null;
    return pick(row, wanted);
  }
  const loc = SheetLocator.parse(source.locator);
  const cacheKey = `${source.connection_id}:${loc.spreadsheetId}:${loc.sheetTitle}:${column}`;
  let cached = keyColumns.get(cacheKey);
  if (!cached || Date.now() - cached.at > 60_000) {
    const head = await sheetValues(
      fetcher,
      t,
      loc.spreadsheetId,
      `${quoteTab(loc.sheetTitle)}!1:1`,
      options.timeoutMs,
    );
    const headers = (head[0] ?? []).map((h) => h.trim());
    const index = headers.indexOf(column);
    if (index < 0)
      throw new SourceError(
        `The column "${column}" isn't in the sheet any more.`,
        "missing",
      );
    const letter = columnLetter(index);
    const col = await sheetValues(
      fetcher,
      t,
      loc.spreadsheetId,
      `${quoteTab(loc.sheetTitle)}!${letter}:${letter}`,
      options.timeoutMs,
    );
    cached = {
      at: Date.now(),
      headers,
      keys: col.map((r) => (r[0] ?? "").trim().toLowerCase()),
    };
    keyColumns.set(cacheKey, cached);
    if (keyColumns.size > 500) keyColumns.delete(keyColumns.keys().next().value!);
  }
  // Row 1 is the headers.
  const at = cached.keys.findIndex((k, i) => i > 0 && k === needle);
  if (at < 0) return null;
  const rowNumber = at + 1;
  const values = await sheetValues(
    fetcher,
    t,
    loc.spreadsheetId,
    // Every column with a header (not just A to Z).
    `${quoteTab(loc.sheetTitle)}!A${rowNumber}:${columnLetter(Math.max(cached.headers.length - 1, 0))}${rowNumber}`,
    options.timeoutMs,
  );
  const row: Record<string, string> = {};
  cached.headers.forEach((h, i) => {
    if (h && !(h in row)) row[h] = (values[0]?.[i] ?? "").trim();
  });
  return pick(row, wanted);
}

function pick(row: Record<string, string>, wanted: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const w of wanted) if (w in row) out[w] = row[w];
  return out;
}

/** For tests: forget cached key columns and Airtable turns. */
export function resetSourceCaches() {
  keyColumns.clear();
  nextSlot.clear();
}
