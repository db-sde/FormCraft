"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordAudit } from "@/domains/audit/record";
import { EntitlementError, requireFeature } from "@/domains/billing";
import { canEdit } from "@/domains/workspaces";
import { hasPermission } from "@/domains/workspaces/permissions";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveClientIp } from "@/lib/http/ip";
import { decryptJson, encryptJson, type EncryptedPayload } from "@/lib/crypto/encryption";
import type { Json } from "@/lib/supabase/database.types";
import { readPaymentConfig } from "@/domains/payments/config";
import {
  MetaSettingsInput,
  MetaTokenInput,
  defaultConsentText,
  defaultEvents,
  tokenContext,
  tokenHint,
} from "@/domains/meta/config";
import {
  dispatchDueMetaEvents,
  removeMetaToken,
  retryMetaDelivery,
  saveMetaToken,
  sendMetaTestEvent,
} from "@/domains/meta/capi";
import { readPanelSettings, type MetaPanelSettings } from "@/domains/meta/panel";

/**
 * The Meta card's actions (Formflow features, stage 3). Each checks the
 * person may manage this form's integrations and that the plan includes
 * the Conversions API before touching anything; the settings and log are
 * then read and written with the server's client (no one else has grants
 * on them).
 */

type Result = { ok: true; message?: string } | { ok: false; message: string };

async function manageableForm(formId: string) {
  if (!z.string().uuid().safeParse(formId).success) {
    return { error: "Form not found." } as const;
  }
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
    await requireFeature(supabase, workspace.id, "meta_capi");
  } catch (error) {
    if (error instanceof EntitlementError) return { error: error.message } as const;
    throw error;
  }
  return { supabase, workspace, user, admin: createAdminClient() } as const;
}

/** The row, made with defaults the first time anything is saved:
 * Purchase on only when the form takes a payment (NF26-03). */
async function ensureSettings(
  admin: ReturnType<typeof createAdminClient>,
  formId: string,
  workspaceName: string,
) {
  const { data: form } = await admin
    .from("forms")
    .select("payment_config")
    .eq("id", formId)
    .maybeSingle();
  await admin.from("meta_capi_settings").upsert(
    {
      form_id: formId,
      consent_text: defaultConsentText(workspaceName),
      events: defaultEvents(!!readPaymentConfig(form?.payment_config ?? null)),
    },
    { onConflict: "form_id", ignoreDuplicates: true },
  );
}

const PixelId = z
  .string()
  .trim()
  .transform((v) => v.replace(/\s+/g, ""))
  // Empty is allowed: the Privacy tab can be saved before there's a
  // pixel (QA NEW-RC-01); nothing is sent to Meta without one.
  .pipe(
    z.union([
      z.literal("").transform(() => null),
      z.string().regex(/^[0-9]{15,16}$/, "A Meta pixel ID is 15 or 16 digits."),
    ]),
  );

function done(formId: string): Result {
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

export async function saveMetaSettingsAction(
  formId: string,
  input: z.input<typeof MetaSettingsInput> & { pixelId: string },
): Promise<Result> {
  const pixel = PixelId.safeParse(input.pixelId);
  if (!pixel.success) {
    return {
      ok: false,
      message: pixel.error.issues[0]?.message ?? "Check the pixel ID.",
    };
  }
  const parsed = MetaSettingsInput.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the settings.",
    };
  }
  const ctx = await manageableForm(formId);
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Not allowed." };
  const s = parsed.data;
  const { error: pixelError } = await ctx.supabase
    .from("forms")
    .update({ meta_pixel_id: pixel.data })
    .eq("id", formId)
    .eq("workspace_id", ctx.workspace.id);
  if (pixelError) return { ok: false, message: "Couldn't save. Please try again." };
  await ensureSettings(ctx.admin, formId, ctx.workspace.name);
  const { error } = await ctx.admin
    .from("meta_capi_settings")
    .update({
      enabled: s.enabled,
      events: s.events,
      match_fields: s.matchFields,
      question_map: s.questionMap,
      test_event_code: s.testEventCode || null,
      consent_mode: s.consentMode,
      consent_text: s.consentText,
      privacy_url: s.privacyUrl || null,
      default_country_code: s.defaultCountryCode,
      updated_at: new Date().toISOString(),
    })
    .eq("form_id", formId);
  if (error) return { ok: false, message: "Couldn't save. Please try again." };
  return done(formId);
}

