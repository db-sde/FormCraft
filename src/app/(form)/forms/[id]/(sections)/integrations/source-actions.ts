"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Json } from "@/lib/supabase/database.types";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEdit } from "@/domains/workspaces";
import { hasPermission } from "@/domains/workspaces/permissions";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { recordAudit } from "@/domains/audit/record";
import { parseFormSchema } from "@/domains/forms/schema";
import { encryptJson } from "@/lib/crypto/encryption";
import { getConnection } from "@/domains/connectors/framework";
import { isConfigured } from "@/domains/connectors/oauth";
import { airtable } from "@/domains/connectors/providers/airtable";
import "@/domains/connectors/registry";
import {
  ChoiceMapping,
  draftOptionCap,
  readSnapshot,
  type Refresh,
  type SourceOption,
} from "@/domains/sources/choices";
import {
  AirtableLocator,
  lookupRow,
  readHeaders,
  readTable,
  SheetLocator,
  sheetTabs,
  SourceError,
  spreadsheetIdFrom,
  type SourceProvider,
} from "@/domains/sources/read";
import { nextRefreshAt, refreshChoiceSource } from "@/domains/sources/refresh";
import {
  csvCell,
  isPersonalQuestion,
  linkSecretContext,
  MAX_PREFILL_FIELDS,
  newLinkSecret,
  PrefillField,
  PrefillKey,
  prefillable,
  rowAnswers,
  signedLink,
} from "@/domains/sources/prefill";
import { prefillSecret } from "@/domains/sources/prefill-run";

/**
 * Choices and prefill from a Google Sheet or Airtable table (P2 spec 11):
 * what the builder's "From a sheet" panel and Settings → Prefill call.
 * Pro and up (data lookups). Reading needs a member of the workspace;
 * changing needs the right to manage integrations, as connecting does.
 */

type Fail = { ok: false; message: string };
const fail = (message: string): Fail => ({ ok: false, message });

const PROVIDERS = ["google_sheets", "airtable"] as const;
const Provider = z.enum(PROVIDERS);

async function access(formId: string, write: boolean) {
  if (!z.string().uuid().safeParse(formId).success)
    return { error: "Form not found." } as const;
  const { supabase, workspace, user } = await getCurrentWorkspace();
  const { data: form } = await supabase
    .from("forms")
    .select("id, slug")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) return { error: "Form not found." } as const;
  const admin = createAdminClient();
  const plan = await getWorkspacePlan(admin, workspace.id);
  const allowed = plan.entitlements.data_lookups;
  const manage =
    canEdit(workspace.role) &&
    (await hasPermission(supabase, workspace.id, "manage_integrations"));
  if (write && !manage)
    return { error: "You don't have permission to manage integrations." } as const;
  if (write && !allowed)
    return { error: "Sheets and Airtable sources are on Pro and up." } as const;
  return { supabase, admin, workspace, user, form, allowed, manage } as const;
}

async function ownConnection(
  admin: ReturnType<typeof createAdminClient>,
  workspaceId: string,
  connectionId: string,
) {
  if (!z.string().uuid().safeParse(connectionId).success) return null;
  const c = await getConnection(admin, connectionId);
  if (!c || c.workspaceId !== workspaceId || c.userId) return null;
  if (!(PROVIDERS as readonly string[]).includes(c.provider)) return null;
  return c;
}

const sourceMessage = (error: unknown) =>
  error instanceof SourceError ? error.message : "Couldn't read it. Try again.";

// ---- Connections and pickers -------------------------------------------------

export type SourceConnections = {
  allowed: boolean;
  canManage: boolean;
  connections: { id: string; provider: SourceProvider; label: string; ok: boolean }[];
  /** Which apps can be connected here (their sign-in is set up). */
  connectable: SourceProvider[];
};

export async function sourceConnectionsAction(
  formId: string,
): Promise<SourceConnections | Fail> {
  const ctx = await access(formId, false);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  const { data } = await ctx.admin
    .from("connector_connections")
    .select("id, provider, label, status")
    .eq("workspace_id", ctx.workspace.id)
    .is("user_id", null)
    .in("provider", [...PROVIDERS]);
  return {
    allowed: ctx.allowed,
    canManage: ctx.manage,
    connections: (data ?? []).map((c) => ({
      id: c.id,
      provider: c.provider as SourceProvider,
      label: c.label ?? (c.provider === "airtable" ? "Airtable" : "Google account"),
      ok: c.status === "ok",
    })),
    connectable: PROVIDERS.filter((p) => isConfigured(p)),
  };
}

