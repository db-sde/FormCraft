import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { parseFormSchema } from "@/domains/forms/schema";
import { domainAndParents } from "@/domains/leads/checks";
import { findConnection, markConnection } from "@/domains/connectors/framework";
import { keyValue } from "@/domains/connectors/providers/keyed";
import { adminEmails } from "@/domains/connectors/upkeep";
import { defaultSender, type Send } from "@/domains/notifications/mailer";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { reportError } from "@/lib/observability/report";
import { SQL_NULL } from "@/lib/supabase/sql-null";
import { emailDomain, kindFromRows, registrableDomain } from "./domains";
import {
  checkBalance,
  lookupCompany,
  PROVIDER_INFO,
  type LookupOutcome,
} from "./providers";
import { downloadLogo, readWebsite, type ReaderDeps } from "./website";
import {
  CACHE_FOUND_MS,
  CACHE_NOT_FOUND_MS,
  DEFAULT_MONTHLY_LIMIT,
  emailFromAnswer,
  enrichmentPayload,
  fillGaps,
  hasCompany,
  isProvider,
  keepDetails,
  pausedText,
  pickEmailQuestion,
  readCompany,
  readSettings,
  resetDay,
  RETRY_MINUTES,
  SOURCE_LABEL,
  WARN_AT,
  WEBSITE_MONTHLY_CAP,
  type CompanyData,
  type EnrichmentSettings,
  type Provider,
  type Source,
} from "./settings";

type Client = SupabaseClient<Database>;
type Row = Database["public"]["Tables"]["response_enrichments"]["Row"];

/**
 * Lead enrichment's server side (P3 spec 59). After a submit:
 *
 * 1. `startEnrichment` records one row per response: skipped at once (no
 *    valid email, a free or throwaway domain, no lookup counted), or
 *    pending: the job.
 * 2. The job (`runEnrichmentNow` right after the submit, else the
 *    connectors cron) reads the workspace's cache (30 days found, 7 not),
 *    else takes the domain's lease, reserves a lookup against the month's
 *    limit and asks the provider (6 seconds), filling gaps from the
 *    company's own website. 401: the key needs attention; 402/429 out of
 *    credits: said on the settings page. Network errors retry at 1 and 5
 *    minutes.
 * 3. The answer is stored on the response and in the cache, and waiting
 *    deliveries get it (`afterEnriched`).
 *
 * Enrichment never slows or blocks a submit, and its failures never
 * touch the response itself.
 */

export type EngineDeps = {
  /** Provider calls (tests pass a stand-in). */
  fetch?: typeof fetch;
  /** The free website reader's fetch and DNS (tests pass stand-ins). */
  reader?: ReaderDeps;
  /** Emails to admins; null sends none. */
  send?: Send | null;
};

const LEASE_SECONDS = 60;
const DOMAIN_LEASE_SECONDS = 30;
const LOGO_BUCKET = "enrichment-logos";

// --- 1. starting ---------------------------------------------------------------

/** Whether a domain is a free mailbox provider or a throwaway one. */
export async function domainKind(admin: Client, domain: string) {
  const { data } = await admin
    .from("email_domain_lists")
    .select("domain, kind")
    .in("domain", domainAndParents(domain))
    .in("kind", ["free", "disposable"]);
  return kindFromRows(domain, data ?? []);
}

export type Started = {
  status: Row["status"];
  /** How long deliveries should wait for it (0: don't). */
  waitMs: number;
};

/**
 * Records the response's enrichment: the job, or why there is none. Null
 * when the form doesn't enrich (off, not on the plan, a test response).
 * Safe to call again: a second call keeps the first row, unless
 * `refresh` ("Look up again") asks for a new lookup.
 */
