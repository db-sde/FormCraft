"use server";

import { previewQuery, scanPublishedBlocks } from "@/domains/custom-code/server";
import { cannotCreate } from "@/domains/workspaces/status";
import { trackAccountEvent } from "@/lib/analytics/account-events";
import { rateLimit } from "@/domains/abuse/limit";

import { recordAudit } from "@/domains/audit/record";

import { revalidatePath } from "next/cache";
import {
  publishForm,
  unpublishForm,
  renameForm,
  renameCopiedWelcome,
  FormSchemaError,
  schemaErrorMessage,
  MAX_FORM_TITLE_LENGTH,
} from "@/domains/forms";
import type { FormSchemaV1 } from "@/domains/forms";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { isTransientDbError, withTransientRetry } from "@/lib/supabase/transient";
import { trackEvent } from "@/lib/analytics/track";
import { parseFormSchema } from "@/domains/forms/schema";
import { after } from "next/server";
import { markFirstPublished } from "@/domains/flywheel/server";
import { notifyMissingTags } from "@/domains/doc-templates/manage";
import { encryptionConflict } from "@/domains/encryption/manage";
import { notifyBrokenPdfLinks } from "@/domains/fillable-pdfs/manage";
import { classifyForm } from "@/domains/flywheel/classify";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import type { RuleProposal } from "@/domains/ai/rule-draft";
import { aiConfigured, MAX_INSTRUCTION_LENGTH } from "@/domains/ai/config";
import { proposeRule } from "@/domains/ai/propose-rule";
import { proposeFormEdit } from "@/domains/ai/edit-form";
import { describeFormForAi } from "@/domains/ai/rule-draft";
import { reviewForm, type CopilotSuggestion } from "@/domains/ai/response-analysis";
import { aiFailure, AI_NOT_CONFIGURED, type AiFailure } from "@/domains/ai/errors";
import Anthropic from "@anthropic-ai/sdk";
import { getWorkspacePlan } from "@/domains/billing";
import { beginAi } from "@/domains/ai/gateway";
import { canEdit } from "@/domains/workspaces";
import { audit } from "@/domains/audit";
import { isWoff2, MAX_FONT_BYTES } from "@/domains/themes/fonts";
import { hasPermission } from "@/domains/workspaces/permissions";
import { notSetUpMessage } from "@/lib/not-set-up";
import { notOnPlanMessage } from "@/domains/billing/entitlements";

export async function renameFormAction(
  formId: string,
  title: string,
  /** From the dashboard: also update a copy's welcome title (FC5-11).
   * The builder does that itself, in the form it has open. */
  options: { syncWelcome?: boolean } = {},
): Promise<{ ok: true; title: string; slug: string } | { ok: false; message: string }> {
  const trimmed = title.trim();
  if (!trimmed) return { ok: false, message: "Give your form a name." };
  if (trimmed.length > MAX_FORM_TITLE_LENGTH) {
    return {
      ok: false,
      message: `Keep the name under ${MAX_FORM_TITLE_LENGTH} characters.`,
    };
  }
  const { supabase, workspace } = await getCurrentWorkspace();
  try {
    const { slug, previousTitle } = await renameForm(
      supabase,
      formId,
      workspace.id,
      trimmed,
    );
    if (options.syncWelcome) {
      await renameCopiedWelcome(supabase, formId, previousTitle, trimmed).catch(
        () => undefined,
      );
    }
    revalidatePath("/dashboard");
    return { ok: true, title: trimmed, slug };
  } catch {
    return { ok: false, message: "Couldn't rename the form. Please try again." };
  }
}

// The draft is saved through /api/forms/[id]/draft, not a server action:
// Next.js runs a page's actions one at a time, so a save could wait
// behind other calls, and a stuck one couldn't be timed out and retried
// (QA FC17-B01, B02).
export type { SaveDraftResult } from "./save-draft";

export type PublishResult =
  | { ok: true; publishedVersionNumber: number }
  | { ok: false; code: "invalid" | "unknown"; message: string };

/**
 * Publishes the current draft (see domains/forms/queries.ts
 * publishForm — it re-validates and runs the full publication
 * compiler, so a draft with e.g. an inescapable logic loop is
 * rejected here with a specific, actionable error rather than ever
 * reaching the public runtime).
 */
