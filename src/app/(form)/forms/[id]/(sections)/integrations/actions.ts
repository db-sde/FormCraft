"use server";

import { recordAudit } from "@/domains/audit/record";

import { revalidatePath } from "next/cache";
import {
  createWebhookEndpoint,
  setWebhookEndpointEnabled,
  deleteWebhookEndpoint,
  sendTestDelivery,
  rotateSigningSecret,
  outboundUrlProblem,
  resolvesToDisallowedAddress,
  isSlackWebhookUrl,
  WEBHOOK_EVENTS,
  customHeaderProblem,
  customHeadersFrom,
  redeliverDelivery,
  maskHeaderValue,
  MAX_CUSTOM_HEADERS,
} from "@/domains/webhooks";
import { z } from "zod";
import type { Json } from "@/lib/supabase/database.types";
import { replayAttempt } from "@/domains/responses/records";
import { dispatchDueDeliveries } from "@/domains/webhooks";
import { EntitlementError, requireFeature, type Feature } from "@/domains/billing";
import { canEdit } from "@/domains/workspaces";
import { audit } from "@/domains/audit";
import { PaymentConfig } from "@/domains/payments/config";
import { PAYMENT_REFUSAL } from "@/domains/gamification/prizes";
import { encryptionConflict } from "@/domains/encryption/manage";
import { mappingProblems, verifyHubspotToken } from "@/domains/integrations/hubspot";
import { loadCredential } from "@/domains/integrations/credentials";
import { parseFormSchema } from "@/domains/forms/schema";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ConfirmationSettings,
  saveConfirmationSettings,
} from "@/domains/notifications/confirmation";
import { setSpreadsheetId, setConnectionEnabled, disconnectForm } from "@/domains/sheets";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { trackEvent } from "@/lib/analytics/track";
import { hasPermission, INTEGRATIONS_DENIED } from "@/domains/workspaces/permissions";
import {
  deleteLookup,
  LookupError,
  saveLookup,
  type LookupInput,
} from "@/domains/integrations/lookups";
import { planBlocks } from "@/domains/billing/entitlements";

const MAX_URL_LENGTH = 2000;

export type CreateWebhookResult =
  | { ok: true; id: string; url: string; signingSecret: string; createdAt: string }
  | { ok: false; message: string };

export async function createWebhookEndpointAction(
  formId: string,
  url: string,
  /** "n8n": the production URL of an n8n Webhook node (F-49). */
  kind: "webhook" | "n8n" = "webhook",
): Promise<CreateWebhookResult> {
  if (kind !== "webhook" && kind !== "n8n")
    return { ok: false, message: "Unknown kind." };
  if (!url || url.length > MAX_URL_LENGTH) {
    return { ok: false, message: "Enter a URL." };
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, message: "Enter a valid URL." };
  }
  const localDevHttp =
    process.env.NODE_ENV !== "production" &&
    parsed.protocol === "http:" &&
    parsed.hostname === "localhost";
  if (parsed.protocol !== "https:" && !localDevHttp) {
    return { ok: false, message: "Webhook URLs must use HTTPS." };
  }
  const problem = outboundUrlProblem(parsed);
  if (problem?.includes("ports")) {
    return { ok: false, message: "Webhook URLs must use the standard HTTPS port (443)." };
  }
  if (problem || (await resolvesToDisallowedAddress(parsed.hostname))) {
    return {
      ok: false,
      message: "Webhook URLs must point to a public address, not a private network.",
    };
  }

  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!(await hasPermission(supabase, workspace.id, "manage_integrations")))
    return { ok: false, message: INTEGRATIONS_DENIED };
  try {
    const result = await createWebhookEndpoint(supabase, formId, url, { kind });
    await recordAudit({
      workspaceId: workspace.id,
      actorId: user.id,
      action: "integration.connected",
      target: { type: "form", id: formId },
      metadata: { provider: kind, host: parsed.hostname },
    });
    revalidatePath(`/forms/${formId}/integrations`);
    trackEvent({
      formId,
      eventType: "integration_connected",
      metadata: { provider: kind },
    });
    return {
      ok: true,
      id: result.id,
      url,
      signingSecret: result.signingSecret,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    // Row-level security said no: the same words as the check above
    // (bug list HF-86, HF-25).
    if ((error as { code?: string } | null)?.code === "42501")
      return { ok: false, message: INTEGRATIONS_DENIED };
    return { ok: false, message: "Couldn't add the webhook. Please try again." };
  }
}