/** A pasted Google Sheets link: its name and tabs. */
export async function sheetTabsAction(
  formId: string,
  connectionId: string,
  link: string,
): Promise<{ ok: true; spreadsheetId: string; title: string; tabs: string[] } | Fail> {
  const ctx = await access(formId, true);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  const id = spreadsheetIdFrom(link);
  if (!id)
    return fail("Paste the link of a Google Sheet (it has /spreadsheets/d/ in it).");
  if (!(await ownConnection(ctx.admin, ctx.workspace.id, connectionId)))
    return fail("Connect Google Sheets first.");
  try {
    const tabs = await sheetTabs(ctx.admin, connectionId, id);
    if (!tabs.length) return fail("That spreadsheet has no tabs.");
    return {
      ok: true,
      spreadsheetId: id,
      title: tabs[0].spreadsheetTitle,
      tabs: tabs.map((t) => t.title),
    };
  } catch (error) {
    return fail(
      error instanceof SourceError && error.kind === "missing"
        ? "Google couldn't find that spreadsheet. Check the link, and that the connected account can open it."
        : sourceMessage(error),
    );
  }
}

/** Airtable bases, or a base's tables. */
export async function airtablePickAction(
  formId: string,
  connectionId: string,
  baseId?: string,
): Promise<{ ok: true; items: { id: string; name: string }[] } | Fail> {
  const ctx = await access(formId, true);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  const connection = await ownConnection(ctx.admin, ctx.workspace.id, connectionId);
  if (!connection || connection.provider !== "airtable")
    return fail("Connect Airtable first.");
  try {
    const items = await airtable.choices(
      { admin: ctx.admin, connection, fetch },
      baseId ? "tables" : "bases",
      baseId,
    );
    return { ok: true, items: items.map((i) => ({ id: i.id, name: i.name })) };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Couldn't read Airtable.");
  }
}

const SourceRef = z.object({
  provider: Provider,
  connectionId: z.string().uuid(),
  locator: z.unknown(),
});

/** The column headers (a tab's first row, or a table's fields). */
export async function sourceColumnsAction(
  formId: string,
  ref: z.input<typeof SourceRef>,
): Promise<{ ok: true; columns: string[] } | Fail> {
  const ctx = await access(formId, true);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  const parsed = SourceRef.safeParse(ref);
  if (!parsed.success) return fail("Pick the sheet again.");
  const { provider, connectionId, locator } = parsed.data;
  const loc =
    provider === "google_sheets"
      ? SheetLocator.safeParse(locator)
      : AirtableLocator.safeParse(locator);
  if (!loc.success) return fail("Pick the sheet again.");
  if (!(await ownConnection(ctx.admin, ctx.workspace.id, connectionId)))
    return fail("Connect it first.");
  try {
    const columns = await readHeaders(ctx.admin, {
      provider,
      connection_id: connectionId,
      locator: loc.data,
    });
    if (!columns.length)
      return fail("The first row is empty: give each column a heading.");
    return { ok: true, columns };
  } catch (error) {
    return fail(sourceMessage(error));
  }
}

// ---- Choices from a sheet ------------------------------------------------------

export type ChoiceSourceView = {
  provider: SourceProvider;
  connectionId: string | null;
  locator: Record<string, string>;
  mapping: ChoiceMapping;
  refresh: Refresh;
  preview: SourceOption[];
  count: number;
  skipped: number;
  refreshedAt: string | null;
  lastError: string | null;
  paused: boolean;
  /** The builder's copy of the options (logic reads these). */
  options: { id: string; label: string }[];
};