export async function startEnrichment(
  admin: Client,
  responseId: string,
  options: { refresh?: boolean } = {},
): Promise<Started | null> {
  const { data: r } = await admin
    .from("responses")
    .select(
      "id, status, is_test, form_id, form_version_id, forms!inner(workspace_id, enrichment, confidential)",
    )
    .eq("id", responseId)
    .maybeSingle();
  if (!r || r.status !== "completed" || r.is_test) return null;
  const form = r.forms as {
    workspace_id: string;
    enrichment: Json | null;
    confidential: Json | null;
  };
  const settings = readSettings(form.enrichment);
  // Confidential feedback (F-30): nothing ties a response to a company.
  if (!settings.on || form.confidential != null) return null;
  const plan = await getWorkspacePlan(admin, form.workspace_id);
  if (!plan.entitlements.lead_enrichment) return null;
  const waitMs = settings.wait ? settings.waitSeconds * 1000 : 0;

  if (!options.refresh) {
    const { data: existing } = await admin
      .from("response_enrichments")
      .select("status")
      .eq("response_id", responseId)
      .maybeSingle();
    if (existing)
      return {
        status: existing.status,
        waitMs: existing.status === "pending" ? waitMs : 0,
      };
  }

  const { data: version } = await admin
    .from("form_versions")
    .select("schema")
    .eq("id", r.form_version_id)
    .maybeSingle();
  const schema = version ? parseFormSchema(version.schema) : null;
  const question = schema ? pickEmailQuestion(schema, settings) : null;
  let email: string | null = null;
  if (question) {
    const { data: answer } = await admin
      .from("answers")
      .select("value")
      .eq("response_id", responseId)
      .eq("question_id", question.id)
      .maybeSingle();
    email = emailFromAnswer(question, answer?.value);
  }
  // The company's own domain, not a mail subdomain (HF-121).
  const address = emailDomain(email);
  const domain = address ? registrableDomain(address) : null;
  const now = new Date().toISOString();
  const base = {
    response_id: responseId,
    workspace_id: form.workspace_id,
    form_id: r.form_id,
    domain,
    source: null as Source | null,
    data: null as Json,
    refresh: false,
    attempts: 0,
    next_attempt_at: now,
  };
  let row: Database["public"]["Tables"]["response_enrichments"]["Insert"];
  if (!domain) {
    row = { ...base, status: "skipped", reason: "no_email", finished_at: now };
  } else {
    const kind = settings.skipFree ? await domainKind(admin, domain) : null;
    row = kind
      ? {
          ...base,
          status: "skipped",
          reason: kind === "free" ? "free_domain" : "disposable_domain",
          finished_at: now,
        }
      : {
          ...base,
          status: "pending",
          reason: null,
          finished_at: null,
          refresh: !!options.refresh,
        };
  }
  // "Look up again" keeps what was known until the new answer is in:
  // a lookup that is skipped or fails doesn't wipe a known company.
  if (options.refresh && row.status === "pending") {
    delete row.data;
    delete row.source;
  }
  const { error } = await admin
    .from("response_enrichments")
    .upsert(row, { onConflict: "response_id", ignoreDuplicates: !options.refresh });
  if (error) throw error;
  return { status: row.status, waitMs: row.status === "pending" ? waitMs : 0 };
}

// --- 2. the job ----------------------------------------------------------------

type Outcome = {
  status: Exclude<Row["status"], "pending">;
  source: Source | null;
  /** Everything found (kept in the cache). */
  data: CompanyData | null;
  reason: string | null;
  /** A real answer (found or not), worth caching. */
  cache: boolean;
  /** The provider that answered, when the details came from elsewhere. */
  asked?: Source | null;
};

/**
 * Runs due jobs: one response's (right after its submit) or any (the
 * cron). Never throws; each job's outcome is stored on it.
 */