export async function publishAction(formId: string): Promise<PublishResult> {
  const { supabase, user, workspace } = await getCurrentWorkspace();
  // Publishing writes with the service role, so the right to edit is
  // checked here explicitly (reading the draft alone isn't enough:
  // viewers can read it).
  if (
    !canEdit(workspace.role) ||
    !(await formInWorkspace(supabase, formId, workspace.id)) ||
    !(await hasPermission(supabase, workspace.id, "publish"))
  ) {
    return { ok: false, code: "unknown", message: "You can't publish this form." };
  }
  // The database refuses it too (migration 71); this says why.
  if (cannotCreate(workspace)) {
    return { ok: false, code: "unknown", message: cannotCreate(workspace)! };
  }

  // Encrypted forms (P3 spec 38): a version that can't encrypt a
  // question the form encrypts (now hidden, verified, a booking...)
  // isn't published, so it never quietly goes back to plain text.
  const conflict = await encryptionConflict(createAdminClient(), formId, {
    publish: true,
  });
  if (conflict) return { ok: false, code: "invalid", message: conflict };

  try {
    const admin = createAdminClient();
    // A busy database or a dropped connection is tried again here rather
    // than handed back as "try again" (NF26-02). Schema problems aren't
    // transient, so they come back at once.
    const result = await withTransientRetry(() =>
      publishForm(supabase, formId, admin, user.id),
    );
    await audit(admin, {
      workspaceId: workspace.id,
      actorId: user.id,
      action: "form.published",
      target: { type: "form", id: formId },
      metadata: { version: result.versionNumber },
    });
    // HTML blocks are scanned for known bad patterns (P2 spec 7): staff
    // see matches; nothing is blocked.
    await scanPublishedBlocks(admin, workspace.id, formId);
    // A document template using a question this version no longer has:
    // one email to whoever saved it (P3 spec 29).
    after(async () => {
      const { data: live } = await admin
        .from("form_versions")
        .select("schema")
        .eq("form_id", formId)
        .eq("status", "published")
        .maybeSingle();
      if (live) {
        const schema = parseFormSchema(live.schema);
        await notifyMissingTags(admin, formId, schema).catch(() => undefined);
        await notifyBrokenPdfLinks(admin, formId, schema).catch(() => undefined);
      }
    });
    revalidatePath(`/forms/${formId}`);
    trackEvent({
      formId,
      eventType: "form_published",
      actorId: user.id,
      metadata: { version: result.versionNumber },
    });
    // Activation (foundations §2): the workspace's first form goes live.
    const { count: everPublished } = await admin
      .from("form_versions")
      .select("id, forms!inner(workspace_id)", { count: "exact", head: true })
      .eq("forms.workspace_id", workspace.id)
      .in("status", ["published", "archived"])
      // An import's never-published snapshot (P3 spec 60) doesn't count.
      .not("published_at", "is", null);
    if (everPublished === 1) {
      // Their first form live: they now count for the creator whose form
      // brought them (growth flywheel v1, "first_form_published").
      const source = await markFirstPublished(admin, user.id).catch(() => null);
      void trackAccountEvent({
        event: "workspace_activated",
        distinctId: user.id,
        workspaceId: workspace.id,
        properties: {
          formId,
          src: source?.src ?? null,
          sourceFormId: source?.sourceFormId ?? null,
        },
      });
    }
    // A form started blank gets its kind, for the "Make one like this"
    // card (growth flywheel v1). Never replaces one it already has.
    after(async () => {
      const { data: form } = await admin
        .from("forms")
        .select("category")
        .eq("id", formId)
        .maybeSingle();
      if (!form || form.category) return;
      const { data: live } = await admin
        .from("form_versions")
        .select("schema")
        .eq("form_id", formId)
        .eq("status", "published")
        .maybeSingle();
      const category = live ? classifyForm(parseFormSchema(live.schema)) : null;
      if (category) {
        await admin
          .from("forms")
          .update({ category })
          .eq("id", formId)
          .is("category", null);
      }
    });
    return { ok: true, publishedVersionNumber: result.versionNumber };
  } catch (error) {
    if (error instanceof FormSchemaError) {
      return { ok: false, code: "invalid", message: schemaErrorMessage(error) };
    }
    // Supabase errors are plain objects, not Errors: keep their message
    // and code so the failure can be traced.
    const failure = error as { message?: unknown; code?: unknown };
    console.error(
      JSON.stringify({
        event: "publish_failed",
        formId,
        error: typeof failure?.message === "string" ? failure.message : String(error),
        code: typeof failure?.code === "string" ? failure.code : undefined,
      }),
    );
    return { ok: false, code: "unknown", message: publishFailureMessage(error) };
  }
}