function view(
  row: {
    provider: string;
    connection_id: string | null;
    locator: Json;
    mapping: Json;
    refresh: string;
    snapshot: Json | null;
    option_count: number;
    skipped_duplicates: number;
    refreshed_at: string | null;
    last_error: string | null;
    paused: boolean;
  },
  cap: number,
): ChoiceSourceView {
  const snapshot = readSnapshot(row.snapshot);
  return {
    provider: row.provider as SourceProvider,
    connectionId: row.connection_id,
    locator: row.locator as Record<string, string>,
    mapping: ChoiceMapping.parse(row.mapping),
    refresh: row.refresh as Refresh,
    preview: snapshot.slice(0, 10),
    count: row.option_count,
    skipped: row.skipped_duplicates,
    refreshedAt: row.refreshed_at,
    lastError: row.last_error,
    paused: row.paused,
    options: snapshot.slice(0, cap).map((o) => ({ id: o.id, label: o.label })),
  };
}

const QuestionRef = z.object({
  questionId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  type: z.enum(["single_select", "multi_select", "dropdown"]),
  layout: z.string().max(20).optional(),
});

export async function getChoiceSourceAction(
  formId: string,
  question: z.input<typeof QuestionRef>,
): Promise<{ ok: true; source: ChoiceSourceView | null } | Fail> {
  const ctx = await access(formId, false);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  const q = QuestionRef.safeParse(question);
  if (!q.success) return fail("Not found.");
  const { data } = await ctx.supabase
    .from("choice_sources")
    .select("*")
    .eq("form_id", formId)
    .eq("question_id", q.data.questionId)
    .maybeSingle();
  return {
    ok: true,
    source: data ? view(data, draftOptionCap(q.data.type, q.data.layout)) : null,
  };
}

const SaveChoice = z.object({
  provider: Provider,
  connectionId: z.string().uuid(),
  locator: z.unknown(),
  mapping: ChoiceMapping,
  refresh: z.enum(["15m", "1h", "manual"]).default("15m"),
});

/** Saves the source and reads it at once: the panel shows the preview,
 * and the builder takes the first options as its copy. */
export async function saveChoiceSourceAction(
  formId: string,
  question: z.input<typeof QuestionRef>,
  input: z.input<typeof SaveChoice>,
): Promise<{ ok: true; source: ChoiceSourceView; error?: string } | Fail> {
  const ctx = await access(formId, true);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  const q = QuestionRef.safeParse(question);
  const parsed = SaveChoice.safeParse(input);
  if (!q.success || !parsed.success) return fail("Check the settings.");
  const { provider, connectionId, mapping, refresh } = parsed.data;
  const loc =
    provider === "google_sheets"
      ? SheetLocator.safeParse(parsed.data.locator)
      : AirtableLocator.safeParse(parsed.data.locator);
  if (!loc.success) return fail("Pick the sheet again.");
  const connection = await ownConnection(ctx.admin, ctx.workspace.id, connectionId);
  if (!connection || connection.provider !== provider) return fail("Connect it first.");

  const now = Date.now();
  const row = {
    workspace_id: ctx.workspace.id,
    form_id: formId,
    question_id: q.data.questionId,
    connection_id: connectionId,
    provider,
    locator: loc.data as Json,
    mapping: mapping as unknown as Json,
    refresh,
    paused: false,
    next_refresh_at: nextRefreshAt(refresh, now, true),
    updated_at: new Date(now).toISOString(),
  };
  const { data: saved, error } = await ctx.admin
    .from("choice_sources")
    .upsert(row, { onConflict: "form_id,question_id" })
    .select("*")
    .single();
  if (error || !saved) return fail("Couldn't save that. Try again.");
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "integration.connected",
    target: { type: "form", id: formId },
    metadata: { provider, feature: "choices_from_sheet", questionId: q.data.questionId },
  }).catch(() => undefined);
  const outcome = await refreshChoiceSource(ctx.admin, saved, { now });
  const { data: fresh } = await ctx.admin
    .from("choice_sources")
    .select("*")
    .eq("id", saved.id)
    .single();
  // The next refresh keeps the random offset in the interval.
  return {
    ok: true,
    source: view(fresh ?? saved, draftOptionCap(q.data.type, q.data.layout)),
    ...(outcome.ok ? {} : { error: outcome.error }),
  };
}