export async function processEnrichments(
  admin: Client,
  options: {
    responseId?: string;
    limit?: number;
    /**
     * Stop claiming after this many ms (the cron): jobs are then claimed
     * one at a time, so none is claimed and left unrun.
     */
    budgetMs?: number;
  } & EngineDeps = {},
): Promise<{ processed: number }> {
  const limit = options.limit ?? 10;
  if (options.budgetMs !== undefined) {
    const until = Date.now() + options.budgetMs;
    let processed = 0;
    while (processed < limit && Date.now() < until) {
      const { processed: one } = await processEnrichments(admin, {
        ...options,
        budgetMs: undefined,
        limit: 1,
      });
      if (!one) break;
      processed += one;
    }
    return { processed };
  }
  const { data: rows, error } = await admin.rpc("enrichment_claim", {
    p_response_id: options.responseId ?? SQL_NULL,
    p_limit: limit,
    p_lease_seconds: LEASE_SECONDS,
  });
  if (error) throw error;
  for (const row of rows ?? []) {
    try {
      await enrichOne(admin, row, options);
    } catch (e) {
      reportError(e, { operation: "enrichment.job", responseId: row.response_id });
      const retried = await scheduleRetry(admin, row, "Something went wrong").catch(
        () => false,
      );
      if (!retried)
        await admin
          .from("response_enrichments")
          .update({
            status: "failed",
            reason: "error",
            finished_at: new Date().toISOString(),
          })
          .eq("response_id", row.response_id)
          .eq("status", "pending");
    }
  }
  return { processed: rows?.length ?? 0 };
}

/**
 * One response's job, now, for up to `deadlineMs`: what the submit (and
 * "Look up again") run. A job waiting for another response's lookup of
 * the same domain is tried again every second; a network retry is left
 * to the cron. Returns the row as it stands.
 */
export async function runEnrichmentNow(
  admin: Client,
  responseId: string,
  deadlineMs: number,
  deps: EngineDeps = {},
): Promise<Row | null> {
  const until = Date.now() + deadlineMs;
  for (;;) {
    await processEnrichments(admin, { ...deps, responseId, limit: 1 });
    const { data: row } = await admin
      .from("response_enrichments")
      .select("*")
      .eq("response_id", responseId)
      .maybeSingle();
    if (!row || row.status !== "pending") return row;
    const due = Date.parse(row.next_attempt_at);
    if (due > until || Date.now() >= until) return row;
    await new Promise((r) =>
      setTimeout(r, Math.max(200, Math.min(1000, due - Date.now()))),
    );
  }
}

async function scheduleRetry(admin: Client, row: Row, reason: string) {
  const delay = RETRY_MINUTES[row.attempts - 1];
  if (delay === undefined) return false;
  await admin
    .from("response_enrichments")
    .update({
      reason: reason.slice(0, 200),
      next_attempt_at: new Date(Date.now() + delay * 60_000).toISOString(),
    })
    .eq("response_id", row.response_id)
    .eq("status", "pending");
  return true;
}

/**
 * A fresh cached answer the form's source can use, or null. The cache
 * row's `source` is who was asked: the free reader's forms take any
 * answer found (a provider's has more), a provider's forms only that
 * provider's, so a website-only answer never stands in for the
 * provider. `data.answered_by` says who actually found the details
 * (the free reader, when the provider knew nothing).
 */
async function cached(
  admin: Client,
  workspaceId: string,
  domain: string,
  wanted: Source,
): Promise<{ found: boolean; source: Source; data: CompanyData | null } | null> {
  const { data } = await admin
    .from("enrichment_cache")
    .select("found, source, data, fetched_at")
    .eq("workspace_id", workspaceId)
    .eq("domain", domain)
    .maybeSingle();
  if (!data) return null;
  // A provider's "not found" doesn't speak for the company's website.
  if (
    wanted === "website"
      ? data.source !== "website" && !data.found
      : data.source !== wanted
  )
    return null;
  const age = Date.now() - Date.parse(data.fetched_at);
  if (age >= (data.found ? CACHE_FOUND_MS : CACHE_NOT_FOUND_MS)) return null;
  const raw = (data.data ?? {}) as { answered_by?: unknown };
  const answeredBy =
    typeof raw.answered_by === "string" && raw.answered_by in SOURCE_LABEL
      ? (raw.answered_by as Source)
      : (data.source as Source);
  return { found: data.found, source: answeredBy, data: readCompany(data.data) };
}

