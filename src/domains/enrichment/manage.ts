import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { saveConnection } from "@/domains/connectors/framework";
import { keyEnding, keyProblem, PROVIDER_INFO, testKey } from "./providers";
import {
  DEFAULT_MONTHLY_LIMIT,
  isProvider,
  monthKey,
  PROVIDERS,
  readCompany,
  type CompanyData,
  type Provider,
} from "./settings";

type Client = SupabaseClient<Database>;

/**
 * Lead enrichment's settings-page reads and the owner's keys (P3 spec
 * 59). Keys are saved as workspace connections (provider 'apollo',
 * 'peopledatalabs' or 'hunter'), encrypted, after one test lookup of
 * haikuform.com; the page only ever sees the last four characters.
 */

export type KeyState = {
  provider: Provider;
  /** "ok": works; "invalid": needs attention. */
  status: "ok" | "invalid";
  ending: string | null;
};

/** The workspace's enrichment keys, as members may see them. */
export async function keyStates(
  supabase: Client,
  workspaceId: string,
): Promise<KeyState[]> {
  const { data } = await supabase.rpc("connector_status", {
    p_workspace_id: workspaceId,
  });
  return (data ?? [])
    .filter((c) => isProvider(c.provider) && c.user_id === null && c.status !== "revoked")
    .map((c) => ({
      provider: c.provider as Provider,
      status: c.status === "ok" ? "ok" : "invalid",
      ending:
        typeof (c.settings as { keyEnding?: unknown } | null)?.keyEnding === "string"
          ? ((c.settings as { keyEnding: string }).keyEnding ?? null)
          : null,
    }));
}

export type UsageOverview = {
  /** The workspace's monthly provider-lookup limit (all its forms). */
  limit: number;
  used: number;
  cacheHits: number;
  websiteLookups: number;
  balance: { provider: Provider; credits: number; checkedAt: string | null } | null;
  outOfCredits: Provider | null;
  results: { enriched: number; notFound: number; skippedFree: number };
};

/** "Credits this month" and "Results this month" (members read). */
export async function usageOverview(
  supabase: Client,
  workspaceId: string,
  now: number,
): Promise<UsageOverview> {
  const month = monthKey(now);
  const since = `${month}T00:00:00Z`;
  const count = (q: PromiseLike<{ count: number | null }>) => q.then((r) => r.count ?? 0);
  const base = () =>
    supabase
      .from("response_enrichments")
      .select("response_id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .gte("finished_at", since);
  const [
    { data: usage },
    { data: lastBalance },
    { data: ws },
    enriched,
    notFound,
    skippedFree,
  ] = await Promise.all([
    supabase
      .from("enrichment_usage")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("month", month)
      .maybeSingle(),
    // The provider's balance carries over the 1st: the last one read.
    supabase
      .from("enrichment_usage")
      .select("provider_balance, balance_provider, balance_checked_at")
      .eq("workspace_id", workspaceId)
      .not("provider_balance", "is", null)
      .order("month", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("workspaces")
      .select("enrichment_monthly_limit")
      .eq("id", workspaceId)
      .maybeSingle(),
    count(base().eq("status", "enriched")),
    count(base().eq("status", "not_found")),
    count(
      base().eq("status", "skipped").in("reason", ["free_domain", "disposable_domain"]),
    ),
  ]);
  return {
    limit: ws?.enrichment_monthly_limit ?? DEFAULT_MONTHLY_LIMIT,
    used: usage?.provider_lookups ?? 0,
    cacheHits: usage?.cache_hits ?? 0,
    websiteLookups: usage?.website_lookups ?? 0,
    balance:
      lastBalance?.provider_balance != null && isProvider(lastBalance.balance_provider)
        ? {
            provider: lastBalance.balance_provider,
            credits: lastBalance.provider_balance,
            checkedAt: lastBalance.balance_checked_at,
          }
        : null,
    outOfCredits: isProvider(usage?.out_of_credits_provider)
      ? (usage!.out_of_credits_provider as Provider)
      : null,
    results: { enriched, notFound, skippedFree },
  };
}

export type ConnectResult =
  { ok: true; ending: string; balance: number | null } | { ok: false; message: string };

/** Saves an owner's key after one test lookup (haikuform.com). */
export async function connectKey(
  admin: Client,
  input: { workspaceId: string; userId: string; provider: string; key: string },
  fetcher: typeof fetch = fetch,
): Promise<ConnectResult> {
  if (!isProvider(input.provider)) return { ok: false, message: "Pick a provider." };
  const problem = keyProblem(input.key);
  if (problem) return { ok: false, message: problem };
  const key = input.key.trim();
  const tested = await testKey(input.provider, key, fetcher);
  if (!tested.ok) return tested;
  const ending = keyEnding(key);
  await saveConnection(admin, {
    workspaceId: input.workspaceId,
    userId: null,
    provider: input.provider,
    tokens: { accessToken: "", extra: { apiKey: key } },
    label: `${PROVIDER_INFO[input.provider].label} key ending ${ending}`,
    settings: { keyEnding: ending },
    createdBy: input.userId,
  });
  const month = monthKey(Date.now());
  await admin
    .from("enrichment_usage")
    .upsert(
      { workspace_id: input.workspaceId, month },
      { onConflict: "workspace_id,month", ignoreDuplicates: true },
    );
  await admin
    .from("enrichment_usage")
    .update({
      out_of_credits_provider: tested.balance === 0 ? input.provider : null,
      out_of_credits_at: tested.balance === 0 ? new Date().toISOString() : null,
      ...(tested.balance !== null
        ? {
            provider_balance: tested.balance,
            balance_provider: input.provider,
            balance_checked_at: new Date().toISOString(),
          }
        : {}),
    })
    .eq("workspace_id", input.workspaceId)
    .eq("month", month);
  return { ok: true, ending, balance: tested.balance };
}

/** Deletes the workspace's key for a provider (the secret goes with it). */
export async function removeKey(admin: Client, workspaceId: string, provider: string) {
  if (!isProvider(provider)) return false;
  const { data } = await admin
    .from("connector_connections")
    .delete()
    .eq("workspace_id", workspaceId)
    .eq("provider", provider)
    .is("user_id", null)
    .select("id");
  return (data?.length ?? 0) > 0;
}

export { PROVIDERS };

/** A response's enrichment as the response pages show it. */
export type EnrichmentView = {
  status: string;
  reason: string | null;
  domain: string | null;
  source: string | null;
  finishedAt: string | null;
  data: CompanyData | null;
};

export async function responseEnrichment(
  supabase: Client,
  responseId: string,
): Promise<EnrichmentView | null> {
  const { data } = await supabase
    .from("response_enrichments")
    .select("status, reason, domain, source, data, finished_at")
    .eq("response_id", responseId)
    .maybeSingle();
  return data
    ? {
        status: data.status,
        reason: data.reason,
        domain: data.domain,
        source: data.source,
        finishedAt: data.finished_at,
        data: readCompany(data.data),
      }
    : null;
}