export async function refreshChoiceSourceAction(
  formId: string,
  question: z.input<typeof QuestionRef>,
): Promise<{ ok: true; source: ChoiceSourceView; error?: string } | Fail> {
  const ctx = await access(formId, true);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  const q = QuestionRef.safeParse(question);
  if (!q.success) return fail("Not found.");
  const { data: source } = await ctx.admin
    .from("choice_sources")
    .select("*")
    .eq("form_id", formId)
    .eq("question_id", q.data.questionId)
    .maybeSingle();
  if (!source) return fail("Set up the sheet first.");
  if (source.paused) {
    // "Refresh now" on a copied form confirms its connection.
    await ctx.admin.from("choice_sources").update({ paused: false }).eq("id", source.id);
  }
  const outcome = await refreshChoiceSource(ctx.admin, { ...source, paused: false });
  const { data: fresh } = await ctx.admin
    .from("choice_sources")
    .select("*")
    .eq("id", source.id)
    .single();
  return {
    ok: true,
    source: view(fresh ?? source, draftOptionCap(q.data.type, q.data.layout)),
    ...(outcome.ok ? {} : { error: outcome.error }),
  };
}

/** Back to typed options: the source goes; old answers keep their labels. */
export async function removeChoiceSourceAction(
  formId: string,
  questionId: string,
): Promise<{ ok: true } | Fail> {
  const ctx = await access(formId, true);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  await ctx.admin
    .from("choice_sources")
    .delete()
    .eq("form_id", formId)
    .eq("question_id", questionId);
  return { ok: true };
}

// ---- Prefill from a sheet ------------------------------------------------------

export type PrefillView = {
  allowed: boolean;
  canManage: boolean;
  source: {
    provider: SourceProvider;
    connectionId: string | null;
    locator: Record<string, string>;
    key: PrefillKey;
    fields: PrefillField[];
    onNoMatch: "empty" | "stop";
    stopMessage: string | null;
    enabled: boolean;
    paused: boolean;
    lastError: string | null;
  } | null;
  stats: { lookups: number; noMatch: number; timeouts: number };
  formUrl: string | null;
};

export async function getPrefillAction(formId: string): Promise<PrefillView | Fail> {
  const ctx = await access(formId, false);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  const since = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);
  const [{ data: row }, { data: days }] = await Promise.all([
    ctx.supabase
      .from("prefill_sources")
      .select(
        "provider, connection_id, locator, key, fields, on_no_match, stop_message, enabled, paused, last_error",
      )
      .eq("form_id", formId)
      .maybeSingle(),
    ctx.supabase
      .from("prefill_lookup_days")
      .select("lookups, no_match, timeouts")
      .eq("form_id", formId)
      .gte("day", since),
  ]);
  const key = row ? PrefillKey.safeParse(row.key) : null;
  const fields = row ? PrefillField.array().safeParse(row.fields) : null;
  return {
    allowed: ctx.allowed,
    canManage: ctx.manage,
    source:
      row && key?.success && fields?.success
        ? {
            provider: row.provider as SourceProvider,
            connectionId: row.connection_id,
            locator: row.locator as Record<string, string>,
            key: key.data,
            fields: fields.data,
            onNoMatch: row.on_no_match as "empty" | "stop",
            stopMessage: row.stop_message,
            enabled: row.enabled,
            paused: row.paused,
            lastError: row.last_error,
          }
        : null,
    stats: (days ?? []).reduce(
      (a, d) => ({
        lookups: a.lookups + d.lookups,
        noMatch: a.noMatch + d.no_match,
        timeouts: a.timeouts + d.timeouts,
      }),
      { lookups: 0, noMatch: 0, timeouts: 0 },
    ),
    formUrl: ctx.form.slug ? formUrl(ctx.form.slug) : null,
  };
}

const formUrl = (slug: string) =>
  `${(process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "")}/f/${slug}`;

const SavePrefill = z.object({
  provider: Provider,
  connectionId: z.string().uuid(),
  locator: z.unknown(),
  key: PrefillKey,
  fields: z.array(PrefillField).min(1).max(MAX_PREFILL_FIELDS),
  onNoMatch: z.enum(["empty", "stop"]).default("empty"),
  stopMessage: z.string().trim().max(300).nullable().default(null),
  enabled: z.boolean().default(true),
});

