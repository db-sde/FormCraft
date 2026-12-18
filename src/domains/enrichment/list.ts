import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readSettings } from "./settings";

type Client = SupabaseClient<Database>;

/**
 * The responses table's company columns and filters (P3 spec 59): on
 * once the form enriches or has enriched responses; the sizes and
 * industries its responses have, to filter by. Read with the member's
 * own client (RLS: members read).
 */
export async function companyFilterChoices(
  supabase: Client,
  formId: string,
): Promise<{ on: boolean; sizes: string[]; industries: string[] }> {
  const [{ data: form }, { data: rows }] = await Promise.all([
    supabase.from("forms").select("enrichment").eq("id", formId).maybeSingle(),
    supabase
      .from("response_enrichments")
      .select("company_size, company_industry")
      .eq("form_id", formId)
      .eq("status", "enriched")
      .order("finished_at", { ascending: false })
      .limit(1000),
  ]);
  const sizes = new Set<string>();
  const industries = new Set<string>();
  for (const r of rows ?? []) {
    if (r.company_size) sizes.add(r.company_size);
    if (r.company_industry) industries.add(r.company_industry);
  }
  return {
    on: readSettings(form?.enrichment).on || (rows?.length ?? 0) > 0,
    sizes: [...sizes].sort(bySize),
    industries: [...industries].sort((a, b) => a.localeCompare(b)),
  };
}

/** "11 to 50" before "51 to 200": by the band's first number. */
export function bySize(a: string, b: string): number {
  const n = (s: string) => Number(s.replace(/,/g, "").match(/\d+/)?.[0] ?? Infinity);
  return n(a) - n(b) || a.localeCompare(b);
}
