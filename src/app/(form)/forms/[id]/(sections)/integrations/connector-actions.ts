"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canAdmin, canEdit } from "@/domains/workspaces";
import { hasPermission } from "@/domains/workspaces/permissions";
import { audit } from "@/domains/audit";
import { Condition } from "@/domains/forms/schema/logic-model";
import {
  dispatchConnectorJobs,
  releaseHeldJobs,
  replayJob,
  revokeConnection,
  runJob,
  saveConnection,
} from "@/domains/connectors/framework";
import "@/domains/connectors/registry";
import { connectorAllowed } from "@/domains/connectors/plans";
import { draftConnection } from "@/domains/connectors/providers/keyed";
import {
  PROPERTY_NAME,
  RESERVED_PROPERTIES,
} from "@/domains/connectors/providers/analytics";
import { rateLimit } from "@/domains/abuse/limit";
import { trackEvent } from "@/lib/analytics/track";
import { TokenError } from "@/domains/connectors/oauth";
import {
  isLinkProvider,
  linkRow,
  workspaceConnection,
  type LinkProvider,
} from "@/domains/connectors/links";
import { Mapping } from "@/domains/connectors/mapping";
import { marketingProblem } from "@/domains/connectors/marketing-rules";
import { parseFormSchema } from "@/domains/forms/schema";
import {
  appInfo,
  isReplayable,
  SETTINGS_SCHEMAS,
  type Choice,
  type FieldInfo,
} from "@/domains/connectors/catalog";
import { ADAPTERS } from "@/domains/connectors/providers";
import { AppError, type ApiCtx } from "@/domains/connectors/providers/shared";

type Fail = { ok: false; message: string };
const NO_PERMISSION: Fail = {
  ok: false,
  message: "You need permission to manage integrations to change this.",
};

/** Editors of the form who may manage integrations (server check; the
 * table's policy checks the same). */
async function manager(formId: string, provider: string) {
  if (!isLinkProvider(provider)) return null;
  const { supabase, workspace, user } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) return null;
  if (
    !canAdmin(workspace.role) &&
    !(await hasPermission(supabase, workspace.id, "manage_integrations"))
  )
    return null;
  const { data: form } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  return form ? { supabase, workspace, user, provider: provider as LinkProvider } : null;
}

async function apiCtx(
  workspaceId: string,
  provider: LinkProvider,
): Promise<ApiCtx | null> {
  const admin = createAdminClient();
  const connection = await workspaceConnection(admin, workspaceId, provider);
  return connection ? { admin, connection, fetch } : null;
}

function readable(error: unknown): string {
  if (error instanceof AppError) return error.message;
  if (error instanceof TokenError) return "The app refused the connection. Reconnect it.";
  return "Couldn't reach the app. Please try again.";
}

/** Options for a settings picker (bases, tables, databases, audiences). */
export async function connectorChoicesAction(
  formId: string,
  provider: string,
  source: string,
  parent?: string,
): Promise<{ ok: true; choices: Choice[] } | Fail> {
  const ctx = await manager(formId, provider);
  if (!ctx) return NO_PERMISSION;
  const api = await apiCtx(ctx.workspace.id, ctx.provider);
  if (!api) return { ok: false, message: "Connect the app first." };
  try {
    return {
      ok: true,
      choices: await ADAPTERS[ctx.provider].choices(api, source.slice(0, 40), parent),
    };
  } catch (error) {
    return { ok: false, message: readable(error) };
  }
}

/** The destination's fields, with the ones that can't be filled. */
export async function connectorFieldsAction(
  formId: string,
  provider: string,
  settings: Record<string, unknown>,
): Promise<{ ok: true; fields: FieldInfo[] } | Fail> {
  const ctx = await manager(formId, provider);
  if (!ctx) return NO_PERMISSION;
  const api = await apiCtx(ctx.workspace.id, ctx.provider);
  if (!api) return { ok: false, message: "Connect the app first." };
  try {
    return { ok: true, fields: await ADAPTERS[ctx.provider].fields(api, settings) };
  } catch (error) {
    return { ok: false, message: readable(error) };
  }
}

const LinkInput = z.object({
  enabled: z.boolean(),
  settings: z.record(z.string(), z.unknown()),
  mapping: Mapping,
  condition: Condition.nullable(),
  /** Also send respondents' edits (spec 6), where the app updates. */
  sendEdits: z.boolean().default(false),
});

