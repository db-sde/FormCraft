"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEdit } from "@/domains/workspaces";
import { hasPermission } from "@/domains/workspaces/permissions";
import { recordAudit } from "@/domains/audit/record";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { getWorkspacePlan, notOnPlanMessage } from "@/domains/billing/entitlements";
import { getPublishedSchema } from "@/domains/forms/queries";
import { parseFormSchema } from "@/domains/forms/schema";
import { RecoverySettingsInput } from "@/domains/recovery/model";
import {
  deleteUnfinished,
  readRecoverySettings,
  saveRecoverySettings,
  sendRecoveryTest,
} from "@/domains/recovery/server";
import { TEST_SENDS_PER_HOUR } from "@/domains/surveys/model";

/**
 * Recovery emails (P3 spec 62): Settings → Recovery emails, and
 * Responses → Unfinished's Delete. Publishers change the settings;
 * editors may delete unfinished answers.
 */

type Result = { ok: true } | { ok: false; message: string };
const fail = (message: string) => ({ ok: false as const, message });
const uuid = z.string().uuid();

async function formFor(formId: string, need: "publish" | "edit") {
  if (!uuid.safeParse(formId).success) return null;
  const ctx = await getCurrentWorkspace();
  if (!canEdit(ctx.workspace.role)) return null;
  if (
    need === "publish" &&
    !(await hasPermission(ctx.supabase, ctx.workspace.id, "publish"))
  )
    return null;
  const admin = createAdminClient();
  const { data: form } = await admin
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", ctx.workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) return null;
  const { data: auth } = await ctx.supabase.auth.getUser();
  if (!auth.user) return null;
  return { ...ctx, admin, user: auth.user };
}

/** The questions recovery may use: the live form's, or the draft's
 * before it's published. */
async function schemaFor(admin: ReturnType<typeof createAdminClient>, formId: string) {
  const live = await getPublishedSchema(admin, formId).catch(() => null);
  if (live) return live;
  const { data } = await admin
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .eq("status", "draft")
    .maybeSingle();
  return data ? parseFormSchema(data.schema) : null;
}

const wording = (s: RecoverySettingsInput) =>
  [s.subject, s.message, s.noticeText, s.tickboxText, s.consentMode].join("\u0000");

export async function saveRecoveryAction(
  formId: string,
  input: RecoverySettingsInput,
): Promise<Result> {
  const parsed = RecoverySettingsInput.safeParse(input);
  if (!parsed.success) return fail("Check the settings and try again.");
  const ctx = await formFor(formId, "publish");
  if (!ctx) return fail("You don't have permission to change this.");
  const before = await readRecoverySettings(ctx.admin, formId);
  if (parsed.data.enabled) {
    const plan = await getWorkspacePlan(ctx.admin, ctx.workspace.id);
    if (!plan.entitlements.recovery_emails)
      return fail(notOnPlanMessage("recovery_emails"));
  }
  const problem = await saveRecoverySettings(ctx.admin, {
    workspaceId: ctx.workspace.id,
    formId,
    settings: parsed.data,
    schema: await schemaFor(ctx.admin, formId),
  });
  if (problem) return fail(problem);
  const action =
    before.enabled !== parsed.data.enabled
      ? parsed.data.enabled
        ? "recovery.turned_on"
        : "recovery.turned_off"
      : wording(before) !== wording(parsed.data)
        ? "recovery.changed"
        : null;
  if (action) {
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action,
      target: { type: "form", id: formId },
      metadata:
        action === "recovery.changed"
          ? {
              subject: parsed.data.subject,
              message: parsed.data.message,
              notice: parsed.data.noticeText,
              tickbox: parsed.data.tickboxText,
              ask: parsed.data.consentMode,
            }
          : { ask: parsed.data.consentMode },
    });
  }
  revalidatePath(`/forms/${formId}`, "layout");
  return { ok: true };
}

export async function testRecoveryAction(
  formId: string,
): Promise<{ ok: true; to: string } | { ok: false; message: string }> {
  const ctx = await formFor(formId, "edit");
  if (!ctx || !ctx.user.email) return fail("You don't have permission to do this.");
  // Not on the plan: no test either (HF-110).
  const plan = await getWorkspacePlan(ctx.admin, ctx.workspace.id);
  if (!plan.entitlements.recovery_emails)
    return fail(notOnPlanMessage("recovery_emails"));
  const limit = await hitRateLimit(
    ctx.admin,
    `recovery-test:${ctx.user.id}`,
    TEST_SENDS_PER_HOUR,
    3600_000,
  );
  if (!limit.allowed) return fail("That's 10 tests this hour. Try again later.");
  const problem = await sendRecoveryTest(ctx.admin, { formId, to: ctx.user.email });
  return problem ? fail(problem) : { ok: true, to: ctx.user.email };
}

export async function deleteUnfinishedAction(
  formId: string,
  responseId: string,
): Promise<Result> {
  if (!uuid.safeParse(responseId).success) return fail("That response isn't here.");
  const ctx = await formFor(formId, "edit");
  if (!ctx) return fail("You don't have permission to do this.");
  const done = await deleteUnfinished(ctx.admin, formId, responseId);
  if (!done) return fail("That response isn't here, or it was sent meanwhile.");
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "recovery.unfinished_deleted",
    target: { type: "form", id: formId },
    metadata: { response_id: responseId },
  });
  revalidatePath(`/forms/${formId}/responses/unfinished`);
  return { ok: true };
}
