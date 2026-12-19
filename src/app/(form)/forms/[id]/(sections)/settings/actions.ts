"use server";

import { isConsentQuestion } from "@/domains/leads/checks";
import { SWITCHED_OFF, featureEnabled } from "@/domains/flags";
import { recordAudit } from "@/domains/audit/record";
import { CustomCodeInput, hasCode } from "@/domains/custom-code/rules";
import { saveCustomCode } from "@/domains/custom-code/server";
import { canonicalZone, isTimeZone, scheduleProblem } from "@/domains/forms/schedule";

import { getDraftForEdit, saveDraftSchema, StaleDraftError } from "@/domains/forms";
import { VariantV1 } from "@/domains/forms/schema/v1";
import { parseFormSchema } from "@/domains/forms/schema";
import { applyVariant, ORIGINAL, variantProblems } from "@/domains/forms/variants";
import { ConfidentialSettings } from "@/domains/responses/feedback-report";
import {
  DuplicateBlockingSettings,
  matchProblem,
  type DuplicateBlocking,
} from "@/domains/forms/duplicate-blocking";
import { backfillAnswerFingerprints } from "@/domains/responses/repeats";
import type { QuestionV1 } from "@/domains/forms/schema";

import { revalidatePath } from "next/cache";
import { EditSettings, editsUnavailableReason } from "@/domains/responses/edit-settings";
import type { Json } from "@/lib/supabase/database.types";
import { z } from "zod";
import {
  updatePartialResponseSettings,
  setResumeLinksEnabled,
  updateFormSlug,
  SlugTakenError,
} from "@/domains/forms";
import { setNotificationsEnabled } from "@/domains/notifications";
import { setOpeningEmailEnabled } from "@/domains/notifications/queries";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEdit } from "@/domains/workspaces";
import { restoreVersionIntoDraft, RestoreError } from "@/domains/forms/versions/history";
import { hasPermission } from "@/domains/workspaces/permissions";
import { EntitlementError, requireFeature } from "@/domains/billing/entitlements";
import {
  createExperiment,
  ExperimentError,
  stopExperiment,
  type Arm,
} from "@/domains/experiments";
import {
  MAX_MESSAGE_LENGTH,
  MAX_RESPONSE_CAP,
  setCaptchaRequired,
  updateAvailabilitySettings,
} from "@/domains/forms/availability";
import { setFormPassword } from "@/domains/forms/access";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/domains/forms/access-rules";
import { isTurnstileConfigured } from "@/domains/abuse/turnstile";
import { KioskConfig, KIOSK_PIN_PATTERN, setKioskPin } from "@/domains/forms/kiosk";
import { notSetUpMessage } from "@/lib/not-set-up";
import { getWorkspacePlan, planBlocks } from "@/domains/billing/entitlements";
import { getPublishedSchema } from "@/domains/forms/queries";
import { GeoRule } from "@/domains/geo/rule";
import { forgetCountryRule } from "@/domains/geo/server";
import { FormSeo, isOwnUpload } from "@/domains/forms/seo";
import { encryptionConflict, encryptionOn } from "@/domains/encryption/manage";
import { ENCRYPTED_EDITS_REASON } from "@/domains/encryption/rules";

export type SettingsResult = { ok: true } | { ok: false; message: string };

const RETENTION_CHOICES = [null, 30, 90, 180, 365] as const;

async function ownFormOrFail(formId: string) {
  const { supabase, workspace } = await getCurrentWorkspace();
  const { data } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  return data ? { supabase, workspace } : null;
}

export async function updateUnfinishedSettingsAction(
  formId: string,
  settings: { savePartialResponses: boolean; partialRetentionDays: number | null },
): Promise<SettingsResult> {
  if (!RETENTION_CHOICES.includes(settings.partialRetentionDays as never)) {
    return { ok: false, message: "Choose one of the listed retention periods." };
  }
  const ctx = await ownFormOrFail(formId);
  if (!ctx) return { ok: false, message: "Form not found." };
  if (settings.savePartialResponses) {
    const blocked = await planBlocks(ctx.supabase, ctx.workspace.id, "partial_responses");
    if (blocked) return { ok: false, message: blocked };
  }
  try {
    await updatePartialResponseSettings(ctx.supabase, formId, ctx.workspace.id, {
      savePartialResponses: Boolean(settings.savePartialResponses),
      partialRetentionDays: settings.partialRetentionDays,
    });
    revalidatePath(`/forms/${formId}/settings`);
    return { ok: true };
  } catch {
    return { ok: false, message: "Couldn't save the setting. Please try again." };
  }
}

export async function setResumeLinksAction(
  formId: string,
  enabled: boolean,
): Promise<SettingsResult> {
  const ctx = await ownFormOrFail(formId);
  if (!ctx) return { ok: false, message: "Form not found." };
  try {
    await setResumeLinksEnabled(ctx.supabase, formId, ctx.workspace.id, Boolean(enabled));
    revalidatePath(`/forms/${formId}/settings`);
    return { ok: true };
  } catch {
    return { ok: false, message: "Couldn't save the setting. Please try again." };
  }
}

