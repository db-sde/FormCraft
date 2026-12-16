import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/**
 * The log of blocked visits (P3 spec 54, screen geo-01): the last 30
 * days by country (top 5, then "Other") and the 20 latest rows. Read as
 * the signed-in member (the log's own policy decides).
 */

type Client = SupabaseClient<Database>;
export const KEEP_DAYS = 30;

export type BlockRow = {
  createdAt: string;
  country: string;
  kind: "view" | "submit" | "phone";
  device: "phone" | "computer" | "other";
};

export type BlockLog = {
  total: number;
  /** Top five countries, then "Other" (code "··") for the rest. */
  byCountry: { country: string; blocked: number }[];
  recent: BlockRow[];
};

export const BLOCK_KIND_LABELS: Record<BlockRow["kind"], string> = {
  view: "Opened the form",
  submit: "Tried to submit",
  phone: "Phone number",
};

export const DEVICE_LABELS: Record<BlockRow["device"], string> = {
  phone: "Phone",
  computer: "Computer",
  other: "Other",
};

function since(): string {
  return new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export async function countryBlockLog(
  supabase: Client,
  formId: string,
): Promise<BlockLog> {
  const [{ data: summary, error: summaryError }, { data: rows, error: rowsError }] =
    await Promise.all([
      supabase.rpc("country_block_summary", { p_form_id: formId }),
      supabase
        .from("geo_blocks")
        .select("created_at, country, kind, device")
        .eq("form_id", formId)
        .gte("created_at", since())
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
  if (summaryError) throw summaryError;
  if (rowsError) throw rowsError;
  const counts = (summary ?? []).map((s) => ({
    country: s.country,
    blocked: Number(s.blocked),
  }));
  const total = counts.reduce((sum, c) => sum + c.blocked, 0);
  const top = counts.slice(0, 5);
  const rest = counts.slice(5).reduce((sum, c) => sum + c.blocked, 0);
  return {
    total,
    byCountry: rest > 0 ? [...top, { country: "··", blocked: rest }] : top,
    recent: (rows ?? []).map((r) => ({
      createdAt: r.created_at,
      country: r.country,
      kind: r.kind as BlockRow["kind"],
      device: r.device as BlockRow["device"],
    })),
  };
}

/** Every row of the last 30 days, newest first, for the CSV. */
export async function countryBlockRows(supabase: Client, formId: string) {
  const { data, error } = await supabase
    .from("geo_blocks")
    .select("created_at, country, kind, device")
    .eq("form_id", formId)
    .gte("created_at", since())
    .order("created_at", { ascending: false })
    .limit(10_000);
  if (error) throw error;
  return data ?? [];
}

/** Blocked visits a day, for the form's analytics ("Blocked by country"). */
export async function blockedByCountry(
  supabase: Client,
  formId: string,
  since: Date | null,
): Promise<number> {
  let query = supabase.from("geo_block_days").select("blocked").eq("form_id", formId);
  if (since) query = query.gte("day", since.toISOString().slice(0, 10));
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).reduce((sum, d) => sum + d.blocked, 0);
}

/** The retention job: rows past 30 days go. */
export async function purgeOldCountryBlocks(admin: Client): Promise<{ deleted: number }> {
  const { count, error } = await admin
    .from("geo_blocks")
    .delete({ count: "exact" })
    .lt("created_at", since());
  if (error) throw error;
  return { deleted: count ?? 0 };
}