async function enrichOne(admin: Client, row: Row, deps: EngineDeps) {
  const { data: form } = await admin
    .from("forms")
    .select("enrichment, confidential")
    .eq("id", row.form_id)
    .maybeSingle();
  const settings = readSettings(form?.enrichment);
  if (!settings.on || !row.domain || form?.confidential != null) {
    await finish(admin, row, settings, {
      status: "skipped",
      source: null,
      data: null,
      reason: "off",
      cache: false,
    });
    return;
  }
  const plan = await getWorkspacePlan(admin, row.workspace_id);
  if (!plan.entitlements.lead_enrichment) {
    await finish(admin, row, settings, {
      status: "skipped",
      source: null,
      data: null,
      reason: "plan",
      cache: false,
    });
    return;
  }
  const domain = row.domain;
  const fromCache = async () => {
    if (row.refresh) return false;
    const hit = await cached(admin, row.workspace_id, domain, settings.source);
    if (!hit) return false;
    await admin.rpc("enrichment_cache_hit", { p_workspace_id: row.workspace_id });
    await finish(admin, row, settings, {
      status: hit.found ? "enriched" : "not_found",
      source: hit.source,
      data: hit.data,
      reason: null,
      cache: false,
    });
    return true;
  };
  if (await fromCache()) return;

  // Two responses from the same new domain: one lookup.
  const { data: leased } = await admin.rpc("enrichment_take_domain", {
    p_workspace_id: row.workspace_id,
    p_domain: domain,
    p_seconds: DOMAIN_LEASE_SECONDS,
  });
  if (!leased) {
    // Not a try: back in a second, when the other one has answered.
    await admin
      .from("response_enrichments")
      .update({
        attempts: Math.max(0, row.attempts - 1),
        next_attempt_at: new Date(Date.now() + 1_000).toISOString(),
      })
      .eq("response_id", row.response_id);
    return;
  }
  try {
    if (await fromCache()) return;
    const outcome = await lookUp(admin, row, settings, deps);
    if (outcome === "retry") return;
    if (outcome.cache) {
      // Kept under who was asked (the provider, even when only the free
      // reader found something), with who answered in the data.
      const asked = outcome.asked ?? outcome.source ?? "website";
      await admin.from("enrichment_cache").upsert(
        {
          workspace_id: row.workspace_id,
          domain,
          source: asked,
          found: outcome.status === "enriched",
          data: (outcome.data
            ? { ...outcome.data, answered_by: outcome.source ?? asked }
            : null) as Json,
          fetched_at: new Date().toISOString(),
        },
        { onConflict: "workspace_id,domain" },
      );
    }
    await finish(admin, row, settings, outcome);
  } finally {
    await admin
      .from("enrichment_domain_leases")
      .delete()
      .eq("workspace_id", row.workspace_id)
      .eq("domain", domain);
  }
}

/** Whether a provider's answer lacks a detail the form wants. */
function missingWanted(
  data: CompanyData,
  hasLogo: boolean,
  settings: EnrichmentSettings,
) {
  return settings.details.some((d) =>
    d === "logo" ? !hasLogo : d === "name" ? !data.name : !data[d],
  );
}