const EventsInput = z.object({
  events: z
    .array(z.enum(WEBHOOK_EVENTS))
    .min(1, "Choose at least one event.")
    .max(WEBHOOK_EVENTS.length),
  abandonAfterMinutes: z.number().int().min(5).max(1440),
});

/** What an endpoint is sent (F-53): completed responses, and optionally
 * unfinished ones (saved, abandoned after an idle time, resumed). The
 * unfinished ones only flow for forms that keep unfinished responses. */
export async function setWebhookEventsAction(
  formId: string,
  endpointId: string,
  input: z.input<typeof EventsInput>,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const parsed = EventsInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the events." };
  }
  const { supabase, workspace } = await getCurrentWorkspace();
  if (
    !canEdit(workspace.role) ||
    !(await hasPermission(supabase, workspace.id, "manage_integrations"))
  ) {
    return { ok: false, message: "You can't change this form's integrations." };
  }
  // Events about unfinished responses need the plan's unfinished
  // responses (Starter and up; QA FC15-69).
  if (
    parsed.data.events.some((e) =>
      ["response.partial_saved", "response.abandoned", "response.resumed"].includes(e),
    )
  ) {
    const blocked = await planBlocks(supabase, workspace.id, "partial_responses");
    if (blocked) return { ok: false, message: blocked };
  }
  const { data: endpoint } = await supabase
    .from("webhook_endpoints")
    .select("id, kind, config")
    .eq("id", endpointId)
    .eq("form_id", formId)
    .maybeSingle();
  if (!endpoint || (endpoint.kind !== "webhook" && endpoint.kind !== "n8n")) {
    return { ok: false, message: "Webhook not found." };
  }
  const { error } = await supabase
    .from("webhook_endpoints")
    .update({
      config: {
        ...((endpoint.config ?? {}) as Record<string, unknown>),
        events: parsed.data.events,
        abandonAfterMinutes: parsed.data.abandonAfterMinutes,
      },
    })
    .eq("id", endpointId);
  if (error) return { ok: false, message: "Couldn't save. Please try again." };
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

export async function setWebhookEnabledAction(
  formId: string,
  endpointId: string,
  enabled: boolean,
): Promise<void> {
  const { supabase } = await getCurrentWorkspace();
  await setWebhookEndpointEnabled(supabase, endpointId, enabled);
  revalidatePath(`/forms/${formId}/integrations`);
}

export async function deleteWebhookEndpointAction(
  formId: string,
  endpointId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!(await hasPermission(supabase, workspace.id, "manage_integrations")))
    return { ok: false, message: INTEGRATIONS_DENIED };
  // Said, not silent: the list and its badge stayed out of step (HF-86).
  const deleted = await deleteWebhookEndpoint(supabase, endpointId).catch(() => false);
  if (!deleted) return { ok: false, message: "Couldn't delete it. Please try again." };
  await recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action: "integration.disconnected",
    target: { type: "form", id: formId },
    metadata: { endpointId },
  });
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

/** Only people who manage integrations, for an endpoint in their own
 * workspace (row-level security decides which ids they can see). */
async function manageableEndpoint(endpointId: string) {
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (
    !canEdit(workspace.role) ||
    !(await hasPermission(supabase, workspace.id, "manage_integrations"))
  ) {
    return null;
  }
  const { data } = await supabase
    .from("webhook_endpoints")
    .select("id, form_id")
    .eq("id", endpointId)
    .maybeSingle();
  return data ? { supabase, user, workspace, endpoint: data } : null;
}

export async function sendTestDeliveryAction(
  endpointId: string,
): Promise<{ ok: boolean; error?: string; statusCode?: number }> {
  const access = await manageableEndpoint(endpointId);
  if (!access) return { ok: false, error: "Webhook not found." };
  const result = await sendTestDelivery(createAdminClient(), endpointId);
  revalidatePath(`/forms/${access.endpoint.form_id}/integrations`);
  return {
    ok: result.status === "succeeded",
    error: result.error,
    statusCode: result.statusCode,
  };
}