/** A specific reason where one is known (NF26-02). */
function publishFailureMessage(error: unknown): string {
  const message = (error as { message?: unknown })?.message;
  if (typeof message === "string" && message.includes("workspace_not_active")) {
    return "This workspace can't create or publish forms right now. Contact Haikuform support.";
  }
  if (isTransientDbError(error)) {
    return "The server was busy and publishing didn't go through. Nothing was lost: please try again in a moment.";
  }
  return "Failed to publish. Please try again.";
}

export async function unpublishAction(
  formId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (
    !canEdit(workspace.role) ||
    !(await hasPermission(supabase, workspace.id, "publish"))
  )
    return { ok: false, message: "You can't unpublish this form." };

  try {
    await unpublishForm(supabase, formId);
    await recordAudit({
      workspaceId: workspace.id,
      actorId: user.id,
      action: "form.unpublished",
      target: { type: "form", id: formId },
    });
    revalidatePath(`/forms/${formId}`);
    trackEvent({ formId, eventType: "form_unpublished", actorId: user.id });
    return { ok: true };
  } catch {
    return { ok: false, message: "Failed to unpublish. Please try again." };
  }
}

export type ProposeRuleResult =
  | { ok: true; proposal: RuleProposal }
  | { ok: false; code: "not_configured" | "limited" | "failed"; message: string };

/**
 * "Describe a rule" (Phase 30): the model proposes, the creator decides.
 * Nothing is saved here — the proposal goes back to the builder, and if
 * accepted it reaches the draft through the normal autosave path and
 * its validation. The schema comes from the builder (it may hold edits
 * autosave hasn't sent yet), so it is re-parsed; the form itself must be
 * in the caller's workspace.
 */
export async function proposeRuleAction(
  formId: string,
  instruction: string,
  schema: FormSchemaV1,
): Promise<ProposeRuleResult> {
  if (!aiConfigured()) {
    return {
      ok: false,
      code: "not_configured",
      message: notSetUpMessage("AI"),
    };
  }
  const text = instruction.trim();
  if (!text)
    return { ok: false, code: "failed", message: "Describe what should happen." };
  if (text.length > MAX_INSTRUCTION_LENGTH) {
    return {
      ok: false,
      code: "failed",
      message: `Keep it under ${MAX_INSTRUCTION_LENGTH} characters.`,
    };
  }

  const { supabase, user, workspace } = await getCurrentWorkspace();
  const { data } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!data) return { ok: false, code: "failed", message: "Form not found." };

  const limit = await rateLimit(`ai-rule:${user.id}`, 30, 3_600_000);
  if (!limit.allowed) {
    return {
      ok: false,
      code: "limited",
      message: "That's a lot of AI rules for one hour. Try again later.",
    };
  }
  const admin = createAdminClient();
  const { entitlements } = await getWorkspacePlan(admin, workspace.id);
  let parsed: FormSchemaV1;
  try {
    parsed = parseFormSchema(schema);
  } catch {
    return { ok: false, code: "failed", message: "Save your form's changes first." };
  }
  const begun = await beginAi(admin, {
    feature: "logic_rule",
    workspaceId: workspace.id,
    entitlements,
  });
  if (!begun.ok) return begun;

  try {
    const result = await proposeRule(begun.ai, text, parsed);
    return result.ok
      ? { ok: true, proposal: result.proposal }
      : { ok: false, code: "failed", message: result.message };
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) {
      return {
        ok: false,
        code: "limited",
        message: "The AI is busy. Try again in a minute.",
      };
    }
    if (error instanceof Anthropic.AuthenticationError) {
      return {
        ok: false,
        code: "not_configured",
        message: "AI is having a moment on our side. Please try again a little later.",
      };
    }
    return {
      ok: false,
      code: "failed",
      message: "The AI couldn't be reached. Try again.",
    };
  }
}

export type ReviewFormResult = { ok: true; suggestions: CopilotSuggestion[] } | AiFailure;

/**
 * Copilot (P3.2): the model reads the form and suggests changes. Nothing
 * is applied here — suggestions go back to the builder, where the
 * creator applies the ones they want and autosave validates them like
 * any other edit.
 */
