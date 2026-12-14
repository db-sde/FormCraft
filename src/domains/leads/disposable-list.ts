import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

/**
 * The throwaway-domain list (P2 spec 5), refreshed weekly from the
 * maintained open list "disposable-email-domains" on GitHub. Our own
 * additions (source 'haikuform') are never touched; domains that drop
 * off the open list are removed from ours. Run from the operations job.
 */

export const DISPOSABLE_SOURCE = "disposable-email-domains";
export const DISPOSABLE_LIST_URL =
  "https://raw.githubusercontent.com/disposable-email-domains/disposable-email-domains/main/disposable_email_blocklist.conf";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const DOMAIN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** When the open list was last loaded, or null if never. */
async function lastRefresh(admin: Client): Promise<Date | null> {
  const { data } = await admin
    .from("email_domain_lists")
    .select("updated_at")
    .eq("source", DISPOSABLE_SOURCE)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? new Date(data.updated_at) : null;
}

export async function refreshDisposableList(
  admin: Client,
  options: { fetch?: typeof fetch; url?: string; now?: Date; force?: boolean } = {},
): Promise<{ refreshed: boolean; count?: number }> {
  const now = options.now ?? new Date();
  const last = await lastRefresh(admin);
  if (!options.force && last && now.getTime() - last.getTime() < WEEK_MS) {
    return { refreshed: false };
  }
  const res = await (options.fetch ?? fetch)(
    options.url ?? process.env.DISPOSABLE_DOMAINS_URL ?? DISPOSABLE_LIST_URL,
    { signal: AbortSignal.timeout(20_000) },
  );
  if (!res.ok) throw new Error(`disposable list: HTTP ${res.status}`);
  const domains = [
    ...new Set(
      (await res.text())
        .split(/\r?\n/)
        .map((line) => line.trim().toLowerCase())
        .filter((line) => line && !line.startsWith("#") && DOMAIN.test(line)),
    ),
  ];
  // A list that came back nearly empty is a broken download, not news.
  if (domains.length < 100)
    throw new Error(`disposable list: only ${domains.length} domains`);

  const stamp = now.toISOString();
  // Ours (and free providers) win: those rows are left alone.
  const { data: ours } = await admin
    .from("email_domain_lists")
    .select("domain")
    .neq("source", DISPOSABLE_SOURCE)
    .in("kind", ["disposable", "free"]);
  const keep = new Set((ours ?? []).map((r) => r.domain));
  const rows = domains
    .filter((d) => !keep.has(d))
    .map((domain) => ({
      domain,
      kind: "disposable",
      source: DISPOSABLE_SOURCE,
      updated_at: stamp,
    }));
  for (let i = 0; i < rows.length; i += 1000) {
    const { error } = await admin
      .from("email_domain_lists")
      .upsert(rows.slice(i, i + 1000), { onConflict: "domain" });
    if (error) throw error;
  }
  // Gone from the open list: gone from ours.
  const { error: pruneError } = await admin
    .from("email_domain_lists")
    .delete()
    .eq("source", DISPOSABLE_SOURCE)
    .lt("updated_at", stamp);
  if (pruneError) throw pruneError;
  return { refreshed: true, count: rows.length };
}