export async function setNotificationsAction(
  formId: string,
  enabled: boolean,
): Promise<SettingsResult> {
  const ctx = await ownFormOrFail(formId);
  if (!ctx) return { ok: false, message: "Form not found." };
  try {
    await setNotificationsEnabled(ctx.supabase, formId, Boolean(enabled));
    return { ok: true };
  } catch {
    return { ok: false, message: "Couldn't save the setting. Please try again." };
  }
}

export async function setOpeningEmailAction(
  formId: string,
  enabled: boolean,
): Promise<SettingsResult> {
  const ctx = await ownFormOrFail(formId);
  if (!ctx) return { ok: false, message: "Form not found." };
  try {
    await setOpeningEmailEnabled(ctx.supabase, formId, Boolean(enabled));
    return { ok: true };
  } catch {
    return { ok: false, message: "Couldn't save the setting. Please try again." };
  }
}

const SlugInput = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$/,
    "Use 3–60 lowercase letters, numbers and hyphens, starting and ending with a letter or number.",
  );

export async function updateSlugAction(
  formId: string,
  slug: string,
): Promise<SettingsResult & { slug?: string }> {
  const parsed = SlugInput.safeParse(slug);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const ctx = await ownFormOrFail(formId);
  if (!ctx) return { ok: false, message: "Form not found." };
  try {
    await updateFormSlug(ctx.supabase, formId, ctx.workspace.id, parsed.data);
    revalidatePath(`/forms/${formId}`, "layout");
    return { ok: true, slug: parsed.data };
  } catch (error) {
    if (error instanceof SlugTakenError) {
      return { ok: false, message: "That link is already taken — try another." };
    }
    return { ok: false, message: "Couldn't change the link. Please try again." };
  }
}

/** Restores a published/archived version into the draft (P3.10). */
export async function restoreVersionAction(
  formId: string,
  versionId: string,
): Promise<SettingsResult> {
  if (!z.string().uuid().safeParse(versionId).success) {
    return { ok: false, message: "Version not found." };
  }
  const ctx = await ownFormOrFail(formId);
  if (!ctx || !canEdit(ctx.workspace.role))
    return { ok: false, message: "Form not found." };
  try {
    const { versionNumber } = await restoreVersionIntoDraft(
      ctx.supabase,
      formId,
      versionId,
    );
    const { data: auth } = await ctx.supabase.auth.getUser();
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: auth.user?.id ?? null,
      action: "form.version_restored",
      target: { type: "form", id: formId },
      metadata: { version: versionNumber },
    });
    revalidatePath(`/forms/${formId}`);
    revalidatePath(`/forms/${formId}/settings`);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof RestoreError ? error.message : "Couldn't restore it.",
    };
  }
}

/** Someone who may publish this form (A/B tests change what the live
 * link serves). */
async function publisherOrFail(formId: string) {
  const ctx = await ownFormOrFail(formId);
  if (!ctx || !canEdit(ctx.workspace.role)) return null;
  if (!(await hasPermission(ctx.supabase, ctx.workspace.id, "publish"))) return null;
  const { data: auth } = await ctx.supabase.auth.getUser();
  return auth.user ? { ...ctx, userId: auth.user.id } : null;
}

const StartTest = z.object({
  variantFormId: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  split: z.number().int().min(1).max(99),
});

export async function startExperimentAction(
  formId: string,
  input: z.infer<typeof StartTest>,
): Promise<SettingsResult> {
  const parsed = StartTest.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the test's settings." };
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to run tests." };
  try {
    await requireFeature(ctx.supabase, ctx.workspace.id, "ab_testing");
    const id = await createExperiment(ctx.supabase, {
      workspaceId: ctx.workspace.id,
      formId,
      createdBy: ctx.userId,
      ...parsed.data,
    });
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      action: "experiment.started",
      target: { type: "experiment", id },
      metadata: {
        form: formId,
        variant: parsed.data.variantFormId,
        split: parsed.data.split,
      },
    });
    revalidatePath(`/forms/${formId}/settings`);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof ExperimentError || error instanceof EntitlementError
          ? error.message
          : "Couldn't start the test.",
    };
  }
}

