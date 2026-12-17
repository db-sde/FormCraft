import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { readTable, SheetLocator, SourceError } from "@/domains/sources/read";
import { MAX_LIST_ROWS } from "./model";
import { itemsFromTable, SheetColumns } from "./sheet-rows";

export { itemsFromTable, SheetColumns };
import { saveItems, type ListRow } from "./queries";

type Client = SupabaseClient<Database>;

/**
 * Lists from a Google Sheet (P3 spec 57), Pro and up like P2 spec 11's
 * sheet choices, through the same connection and reader: one column per
 * level (and optional value columns), rows with the same path merged,
 * refreshed every 15 minutes. A failed read keeps the last choices.
 */

export const SHEET_REFRESH_MS = 15 * 60_000;
export const SHEET_LISTS_PLAN = "Lists from Google Sheets are on Pro and up.";

export type SheetRefresh = { ok: true; items: number } | { ok: false; message: string };

export async function refreshSheetList(
  admin: Client,
  list: ListRow,
  options: { fetcher?: typeof fetch; now?: number } = {},
): Promise<SheetRefresh> {
  const now = options.now ?? Date.now();
  const next = new Date(now + SHEET_REFRESH_MS).toISOString();
  const failed = async (message: string) => {
    await admin
      .from("choice_lists")
      .update({
        last_error: message.slice(0, 500),
        failing_since: list.failing_since ?? new Date(now).toISOString(),
        next_refresh_at: next,
      })
      .eq("id", list.id);
    return { ok: false as const, message };
  };
  const locator = SheetLocator.safeParse(list.locator);
  const columns = SheetColumns.safeParse(list.columns);
  if (!locator.success || !columns.success)
    return failed("The sheet's settings are missing.");
  if (!list.connection_id)
    return failed("Connect Google Sheets again to refresh this list.");
  let rows: Record<string, string>[];
  try {
    const table = await readTable(
      admin,
      {
        provider: "google_sheets",
        connection_id: list.connection_id,
        locator: locator.data,
      },
      { max: MAX_LIST_ROWS + 1, fetcher: options.fetcher },
    );
    rows = table.rows;
  } catch (error) {
    return failed(
      error instanceof SourceError ? error.message : "Couldn't read the sheet.",
    );
  }
  const parsed = itemsFromTable(rows, columns.data, list.levels);
  if (parsed.error) return failed(parsed.error);
  if (!parsed.items.length) return failed("The sheet has no rows in those columns.");
  const count = await saveItems(admin, list.id, parsed.items).catch(() => null);
  if (count === null) return failed("Couldn't save the sheet's rows.");
  await admin
    .from("choice_lists")
    .update({
      refreshed_at: new Date(now).toISOString(),
      next_refresh_at: next,
      last_error: null,
      failing_since: null,
    })
    .eq("id", list.id);
  return { ok: true, items: count };
}

/** The cron's share: due sheet lists, a few at a time. A plan without
 * sheet lists stops refreshing them (the choices stay). */
export async function refreshDueSheetLists(
  admin: Client,
  options: { limit?: number; now?: number; fetcher?: typeof fetch } = {},
): Promise<number> {
  const now = options.now ?? Date.now();
  const { data: due } = await admin
    .from("choice_lists")
    .select("*")
    .eq("source", "sheet")
    .eq("paused", false)
    .lte("next_refresh_at", new Date(now).toISOString())
    .order("next_refresh_at")
    .limit(options.limit ?? 10);
  let done = 0;
  const plans = new Map<string, boolean>();
  for (const list of due ?? []) {
    if (!plans.has(list.workspace_id)) {
      const plan = await getWorkspacePlan(admin, list.workspace_id).catch(() => null);
      plans.set(list.workspace_id, Boolean(plan?.entitlements.data_lookups));
    }
    if (!plans.get(list.workspace_id)) {
      await admin
        .from("choice_lists")
        .update({ next_refresh_at: new Date(now + 60 * 60_000).toISOString() })
        .eq("id", list.id);
      continue;
    }
    await refreshSheetList(admin, list, options);
    done += 1;
  }
  return done;
}