export async function reviewFormAction(
  formId: string,
  schema: FormSchemaV1,
): Promise<ReviewFormResult> {
  if (!aiConfigured()) return AI_NOT_CONFIGURED;
  const { supabase, user, workspace } = await getCurrentWorkspace();
  const { data } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!data || !canEdit(workspace.role))
    return { ok: false, code: "failed", message: "Form not found." };

  let parsed: FormSchemaV1;
  try {
    parsed = parseFormSchema(schema);
  } catch {
    return { ok: false, code: "failed", message: "Save your form's changes first." };
  }
  if (parsed.questions.filter((q) => q.type !== "welcome_screen").length === 0)
    return { ok: false, code: "failed", message: "Add a question first." };

  const admin = createAdminClient();
  const limit = await hitRateLimit(admin, `ai-review:${user.id}`, 10, 3_600_000);
  if (!limit.allowed) {
    return {
      ok: false,
      code: "limited",
      message: "That's a lot of reviews for one hour. Try again later.",
    };
  }
  const { entitlements } = await getWorkspacePlan(admin, workspace.id);
  const begun = await beginAi(admin, {
    feature: "form_review",
    workspaceId: workspace.id,
    entitlements,
  });
  if (!begun.ok) return begun;

  try {
    const suggestions = await reviewForm({
      ai: begun.ai,
      schema: parsed,
      describedForm: describeFormForAi(parsed),
    });
    return suggestions
      ? { ok: true, suggestions }
      : { ok: false, code: "failed", message: "The review didn't come back. Try again." };
  } catch (error) {
    return aiFailure(error);
  }
}

export type FontUploadResult =
  { ok: true; url: string; name: string } | { ok: false; message: string };

/**
 * Uploads a licensed WOFF2 font for this form's theme (P2.22). Checked
 * here, not in the browser: the plan includes custom fonts, the caller
 * can edit the form, the file really is WOFF2 and small, and the
 * creator confirmed they may use it on the web. Stored in the
 * workspace's theme folder, the only place a theme font may come from.
 */
export async function uploadThemeFontAction(
  formId: string,
  formData: FormData,
): Promise<FontUploadResult> {
  const { supabase, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role))
    return { ok: false, message: "You have view-only access." };
  const { data: form } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!form) return { ok: false, message: "Form not found." };

  const admin = createAdminClient();
  const { entitlements } = await getWorkspacePlan(admin, workspace.id);
  if (!entitlements.custom_fonts) {
    return { ok: false, message: notOnPlanMessage("custom_fonts") };
  }
  if (formData.get("licensed") !== "yes") {
    return { ok: false, message: "Confirm you're licensed to use this font on the web." };
  }
  const name = String(formData.get("name") ?? "")
    .trim()
    .slice(0, 60);
  if (!name) return { ok: false, message: "Give the font a name." };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: "Choose a .woff2 file." };
  }
  if (file.size > MAX_FONT_BYTES)
    return { ok: false, message: "Fonts can be up to 2 MB." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isWoff2(bytes)) return { ok: false, message: "That isn't a WOFF2 font file." };

  const path = `${workspace.id}/fonts/${crypto.randomUUID()}.woff2`;
  const { error } = await admin.storage
    .from("theme-assets")
    .upload(path, bytes, { contentType: "font/woff2", upsert: false });
  if (error) return { ok: false, message: "The upload failed. Try again." };
  const { data } = admin.storage.from("theme-assets").getPublicUrl(path);
  return { ok: true, url: data.publicUrl, name };
}

async function formInWorkspace(
  supabase: Awaited<ReturnType<typeof getCurrentWorkspace>>["supabase"],
  formId: string,
  workspaceId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null)
    .maybeSingle();
  return !!data;
}

/** Hides the import report (F-05) once the creator has read it. */
export async function dismissImportReportAction(formId: string): Promise<void> {
  const { supabase, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) return;
  // RLS: editors update their own workspace's forms.
  await supabase
    .from("forms")
    .update({ import_report: null })
    .eq("id", formId)
    .eq("workspace_id", workspace.id);
}

export type ProposeEditResult =
  | { ok: true; schema: FormSchemaV1; changes: string[]; summary: string }
  | { ok: false; code: "not_configured" | "limited" | "failed"; message: string };

/**
 * "Edit with AI" (master spec F-23): a reviewable change set for the
 * builder's current draft. Nothing is saved here — the creator sees the
 * changes and applies or discards them; applying goes through the normal
 * autosave (and its checks), and can be undone.
 */