/** Pasted once, stored encrypted, never shown again. */
export async function saveMetaTokenAction(
  formId: string,
  token: string,
): Promise<Result> {
  const parsed = MetaTokenInput.safeParse(token);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the token." };
  }
  const ctx = await manageableForm(formId);
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Not allowed." };
  await ensureSettings(ctx.admin, formId, ctx.workspace.name);
  const { released: ids } = await saveMetaToken(ctx.admin, formId, parsed.data);
  // What waited goes now; the once-a-minute job covers any left over.
  if (ids.length > 0) {
    await dispatchDueMetaEvents(ctx.admin, { deliveryIds: ids.slice(0, 500) }).catch(
      () => null,
    );
  }
  const released = ids.length;
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "integration.secret_rotated",
    target: { type: "form", id: formId },
    metadata: { provider: "meta_capi" },
  });
  revalidatePath(`/forms/${formId}/integrations`);
  return {
    ok: true,
    message:
      released > 0
        ? `Token saved. ${released === 1 ? "1 waiting event is" : `${released} waiting events are`} being sent.`
        : "Token saved.",
  };
}

export async function removeMetaTokenAction(formId: string): Promise<Result> {
  const ctx = await manageableForm(formId);
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Not allowed." };
  await removeMetaToken(ctx.admin, formId);
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "integration.disconnected",
    target: { type: "form", id: formId },
    metadata: { provider: "meta_capi" },
  });
  return done(formId);
}

export async function sendMetaTestEventAction(formId: string): Promise<Result> {
  const ctx = await manageableForm(formId);
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Not allowed." };
  const h = await headers();
  const ip = resolveClientIp((name) => h.get(name));
  const result = await sendMetaTestEvent(ctx.admin, formId, {
    ip: ip === "unknown" ? null : ip,
    userAgent: h.get("user-agent"),
  });
  revalidatePath(`/forms/${formId}/integrations`);
  return result.ok
    ? { ok: true, message: "Test event sent. Check Events Manager → Test events." }
    : result;
}

export async function retryMetaDeliveryAction(
  formId: string,
  deliveryId: string,
): Promise<Result> {
  if (!z.string().uuid().safeParse(deliveryId).success) {
    return { ok: false, message: "Event not found." };
  }
  const ctx = await manageableForm(formId);
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Not allowed." };
  const outcome = await retryMetaDelivery(ctx.admin, formId, deliveryId);
  revalidatePath(`/forms/${formId}/integrations`);
  if (outcome === "not_found") return { ok: false, message: "Event not found." };
  return outcome === "sent"
    ? { ok: true, message: "Sent to Meta." }
    : { ok: false, message: "Meta didn't take it. The log says why." };
}

/** Another form's settings, pixel and token, for this one. The copy
 * comes back so the page can show it (never the token, only its hint);
 * which questions give the email, phone and name stays this form's own. */
export async function copyMetaSettingsAction(
  formId: string,
  fromFormId: string,
): Promise<
  | {
      ok: true;
      message?: string;
      copied: { settings: MetaPanelSettings; pixelId: string };
    }
  | { ok: false; message: string }
> {
  if (!z.string().uuid().safeParse(fromFormId).success || fromFormId === formId) {
    return { ok: false, message: "Form not found." };
  }
  const ctx = await manageableForm(formId);
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Not allowed." };
  // The source must be in the same workspace, read as the person.
  const { data: source } = await ctx.supabase
    .from("forms")
    .select("id, meta_pixel_id")
    .eq("id", fromFormId)
    .eq("workspace_id", ctx.workspace.id)
    .maybeSingle();
  const { data: from } = source
    ? await ctx.admin
        .from("meta_capi_settings")
        .select("*")
        .eq("form_id", fromFormId)
        .maybeSingle()
    : { data: null };
  if (!source || !from) return { ok: false, message: "Form not found." };
  let token: string | null = null;
  try {
    token = from.token
      ? decryptJson<string>(
          from.token as unknown as EncryptedPayload,
          tokenContext(fromFormId),
        )
      : null;
  } catch {
    token = null;
  }
  if (source.meta_pixel_id) {
    await ctx.supabase
      .from("forms")
      .update({ meta_pixel_id: source.meta_pixel_id })
      .eq("id", formId)
      .eq("workspace_id", ctx.workspace.id);
  }
  const { data: copied, error } = await ctx.admin
    .from("meta_capi_settings")
    .upsert(
      {
        form_id: formId,
        enabled: from.enabled,
        events: from.events,
        match_fields: from.match_fields,
        test_event_code: from.test_event_code,
        consent_mode: from.consent_mode,
        consent_text: from.consent_text,
        privacy_url: from.privacy_url,
        default_country_code: from.default_country_code,
        token: token
          ? (encryptJson(token, tokenContext(formId)) as unknown as Json)
          : null,
        token_hint: token ? tokenHint(token) : null,
        status: token ? "ok" : "needs_token",
        last_error: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "form_id" },
    )
    .select("*")
    .single();
  if (error || !copied) return { ok: false, message: "Couldn't copy. Please try again." };
  revalidatePath(`/forms/${formId}/integrations`);
  return {
    ok: true,
    message: "Copied. This form now has the same pixel, token and settings.",
    copied: {
      settings: readPanelSettings(copied),
      pixelId: source.meta_pixel_id ?? "",
    },
  };
}