async function lookUp(
  admin: Client,
  row: Row,
  settings: EnrichmentSettings,
  deps: EngineDeps,
): Promise<Outcome | "retry"> {
  const domain = row.domain!;
  const ws = row.workspace_id;
  let primary: CompanyData | null = null;
  let logoUrl: string | null = null;
  let reason: string | null = null;
  let providerAnswered = false;
  let useWebsite = settings.source === "website";
  let provider: Provider | null = null;

  if (isProvider(settings.source)) {
    provider = settings.source;
    const connection = await findConnection(admin, ws, provider).catch(() => null);
    if (!connection || connection.status === "revoked") {
      reason = "disconnected";
      useWebsite = settings.fillGaps;
    } else if (connection.status !== "ok") {
      reason = "provider_401";
      useWebsite = settings.fillGaps;
    } else {
      const limit = await workspaceLimit(admin, ws);
      const { data: count, error } = await admin.rpc("enrichment_reserve", {
        p_workspace_id: ws,
        p_kind: "provider",
        p_limit: limit,
      });
      if (error) throw error;
      if (count === null) {
        await notePaused(admin, ws, limit, deps);
        return {
          status: "skipped",
          source: null,
          data: null,
          reason: "limit_reached",
          cache: false,
        };
      }
      await maybeWarn(admin, ws, count, limit, deps);
      const apiKey = keyValue(connection, "apiKey");
      const out: LookupOutcome = await lookupCompany(
        provider,
        apiKey,
        domain,
        deps.fetch,
      );
      switch (out.kind) {
        case "found":
          primary = out.data;
          logoUrl = out.logoUrl;
          providerAnswered = true;
          await noteProviderReply(admin, ws, provider, out.balance, apiKey, deps);
          break;
        case "not_found":
          providerAnswered = true;
          await noteProviderReply(admin, ws, provider, out.balance, apiKey, deps);
          break;
        case "auth":
          await admin.rpc("enrichment_unreserve", { p_workspace_id: ws });
          await markConnection(admin, connection.id, "invalid");
          await alertAttention(admin, connection.id, deps).catch(() => undefined);
          reason = "provider_401";
          break;
        case "credits":
          await admin.rpc("enrichment_unreserve", { p_workspace_id: ws });
          await admin
            .from("enrichment_usage")
            .update({
              out_of_credits_provider: provider,
              out_of_credits_at: new Date().toISOString(),
              provider_balance: 0,
              balance_provider: provider,
              balance_checked_at: new Date().toISOString(),
            })
            .eq("workspace_id", ws)
            .eq("month", currentMonth());
          reason = "out_of_credits";
          break;
        case "network":
          await admin.rpc("enrichment_unreserve", { p_workspace_id: ws });
          if (await scheduleRetry(admin, row, out.message)) return "retry";
          reason = "network";
          break;
      }
      // The free reader fills gaps: nothing found, a failure, or details
      // the provider doesn't have (People Data Labs has no logos).
      useWebsite =
        settings.fillGaps && (!primary || missingWanted(primary, !!logoUrl, settings));
    }
  }

  let site: CompanyData | null = null;
  let siteLogo: string | null = null;
  let siteAnswered = false;
  if (useWebsite) {
    const { data: reserved } = await admin.rpc("enrichment_reserve", {
      p_workspace_id: ws,
      p_kind: "website",
      p_limit: WEBSITE_MONTHLY_CAP,
    });
    if (reserved === null) {
      if (settings.source === "website")
        return {
          status: "skipped",
          source: null,
          data: null,
          reason: "website_limit",
          cache: false,
        };
    } else {
      const out = await readWebsite(domain, deps.reader);
      if (out.kind === "found") {
        site = out.data;
        siteLogo = out.logoUrl;
        siteAnswered = true;
      } else if (out.kind === "not_found") {
        siteAnswered = true;
      } else {
        reason ??= "private_address";
      }
    }
  }

  const merged = primary ? fillGaps(primary, site) : site;
  if (merged && hasCompany(merged)) {
    const url = logoUrl ?? siteLogo;
    if (url) {
      const png = await downloadLogo(url, deps.reader);
      if (png) {
        const path = `${ws}/${domain}.png`;
        const { error } = await admin.storage
          .from(LOGO_BUCKET)
          .upload(path, png, { contentType: "image/png", upsert: true });
        if (!error) {
          merged.logo_path = path;
          if (primary && !logoUrl)
            merged.fromWebsite = [...new Set([...(merged.fromWebsite ?? []), "logo"])];
        }
      }
    }
    return {
      status: "enriched",
      source: primary ? provider : "website",
      data: merged,
      reason: primary ? null : reason,
      // A website-only answer after a provider failure isn't cached, so
      // the provider is asked again next time.
      cache: primary ? true : settings.source === "website" || providerAnswered,
      asked: providerAnswered ? provider : null,
    };
  }
  if (providerAnswered || (settings.source === "website" && siteAnswered)) {
    return {
      status: "not_found",
      source: provider ?? "website",
      data: null,
      reason: null,
      cache: true,
    };
  }
  return {
    status: "failed",
    source: null,
    data: null,
    reason: reason ?? "network",
    cache: false,
  };
}