/** Replaces an endpoint's signing secret; the new one is shown once. */
export async function rotateWebhookSecretAction(
  formId: string,
  endpointId: string,
): Promise<{ ok: true; signingSecret: string } | { ok: false; message: string }> {
  const access = await manageableEndpoint(endpointId);
  if (!access || access.endpoint.form_id !== formId) {
    return { ok: false, message: "Webhook not found." };
  }
  try {
    const signingSecret = await rotateSigningSecret(access.supabase, endpointId);
    if (!signingSecret) return { ok: false, message: "Webhook not found." };
    await recordAudit({
      workspaceId: access.workspace.id,
      actorId: access.user.id,
      action: "integration.secret_rotated",
      target: { type: "form", id: formId },
      metadata: { endpointId },
    });
    return { ok: true, signingSecret };
  } catch {
    return { ok: false, message: "Couldn't make a new secret. Try again." };
  }
}

const SPREADSHEET_ID_PATTERN = /^[a-zA-Z0-9_-]{20,80}$/;

export async function setSpreadsheetIdAction(
  formId: string,
  spreadsheetId: string,
): Promise<{ ok: boolean; message?: string }> {
  const trimmed = spreadsheetId.trim();
  if (!SPREADSHEET_ID_PATTERN.test(trimmed)) {
    return {
      ok: false,
      message:
        "That doesn't look like a spreadsheet ID — copy the long id from the sheet's URL, between /d/ and /edit.",
    };
  }
  const { supabase } = await getCurrentWorkspace();
  await setSpreadsheetId(supabase, formId, trimmed);
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

export async function setSheetsEnabledAction(
  formId: string,
  enabled: boolean,
): Promise<void> {
  const { supabase } = await getCurrentWorkspace();
  await setConnectionEnabled(supabase, formId, enabled);
  revalidatePath(`/forms/${formId}/integrations`);
}

export async function disconnectSheetsAction(formId: string): Promise<{ ok: boolean }> {
  const { supabase } = await getCurrentWorkspace();
  try {
    await disconnectForm(supabase, formId, createAdminClient());
  } catch {
    return { ok: false };
  }
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

export type FeatureResult = { ok: true } | { ok: false; message: string };

/** The form, in a workspace the caller can edit, whose plan includes
 * `feature` — or why not. */
async function editableFormWithFeature(formId: string, feature: Feature) {
  const { supabase, workspace, user } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) return { error: "You have view-only access." } as const;
  const { data: form } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!form) return { error: "Form not found." } as const;
  if (!(await hasPermission(supabase, workspace.id, "manage_integrations"))) {
    return { error: "You don't have permission to manage integrations." } as const;
  }
  try {
    await requireFeature(supabase, workspace.id, feature);
  } catch (error) {
    if (error instanceof EntitlementError) return { error: error.message } as const;
    throw error;
  }
  return { supabase, workspace, user } as const;
}

const QuestionIds = z.array(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)).max(10);

/** Slack (P2.14): a Slack incoming-webhook URL plus the questions to show. */
export async function createSlackAction(
  formId: string,
  url: string,
  questionIds: string[],
): Promise<FeatureResult> {
  const trimmed = url.trim();
  if (!isSlackWebhookUrl(trimmed)) {
    return {
      ok: false,
      message:
        "Paste a Slack incoming-webhook URL (it starts with https://hooks.slack.com/services/).",
    };
  }
  const ids = QuestionIds.safeParse(questionIds);
  if (!ids.success) return { ok: false, message: "Choose up to ten questions." };
  const ctx = await editableFormWithFeature(formId, "slack");
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Not allowed." };
  try {
    await createWebhookEndpoint(ctx.supabase, formId, trimmed, {
      kind: "slack",
      config: { questionIds: ids.data },
    });
    revalidatePath(`/forms/${formId}/integrations`);
    trackEvent({
      formId,
      eventType: "integration_connected",
      metadata: { provider: "slack" },
    });
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "integration.connected",
      target: { type: "form", id: formId },
      metadata: { provider: "slack" },
    });
    return { ok: true };
  } catch {
    return { ok: false, message: "Couldn't connect Slack. Please try again." };
  }
}

