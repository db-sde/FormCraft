import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { readableTitle } from "@/domains/logic/recall-pattern";
import type { Entitlements } from "@/domains/billing/entitlements";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { tagCatalog, tagKeys, type SavedKeys } from "@/domains/doc-templates/keys";
import { listLinks } from "@/domains/connectors/links";
import { appInfo } from "@/domains/connectors/catalog";
import { findConnection } from "@/domains/connectors/framework";
import { parseSetup } from "@/domains/signatures/setup";
import { respondentLabel } from "@/domains/approvals/engine";
import { loadResponseContext } from "@/domains/responses/context";
import { Definition, Trigger, definitionProblems, type CheckContext } from "./definition";
import { findStep, flatten, renumber } from "./tree";
import { nextScheduleTime, safeZone } from "./schedule";
import type { StepRecord } from "./steps";

type Client = SupabaseClient<Database>;
type AutomationRow = Database["public"]["Tables"]["automations"]["Row"];

/** Earlier definitions kept for running runs. */
export const KEPT_VERSIONS = 20;

function monthStart(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

/** What the builder offers, and what a definition is checked against. */
export async function checkContext(
  admin: Client,
  input: {
    formId: string;
    workspaceId: string;
    schema: FormSchemaV1;
    entitlements: Entitlements;
  },
): Promise<CheckContext & { options: BuilderOptions }> {
  const { formId, workspaceId, schema } = input;
  const [form, docs, pdfs, hooks, links, sheets, flow, hubspotCred] = await Promise.all([
    admin
      .from("forms")
      .select("document_tag_keys, signing_setup")
      .eq("id", formId)
      .maybeSingle(),
    admin.from("document_templates").select("id, name").eq("form_id", formId),
    admin.from("pdf_templates").select("id, name").eq("form_id", formId),
    admin.from("webhook_endpoints").select("id, url, kind, config").eq("form_id", formId),
    listLinks(admin, formId),
    admin
      .from("sheets_connections")
      .select("spreadsheet_id")
      .eq("form_id", formId)
      .maybeSingle(),
    admin.from("approval_flows").select("enabled").eq("form_id", formId).maybeSingle(),
    admin
      .from("integration_credentials")
      .select("status")
      .eq("workspace_id", workspaceId)
      .eq("provider", "hubspot")
      .maybeSingle(),
  ]);
  const saved = (form.data?.document_tag_keys ?? {}) as SavedKeys;
  const tags = tagCatalog(schema, saved);
  const linkInfo = new Map<string, { label: string; needsReconnect: boolean }>();
  for (const link of links) {
    const connection = await findConnection(admin, workspaceId, link.provider);
    linkInfo.set(link.id, {
      label: appInfo(link.provider)?.label ?? link.provider,
      needsReconnect: !connection || connection.status !== "ok",
    });
  }
  const hubspot = (hooks.data ?? []).find((h) => h.kind === "hubspot");
  const mapping =
    (hubspot?.config as { mapping?: Record<string, string> } | null)?.mapping ?? {};
  const templates = [
    ...(docs.data ?? []).map((t) => ({ id: t.id, label: `${t.name} (template)` })),
    ...(pdfs.data ?? []).map((t) => ({ id: t.id, label: `${t.name} (fillable PDF)` })),
  ];
  const webhooks = (hooks.data ?? [])
    .filter((h) => h.kind === "webhook")
    .map((h) => ({ id: h.id, label: h.url.replace(/^https?:\/\//, "").slice(0, 60) }));
  const signing = parseSetup(form.data?.signing_setup ?? null);
  return {
    questions: new Map(
      schema.questions.map((q) => [
        q.id,
        {
          type: q.type,
          label: readableTitle(q.label, schema.questions, "Untitled question"),
        },
      ]),
    ),
    knownTags: new Set(tags.map((t) => t.tag)),
    emailTags: (() => {
      const keys = tagKeys(schema, saved);
      return new Set(
        schema.questions
          .filter((q) => q.type === "email" && keys.has(q.id))
          .map((q) => `answer.${keys.get(q.id)}`),
      );
    })(),
    templates: new Set(templates.map((t) => t.id)),
    webhooks: new Set(webhooks.map((w) => w.id)),
    links: linkInfo,
    hubspot: {
      connected: Boolean(hubspotCred.data),
      invalid: hubspotCred.data?.status === "invalid",
      mapped: Boolean(mapping.email) || Object.keys(mapping).length > 0,
    },
    sheets: {
      connected: Boolean(sheets.data),
      spreadsheet: Boolean(sheets.data?.spreadsheet_id),
    },
    approvals: Boolean(flow.data?.enabled),
    signing: signing.enabled,
    entitlements: input.entitlements,
    timeZone: safeZone(schema.meta.timezone),
    options: {
      tags: tags.map((t) => ({ tag: t.tag, label: t.label, group: t.group })),
      templates,
      webhooks,
      apps: links.map((l) => ({
        id: l.id,
        label: linkInfo.get(l.id)?.label ?? l.provider,
      })),
      questions: schema.questions
        .filter(
          (q) =>
            !["statement", "welcome_screen", "thank_you", "end_screen"].includes(q.type),
        )
        .map((q) => ({
          id: q.id,
          label: readableTitle(q.label, schema.questions, "Untitled question"),
          type: q.type,
        })),
    },
  };
}

export type BuilderOptions = {
  tags: { tag: string; label: string; group: string }[];
  templates: { id: string; label: string }[];
  webhooks: { id: string; label: string }[];
  apps: { id: string; label: string }[];
  questions: { id: string; label: string; type: string }[];
};

export type AutomationSummary = {
  id: string;
  name: string;
  enabled: boolean;
  pausedReason: string | null;
  trigger: Trigger | null;
  runsThisMonth: number;
  failedThisMonth: number;
  last: { status: string; error: string | null; at: string } | null;
};

/** The form's automations for the list. */
export async function listAutomations(
  admin: Client,
  formId: string,
): Promise<AutomationSummary[]> {
  const { data: rows } = await admin
    .from("automations")
    .select("id, name, enabled, paused_reason, trigger, created_at")
    .eq("form_id", formId)
    .order("created_at");
  const out: AutomationSummary[] = [];
  for (const row of rows ?? []) {
    const since = monthStart();
    const [{ count: runs }, { count: failed }, { data: last }] = await Promise.all([
      admin
        .from("automation_runs")
        .select("id", { count: "exact", head: true })
        .eq("automation_id", row.id)
        .eq("is_test", false)
        .neq("status", "over_limit")
        .gte("created_at", since),
      admin
        .from("automation_runs")
        .select("id", { count: "exact", head: true })
        .eq("automation_id", row.id)
        .eq("is_test", false)
        .eq("status", "failed")
        .gte("created_at", since),
      admin
        .from("automation_runs")
        .select("status, error, created_at")
        .eq("automation_id", row.id)
        .eq("is_test", false)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    const trigger = Trigger.safeParse(row.trigger);
    out.push({
      id: row.id,
      name: row.name,
      enabled: row.enabled,
      pausedReason: row.paused_reason,
      trigger: trigger.success ? trigger.data : null,
      runsThisMonth: runs ?? 0,
      failedThisMonth: failed ?? 0,
      last: last ? { status: last.status, error: last.error, at: last.created_at } : null,
    });
  }
  return out;
}

export const DEFAULT_TRIGGER: Trigger = { kind: "new_response", includePartial: false };

/**
 * What would stop this builder state being turned on, without saving it
 * (HF-111: the list clears as soon as the problem is fixed).
 */
export function previewProblems(
  body: { trigger?: unknown; definition?: unknown },
  check: CheckContext,
): string[] {
  const trigger = Trigger.safeParse(body.trigger ?? DEFAULT_TRIGGER);
  if (!trigger.success) return ["The trigger isn't valid."];
  const parsed = Definition.safeParse(body.definition ?? { condition: null, steps: [] });
  if (!parsed.success)
    return [parsed.error.issues[0]?.message ?? "The steps aren't valid."];
  return definitionProblems(trigger.data, parsed.data, check);
}

/**
 * A new automation (P3 spec 27). Bug list HF-111: it's made on the
 * builder's first Save, with what was built (or as a copy of another,
 * off), so pressing "New automation" and leaving makes nothing.
 */
export async function createAutomation(
  admin: Client,
  input: {
    formId: string;
    workspaceId: string;
    userId: string;
    entitlements: Entitlements;
    /** The builder's first Save. */
    body?: { name?: unknown; trigger?: unknown; definition?: unknown; enabled?: unknown };
    check?: CheckContext;
    /** Duplicate: this automation, off, as "Copy of …". */
    copyOf?: AutomationRow;
  },
): Promise<
  | { ok: true; id: string; problems?: string[]; enabled?: boolean }
  | { ok: false; message: string; problems?: string[] }
> {
  const limit = input.entitlements.automations_per_form;
  const { count } = await admin
    .from("automations")
    .select("id", { count: "exact", head: true })
    .eq("form_id", input.formId);
  if (limit !== null && (count ?? 0) >= limit) {
    return {
      ok: false,
      message: `Your plan allows ${limit} automation${limit === 1 ? "" : "s"} per form.`,
    };
  }
  const copy = input.copyOf;
  // The first Save's own trigger and steps go in as version 1.
  const firstTrigger = Trigger.safeParse(input.body?.trigger);
  const firstDef = Definition.safeParse(input.body?.definition);
  const { data, error } = await admin
    .from("automations")
    .insert({
      workspace_id: input.workspaceId,
      form_id: input.formId,
      name: copy
        ? `Copy of ${copy.name}`.slice(0, 120)
        : `Automation ${(count ?? 0) + 1}`,
      trigger: (copy?.trigger ??
        (firstTrigger.success ? firstTrigger.data : DEFAULT_TRIGGER)) as unknown as Json,
      definition: (copy?.definition ??
        (firstDef.success
          ? { ...firstDef.data, steps: renumber(firstDef.data.steps) }
          : { condition: null, steps: [] })) as unknown as Json,
      created_by: input.userId,
    })
    .select("*")
    .single();
  if (error) throw error;
  if (!input.body || !input.check) return { ok: true, id: data.id };
  // The first Save: refused means nothing is left behind.
  const saved = await saveAutomation(admin, data, input.body, input.check);
  if (!saved.ok) {
    await admin.from("automations").delete().eq("id", data.id);
    return saved;
  }
  return { ok: true, id: data.id, problems: saved.problems, enabled: saved.enabled };
}

export type SaveResult =
  | { ok: true; version: number; problems: string[]; enabled: boolean }
  | { ok: false; message: string; problems?: string[] };

/**
 * Saves the builder. The definition must be well formed; problems (a
 * missing connection, a tag pointing nowhere) keep an automation from
 * being turned on, and an automation that's on can't be saved with
 * them. A changed definition is a new version: running runs finish on
 * the one they started with.
 */
export async function saveAutomation(
  admin: Client,
  automation: AutomationRow,
  body: { name?: unknown; trigger?: unknown; definition?: unknown; enabled?: unknown },
  check: CheckContext,
  now = new Date(),
): Promise<SaveResult> {
  const name =
    typeof body.name === "string" ? body.name.trim().slice(0, 120) : automation.name;
  if (!name) return { ok: false, message: "Give the automation a name." };
  const trigger = Trigger.safeParse(body.trigger ?? automation.trigger);
  if (!trigger.success) return { ok: false, message: "The trigger isn't valid." };
  const parsed = Definition.safeParse(body.definition ?? automation.definition);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "The steps aren't valid.",
    };
  }
  const definition: Definition = { ...parsed.data, steps: renumber(parsed.data.steps) };
  const enabled = typeof body.enabled === "boolean" ? body.enabled : automation.enabled;
  const problems = definitionProblems(trigger.data, definition, check);
  if (enabled && problems.length) {
    return { ok: false, message: "Fix these before turning it on.", problems };
  }
  // Compared as parsed (defaults filled in), so turning it on or off is
  // never a new version (HF-112).
  const storedDef = Definition.safeParse(automation.definition);
  const storedTrigger = Trigger.safeParse(automation.trigger);
  const changed =
    JSON.stringify(definition) !==
      JSON.stringify(
        storedDef.success
          ? { ...storedDef.data, steps: renumber(storedDef.data.steps) }
          : automation.definition,
      ) ||
    JSON.stringify(trigger.data) !==
      JSON.stringify(storedTrigger.success ? storedTrigger.data : automation.trigger);
  const versions = (automation.versions as unknown[] | null) ?? [];
  const patch: Database["public"]["Tables"]["automations"]["Update"] = {
    name,
    enabled,
    trigger: trigger.data as unknown as Json,
    definition: definition as unknown as Json,
    updated_at: now.toISOString(),
  };
  if (changed) {
    patch.version = automation.version + 1;
    patch.versions = [
      {
        version: automation.version,
        trigger: automation.trigger,
        definition: automation.definition,
      },
      ...versions,
    ].slice(0, KEPT_VERSIONS) as unknown as Json;
  }
  if (trigger.data.kind === "schedule") {
    const zone = safeZone(check.timeZone);
    const keep =
      automation.next_run_at &&
      !changed &&
      new Date(automation.next_run_at).getTime() > now.getTime();
    patch.next_run_at = keep
      ? automation.next_run_at
      : nextScheduleTime(trigger.data.schedule, zone, now).toISOString();
  } else {
    patch.next_run_at = null;
  }
  const { error } = await admin.from("automations").update(patch).eq("id", automation.id);
  if (error) throw error;
  if (changed) await endRetriesOnRemovedSteps(admin, automation, definition, now);
  return { ok: true, version: patch.version ?? automation.version, problems, enabled };
}

/** The steps a run of this version has (the live one, or a kept one). */
function stepsOfVersion(automation: AutomationRow, version: number): Definition | null {
  const raw =
    version === automation.version
      ? automation.definition
      : (
          (automation.versions as { version?: number; definition?: unknown }[] | null) ??
          []
        ).find((v) => v.version === version)?.definition;
  const parsed = Definition.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/**
 * Bug list HF-112: a run waiting to retry a step that the new version no
 * longer has (no step of the same kind and settings) stops, "Step
 * removed", instead of retrying it.
 */
async function endRetriesOnRemovedSteps(
  admin: Client,
  automation: AutomationRow,
  next: Definition,
  now: Date,
): Promise<void> {
  const { data: runs } = await admin
    .from("automation_runs")
    .select("id, automation_version, current_step")
    .eq("automation_id", automation.id)
    .eq("status", "retrying");
  const kept = new Set(
    flatten(next.steps).map((e) => JSON.stringify([e.step.kind, e.step.config])),
  );
  for (const run of runs ?? []) {
    const def = stepsOfVersion(automation, run.automation_version);
    const step = def && run.current_step ? findStep(def.steps, run.current_step) : null;
    if (!step || kept.has(JSON.stringify([step.kind, step.config]))) continue;
    await admin
      .from("automation_runs")
      .update({
        status: "stopped",
        error: "Step removed",
        ended_at: now.toISOString(),
        resume_at: null,
      })
      .eq("id", run.id)
      .eq("status", "retrying");
  }
}

// --- the run log ---------------------------------------------------------------------

export const RUN_STATUSES = [
  "running",
  "waiting",
  "retrying",
  "done",
  "failed",
  "stopped",
  "over_limit",
] as const;

export type RunListItem = {
  id: string;
  createdAt: string;
  endedAt: string | null;
  status: string;
  error: string | null;
  responseId: string | null;
  responseNumber: number | null;
  respondent: string;
  stepsDone: number;
  stepsTotal: number;
  trigger: string;
  version: number;
  waitingOn: string | null;
};

export type RunLog = {
  runs: RunListItem[];
  counts: Record<string, number>;
  monthTotal: number;
};

/** Runs newest first, with counts by status (tests left out). */
export async function runLog(
  admin: Client,
  automationId: string,
  filter: { status?: string | null; days?: number },
  stepsTotal: number,
): Promise<RunLog> {
  const since = new Date(Date.now() - (filter.days ?? 7) * 86_400_000).toISOString();
  let query = admin
    .from("automation_runs")
    .select(
      "id, created_at, ended_at, status, error, response_id, steps, trigger_kind, automation_version, waiting_on",
    )
    .eq("automation_id", automationId)
    .eq("is_test", false)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(200);
  if (filter.status && (RUN_STATUSES as readonly string[]).includes(filter.status)) {
    query = query.eq("status", filter.status);
  }
  const [{ data: rows }, { data: all }] = await Promise.all([
    query,
    admin
      .from("automation_runs")
      .select("status")
      .eq("automation_id", automationId)
      .eq("is_test", false)
      .gte("created_at", monthStart())
      .limit(100_000),
  ]);
  const counts: Record<string, number> = {};
  for (const r of all ?? []) counts[r.status] = (counts[r.status] ?? 0) + 1;
  const ids = [
    ...new Set(
      (rows ?? []).map((r) => r.response_id).filter((x): x is string => Boolean(x)),
    ),
  ];
  const numbers = new Map<string, number>();
  if (ids.length) {
    const { data } = await admin
      .from("response_numbers")
      .select("response_id, number")
      .in("response_id", ids);
    for (const n of data ?? []) numbers.set(n.response_id, n.number);
  }
  const names = new Map<string, string>();
  for (const id of ids.slice(0, 200)) {
    const ctx = await loadResponseContext(admin, id).catch(() => null);
    if (ctx) names.set(id, respondentLabel(ctx));
  }
  return {
    runs: (rows ?? []).map((r) => {
      const steps = (r.steps as unknown as StepRecord[] | null) ?? [];
      const on = (r.waiting_on ?? null) as Record<string, string> | null;
      return {
        id: r.id,
        createdAt: r.created_at,
        endedAt: r.ended_at,
        status: r.status,
        error: r.error,
        responseId: r.response_id,
        responseNumber: r.response_id ? (numbers.get(r.response_id) ?? null) : null,
        respondent: r.response_id
          ? (names.get(r.response_id) ?? "Someone")
          : "Deleted response",
        stepsDone: steps.filter(
          (s) =>
            ["done", "skipped", "would_send"].includes(s.status) || s.skipped_failure,
        ).length,
        stepsTotal,
        trigger: r.trigger_kind,
        version: r.automation_version,
        waitingOn: on?.approval
          ? "approval"
          : on?.signature_request_id
            ? "signatures"
            : on?.until
              ? "wait"
              : null,
      };
    }),
    counts,
    monthTotal: Object.entries(counts)
      .filter(([s]) => s !== "over_limit")
      .reduce((a, [, n]) => a + n, 0),
  };
}

export type RunDetail = {
  id: string;
  status: string;
  error: string | null;
  createdAt: string;
  endedAt: string | null;
  version: number;
  trigger: string;
  currentStep: string | null;
  responseId: string | null;
  steps: StepRecord[];
};

export async function runDetail(
  admin: Client,
  automationId: string,
  runId: string,
): Promise<RunDetail | null> {
  const { data: r } = await admin
    .from("automation_runs")
    .select("*")
    .eq("id", runId)
    .eq("automation_id", automationId)
    .maybeSingle();
  if (!r) return null;
  return {
    id: r.id,
    status: r.status,
    error: r.error,
    createdAt: r.created_at,
    endedAt: r.ended_at,
    version: r.automation_version,
    trigger: r.trigger_kind,
    currentStep: r.current_step,
    responseId: r.response_id,
    steps: (r.steps as unknown as StepRecord[] | null) ?? [],
  };
}