export async function stopExperimentAction(
  formId: string,
  experimentId: string,
  winner: Arm | null,
): Promise<SettingsResult & { copiedIntoDraft?: boolean }> {
  if (
    !z.string().uuid().safeParse(experimentId).success ||
    ![null, "a", "b"].includes(winner)
  )
    return { ok: false, message: "Test not found." };
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to stop tests." };
  try {
    const { data: test } = await ctx.supabase
      .from("experiments")
      .select("id")
      .eq("id", experimentId)
      .eq("form_id", formId)
      .maybeSingle();
    if (!test) return { ok: false, message: "Test not found." };
    const { copiedIntoDraft } = await stopExperiment(ctx.supabase, experimentId, winner);
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      action: "experiment.stopped",
      target: { type: "experiment", id: experimentId },
      metadata: { winner },
    });
    revalidatePath(`/forms/${formId}`);
    revalidatePath(`/forms/${formId}/settings`);
    return { ok: true, copiedIntoDraft };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof ExperimentError ? error.message : "Couldn't stop the test.",
    };
  }
}

// --- Who can respond (master spec F-26, F-46, F-47, F-48) ---------------
// Closing a form, capping it, locking it and requiring a CAPTCHA all
// change who can submit to the live link, so they need the same rights
// as publishing, and each change is audited.

const AvailabilityInput = z.object({
  closesAt: z.string().datetime({ offset: true }).nullable(),
  closedMessage: z.string().max(MAX_MESSAGE_LENGTH).nullable(),
  responseCap: z.number().int().min(1).max(MAX_RESPONSE_CAP).nullable(),
  fullMessage: z.string().max(MAX_MESSAGE_LENGTH).nullable(),
  // The closed screen (other screens §5); left as they are when absent.
  closedTitle: z.string().max(120).nullable().optional(),
  closedButton: z
    .object({
      label: z.string().trim().min(1).max(40),
      url: z
        .string()
        .trim()
        .max(500)
        .url()
        .refine((u) => /^https?:\/\//i.test(u), "Use a web address."),
    })
    .nullable()
    .optional(),
  // Open on a set date (P1 spec 5); left as it is when absent.
  schedule: z
    .object({
      opensAt: z.string().datetime({ offset: true }).nullable(),
      timeZone: z.string().max(64).nullable(),
      title: z.string().max(120).nullable(),
      message: z.string().max(MAX_MESSAGE_LENGTH).nullable(),
      button: z
        .object({
          label: z.string().trim().min(1).max(40),
          url: z
            .string()
            .trim()
            .max(500)
            .url()
            .refine((u) => /^https?:\/\//i.test(u), "Use a web address."),
        })
        .nullable(),
      showCountdown: z.boolean(),
    })
    .optional(),
});

export async function updateAvailabilityAction(
  formId: string,
  input: z.infer<typeof AvailabilityInput>,
): Promise<SettingsResult> {
  const parsed = AvailabilityInput.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: `Check the date, a limit between 1 and ${MAX_RESPONSE_CAP.toLocaleString("en-US")}, and messages under ${MAX_MESSAGE_LENGTH} characters.`,
    };
  }
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to change this." };
  try {
    const closesAt = parsed.data.closesAt
      ? new Date(parsed.data.closesAt).toISOString()
      : null;
    const schedule = parsed.data.schedule;
    const opensAt = schedule?.opensAt ? new Date(schedule.opensAt).toISOString() : null;
    if (schedule) {
      if (schedule.timeZone && !isTimeZone(schedule.timeZone)) {
        return { ok: false, message: "Pick a time zone from the list." };
      }
      const { data: stored } = await ctx.supabase
        .from("forms")
        .select("opens_at")
        .eq("id", formId)
        .single();
      const storedOpensAt = stored?.opens_at
        ? new Date(stored.opens_at).toISOString()
        : null;
      const problem = scheduleProblem(opensAt, closesAt, storedOpensAt);
      if (problem) return { ok: false, message: problem };
    }
    const keep =
      parsed.data.closedTitle === undefined || parsed.data.closedButton === undefined
        ? await ctx.supabase
            .from("forms")
            .select("closed_title, closed_button_label, closed_button_url")
            .eq("id", formId)
            .single()
        : null;
    await updateAvailabilitySettings(ctx.supabase, formId, ctx.workspace.id, {
      ...parsed.data,
      ...(schedule
        ? {
            opensAt,
            scheduleTz: schedule.timeZone ? canonicalZone(schedule.timeZone) : null,
            notOpen: {
              title: schedule.title,
              message: schedule.message,
              button: schedule.button,
              showCountdown: schedule.showCountdown,
            },
          }
        : {}),
      closesAt,
      closedTitle:
        parsed.data.closedTitle !== undefined
          ? parsed.data.closedTitle
          : (keep?.data?.closed_title ?? null),
      closedButton:
        parsed.data.closedButton !== undefined
          ? parsed.data.closedButton
          : keep?.data?.closed_button_label && keep.data.closed_button_url
            ? { label: keep.data.closed_button_label, url: keep.data.closed_button_url }
            : null,
    });
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      action: "form.availability_changed",
      target: { type: "form", id: formId },
      metadata: {
        ...(schedule ? { opens_at: opensAt } : {}),
        closes_at: closesAt,
        response_cap: parsed.data.responseCap,
      },
    });
    revalidatePath(`/forms/${formId}/settings`);
    return { ok: true };
  } catch {
    return { ok: false, message: "Couldn't save the setting. Please try again." };
  }
}