async function finish(
  admin: Client,
  row: Row,
  settings: EnrichmentSettings,
  outcome: Outcome,
) {
  // "Look up again" that ends skipped or failed (the month's limit, a
  // network error) keeps the company already known, with why.
  const known =
    row.refresh && outcome.status !== "enriched" && outcome.status !== "not_found"
      ? readCompany(row.data)
      : null;
  if (known && hasCompany(known)) {
    const { data: updated } = await admin
      .from("response_enrichments")
      .update({
        status: "enriched",
        reason: outcome.reason,
        refresh: false,
        finished_at: new Date().toISOString(),
      })
      .eq("response_id", row.response_id)
      .eq("status", "pending")
      .select("response_id");
    if (updated?.length) await afterEnriched(admin, row.response_id, { notify: false });
    return;
  }
  const data =
    outcome.status === "enriched" && outcome.data
      ? keepDetails(outcome.data, settings.details)
      : null;
  const { data: updated } = await admin
    .from("response_enrichments")
    .update({
      status: outcome.status,
      source: outcome.source,
      data: data as Json,
      reason: outcome.reason,
      refresh: false,
      finished_at: new Date().toISOString(),
    })
    .eq("response_id", row.response_id)
    .eq("status", "pending")
    .select("response_id");
  if (updated?.length) await afterEnriched(admin, row.response_id);
}

// --- 3. integrations ----------------------------------------------------------------

/**
 * The details reach the response's deliveries: those still waiting get
 * them in their payload and go now; if response.completed already left,
 * a response.enriched event follows (webhooks), and apps that take
 * updates get the response again.
 */
export async function afterEnriched(
  admin: Client,
  responseId: string,
  options: { notify?: boolean } = {},
): Promise<void> {
  const { data: row } = await admin
    .from("response_enrichments")
    .select("status, domain, source, data, finished_at")
    .eq("response_id", responseId)
    .maybeSingle();
  if (!row || row.status === "pending") return;
  const enrichment = enrichmentPayload({ ...row, data: readCompany(row.data) });
  const { data: deliveries } = await admin
    .from("webhook_deliveries")
    .select("id, status, payload")
    .eq("response_id", responseId)
    .eq("event_type", "response.completed");
  let left = false;
  const now = new Date().toISOString();
  for (const d of deliveries ?? []) {
    if (d.status === "pending" || d.status === "failed") {
      // Only the payload: a delivery held for quiet hours or backing off
      // after an error keeps its time.
      await admin
        .from("webhook_deliveries")
        .update({
          payload: { ...(d.payload as Record<string, unknown>), enrichment } as Json,
        })
        .eq("id", d.id)
        .in("status", ["pending", "failed"]);
    } else if (d.status === "succeeded") {
      left = true;
    }
  }
  const [{ enqueueResponseEnriched, dispatchDueDeliveries }, links] = await Promise.all([
    import("@/domains/webhooks/queries"),
    import("@/domains/connectors/links"),
  ]);
  // A kept answer ("Look up again" that found nothing new) changes
  // nothing that already left.
  if (options.notify === false) return;
  const stamp = String(Date.parse(row.finished_at ?? now));
  if (left && row.status === "enriched")
    await enqueueResponseEnriched(admin, responseId, `enriched:${stamp}`).catch((e) =>
      reportError(e, { operation: "enrichment.webhook", responseId }),
    );
  await dispatchDueDeliveries(admin, { responseId }).catch(() => undefined);
  // Apps: a sync that already went out is sent again to apps that take
  // updates (and whose link sends edits).
  const { count } = await admin
    .from("connector_jobs")
    .select("id", { count: "exact", head: true })
    .eq("response_id", responseId)
    .eq("action", "sync_response")
    .eq("status", "succeeded");
  if (count && row.status === "enriched")
    await links
      .enqueueConnectorSyncs(admin, responseId, { edit: `enriched-${stamp}` })
      .catch((e) => reportError(e, { operation: "enrichment.apps", responseId }));
}