async function draftQuestions(
  supabase: Awaited<ReturnType<typeof getCurrentWorkspace>>["supabase"],
  formId: string,
) {
  const { data } = await supabase
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .eq("status", "draft")
    .maybeSingle();
  return data ? parseFormSchema(data.schema).questions : [];
}

export async function savePrefillAction(
  formId: string,
  input: z.input<typeof SavePrefill>,
): Promise<{ ok: true } | Fail> {
  const ctx = await access(formId, true);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  const parsed = SavePrefill.safeParse(input);
  if (!parsed.success)
    return fail("Check the settings: map at least one column to a question.");
  const p = parsed.data;
  const loc =
    p.provider === "google_sheets"
      ? SheetLocator.safeParse(p.locator)
      : AirtableLocator.safeParse(p.locator);
  if (!loc.success) return fail("Pick the sheet again.");
  const connection = await ownConnection(ctx.admin, ctx.workspace.id, p.connectionId);
  if (!connection || connection.provider !== p.provider) return fail("Connect it first.");
  const key = { ...p.key, name: p.key.from === "signed" ? "pf" : p.key.name };

  const questions = await draftQuestions(ctx.supabase, formId);
  const byId = new Map(questions.map((q) => [q.id, q]));
  const seen = new Set<string>();
  for (const f of p.fields) {
    const q = byId.get(f.questionId);
    if (!q) return fail("A mapped question isn't in the form any more.");
    if (!prefillable(q)) return fail(`"${q.label}" can't be filled from a sheet.`);
    if (seen.has(q.id)) return fail(`"${q.label}" is mapped twice.`);
    seen.add(q.id);
    // Personal answers only from a signed link (owner, 15 Dec 2026).
    if (key.from !== "signed" && isPersonalQuestion(q))
      return fail(
        `"${q.label}" is personal: only a signed link (pf) can fill it, so nobody sees someone else's details by changing the link.`,
      );
  }
  if (key.from === "hidden") {
    const { data: draft } = await ctx.supabase
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .eq("status", "draft")
      .maybeSingle();
    const hidden = draft ? (parseFormSchema(draft.schema).hiddenFields ?? []) : [];
    if (!hidden.some((h) => h.name === key.name))
      return fail(`The form has no hidden field called "${key.name}".`);
  }

  const { data: existing } = await ctx.admin
    .from("prefill_sources")
    .select("id")
    .eq("form_id", formId)
    .maybeSingle();
  const row = {
    workspace_id: ctx.workspace.id,
    form_id: formId,
    connection_id: p.connectionId,
    provider: p.provider,
    locator: loc.data as Json,
    key: key as unknown as Json,
    fields: p.fields as unknown as Json,
    on_no_match: p.onNoMatch,
    stop_message: p.onNoMatch === "stop" ? p.stopMessage : null,
    enabled: p.enabled,
    paused: false,
    last_error: null,
    failing_since: null,
    updated_at: new Date().toISOString(),
  };
  const { error } = existing
    ? await ctx.admin.from("prefill_sources").update(row).eq("id", existing.id)
    : await ctx.admin.from("prefill_sources").insert({
        ...row,
        link_secret: encryptJson(
          newLinkSecret(),
          linkSecretContext(formId),
        ) as unknown as Json,
      });
  if (error) return fail("Couldn't save that. Try again.");
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "integration.connected",
    target: { type: "form", id: formId },
    metadata: { provider: p.provider, feature: "prefill_from_sheet" },
  }).catch(() => undefined);
  revalidatePath(`/forms/${formId}/settings`);
  return { ok: true };
}

export async function removePrefillAction(formId: string): Promise<{ ok: true } | Fail> {
  const ctx = await access(formId, true);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  await ctx.admin.from("prefill_sources").delete().eq("form_id", formId);
  revalidatePath(`/forms/${formId}/settings`);
  return { ok: true };
}

async function savedPrefill(
  ctx: Exclude<Awaited<ReturnType<typeof access>>, { error: string }>,
  formId: string,
) {
  const { data } = await ctx.admin
    .from("prefill_sources")
    .select("*")
    .eq("form_id", formId)
    .maybeSingle();
  if (!data) return null;
  const key = PrefillKey.safeParse(data.key);
  const fields = PrefillField.array().safeParse(data.fields);
  return key.success && fields.success
    ? { row: data, key: key.data, fields: fields.data }
    : null;
}