export async function setSlackQuestionsAction(
  formId: string,
  endpointId: string,
  questionIds: string[],
): Promise<FeatureResult> {
  const ids = QuestionIds.safeParse(questionIds);
  if (!ids.success) return { ok: false, message: "Choose up to ten questions." };
  const ctx = await editableFormWithFeature(formId, "slack");
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Not allowed." };
  const { error } = await ctx.supabase
    .from("webhook_endpoints")
    .update({ config: { questionIds: ids.data } })
    .eq("id", endpointId)
    .eq("form_id", formId)
    .eq("kind", "slack");
  if (error) return { ok: false, message: "Couldn't save that." };
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

/** Confirmation emails to respondents (P2.18). */
export async function saveConfirmationAction(
  formId: string,
  settings: ConfirmationSettings,
): Promise<FeatureResult> {
  const parsed = ConfirmationSettings.safeParse({
    ...settings,
    ctaLabel: settings.ctaLabel?.trim() || null,
    ctaUrl: settings.ctaUrl?.trim() || null,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the fields." };
  }
  if (parsed.data.enabled && !parsed.data.recipientQuestionId) {
    return { ok: false, message: "Choose the question with the respondent's email." };
  }
  if (!parsed.data.enabled) {
    // Switching it off is always allowed, plan or not.
    const { supabase, workspace } = await getCurrentWorkspace();
    if (!canEdit(workspace.role))
      return { ok: false, message: "You have view-only access." };
    await saveConfirmationSettings(supabase, formId, parsed.data);
    revalidatePath(`/forms/${formId}/integrations`);
    return { ok: true };
  }
  const ctx = await editableFormWithFeature(formId, "confirmation_emails");
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Not allowed." };
  // An encrypted email can't receive messages (P3 spec 38).
  const conflict = await encryptionConflict(createAdminClient(), formId, {
    context: { confirmationRecipientId: parsed.data.recipientQuestionId },
  });
  if (conflict) return { ok: false, message: conflict };
  try {
    await saveConfirmationSettings(ctx.supabase, formId, parsed.data);
    revalidatePath(`/forms/${formId}/integrations`);
    return { ok: true };
  } catch {
    return { ok: false, message: "Couldn't save. Please try again." };
  }
}

const TrackingInput = z.object({
  gaMeasurementId: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^G-[A-Z0-9]{4,12}$/, "A Google Analytics ID looks like G-XXXXXXX.")
    .or(z.literal("")),
  gtmContainerId: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^GTM-[A-Z0-9]{4,10}$/, "A Tag Manager ID looks like GTM-XXXXXX.")
    .or(z.literal("")),
  metaPixelId: z
    .string()
    .trim()
    .regex(/^[0-9]{6,20}$/, "A Meta Pixel ID is a number.")
    .or(z.literal("")),
  linkedinPartnerId: z
    .string()
    .trim()
    .regex(/^[0-9]{4,10}$/, "A LinkedIn Partner ID is a number.")
    .or(z.literal(""))
    .default(""),
  linkedinConversionId: z
    .string()
    .trim()
    .regex(/^[0-9]{4,12}$/, "A LinkedIn conversion ID is a number.")
    .or(z.literal(""))
    .default(""),
  tiktokPixelId: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{15,25}$/, "A TikTok Pixel ID is 15–25 letters and numbers.")
    .or(z.literal(""))
    .default(""),
  consent: z.enum(["none", "ask"]).default("none"),
});