// --- counter, balance and emails ----------------------------------------------------

function currentMonth(now = Date.now()): string {
  const d = new Date(now);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10);
}

/** The workspace's monthly provider-lookup limit (one for all its forms). */
export async function workspaceLimit(
  admin: Client,
  workspaceId: string,
): Promise<number> {
  const { data } = await admin
    .from("workspaces")
    .select("enrichment_monthly_limit")
    .eq("id", workspaceId)
    .maybeSingle();
  return data?.enrichment_monthly_limit ?? DEFAULT_MONTHLY_LIMIT;
}

/** How often Hunter's account endpoint is asked for the balance. */
const HUNTER_BALANCE_EVERY_MS = 60 * 60_000;

async function noteProviderReply(
  admin: Client,
  workspaceId: string,
  provider: Provider,
  replied: number | null,
  apiKey: string,
  deps: EngineDeps,
) {
  let balance = replied;
  // Hunter reports its balance only on its account endpoint: read it
  // after a lookup, at most once an hour.
  if (balance === null && provider === "hunter") {
    const { data: usage } = await admin
      .from("enrichment_usage")
      .select("balance_provider, balance_checked_at")
      .eq("workspace_id", workspaceId)
      .eq("month", currentMonth())
      .maybeSingle();
    const checked =
      usage?.balance_provider === "hunter" && usage.balance_checked_at
        ? Date.parse(usage.balance_checked_at)
        : 0;
    if (Date.now() - checked >= HUNTER_BALANCE_EVERY_MS)
      balance = await checkBalance("hunter", apiKey, deps.fetch);
  }
  await admin
    .from("enrichment_usage")
    .update({
      out_of_credits_provider: null,
      out_of_credits_at: null,
      ...(balance !== null
        ? {
            provider_balance: balance,
            balance_provider: provider,
            balance_checked_at: new Date().toISOString(),
          }
        : {}),
    })
    .eq("workspace_id", workspaceId)
    .eq("month", currentMonth());
}

function sender(deps: EngineDeps): Send | null {
  return deps.send === undefined ? defaultSender() : deps.send;
}

const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");

async function emailAdmins(
  admin: Client,
  workspaceId: string,
  deps: EngineDeps,
  email: { subject: string; tag: string; title: string; body: string; key: string },
) {
  const send = sender(deps);
  if (!send) return false;
  const to = await adminEmails(admin, workspaceId);
  if (!to.length) return false;
  const href = `${appUrl()}/forms`;
  const result = await send({
    to,
    subject: email.subject,
    html: renderEmailHtml({
      tag: email.tag,
      tagColor: "#fdf3dc",
      title: email.title,
      body: email.body,
      button: { label: "Open Haikuform", href },
      fine: "You're getting this because you're an owner or admin of this workspace.",
      sentTo: to.join(", "),
    }),
    text: `${email.body}\n\n${href}`,
    idempotencyKey: email.key,
  });
  return result.ok;
}