export async function proposeFormEditAction(
  formId: string,
  instruction: string,
  schema: FormSchemaV1,
): Promise<ProposeEditResult> {
  if (!aiConfigured()) {
    return {
      ok: false,
      code: "not_configured",
      message: notSetUpMessage("AI"),
    };
  }
  const text = instruction.trim();
  if (!text)
    return { ok: false, code: "failed", message: "Describe the change you want." };
  if (text.length > MAX_INSTRUCTION_LENGTH) {
    return {
      ok: false,
      code: "failed",
      message: `Keep it under ${MAX_INSTRUCTION_LENGTH} characters.`,
    };
  }
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) {
    return {
      ok: false,
      code: "failed",
      message: "You have view-only access to this workspace.",
    };
  }
  const { data } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!data) return { ok: false, code: "failed", message: "Form not found." };
  const admin = createAdminClient();
  const limit = await hitRateLimit(admin, `ai-edit:${user.id}`, 30, 3_600_000);
  if (!limit.allowed) {
    return {
      ok: false,
      code: "limited",
      message: "That's a lot of AI edits for one hour. Try again later.",
    };
  }
  const { entitlements } = await getWorkspacePlan(admin, workspace.id);
  let parsed: FormSchemaV1;
  try {
    parsed = parseFormSchema(schema);
  } catch {
    return { ok: false, code: "failed", message: "Save your form's changes first." };
  }
  const begun = await beginAi(admin, {
    feature: "form_edit",
    workspaceId: workspace.id,
    entitlements,
  });
  if (!begun.ok) return begun;
  try {
    const result = await proposeFormEdit(begun.ai, text, parsed);
    return result.ok
      ? {
          ok: true,
          schema: result.schema,
          changes: result.changes,
          summary: result.summary,
        }
      : { ok: false, code: "failed", message: result.message };
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) {
      return {
        ok: false,
        code: "limited",
        message: "The AI is busy. Try again in a minute.",
      };
    }
    if (error instanceof Anthropic.AuthenticationError) {
      return {
        ok: false,
        code: "not_configured",
        message: "AI is having a moment on our side. Please try again a little later.",
      };
    }
    return {
      ok: false,
      code: "failed",
      message: "The AI couldn't be reached. Try again.",
    };
  }
}

/**
 * How many answers a question has collected, for the builder's "412
 * earlier answers are kept" when it's hidden (P1 spec 10). Read as the
 * signed-in member, so RLS limits it to their own workspace's forms.
 */
/**
 * The signed query that shows the draft's HTML blocks on the builder's
 * canvas for 15 minutes (P2 spec 7). Editors of the form only.
 */
export async function htmlBlockPreviewAction(formId: string): Promise<string | null> {
  const { supabase, workspace } = await getCurrentWorkspace();
  if (
    !canEdit(workspace.role) ||
    !(await formInWorkspace(supabase, formId, workspace.id))
  )
    return null;
  return previewQuery(formId);
}

export async function questionAnswerCountAction(
  formId: string,
  questionId: string,
): Promise<number | null> {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(questionId)) return null;
  const { supabase, workspace } = await getCurrentWorkspace();
  const { count, error } = await supabase
    .from("answers")
    .select("id, responses!inner(form_id, forms!inner(workspace_id))", {
      count: "exact",
      head: true,
    })
    .eq("question_id", questionId)
    .eq("responses.form_id", formId)
    .eq("responses.forms.workspace_id", workspace.id);
  if (error) return null;
  return count ?? 0;
}

/** Places taken per limited option of the live form (P2 spec 12), for
 * the builder's "17 of 20 taken". Members only (row-level security);
 * counts, never who. */
export async function optionPlacesAction(
  formId: string,
): Promise<Record<string, Record<string, { taken: number; held: number }>>> {
  const { supabase, workspace } = await getCurrentWorkspace();
  if (!(await formInWorkspace(supabase, formId, workspace.id))) return {};
  const { data } = await supabase
    .from("option_limits")
    .select("question_id, option_id, taken, held")
    .eq("form_id", formId);
  const out: Record<string, Record<string, { taken: number; held: number }>> = {};
  for (const row of data ?? []) {
    (out[row.question_id] ??= {})[row.option_id] = { taken: row.taken, held: row.held };
  }
  return out;
}