/** Analytics and ad pixels (P2.12): identifiers only, never code. */
export async function saveTrackingAction(
  formId: string,
  input: z.input<typeof TrackingInput>,
): Promise<FeatureResult> {
  const parsed = TrackingInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the IDs." };
  }
  if (parsed.data.linkedinConversionId && !parsed.data.linkedinPartnerId) {
    return { ok: false, message: "Add the LinkedIn Partner ID for the conversion." };
  }
  const clearing =
    !parsed.data.gaMeasurementId &&
    !parsed.data.gtmContainerId &&
    !parsed.data.metaPixelId &&
    !parsed.data.linkedinPartnerId &&
    !parsed.data.tiktokPixelId;
  const ctx = clearing
    ? await (async () => {
        const c = await getCurrentWorkspace();
        return canEdit(c.workspace.role) ? c : { error: "You have view-only access." };
      })()
    : await editableFormWithFeature(formId, "tracking_pixels");
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Not allowed." };
  // LinkedIn and TikTok are Pro and up (GA4, GTM and Meta from Starter).
  if (parsed.data.linkedinPartnerId || parsed.data.tiktokPixelId) {
    const blocked = await planBlocks(ctx.supabase, ctx.workspace.id, "advanced_pixels");
    if (blocked) return { ok: false, message: blocked };
  }
  const { data, error } = await ctx.supabase
    .from("forms")
    .update({
      ga_measurement_id: parsed.data.gaMeasurementId || null,
      gtm_container_id: parsed.data.gtmContainerId || null,
      meta_pixel_id: parsed.data.metaPixelId || null,
      linkedin_partner_id: parsed.data.linkedinPartnerId || null,
      linkedin_conversion_id: parsed.data.linkedinConversionId || null,
      tiktok_pixel_id: parsed.data.tiktokPixelId || null,
      pixel_consent: parsed.data.consent,
    })
    .eq("id", formId)
    .eq("workspace_id", ctx.workspace.id)
    .select("id");
  if (error || !data?.length)
    return { ok: false, message: "Couldn't save. Please try again." };
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

/** Payment on submit (P2.17): a fixed price or a calculated variable.
 * Null removes it. */
export async function savePaymentConfigAction(
  formId: string,
  config: z.input<typeof PaymentConfig> | null,
): Promise<FeatureResult> {
  if (config !== null && !PaymentConfig.safeParse(config).success) {
    return {
      ok: false,
      message:
        PaymentConfig.safeParse(config).error?.issues[0]?.message ??
        "Check the payment settings.",
    };
  }
  const ctx = config
    ? await editableFormWithFeature(formId, "payments")
    : await (async () => {
        const c = await getCurrentWorkspace();
        return canEdit(c.workspace.role) ? c : { error: "You have view-only access." };
      })();
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Not allowed." };
  if (config) {
    // A reward game (P3 spec 58) needs free entry.
    const { data: game } = await ctx.supabase
      .from("reward_games")
      .select("kind")
      .eq("form_id", formId)
      .maybeSingle();
    if (game?.kind) return { ok: false, message: PAYMENT_REFUSAL };
    // Amount-off coupons are stored in the currency they were made in:
    // changing the currency under them would change what they're worth.
    const { data: current } = await ctx.supabase
      .from("forms")
      .select("payment_config")
      .eq("id", formId)
      .maybeSingle();
    const before = current?.payment_config
      ? PaymentConfig.safeParse(current.payment_config)
      : null;
    if (
      before?.success &&
      before.data.currency !== PaymentConfig.parse(config).currency
    ) {
      const { count } = await ctx.supabase
        .from("coupons")
        .select("id", { count: "exact", head: true })
        .eq("form_id", formId)
        .eq("kind", "amount");
      if (count) {
        return {
          ok: false,
          message: `This form has amount-off coupons in ${before.data.currency.toUpperCase()}. Delete them before changing the currency (percentage coupons are fine).`,
        };
      }
    }
    // The amount can't come from an encrypted answer (P3 spec 38).
    const amountVariableId = PaymentConfig.parse(config).amountVariableId;
    if (amountVariableId) {
      const conflict = await encryptionConflict(createAdminClient(), formId, {
        context: { paymentVariableId: amountVariableId },
      });
      if (conflict) return { ok: false, message: conflict };
    }
    // Only a provider this workspace has connected.
    const { data: connected } = await ctx.supabase.rpc("integration_status", {
      p_workspace_id: ctx.workspace.id,
    });
    const provider = PaymentConfig.parse(config).provider;
    if (!connected?.some((c) => c.provider === provider && c.status === "ok")) {
      return {
        ok: false,
        message: `Connect ${provider === "razorpay" ? "Razorpay" : "Stripe"} in Settings → Connections first.`,
      };
    }
  }
  const { data, error } = await ctx.supabase
    .from("forms")
    .update({ payment_config: config ? PaymentConfig.parse(config) : null })
    .eq("id", formId)
    .eq("workspace_id", ctx.workspace.id)
    .select("id");
  if (error || !data?.length)
    return { ok: false, message: "Couldn't save. Please try again." };
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

const HubspotMappingInput = z
  .record(
    z.string().regex(/^[a-z][a-z0-9_]{0,99}$/),
    // A question (and part), or a company detail (P3 spec 59).
    z
      .string()
      .regex(
        /^([A-Za-z0-9_-]{1,64}(\.[a-z]+)?|company:(name|size|industry|location|linkedin|website))$/,
      ),
  )
  .refine((m) => Object.keys(m).length <= 50, "Map up to 50 properties.");

/** HubSpot contact sync for this form (P2.15): the field mapping.
 * Null turns it off. */
export async function saveHubspotSyncAction(
  formId: string,
  mapping: Record<string, string> | null,
): Promise<FeatureResult> {
  const ctx = await editableFormWithFeature(formId, "business_apps");
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Not allowed." };
  const { data: existing } = await ctx.supabase
    .from("webhook_endpoints")
    .select("id")
    .eq("form_id", formId)
    .eq("kind", "hubspot")
    .maybeSingle();
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: mapping === null ? "integration.disconnected" : "integration.connected",
    target: { type: "form", id: formId },
    metadata: { provider: "hubspot" },
  });
  if (mapping === null) {
    if (existing)
      await ctx.supabase.from("webhook_endpoints").delete().eq("id", existing.id);
    revalidatePath(`/forms/${formId}/integrations`);
    return { ok: true };
  }
  const parsed = HubspotMappingInput.safeParse(mapping);
  if (!parsed.success) return { ok: false, message: "Check the property names." };
  if (!parsed.data.email) {
    return {
      ok: false,
      message: "Map a question to Email — contacts are matched by email.",
    };
  }
  if (existing) {
    await ctx.supabase
      .from("webhook_endpoints")
      .update({ config: { mapping: parsed.data } })
      .eq("id", existing.id);
  } else {
    await createWebhookEndpoint(ctx.supabase, formId, "https://api.hubapi.com", {
      kind: "hubspot",
      config: { mapping: parsed.data },
    });
  }
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