/** "Test a lookup": what a link with this key would fill, and how long
 * it took. The owner can see the sheet anyway, so personal answers show. */
export async function testPrefillAction(
  formId: string,
  key: string,
): Promise<
  { ok: true; found: { label: string; value: string }[] | null; ms: number } | Fail
> {
  const ctx = await access(formId, true);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  const saved = await savedPrefill(ctx, formId);
  if (!saved) return fail("Save the settings first.");
  if (!key.trim() || key.length > 320) return fail("Type a key to look up.");
  const started = Date.now();
  try {
    const row = await lookupRow(
      ctx.admin,
      saved.row as never,
      saved.key.column,
      key,
      saved.fields.map((f) => f.column),
      { timeoutMs: 10_000 },
    );
    const ms = Date.now() - started;
    if (!row) return { ok: true, found: null, ms };
    const questions = await draftQuestions(ctx.supabase, formId);
    const { answers } = rowAnswers(questions, saved.fields, row, { signed: true });
    const byId = new Map(questions.map((q) => [q.id, q]));
    return {
      ok: true,
      ms,
      found: saved.fields.map((f) => ({
        label: byId.get(f.questionId)?.label ?? f.column,
        value:
          answers[f.questionId] !== undefined
            ? (row[f.column] ?? "")
            : row[f.column]
              ? `${row[f.column]} (doesn't fit the question)`
              : "(empty)",
      })),
    };
  } catch (error) {
    return fail(sourceMessage(error));
  }
}

/** One signed link, made on the server (the secret never reaches the page). */
export async function signedLinkAction(
  formId: string,
  key: string,
): Promise<{ ok: true; link: string } | Fail> {
  const ctx = await access(formId, true);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  const saved = await savedPrefill(ctx, formId);
  if (!saved) return fail("Save the settings first.");
  if (!ctx.form.slug) return fail("Publish the form first.");
  if (!key.trim() || key.length > 320) return fail("Type the key, such as their email.");
  return {
    ok: true,
    link: signedLink(formUrl(ctx.form.slug), prefillSecret(saved.row), formId, key),
  };
}

/** A CSV of a signed link for every row with a key: for a mail merge. */
export async function signedLinksCsvAction(
  formId: string,
): Promise<{ ok: true; csv: string; rows: number } | Fail> {
  const ctx = await access(formId, true);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  const saved = await savedPrefill(ctx, formId);
  if (!saved) return fail("Save the settings first.");
  if (!ctx.form.slug) return fail("Publish the form first.");
  try {
    const table = await readTable(
      ctx.admin,
      {
        provider: saved.row.provider as SourceProvider,
        connection_id: saved.row.connection_id,
        locator: saved.row.locator,
      },
      { max: 5000, fields: [saved.key.column] },
    );
    const secret = prefillSecret(saved.row);
    const url = formUrl(ctx.form.slug);
    const seen = new Set<string>();
    const lines = [`${csvCell(saved.key.column)},${csvCell("Prefilled link")}`];
    for (const r of table.rows) {
      const key = (r[saved.key.column] ?? "").trim();
      if (!key || seen.has(key.toLowerCase())) continue;
      seen.add(key.toLowerCase());
      lines.push(`${csvCell(key)},${csvCell(signedLink(url, secret, formId, key))}`);
    }
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "export.responses",
      target: { type: "form", id: formId },
      metadata: { feature: "prefill_links", rows: lines.length - 1 },
    }).catch(() => undefined);
    return { ok: true, csv: `${lines.join("\n")}\n`, rows: lines.length - 1 };
  } catch (error) {
    return fail(sourceMessage(error));
  }
}

/** The link secret, for an integration that makes signed links itself. */
export async function revealPrefillSecretAction(
  formId: string,
): Promise<{ ok: true; secret: string } | Fail> {
  const ctx = await access(formId, true);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  const saved = await savedPrefill(ctx, formId);
  if (!saved) return fail("Save the settings first.");
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "integration.secret_revealed",
    target: { type: "form", id: formId },
    metadata: { feature: "prefill_links" },
  }).catch(() => undefined);
  return { ok: true, secret: prefillSecret(saved.row) };
}