/** "Accept responses" off (other screens §5): closes the form now,
 * without waiting for Save, as it's urgent. Everything else is kept. */
export async function closeFormNowAction(formId: string): Promise<SettingsResult> {
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to change this." };
  const closesAt = new Date().toISOString();
  // Closing now also drops an opening date still to come (bug list
  // HF-91): the form is closed, not "opens soon".
  const { error } = await ctx.supabase
    .from("forms")
    .update({ closes_at: closesAt })
    .eq("id", formId)
    .eq("workspace_id", ctx.workspace.id);
  if (!error) {
    await ctx.supabase
      .from("forms")
      .update({ opens_at: null })
      .eq("id", formId)
      .eq("workspace_id", ctx.workspace.id)
      .gt("opens_at", closesAt);
  }
  if (error) return { ok: false, message: "Couldn't close the form. Please try again." };
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    action: "form.availability_changed",
    target: { type: "form", id: formId },
    metadata: { closes_at: closesAt, closed_now: true },
  });
  revalidatePath(`/forms/${formId}/settings`);
  return { ok: true };
}

const PasswordInput = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters.`)
  .max(PASSWORD_MAX_LENGTH, `Use at most ${PASSWORD_MAX_LENGTH} characters.`)
  .nullable();

/** Sets or changes the form's password (null removes it). Everyone who
 * unlocked it with the old password has to enter the new one. */
export async function setFormPasswordAction(
  formId: string,
  password: string | null,
): Promise<SettingsResult> {
  const parsed = PasswordInput.safeParse(password);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to change this." };
  try {
    // The hash table is server-only; the permission check above is what
    // stands in for row-level security here.
    await setFormPassword(createAdminClient(), formId, parsed.data);
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      action: parsed.data === null ? "form.password_removed" : "form.password_set",
      target: { type: "form", id: formId },
    });
    revalidatePath(`/forms/${formId}/settings`);
    return { ok: true };
  } catch {
    return { ok: false, message: "Couldn't save the password. Please try again." };
  }
}

export async function setCaptchaAction(
  formId: string,
  required: boolean,
): Promise<SettingsResult> {
  if (required && !isTurnstileConfigured()) {
    return {
      ok: false,
      message: notSetUpMessage("The bot check (CAPTCHA)"),
    };
  }
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to change this." };
  try {
    await setCaptchaRequired(ctx.supabase, formId, ctx.workspace.id, Boolean(required));
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      action: "form.captcha_changed",
      target: { type: "form", id: formId },
      metadata: { required: Boolean(required) },
    });
    revalidatePath(`/forms/${formId}/settings`);
    return { ok: true };
  } catch {
    return { ok: false, message: "Couldn't save the setting. Please try again." };
  }
}

// --- Kiosk mode (master spec F-15) ---------------------------------------

/** Turns kiosk mode on with these timings, or off (null). */
export async function updateKioskAction(
  formId: string,
  config: { resetSeconds: number; idleSeconds: number } | null,
): Promise<SettingsResult> {
  const parsed = config === null ? null : KioskConfig.safeParse(config);
  if (parsed && !parsed.success) {
    return {
      ok: false,
      message: "Start over after 3–60 seconds, and ask “Still there?” after 30–900.",
    };
  }
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to change this." };
  if (parsed) {
    const blocked = await planBlocks(ctx.supabase, ctx.workspace.id, "embed_controls");
    if (blocked) return { ok: false, message: blocked };
  }
  try {
    const { error } = await ctx.supabase
      .from("forms")
      .update({ kiosk_config: parsed ? parsed.data : null })
      .eq("id", formId)
      .eq("workspace_id", ctx.workspace.id);
    if (error) throw error;
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      action: "form.kiosk_changed",
      target: { type: "form", id: formId },
      metadata: { enabled: parsed !== null },
    });
    revalidatePath(`/forms/${formId}/settings`);
    return { ok: true };
  } catch {
    return { ok: false, message: "Couldn't save the setting. Please try again." };
  }
}

/** Sets (4–8 digits) or removes (null) the PIN for leaving kiosk mode. */
export async function setKioskPinAction(
  formId: string,
  pin: string | null,
): Promise<SettingsResult> {
  if (pin !== null && !KIOSK_PIN_PATTERN.test(pin)) {
    return { ok: false, message: "Use 4 to 8 digits." };
  }
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to change this." };
  try {
    await setKioskPin(createAdminClient(), formId, pin);
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      action: "form.kiosk_changed",
      target: { type: "form", id: formId },
      metadata: { pin: pin !== null },
    });
    revalidatePath(`/forms/${formId}/settings`);
    return { ok: true };
  } catch {
    return { ok: false, message: "Couldn't save the PIN. Please try again." };
  }
}

// --- In-form variants (master spec F-29) ---------------------------------
// The variant lives in the draft (published with the form); a test sends a
// share of new visitors to it. Same rights as publishing.

/** Saves the form's variant into the draft (null removes it). */
export async function saveVariantAction(
  formId: string,
  variant: VariantV1 | null,
): Promise<SettingsResult> {
  if (variant !== null && !VariantV1.safeParse(variant).success) {
    return { ok: false, message: "Check the variant." };
  }
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to run tests." };
  const draft = await getDraftForEdit(ctx.supabase, formId, ctx.workspace.id);
  if (!draft) return { ok: false, message: "Form not found." };
  const schema = { ...draft.schema, variants: variant ? [variant] : undefined };
  const problems = variantProblems(schema);
  if (problems.length) return { ok: false, message: problems[0] };
  try {
    await saveDraftSchema(ctx.supabase, draft.draftVersionId, draft.revision, schema);
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof StaleDraftError
          ? "The form changed in another tab. Reload and try again."
          : "Couldn't save the variant.",
    };
  }
  revalidatePath(`/forms/${formId}/settings`);
  return { ok: true };
}

const VariantTestInput = z.object({
  variantId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  name: z.string().trim().min(1).max(120),
  split: z.number().int().min(1).max(99),
});

/** Starts a test of the published variant against the original. */
export async function startVariantTestAction(
  formId: string,
  input: z.infer<typeof VariantTestInput>,
): Promise<SettingsResult> {
  const parsed = VariantTestInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the test's settings." };
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to run tests." };
  try {
    await requireFeature(ctx.supabase, ctx.workspace.id, "ab_testing");
  } catch (error) {
    return {
      ok: false,
      message: error instanceof EntitlementError ? error.message : "Not allowed.",
    };
  }
  const { data: live } = await ctx.supabase
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .eq("status", "published")
    .maybeSingle();
  const published = live ? parseFormSchema(live.schema) : null;
  if (!published?.variants?.some((v) => v.id === parsed.data.variantId)) {
    return { ok: false, message: "Publish the form with this variant first." };
  }
  const { data, error } = await ctx.supabase
    .from("variant_tests")
    .insert({
      form_id: formId,
      variant_id: parsed.data.variantId,
      name: parsed.data.name,
      split: parsed.data.split,
      created_by: ctx.userId,
    })
    .select("id")
    .single();
  if (error || !data) {
    return {
      ok: false,
      message:
        error?.code === "23505"
          ? "This form already has a test."
          : "Couldn't start the test.",
    };
  }
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    action: "experiment.started",
    target: { type: "variant_test", id: data.id },
    metadata: { form: formId, variant: parsed.data.variantId, split: parsed.data.split },
  });
  revalidatePath(`/forms/${formId}/settings`);
  return { ok: true };
}

/** Pauses or resumes a test; the split changes only while paused. */
export async function updateVariantTestAction(
  formId: string,
  testId: string,
  change: { status?: "running" | "paused"; split?: number },
): Promise<SettingsResult> {
  if (
    !z.string().uuid().safeParse(testId).success ||
    (change.status && !["running", "paused"].includes(change.status)) ||
    (change.split !== undefined &&
      !z.number().int().min(1).max(99).safeParse(change.split).success)
  ) {
    return { ok: false, message: "Check the test's settings." };
  }
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to run tests." };
  const { data, error } = await ctx.supabase
    .from("variant_tests")
    .update({
      ...(change.status ? { status: change.status } : {}),
      ...(change.split !== undefined ? { split: change.split } : {}),
    })
    .eq("id", testId)
    .eq("form_id", formId)
    .select("id");
  if (error) {
    return {
      ok: false,
      message: error.message.includes("Pause the test")
        ? "Pause the test to change its split."
        : "Couldn't change the test.",
    };
  }
  if (!data?.length) return { ok: false, message: "Test not found." };
  revalidatePath(`/forms/${formId}/settings`);
  return { ok: true };
}

/**
 * Ends a test, optionally adopting a winner. Adopting the variant writes
 * its wording, order and layout into the draft (and drops the variant);
 * nothing is published — the creator reviews and publishes. Responses
 * already collected keep the version they answered.
 */
export async function endVariantTestAction(
  formId: string,
  testId: string,
  winner: string | null,
): Promise<SettingsResult & { copiedIntoDraft?: boolean }> {
  if (!z.string().uuid().safeParse(testId).success)
    return { ok: false, message: "Test not found." };
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to run tests." };
  const { data: test } = await ctx.supabase
    .from("variant_tests")
    .select("variant_id, status")
    .eq("id", testId)
    .eq("form_id", formId)
    .maybeSingle();
  if (!test || test.status === "ended") return { ok: false, message: "Test not found." };
  if (winner !== null && winner !== ORIGINAL && winner !== test.variant_id) {
    return { ok: false, message: "Pick the original or the variant." };
  }
  let copiedIntoDraft = false;
  if (winner === test.variant_id) {
    const draft = await getDraftForEdit(ctx.supabase, formId, ctx.workspace.id);
    if (!draft) return { ok: false, message: "Form not found." };
    if (draft.schema.variants?.some((v) => v.id === winner)) {
      const adopted = { ...applyVariant(draft.schema, winner), variants: undefined };
      try {
        await saveDraftSchema(
          ctx.supabase,
          draft.draftVersionId,
          draft.revision,
          adopted,
        );
        copiedIntoDraft = true;
      } catch {
        return {
          ok: false,
          message: "Couldn't copy the variant into the draft. Reload and try again.",
        };
      }
    }
  }
  const { error } = await ctx.supabase
    .from("variant_tests")
    .update({ status: "ended", winner })
    .eq("id", testId);
  if (error) return { ok: false, message: "Couldn't end the test." };
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    action: "experiment.stopped",
    target: { type: "variant_test", id: testId },
    metadata: { winner },
  });
  revalidatePath(`/forms/${formId}`);
  revalidatePath(`/forms/${formId}/settings`);
  return { ok: true, copiedIntoDraft };
}

// --- Confidential feedback (master spec F-30) -----------------------------

/**
 * Makes the form's responses confidential (360 feedback) or changes its
 * settings. Once a confidential form has responses it stays confidential
 * and its threshold can't go down — the database refuses it.
 */
export async function setConfidentialAction(
  formId: string,
  settings: { threshold: number; groupQuestionId?: string } | null,
): Promise<SettingsResult> {
  if (settings !== null && !ConfidentialSettings.safeParse(settings).success) {
    return { ok: false, message: "The threshold must be between 2 and 50." };
  }
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to change this." };
  // 360° feedback reports are Pro and up (pricing doc).
  if (settings !== null) {
    const blocked = await planBlocks(ctx.supabase, ctx.workspace.id, "advanced_reports");
    if (blocked) return { ok: false, message: blocked };
  }
  const { error } = await ctx.supabase
    .from("forms")
    .update({ confidential: settings })
    .eq("id", formId)
    .eq("workspace_id", ctx.workspace.id);
  if (error) {
    return {
      ok: false,
      message: error.message.includes("stays confidential")
        ? "This form has responses, so it stays confidential and its threshold can't go down."
        : "Couldn't save that.",
    };
  }
  revalidatePath(`/forms/${formId}`, "layout");
  return { ok: true };
}

/** Link preview and SEO (Starter and up): the shared link's title,
 * description and image, the tab icon, and search indexing. Images must
 * be this workspace's own uploads. Null clears it back to the default. */
export async function saveSeoAction(
  formId: string,
  input: FormSeo | null,
): Promise<{ ok: true; live: boolean } | { ok: false; message: string }> {
  const parsed =
    input === null ? { success: true as const, data: {} } : FormSeo.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues.some((i) => i.message.includes("merge tags"))
        ? "Share fields can't use {{merge tags}}."
        : "Keep the title under 70 characters and the description under 200.",
    };
  }
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to change this." };
  const seo = Object.fromEntries(
    Object.entries(parsed.data).filter(([, v]) => v !== undefined && v !== ""),
  ) as FormSeo;
  if (Object.keys(seo).length > 0) {
    const blocked = await planBlocks(ctx.supabase, ctx.workspace.id, "custom_seo");
    if (blocked) return { ok: false, message: blocked };
    if (!(await featureEnabled("link_preview_seo", ctx.workspace.id)))
      return { ok: false, message: SWITCHED_OFF };
  }
  for (const url of [seo.imageUrl, seo.faviconUrl]) {
    if (url && !isOwnUpload(url, ctx.workspace.id)) {
      return {
        ok: false,
        message: "Upload the image here rather than linking to another site.",
      };
    }
  }
  const { error } = await ctx.supabase
    .from("forms")
    .update({ seo })
    .eq("id", formId)
    .eq("workspace_id", ctx.workspace.id);
  if (error) return { ok: false, message: "Couldn't save that." };
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    action: "form.seo_changed",
    target: { type: "form", id: formId },
    metadata: { indexing: seo.indexing === true, image: Boolean(seo.imageUrl) },
  });
  // A live form's link preview changes as soon as it's saved (bug list
  // HF-75): it isn't part of the questions, so the builder never asks to
  // publish again, and the live page kept the old title. The share card
  // is remade from the version respondents get.
  const live = await putSeoLive(formId, ctx.workspace.id);
  revalidatePath(`/forms/${formId}/settings`);
  return { ok: true, live };
}

/** True when the form is live and its page now has these settings. */
async function putSeoLive(formId: string, workspaceId: string): Promise<boolean> {
  const admin = createAdminClient();
  try {
    const live = await getPublishedSchema(admin, formId);
    if (!live) return false;
    const [{ entitlements }, { publishSeo }] = await Promise.all([
      getWorkspacePlan(admin, workspaceId),
      import("@/domains/forms/seo-publish"),
    ]);
    await publishSeo(admin, { formId, workspaceId, schema: live, entitlements });
    const { data: form } = await admin
      .from("forms")
      .select("slug")
      .eq("id", formId)
      .maybeSingle();
    if (form?.slug) revalidatePath(`/f/${form.slug}`);
    return true;
  } catch (error) {
    // Saved; it goes live with the next publish instead.
    console.error(
      JSON.stringify({
        event: "seo_live_failed",
        formId,
        message: error instanceof Error ? error.message : String(error),
      }),
    );
    return false;
  }
}

/**
 * Duplicate response blocking (P1 spec 8, every plan). Applies at once,
 * without publishing. Choosing a question fingerprints the answers it
 * already has, so earlier responses count straight away. Null turns it
 * off.
 */
export async function setDuplicateBlockingAction(
  formId: string,
  input: DuplicateBlocking | null,
): Promise<SettingsResult> {
  const parsed = input === null ? null : DuplicateBlockingSettings.safeParse(input);
  if (parsed && !parsed.success) {
    return { ok: false, message: "Check the message: up to 300 characters." };
  }
  const settings = parsed ? parsed.data : null;
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to change this." };

  let question: QuestionV1 | null = null;
  if (settings?.method === "answer") {
    if (!settings.questionId)
      return { ok: false, message: "Choose the question to match." };
    // The draft and the live form: a question added but not published
    // yet still matches once it's live.
    const { data: versions } = await ctx.supabase
      .from("form_versions")
      .select("status, schema")
      .eq("form_id", formId)
      .in("status", ["published", "draft"]);
    const schemas = (versions ?? [])
      .sort((a) => (a.status === "published" ? -1 : 1))
      .map((v) => parseFormSchema(v.schema));
    question =
      schemas
        .map((schema) => schema.questions.find((q) => q.id === settings.questionId))
        .find((q) => q !== undefined) ?? null;
    const problem = question ? matchProblem(question) : "That question isn't on the form";
    if (problem)
      return { ok: false, message: `Choose another question: ${problem.toLowerCase()}.` };
    // An encrypted answer can't be matched (P3 spec 38).
    const conflict = await encryptionConflict(createAdminClient(), formId, {
      context: { duplicateQuestionId: settings.questionId },
    });
    if (conflict) return { ok: false, message: conflict };
  }

  const { error } = await ctx.supabase
    .from("forms")
    .update({
      duplicate_blocking: settings
        ? {
            method: settings.method,
            window: settings.window,
            ...(settings.method === "answer" ? { questionId: settings.questionId } : {}),
            ...(settings.message?.trim() ? { message: settings.message.trim() } : {}),
            ...(settings.countPartial ? { countPartial: true } : {}),
          }
        : null,
    })
    .eq("id", formId)
    .eq("workspace_id", ctx.workspace.id);
  if (error) return { ok: false, message: "Couldn't save that." };
  if (question) await backfillAnswerFingerprints(createAdminClient(), formId, question);
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    action: "form.duplicate_blocking_changed",
    target: { type: "form", id: formId },
    metadata: { method: settings?.method ?? "off" },
  });
  revalidatePath(`/forms/${formId}`, "layout");
  return { ok: true };
}

/**
 * Respondents edit their answers after submitting (P2 spec 6): Settings →
 * Editing after sending. Off keeps the choices for next time; every open
 * link stops working at once. Starter and up; never on quiz and score
 * forms (people could change answers after seeing their score).
 */
export async function setResponseEditsAction(
  formId: string,
  input: EditSettings,
): Promise<SettingsResult> {
  const parsed = EditSettings.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the settings and try again." };
  const settings = parsed.data;
  if (settings.window === "date") {
    if (!settings.until || Date.parse(settings.until) <= Date.now())
      return { ok: false, message: "Choose a date in the future." };
  }
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to change this." };
  if (settings.enabled) {
    try {
      await requireFeature(ctx.supabase, ctx.workspace.id, "respondent_edits");
    } catch (error) {
      if (error instanceof EntitlementError) return { ok: false, message: error.message };
      throw error;
    }
    const { data: versions } = await ctx.supabase
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .in("status", ["published", "draft"]);
    for (const v of versions ?? []) {
      const reason = editsUnavailableReason(parseFormSchema(v.schema));
      if (reason) return { ok: false, message: reason };
    }
    // Encrypted forms (P3 spec 38): the server can't show answers back.
    if (await encryptionOn(createAdminClient(), formId))
      return { ok: false, message: ENCRYPTED_EDITS_REASON };
  }
  const { error } = await ctx.supabase
    .from("forms")
    .update({
      response_edits: {
        ...settings,
        ...(settings.window === "date" ? {} : { until: undefined }),
      } as Json,
    })
    .eq("id", formId)
    .eq("workspace_id", ctx.workspace.id);
  if (error) return { ok: false, message: "Couldn't save that." };
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    action: "form.response_edits_changed",
    target: { type: "form", id: formId },
    metadata: { enabled: settings.enabled, window: settings.window },
  });
  revalidatePath(`/forms/${formId}`, "layout");
  return { ok: true };
}

/**
 * "Keep a consent certificate for each response" (P2 spec 5): Business
 * and Agency, on a form with a consent question (a checkbox or switch
 * marked as one, or a consent notice). Turning it off keeps the
 * certificates already sealed.
 */
export async function setConsentCertificatesAction(
  formId: string,
  enabled: boolean,
): Promise<SettingsResult> {
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to change this." };
  if (enabled) {
    try {
      await requireFeature(ctx.supabase, ctx.workspace.id, "consent_certificates");
    } catch (error) {
      if (error instanceof EntitlementError) return { ok: false, message: error.message };
      throw error;
    }
    const { data: versions } = await ctx.supabase
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .in("status", ["published", "draft"]);
    const hasConsent = (versions ?? []).some((v) =>
      parseFormSchema(v.schema).questions.some(isConsentQuestion),
    );
    if (!hasConsent) {
      return {
        ok: false,
        message:
          'Add a consent question first: a checkbox or switch with "This is a consent question" on.',
      };
    }
  }
  const { error } = await ctx.supabase
    .from("forms")
    .update({ keep_consent_certificates: enabled })
    .eq("id", formId)
    .eq("workspace_id", ctx.workspace.id);
  if (error) return { ok: false, message: "Couldn't save that." };
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    action: "form.consent_certificates_changed",
    target: { type: "form", id: formId },
    metadata: { enabled },
  });
  revalidatePath(`/forms/${formId}`, "layout");
  return { ok: true };
}

/**
 * Settings → Custom code (P2 spec 7): saves the form's head, body and
 * after-submit code and its allowed domains. It's live on the next page
 * load (custom domains only). Publishers, on a plan with custom code;
 * clearing it never needs the plan. Scanned for known bad patterns and
 * recorded with a diff in the audit log.
 */
export async function saveFormCustomCodeAction(
  formId: string,
  input: CustomCodeInput,
): Promise<SettingsResult & { flagged?: boolean }> {
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to change this." };
  const parsed = CustomCodeInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the code." };
  }
  if (hasCode(parsed.data)) {
    try {
      await requireFeature(ctx.supabase, ctx.workspace.id, "custom_code");
    } catch (error) {
      if (error instanceof EntitlementError) return { ok: false, message: error.message };
      throw error;
    }
  }
  const { data: form } = await ctx.supabase
    .from("forms")
    .select("title")
    .eq("id", formId)
    .maybeSingle();
  const result = await saveCustomCode(
    createAdminClient(),
    { workspaceId: ctx.workspace.id, formId, formTitle: form?.title },
    ctx.userId,
    parsed.data,
  );
  if (!result.ok) return result;
  revalidatePath(`/forms/${formId}/settings`);
  return { ok: true, flagged: result.flagged };
}

/**
 * Settings → Restrict by country (P3 spec 54): the rule, or null to turn
 * it off. Publishers, on Pro and up. Country codes are checked against
 * the ISO list; the database checks the rest of its shape again.
 */
export async function saveCountryRuleAction(
  formId: string,
  input: unknown,
): Promise<SettingsResult> {
  const ctx = await publisherOrFail(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to change this." };
  let rule: GeoRule | null = null;
  if (input !== null) {
    const parsed = GeoRule.safeParse(input);
    if (!parsed.success) {
      return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the rule." };
    }
    rule = parsed.data;
    try {
      await requireFeature(ctx.supabase, ctx.workspace.id, "country_rules");
    } catch (error) {
      if (error instanceof EntitlementError) return { ok: false, message: error.message };
      throw error;
    }
  }
  const { data, error } = await ctx.supabase
    .from("forms")
    .update({ geo_rule: rule as unknown as Json })
    .eq("id", formId)
    .eq("workspace_id", ctx.workspace.id)
    .is("deleted_at", null)
    .select("id");
  if (error || !data?.length) return { ok: false, message: "Couldn't save that." };
  forgetCountryRule(formId);
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    action: "form.country_rule_changed",
    target: { type: "form", id: formId },
    metadata: rule
      ? { mode: rule.mode, countries: rule.countries.join(","), unknown: rule.unknown }
      : { mode: "off" },
  });
  revalidatePath(`/forms/${formId}`, "layout");
  return { ok: true };
}