/** "Test mapping": the mapping fits the form and the token still works
 * (without creating a contact). */
export async function testHubspotAction(
  formId: string,
  mapping: Record<string, string>,
): Promise<FeatureResult> {
  const ctx = await editableFormWithFeature(formId, "business_apps");
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Not allowed." };
  const { data: draft } = await ctx.supabase
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .eq("status", "draft")
    .single();
  const problems = mappingProblems(parseFormSchema(draft!.schema), mapping);
  if (problems.length) return { ok: false, message: problems[0] };
  const credential = await loadCredential<{ token: string }>(
    createAdminClient(),
    ctx.workspace.id,
    "hubspot",
  );
  if (!credential)
    return { ok: false, message: "Connect HubSpot in Settings → Connections first." };
  if (!(await verifyHubspotToken(credential.token))) {
    return {
      ok: false,
      message: "HubSpot rejected the token. Reconnect it in Settings → Connections.",
    };
  }
  return { ok: true };
}

/** Data lookups (logic spec phase 24): an API call after a question,
 * whose reply fills the form's URL fields. The URL is checked like a
 * webhook's (HTTPS, public address); its secret header is encrypted. */
export async function saveLookupAction(
  formId: string,
  input: LookupInput,
  lookupId?: string,
): Promise<FeatureResult> {
  if (lookupId !== undefined && !z.string().uuid().safeParse(lookupId).success)
    return { ok: false, message: "Lookup not found." };
  const ctx = await editableFormWithFeature(formId, "data_lookups");
  if ("error" in ctx) return { ok: false, message: ctx.error as string };
  const admin = createAdminClient();
  try {
    const id = await saveLookup(admin, formId, input, {
      id: lookupId,
      createdBy: ctx.user.id,
    });
    await audit(admin, {
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "integration.connected",
      target: { type: "form", id: formId },
      metadata: { provider: "lookup", lookup: id },
    });
    revalidatePath(`/forms/${formId}/integrations`);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof LookupError ? error.message : "Couldn't save the lookup.",
    };
  }
}

