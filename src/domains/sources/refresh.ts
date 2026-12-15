import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { defaultSender, type Send } from "@/domains/notifications/mailer";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { adminEmails } from "@/domains/connectors/upkeep";
import {
  buildSnapshot,
  ChoiceMapping,
  MappingError,
  MAX_SOURCE_OPTIONS,
  readSnapshot,
  REFRESH_MS,
  type Refresh,
  type SourceOption,
} from "./choices";
import {
  airtableField,
  airtableString,
  readTable,
  SourceError,
  type SourceProvider,
} from "./read";

type Client = SupabaseClient<Database>;

/**
 * Refreshing choices from a sheet (P2 spec 11). The connectors cron runs
 * the due ones; "Refresh now" runs one. A failed refresh keeps the last
 * good snapshot, says why in the panel and emails the form's admins once
 * a day while it keeps failing.
 */

export type ChoiceSourceRow = Database["public"]["Tables"]["choice_sources"]["Row"];

const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
const APP_LABEL: Record<SourceProvider, string> = {
  google_sheets: "Google Sheets",
  airtable: "Airtable",
};

/** When it next runs: its interval, or never for "only when I press
 * Refresh" (a far date keeps the column simple). */
export function nextRefreshAt(refresh: Refresh, now: number, spread = false): string {
  if (refresh === "manual") return "9999-12-31T00:00:00Z";
  const every = REFRESH_MS[refresh];
  // New sources start at a random point in the interval so refreshes
  // don't all land on the same minute.
  return new Date(
    now + (spread ? Math.floor(Math.random() * every) : every),
  ).toISOString();
}

export type RefreshOutcome =
  | { ok: true; options: SourceOption[]; total: number; skipped: number }
  | { ok: false; error: string; kind: SourceError["kind"] | "mapping" };

/** Reads the source now and saves the snapshot (or the error). */
export async function refreshChoiceSource(
  admin: Client,
  source: ChoiceSourceRow,
  options: { fetcher?: typeof fetch; now?: number; send?: Send | null } = {},
): Promise<RefreshOutcome> {
  const now = options.now ?? Date.now();
  const mapping = ChoiceMapping.safeParse(source.mapping);
  if (!mapping.success)
    return { ok: false, error: "Pick the columns again.", kind: "mapping" };
  const m = mapping.data;
  const provider = source.provider as SourceProvider;
  try {
    // Airtable filters at the source (fewer pages to read); both are
    // filtered the same way again below.
    const formula =
      provider === "airtable" && m.where
        ? m.where.op === "not_empty"
          ? `${airtableField(m.where.column)}&''!=''`
          : `LOWER(TRIM(${airtableField(m.where.column)}&''))=${airtableString(m.where.value.trim().toLowerCase())}`
        : undefined;
    const table = await readTable(
      admin,
      { ...source, provider },
      {
        max: MAX_SOURCE_OPTIONS,
        fields: [m.labelColumn, m.valueColumn, m.where?.column].filter((c): c is string =>
          Boolean(c),
        ),
        formula,
        fetcher: options.fetcher,
      },
    );
    const built = buildSnapshot(table, m);
    if (!built.options.length)
      throw new MappingError("No rows have a value in those columns.");
    const previous = readSnapshot(source.snapshot);
    const changed =
      previous.length !== built.options.length ||
      previous.some(
        (o, i) => o.id !== built.options[i].id || o.label !== built.options[i].label,
      );
    await admin
      .from("choice_sources")
      .update({
        snapshot: built.options as unknown as Json,
        option_count: built.total,
        skipped_duplicates: built.skipped,
        refreshed_at: new Date(now).toISOString(),
        next_refresh_at: nextRefreshAt(source.refresh as Refresh, now),
        last_error: null,
        failing_since: null,
        failure_emailed_at: null,
        updated_at: new Date(now).toISOString(),
      })
      .eq("id", source.id);
    if (changed) await remember(admin, source, built.options, now);
    return {
      ok: true,
      options: built.options,
      total: built.total,
      skipped: built.skipped,
    };
  } catch (error) {
    if (error instanceof SourceError && error.kind === "slow_down") {
      await admin
        .from("choice_sources")
        .update({ next_refresh_at: new Date(now + error.retryAfterMs).toISOString() })
        .eq("id", source.id);
      return { ok: false, error: error.message, kind: "slow_down" };
    }
    const message =
      error instanceof SourceError || error instanceof MappingError
        ? error.message
        : "Something went wrong reading the sheet.";
    const kind = error instanceof SourceError ? error.kind : "mapping";
    await admin
      .from("choice_sources")
      .update({
        last_error: message.slice(0, 500),
        failing_since: source.failing_since ?? new Date(now).toISOString(),
        next_refresh_at: nextRefreshAt(
          source.refresh === "manual" ? "manual" : (source.refresh as Refresh),
          now,
        ),
        updated_at: new Date(now).toISOString(),
      })
      .eq("id", source.id);
    await emailFailing(
      admin,
      { ...source, last_error: message },
      now,
      options.send,
    ).catch(() => false);
    return { ok: false, error: message, kind };
  }
}