/** At 80% of the month's limit, the admins hear once. */
async function maybeWarn(
  admin: Client,
  workspaceId: string,
  count: number,
  limit: number,
  deps: EngineDeps,
) {
  if (limit <= 0 || count < Math.ceil(limit * WARN_AT)) return;
  const month = currentMonth();
  const { data: claimed } = await admin
    .from("enrichment_usage")
    .update({ warned_at: new Date().toISOString() })
    .eq("workspace_id", workspaceId)
    .eq("month", month)
    .is("warned_at", null)
    .select("workspace_id");
  if (!claimed?.length) return;
  await emailAdmins(admin, workspaceId, deps, {
    subject: "Lead enrichment: 80% of this month's lookups used",
    tag: "Lead enrichment",
    title: `${count.toLocaleString("en-US")} of ${limit.toLocaleString("en-US")} lookups used`,
    body: `Your workspace has used ${count.toLocaleString("en-US")} of its ${limit.toLocaleString("en-US")} company lookups this month. At the limit, enrichment pauses until ${resetDay(Date.now())}. Admins can raise the limit in any form's Settings → Lead enrichment.`,
    key: `enrichment-warn:${workspaceId}:${month}`,
  }).catch(() => false);
}

/** At 100%, enrichment pauses; the admins hear once a month. */
async function notePaused(
  admin: Client,
  workspaceId: string,
  limit: number,
  deps: EngineDeps,
) {
  const month = currentMonth();
  const { data: claimed } = await admin
    .from("enrichment_usage")
    .update({ paused_at: new Date().toISOString() })
    .eq("workspace_id", workspaceId)
    .eq("month", month)
    .is("paused_at", null)
    .select("workspace_id");
  if (!claimed?.length) return;
  await emailAdmins(admin, workspaceId, deps, {
    subject: "Lead enrichment paused for this month",
    tag: "Lead enrichment",
    title: "Lead enrichment is paused",
    body: `${pausedText(limit, Date.now())} Responses still arrive as normal, without company details.`,
    key: `enrichment-paused:${workspaceId}:${month}`,
  }).catch(() => false);
}

/**
 * A key the provider refused: the admins hear, at most once a day while
 * it stays broken (the connection's alerted_at, as other connections).
 */
export async function alertAttention(
  admin: Client,
  connectionId: string,
  deps: EngineDeps = {},
  now = Date.now(),
): Promise<boolean> {
  const dayAgo = new Date(now - 23 * 60 * 60_000).toISOString();
  const { data: c } = await admin
    .from("connector_connections")
    .select("id, workspace_id, provider, status, alerted_at")
    .eq("id", connectionId)
    .maybeSingle();
  if (!c || c.status !== "invalid" || !isProvider(c.provider)) return false;
  if (c.alerted_at && c.alerted_at > dayAgo) return false;
  const label = PROVIDER_INFO[c.provider].label;
  const sent = await emailAdmins(admin, c.workspace_id, deps, {
    subject: `${label} needs attention`,
    tag: "Lead enrichment",
    title: `${label} refused the API key`,
    body: `Lead enrichment couldn't use your ${label} key: ${label} refused it. Paste a working key in a form's Settings → Lead enrichment. Until then, the free website reader fills in what it can where "Fill gaps" is on.`,
    key: `enrichment-attention:${c.id}:${new Date(now).toISOString().slice(0, 10)}`,
  });
  if (sent)
    await admin
      .from("connector_connections")
      .update({ alerted_at: new Date(now).toISOString() })
      .eq("id", c.id);
  return sent;
}

/** The daily reminder for keys still refused (the connectors cron). */
export async function remindAttention(
  admin: Client,
  deps: EngineDeps = {},
): Promise<number> {
  const { data } = await admin
    .from("connector_connections")
    .select("id")
    .in("provider", ["apollo", "peopledatalabs", "hunter"])
    .eq("status", "invalid")
    .is("user_id", null)
    .limit(100);
  let sent = 0;
  for (const c of data ?? []) if (await alertAttention(admin, c.id, deps)) sent += 1;
  return sent;
}

/** What the job's row reads like to people ("People Data Labs"). */
export function sourceName(source: string | null): string | null {
  return source && source in SOURCE_LABEL ? SOURCE_LABEL[source as Source] : null;
}

/** A short-lived link to a stored logo, for the dashboard. */
export async function logoUrl(admin: Client, path: string | null | undefined) {
  if (!path) return null;
  const { data } = await admin.storage.from(LOGO_BUCKET).createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