export async function deleteLookupAction(
  formId: string,
  lookupId: string,
): Promise<FeatureResult> {
  if (!z.string().uuid().safeParse(lookupId).success)
    return { ok: false, message: "Lookup not found." };
  // Removing one is allowed on any plan (after a downgrade, say).
  const { supabase, workspace, user } = await getCurrentWorkspace();
  const { data: form } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (
    !form ||
    !canEdit(workspace.role) ||
    !(await hasPermission(supabase, workspace.id, "manage_integrations"))
  ) {
    return { ok: false, message: "You don't have permission to manage integrations." };
  }
  const admin = createAdminClient();
  await deleteLookup(admin, formId, lookupId);
  await audit(admin, {
    workspaceId: workspace.id,
    actorId: user.id,
    action: "integration.disconnected",
    target: { type: "form", id: formId },
    metadata: { provider: "lookup", lookup: lookupId },
  });
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

/** Sends a failed webhook delivery again from the delivery log (QA
 * FC15-70): the same signed payload goes back in the queue now. Needs
 * the right to manage this form's integrations. */
export async function retryDeliveryAction(
  formId: string,
  deliveryId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { supabase, workspace, user } = await getCurrentWorkspace();
  if (
    !canEdit(workspace.role) ||
    !(await hasPermission(supabase, workspace.id, "manage_integrations"))
  ) {
    return { ok: false, message: "You can't change this form's integrations." };
  }
  // Read as the caller: row-level security decides whether it's theirs.
  const { data: delivery } = await supabase
    .from("webhook_deliveries")
    .select("id, response_id, status, webhook_endpoints!inner(form_id)")
    .eq("id", deliveryId)
    .eq("webhook_endpoints.form_id", formId)
    .maybeSingle();
  if (!delivery || !delivery.response_id)
    return { ok: false, message: "Delivery not found." };
  if (delivery.status !== "failed" && delivery.status !== "exhausted") {
    return { ok: false, message: "Only a failed delivery can be sent again." };
  }
  const admin = createAdminClient();
  const queued = await replayAttempt(admin, {
    target: "webhook",
    id: deliveryId,
    responseId: delivery.response_id,
    actorId: user.id,
  });
  if (!queued) return { ok: false, message: "That delivery can't be sent again." };
  await dispatchDueDeliveries(admin, { responseId: delivery.response_id }).catch(
    () => null,
  );
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

/** Names an endpoint, to tell several apart (QA FC15-70). */
export async function setWebhookNameAction(
  formId: string,
  endpointId: string,
  name: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const trimmed = name.trim().slice(0, 60);
  const { supabase, workspace } = await getCurrentWorkspace();
  if (
    !canEdit(workspace.role) ||
    !(await hasPermission(supabase, workspace.id, "manage_integrations"))
  ) {
    return { ok: false, message: "You can't change this form's integrations." };
  }
  const { data: endpoint } = await supabase
    .from("webhook_endpoints")
    .select("id, config")
    .eq("id", endpointId)
    .eq("form_id", formId)
    .maybeSingle();
  if (!endpoint) return { ok: false, message: "Webhook not found." };
  const config = { ...((endpoint.config ?? {}) as Record<string, unknown>) };
  if (trimmed) config.name = trimmed;
  else delete config.name;
  const { error } = await supabase
    .from("webhook_endpoints")
    .update({ config: config as Json })
    .eq("id", endpointId);
  if (error) return { ok: false, message: "Couldn't save. Please try again." };
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

/** "Redeliver now" from the delivery log (other screens §4): the same
 * payload as a new delivery at the top of the log. */
export async function redeliverAction(
  formId: string,
  deliveryId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { supabase, workspace } = await getCurrentWorkspace();
  if (
    !canEdit(workspace.role) ||
    !(await hasPermission(supabase, workspace.id, "manage_integrations"))
  ) {
    return { ok: false, message: "You can't change this form's integrations." };
  }
  // Read as the caller: row-level security decides whether it's theirs.
  const { data: delivery } = await supabase
    .from("webhook_deliveries")
    .select("id, webhook_endpoints!inner(form_id)")
    .eq("id", deliveryId)
    .eq("webhook_endpoints.form_id", formId)
    .maybeSingle();
  if (!delivery) return { ok: false, message: "Delivery not found." };
  const result = await redeliverDelivery(createAdminClient(), deliveryId);
  if (!result.ok) return result;
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

const HeaderRows = z
  .array(
    z.object({
      name: z.string().trim().max(64),
      // null keeps the saved value of the header called `keep`.
      value: z.string().max(1000).nullable(),
      keep: z.string().max(64).optional(),
    }),
  )
  .max(MAX_CUSTOM_HEADERS);

/** A webhook's own headers (other screens §4). Saved values aren't sent
 * back to the browser, so an unchanged row says which one to keep. */
export async function saveCustomHeadersAction(
  formId: string,
  endpointId: string,
  rows: z.infer<typeof HeaderRows>,
): Promise<
  | { ok: true; headers: { name: string; masked: string }[] }
  | { ok: false; message: string }
> {
  const parsed = HeaderRows.safeParse(rows);
  if (!parsed.success) return { ok: false, message: "Up to 10 headers." };
  const access = await manageableEndpoint(endpointId);
  if (!access || access.endpoint.form_id !== formId) {
    return { ok: false, message: "Webhook not found." };
  }
  const admin = createAdminClient();
  const { data: current } = await admin
    .from("webhook_endpoints")
    .select("custom_headers")
    .eq("id", endpointId)
    .single();
  const saved = new Map(
    customHeadersFrom(current?.custom_headers).map((h) => [h.name, h.value]),
  );
  const next: { name: string; value: string }[] = [];
  const seen = new Set<string>();
  for (const row of parsed.data) {
    if (!row.name && !row.value) continue;
    const value = row.value ?? saved.get(row.keep ?? row.name) ?? "";
    const header = { name: row.name, value };
    const problem = customHeaderProblem(header);
    if (problem) return { ok: false, message: problem };
    if (seen.has(row.name.toLowerCase())) {
      return { ok: false, message: `${row.name} is listed twice.` };
    }
    seen.add(row.name.toLowerCase());
    next.push(header);
  }
  // Written as the caller: row-level security checks it's theirs.
  const { error } = await access.supabase
    .from("webhook_endpoints")
    .update({ custom_headers: next as unknown as Json })
    .eq("id", endpointId);
  if (error) return { ok: false, message: "Couldn't save. Please try again." };
  await recordAudit({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    action: "integration.headers_changed",
    target: { type: "form", id: formId },
    // Names only: values may be keys.
    metadata: { endpointId, headers: next.map((h) => h.name).join(", ") },
  });
  revalidatePath(`/forms/${formId}/integrations`);
  return {
    ok: true,
    headers: next.map((h) => ({
      name: h.name,
      masked: maskHeaderValue(h.value),
    })),
  };
}

/** Shows a webhook's signing secret to someone who manages it, and
 * records that they looked. */
export async function revealWebhookSecretAction(
  formId: string,
  endpointId: string,
): Promise<{ ok: true; secret: string } | { ok: false; message: string }> {
  const access = await manageableEndpoint(endpointId);
  if (!access || access.endpoint.form_id !== formId) {
    return { ok: false, message: "Webhook not found." };
  }
  const { data } = await createAdminClient()
    .from("webhook_endpoints")
    .select("signing_secret, kind")
    .eq("id", endpointId)
    .single();
  if (!data || data.kind === "slack") return { ok: false, message: "No secret to show." };
  await recordAudit({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    action: "integration.secret_revealed",
    target: { type: "form", id: formId },
    metadata: { endpointId },
  });
  return { ok: true, secret: data.signing_secret };
}

/** Dismisses the note naming the integrations a restore from Trash
 * turned off (P1 spec 11). */
export async function dismissReconnectNoteAction(
  formId: string,
): Promise<{ ok: boolean }> {
  const { supabase, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) return { ok: false };
  // A move's note (P1 spec 12) goes too, unless payments are still
  // waiting to be turned back on.
  const { data: form } = await supabase
    .from("forms")
    .select("moved_from")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  const waiting = Boolean(
    (form?.moved_from as { payment_config?: unknown } | null)?.payment_config,
  );
  const { error } = await supabase
    .from("forms")
    .update({ reconnect_after_restore: [], ...(waiting ? {} : { moved_from: null }) })
    .eq("id", formId)
    .eq("workspace_id", workspace.id);
  if (!error) revalidatePath(`/forms/${formId}/integrations`);
  return { ok: !error };
}
