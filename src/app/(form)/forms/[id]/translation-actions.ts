"use server";

import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEdit } from "@/domains/workspaces";
import { getWorkspacePlan } from "@/domains/billing";
import { notOnPlanMessage } from "@/domains/billing/entitlements";
import { aiConfigured } from "@/domains/ai/config";
import { AI_NOT_CONFIGURED } from "@/domains/ai/errors";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import {
  cancelTranslationJob,
  deleteLanguageLines,
  loadTranslationState,
  retranslateLine,
  runTranslationBatch,
  saveLineByHand,
  startTranslationJob,
  TranslationOptions,
  type BatchResult,
  type JobView,
  type LineResultView,
  type StartResult,
  type TranslationState,
} from "@/domains/translation/jobs";

/**
 * AI translation from the builder's Languages view (P2 spec 10). Every
 * action checks the form is in the caller's workspace and that they can
 * edit it; row-level security checks again on every translation row.
 * The text sent to the model is read from the saved draft here, never
 * taken from the browser.
 */
async function editor(formId: string) {
  const { supabase, user, workspace } = await getCurrentWorkspace();
  const { data } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!data || !canEdit(workspace.role)) return null;
  return { supabase, user, workspace };
}

const NOT_FOUND = { ok: false as const, message: "Form not found." };

export async function loadTranslationStateAction(
  formId: string,
): Promise<
  { ok: true; state: TranslationState; aiReady: boolean } | { ok: false; message: string }
> {
  const ctx = await editor(formId);
  if (!ctx) return NOT_FOUND;
  const admin = createAdminClient();
  const { entitlements } = await getWorkspacePlan(admin, ctx.workspace.id);
  const state = await loadTranslationState(ctx.supabase, admin, {
    formId,
    workspaceId: ctx.workspace.id,
    entitlements,
  });
  if (!state) return NOT_FOUND;
  return { ok: true, state, aiReady: aiConfigured() && entitlements.multilingual };
}

export async function startTranslationAction(
  formId: string,
  input: { langs: string[]; options: TranslationOptions },
): Promise<StartResult> {
  if (!aiConfigured()) return { ok: false, message: AI_NOT_CONFIGURED.message };
  const ctx = await editor(formId);
  if (!ctx) return NOT_FOUND;
  const options = TranslationOptions.safeParse(input.options);
  if (!options.success || !Array.isArray(input.langs) || input.langs.length > 25)
    return {
      ok: false,
      message: "Check the glossary: up to 50 terms, 100 characters each.",
    };
  const admin = createAdminClient();
  const limit = await hitRateLimit(admin, `ai-translate:${ctx.user.id}`, 30, 3_600_000);
  if (!limit.allowed)
    return {
      ok: false,
      message: "That's a lot of translating for one hour. Try again later.",
    };
  const { entitlements } = await getWorkspacePlan(admin, ctx.workspace.id);
  if (!entitlements.multilingual)
    return { ok: false, message: notOnPlanMessage("multilingual") };
  return startTranslationJob(ctx.supabase, admin, {
    formId,
    workspaceId: ctx.workspace.id,
    userId: ctx.user.id,
    entitlements,
    langs: input.langs.map(String),
    options: options.data,
  });
}

export async function runTranslationBatchAction(
  formId: string,
  jobId: string,
): Promise<BatchResult> {
  if (!aiConfigured()) return { ok: false, message: AI_NOT_CONFIGURED.message };
  const ctx = await editor(formId);
  if (!ctx) return NOT_FOUND;
  const admin = createAdminClient();
  const { entitlements } = await getWorkspacePlan(admin, ctx.workspace.id);
  return runTranslationBatch(ctx.supabase, admin, {
    formId,
    workspaceId: ctx.workspace.id,
    jobId: String(jobId),
    entitlements,
  });
}

export async function cancelTranslationAction(
  formId: string,
  jobId: string,
): Promise<JobView | null> {
  const ctx = await editor(formId);
  if (!ctx) return null;
  return cancelTranslationJob(createAdminClient(), {
    formId,
    workspaceId: ctx.workspace.id,
    jobId: String(jobId),
  });
}

export async function retranslateLineAction(
  formId: string,
  lang: string,
  key: string,
): Promise<LineResultView> {
  if (!aiConfigured()) return { ok: false, message: AI_NOT_CONFIGURED.message };
  const ctx = await editor(formId);
  if (!ctx) return NOT_FOUND;
  const admin = createAdminClient();
  const limit = await hitRateLimit(
    admin,
    `ai-translate-line:${ctx.user.id}`,
    120,
    3_600_000,
  );
  if (!limit.allowed)
    return {
      ok: false,
      message: "That's a lot of retranslating for one hour. Try again later.",
    };
  const { entitlements } = await getWorkspacePlan(admin, ctx.workspace.id);
  if (!entitlements.multilingual)
    return { ok: false, message: notOnPlanMessage("multilingual") };
  return retranslateLine(ctx.supabase, admin, {
    formId,
    workspaceId: ctx.workspace.id,
    entitlements,
    lang: String(lang),
    key: String(key),
  });
}

export async function saveTranslationLineAction(
  formId: string,
  lang: string,
  key: string,
  text: string,
): Promise<LineResultView> {
  const ctx = await editor(formId);
  if (!ctx) return NOT_FOUND;
  return saveLineByHand(ctx.supabase, {
    formId,
    workspaceId: ctx.workspace.id,
    lang: String(lang),
    key: String(key),
    text: String(text ?? "").slice(0, 20001),
  });
}

export async function deleteLanguageLinesAction(
  formId: string,
  lang: string,
): Promise<{ ok: boolean }> {
  const ctx = await editor(formId);
  if (!ctx) return { ok: false };
  await deleteLanguageLines(ctx.supabase, { formId, lang: String(lang) });
  return { ok: true };
}