/** Every option the sheet gave, kept for old answers' labels. */
async function remember(
  admin: Client,
  source: ChoiceSourceRow,
  options: SourceOption[],
  now: number,
) {
  const seen = new Date(now).toISOString();
  for (let i = 0; i < options.length; i += 500) {
    await admin.from("choice_source_options").upsert(
      options.slice(i, i + 500).map((o) => ({
        form_id: source.form_id,
        question_id: source.question_id,
        option_id: o.id,
        value: o.value,
        label: o.label,
        seen_at: seen,
      })),
      { onConflict: "form_id,question_id,option_id" },
    );
  }
}

/** Once a day while it keeps failing: the form's owner and admins. */
async function emailFailing(
  admin: Client,
  source: ChoiceSourceRow,
  now: number,
  sendOverride?: Send | null,
): Promise<boolean> {
  if (
    source.failure_emailed_at &&
    now - Date.parse(source.failure_emailed_at) < 23 * 60 * 60_000
  )
    return false;
  const send = sendOverride === undefined ? defaultSender() : sendOverride;
  if (!send) return false;
  const { data: form } = await admin
    .from("forms")
    .select("title")
    .eq("id", source.form_id)
    .maybeSingle();
  const to = await adminEmails(admin, source.workspace_id);
  if (!form || !to.length) return false;
  const app = APP_LABEL[source.provider as SourceProvider] ?? "the sheet";
  const href = `${appUrl()}/forms/${source.form_id}?question=${source.question_id}`;
  const body = `Haikuform couldn't refresh the choices that ${form.title} reads from ${app}: ${source.last_error} The form keeps the options it had, so respondents aren't affected. Fix the sheet or the connection, then press Refresh now.`;
  const result = await send({
    to,
    subject: `Choices on ${form.title} couldn't refresh`,
    html: renderEmailHtml({
      tag: "Choices not refreshing",
      tagColor: "#fdecea",
      title: `${app} choices aren't refreshing`,
      body,
      button: { label: "Open the question", href },
      fine: "You're getting this once a day while it keeps failing, because you're an owner or admin of this workspace.",
      sentTo: to.join(", "),
    }),
    text: `${body}\n\nOpen the question: ${href}`,
    idempotencyKey: `choices-failing:${source.id}:${new Date(now).toISOString().slice(0, 10)}`,
  });
  if (result.ok)
    await admin
      .from("choice_sources")
      .update({ failure_emailed_at: new Date(now).toISOString() })
      .eq("id", source.id);
  return result.ok;
}

/** The cron's share: due sources, oldest first, a few at a time. A plan
 * that no longer has data lookups stops refreshing (the snapshot stays). */
export async function refreshDueChoiceSources(
  admin: Client,
  options: {
    limit?: number;
    fetcher?: typeof fetch;
    now?: number;
    send?: Send | null;
  } = {},
): Promise<number> {
  const now = options.now ?? Date.now();
  const { data: due } = await admin
    .from("choice_sources")
    .select("*")
    .eq("paused", false)
    .neq("refresh", "manual")
    .lte("next_refresh_at", new Date(now).toISOString())
    .order("next_refresh_at")
    .limit(options.limit ?? 20);
  let done = 0;
  const plans = new Map<string, boolean>();
  for (const source of due ?? []) {
    if (!plans.has(source.workspace_id)) {
      const plan = await getWorkspacePlan(admin, source.workspace_id).catch(() => null);
      plans.set(source.workspace_id, Boolean(plan?.entitlements.data_lookups));
    }
    if (!plans.get(source.workspace_id)) {
      await admin
        .from("choice_sources")
        .update({ next_refresh_at: new Date(now + 60 * 60_000).toISOString() })
        .eq("id", source.id);
      continue;
    }
    await refreshChoiceSource(admin, source, options);
    done += 1;
  }
  return done;
}