/** Saves the form's link to an app (one per app). */
export async function saveConnectorLinkAction(
  formId: string,
  provider: string,
  input: z.input<typeof LinkInput>,
): Promise<{ ok: true } | Fail> {
  const parsed = LinkInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the mapping and condition." };
  const ctx = await manager(formId, provider);
  if (!ctx) return NO_PERMISSION;
  const settings = SETTINGS_SCHEMAS[ctx.provider].safeParse(parsed.data.settings);
  if (!settings.success) {
    return { ok: false, message: "Choose where responses go before saving." };
  }
  const s = settings.data as Record<string, unknown>;
  if (ctx.provider === "salesforce" && s.dedupe === "external_id" && !s.externalIdField) {
    return { ok: false, message: "Choose the External ID field to match on." };
  }
  const fields = parsed.data.mapping.map((r) => r.field);
  if (new Set(fields).size !== fields.length) {
    return { ok: false, message: "Each field can only be filled once." };
  }
  // Typed property names (Segment, Mixpanel): a sane name, not ours.
  if (appInfo(ctx.provider)?.freeFields) {
    const bad = fields.find((f) => !PROPERTY_NAME.test(f) || RESERVED_PROPERTIES.has(f));
    if (bad !== undefined)
      return {
        ok: false,
        message: RESERVED_PROPERTIES.has(bad)
          ? `"${bad}" is sent already; use another name.`
          : "Property names start with a letter and use letters, numbers, spaces, _ - . or $ (up to 60).",
      };
  }
  // Email apps (spec 2): an email question, and consent or a lawful reason.
  const app = appInfo(ctx.provider);
  if (app?.marketing) {
    const { data: draft } = await ctx.supabase
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .eq("status", "draft")
      .maybeSingle();
    let schema = null;
    try {
      schema = draft ? parseFormSchema(draft.schema) : null;
    } catch {
      schema = null;
    }
    const problem = marketingProblem(app, s, schema);
    if (problem) return { ok: false, message: problem };
  }
  const { data: before } = await ctx.supabase
    .from("connector_links")
    .select("id, paused_reason")
    .eq("form_id", formId)
    .eq("provider", ctx.provider)
    .maybeSingle();
  const { error } = await ctx.supabase.from("connector_links").upsert(
    {
      ...linkRow({
        formId,
        provider: ctx.provider,
        enabled: parsed.data.enabled,
        settings: s,
        mapping: parsed.data.mapping,
        condition: parsed.data.condition,
        sendEdits: parsed.data.sendEdits,
      }),
      created_by: ctx.user.id,
    },
    { onConflict: "form_id,provider" },
  );
  if (error) return { ok: false, message: "Couldn't save. Please try again." };
  // A deleted list was the reason for the pause: picking one resumes it.
  if (before?.paused_reason === "destination_missing") {
    const admin = createAdminClient();
    await admin
      .from("connector_links")
      .update({ paused_reason: null, paused_at: null, consecutive_failures: 0 })
      .eq("id", before.id);
    await releaseHeldJobs(admin, { linkId: before.id, reason: "paused" });
  }
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

/** Removes the form's link to an app (the app stays connected). */
export async function deleteConnectorLinkAction(
  formId: string,
  provider: string,
): Promise<{ ok: true } | Fail> {
  const ctx = await manager(formId, provider);
  if (!ctx) return NO_PERMISSION;
  const { error } = await ctx.supabase
    .from("connector_links")
    .delete()
    .eq("form_id", formId)
    .eq("provider", ctx.provider);
  if (error) return { ok: false, message: "Couldn't remove it. Please try again." };
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

/** Disconnects the workspace from an app: every form stops syncing to it,
 * and its queued syncs are skipped (replayable after reconnecting). */
export async function disconnectAppAction(
  formId: string,
  provider: string,
): Promise<{ ok: true } | Fail> {
  const ctx = await manager(formId, provider);
  if (!ctx) return NO_PERMISSION;
  const admin = createAdminClient();
  // Working or needing reconnection: either way it's this workspace's.
  const { data: connection } = await admin
    .from("connector_connections")
    .select("id")
    .eq("workspace_id", ctx.workspace.id)
    .eq("provider", ctx.provider)
    .is("user_id", null)
    .neq("status", "revoked")
    .maybeSingle();
  if (!connection) return { ok: true };
  await revokeConnection(admin, connection.id);
  await audit(admin, {
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "integration.disconnected",
    metadata: { provider: ctx.provider },
  });
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

// --- P2 spec 1: the integration hub ------------------------------------------

/**
 * Connects an app with the owner's own key: the values are tidied and
 * checked with one read call (where the app has one) before anything is
 * saved, then kept encrypted. Replaces the workspace's connection, so a
 * reconnect keeps every form's mapping and sends what was waiting.
 */
export async function connectWithKeyAction(
  formId: string,
  provider: string,
  values: Record<string, string>,
): Promise<{ ok: true; account: string } | Fail> {
  const ctx = await manager(formId, provider);
  if (!ctx) return NO_PERMISSION;
  const keys = ADAPTERS[ctx.provider].keys;
  const info = appInfo(ctx.provider);
  if (!keys || !info?.keyAuth)
    return { ok: false, message: "This app connects another way." };
  const admin = createAdminClient();
  if (!(await connectorAllowed(admin, ctx.workspace.id, ctx.provider)))
    return { ok: false, message: `${info.label} isn't included in your plan.` };
  // Each try calls the app: a few a minute is plenty for a person.
  if (!(await rateLimit(`connect-key:${ctx.user.id}`, 10, 10 * 60_000)).allowed)
    return { ok: false, message: "Too many tries. Wait a few minutes, then try again." };
  const clean: Record<string, string> = {};
  for (const f of info.keyAuth.fields) {
    const v = values[f.key];
    clean[f.key] = typeof v === "string" ? v.slice(0, 600) : "";
  }
  const prepared = keys.prepare(clean);
  if (!prepared.ok) return prepared;
  const draft = draftConnection(
    ctx.provider,
    ctx.workspace.id,
    prepared.settings,
    prepared.secrets,
  );
  const tested = await keys.test({ admin, connection: draft, fetch }).catch(() => ({
    ok: false as const,
    reason: `Couldn't reach ${info.label}. Try again in a minute.`,
  }));
  if (!tested.ok) return { ok: false, message: tested.reason };
  await saveConnection(admin, {
    workspaceId: ctx.workspace.id,
    userId: null,
    provider: ctx.provider,
    tokens: draft.tokens,
    label: `${info.label} (${tested.account})`,
    settings: prepared.settings,
    createdBy: ctx.user.id,
  });
  await audit(admin, {
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "integration.connected",
    metadata: { provider: ctx.provider, with: "key" },
  });
  trackEvent({
    formId,
    eventType: "integration_connected",
    metadata: { provider: ctx.provider },
  });
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true, account: tested.account };
}

/** Turns a paused link back on: what waited goes out (spec 1). */
export async function resumeLinkAction(
  formId: string,
  provider: string,
): Promise<{ ok: true; sent: number } | Fail> {
  const ctx = await manager(formId, provider);
  if (!ctx) return NO_PERMISSION;
  const admin = createAdminClient();
  const { data: link } = await admin
    .from("connector_links")
    .select("id, paused_reason")
    .eq("form_id", formId)
    .eq("provider", ctx.provider)
    .maybeSingle();
  if (!link) return { ok: false, message: "This form doesn't send to that app." };
  if (!(await connectorAllowed(admin, ctx.workspace.id, ctx.provider)))
    return {
      ok: false,
      message: `${appInfo(ctx.provider)?.label ?? "This app"} isn't included in your plan. Upgrade to resume it.`,
    };
  await admin
    .from("connector_links")
    .update({
      enabled: true,
      paused_reason: null,
      paused_at: null,
      consecutive_failures: 0,
      updated_at: new Date().toISOString(),
    })
    .eq("id", link.id);
  const sent =
    (await releaseHeldJobs(admin, { linkId: link.id, reason: "paused" })) +
    (await releaseHeldJobs(admin, { linkId: link.id, reason: "plan" }));
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true, sent };
}

export type TestOutcome = {
  status: "succeeded" | "failed" | "skipped" | "held" | "running";
  message: string | null;
  code: number | null;
  responseId: string;
};

/**
 * Sends the form's newest response through the link now and says what
 * happened (spec 1's "Send a test"). The app updates what that response
 * made before, so testing twice doesn't duplicate.
 */
export async function sendTestAction(
  formId: string,
  provider: string,
): Promise<{ ok: true; outcome: TestOutcome } | Fail> {
  const ctx = await manager(formId, provider);
  if (!ctx) return NO_PERMISSION;
  if (!(await rateLimit(`connector-test:${ctx.user.id}`, 20, 10 * 60_000)).allowed)
    return { ok: false, message: "Too many tests. Wait a few minutes." };
  const admin = createAdminClient();
  const { data: link } = await admin
    .from("connector_links")
    .select("id")
    .eq("form_id", formId)
    .eq("provider", ctx.provider)
    .maybeSingle();
  if (!link) return { ok: false, message: "Save the settings first." };
  const { data: response } = await admin
    .from("responses")
    .select("id")
    .eq("form_id", formId)
    .eq("status", "completed")
    .order("completed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!response)
    return {
      ok: false,
      message: "There's no response to send yet. Fill in the form once, then test.",
    };
  const { data: connection } = await admin
    .from("connector_connections")
    .select("id")
    .eq("workspace_id", ctx.workspace.id)
    .eq("provider", ctx.provider)
    .is("user_id", null)
    .neq("status", "revoked")
    .maybeSingle();
  if (!connection) return { ok: false, message: "Connect the app first." };
  const { data: job, error } = await admin
    .from("connector_jobs")
    .insert({
      connection_id: connection.id,
      workspace_id: ctx.workspace.id,
      provider: ctx.provider,
      action: "sync_response",
      idempotency_key: `test:${link.id}:${Date.now()}`,
      response_id: response.id,
      link_id: link.id,
      event: "test",
      payload: { linkId: link.id },
      status: "running",
      attempt_count: 1,
    })
    .select("*")
    .single();
  if (error || !job) return { ok: false, message: "Couldn't start the test." };
  await runJob(admin, job, fetch);
  const { data: done } = await admin
    .from("connector_jobs")
    .select("status, last_error, last_code")
    .eq("id", job.id)
    .single();
  revalidatePath(`/forms/${formId}/integrations`);
  const status = (done?.status ?? "failed") as string;
  return {
    ok: true,
    outcome: {
      status: (status === "exhausted" ? "failed" : status) as TestOutcome["status"],
      message: done?.last_error ?? null,
      code: done?.last_code ?? null,
      responseId: response.id,
    },
  };
}

/** Sends failed deliveries again: one, or every failed one of the link. */
export async function retryDeliveriesAction(
  formId: string,
  provider: string,
  jobId: string | null,
): Promise<{ ok: true; retried: number } | Fail> {
  const ctx = await manager(formId, provider);
  if (!ctx) return NO_PERMISSION;
  const admin = createAdminClient();
  const { data: link } = await admin
    .from("connector_links")
    .select("id")
    .eq("form_id", formId)
    .eq("provider", ctx.provider)
    .maybeSingle();
  if (!link) return { ok: false, message: "This form doesn't send to that app." };
  let q = admin
    .from("connector_jobs")
    .select("id, status, action, last_error, response_id")
    .eq("link_id", link.id)
    .in("status", ["failed", "exhausted", "skipped"])
    .limit(500);
  if (jobId) q = q.eq("id", jobId);
  const { data: jobs } = await q;
  let retried = 0;
  const responses = new Set<string>();
  for (const job of (jobs ?? []).filter(isReplayable)) {
    if (await replayJob(admin, job.id)) {
      retried += 1;
      if (job.response_id) responses.add(job.response_id);
    }
  }
  if (jobId && !retried)
    return {
      ok: false,
      message: "That one can't be sent again now. Is the app connected?",
    };
  // Sent now rather than at the next cron run: one at once, so its row
  // shows the result; many after the reply (the cron catches the rest).
  const send = async (responseId: string) =>
    dispatchConnectorJobs(admin, { responseId }).catch(() => undefined);
  if (jobId) await Promise.all([...responses].map(send));
  else
    after(async () => {
      for (const id of [...responses].slice(0, 50)) await send(id);
    });
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true, retried };
}

const IntegrationRequest = z.object({
  service: z.string().trim().min(2).max(80),
  details: z.string().trim().max(500).optional(),
});

/** "Ask for an integration": kept for Haikuform staff to read. */
export async function requestIntegrationAction(
  formId: string,
  input: z.input<typeof IntegrationRequest>,
): Promise<{ ok: true } | Fail> {
  const parsed = IntegrationRequest.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Name the app you'd like." };
  const { supabase, workspace, user } = await getCurrentWorkspace();
  const { data: form } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!form) return NO_PERMISSION;
  if (!(await rateLimit(`integration-request:${user.id}`, 5, 60 * 60_000)).allowed)
    return { ok: false, message: "Thanks, we've got your requests. Try again later." };
  const { error } = await createAdminClient()
    .from("integration_requests")
    .insert({
      workspace_id: workspace.id,
      user_id: user.id,
      service: parsed.data.service,
      details: parsed.data.details || null,
    });
  if (error) return { ok: false, message: "Couldn't send it. Please try again." };
  return { ok: true };
}

/** The detail page's On switch: stops or restarts sending, keeping the
 * settings. Turning it on also clears a pause. */
export async function setLinkEnabledAction(
  formId: string,
  provider: string,
  enabled: boolean,
): Promise<{ ok: true } | Fail> {
  const ctx = await manager(formId, provider);
  if (!ctx) return NO_PERMISSION;
  if (enabled) {
    const r = await resumeLinkAction(formId, provider);
    return r.ok ? { ok: true } : r;
  }
  const { error } = await ctx.supabase
    .from("connector_links")
    .update({ enabled: false, updated_at: new Date().toISOString() })
    .eq("form_id", formId)
    .eq("provider", ctx.provider);
  if (error) return { ok: false, message: "Couldn't change it. Please try again." };
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}
