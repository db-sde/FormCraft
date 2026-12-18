"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canEdit } from "@/domains/workspaces";
import { assignableMembers } from "@/domains/responses/records";
import { NotificationRuleInput } from "@/domains/notifications/rules";
import { isValidTimeZone } from "@/domains/logic/datetime";
import type { Json } from "@/lib/supabase/database.types";
import { planBlocks } from "@/domains/billing/entitlements";
import { cleanAddress, defaultSender } from "@/domains/notifications/mailer";
import { createAdminClient } from "@/lib/supabase/admin";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { getOwnerEmailHealth } from "@/domains/notifications/health";
import { getNotificationsEnabled } from "@/domains/notifications/queries";
import { resendNotificationsAction } from "../responses/actions";

type Result = { ok: true; id?: string } | { ok: false; message: string };

async function editable(formId: string) {
  const { supabase, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) return null;
  const { data: form } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  return form ? { supabase, workspace } : null;
}

async function onlyTeammates(
  ctx: NonNullable<Awaited<ReturnType<typeof editable>>>,
  memberIds: string[],
) {
  const allowed = new Set(
    (await assignableMembers(ctx.supabase, ctx.workspace.id)).map((m) => m.id),
  );
  return memberIds.every((id) => allowed.has(id));
}

/** Creates or updates a notification rule (F-25). Recipients must be
 * teammates who can see responses. */
export async function saveNotificationRuleAction(
  formId: string,
  ruleId: string | null,
  input: z.input<typeof NotificationRuleInput>,
): Promise<Result> {
  const parsed = NotificationRuleInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the fields." };
  }
  const ctx = await editable(formId);
  if (!ctx)
    return { ok: false, message: "You don't have permission to change this form." };
  // Turning a digest off is fine on any plan (bug list HF-11).
  const blocked = parsed.data.enabled
    ? await planBlocks(ctx.supabase, ctx.workspace.id, "team_notifications")
    : null;
  if (blocked) return { ok: false, message: blocked };
  if (!(await onlyTeammates(ctx, parsed.data.memberIds))) {
    return { ok: false, message: "Recipients must be teammates who can see responses." };
  }
  const row = {
    form_id: formId,
    name: parsed.data.name,
    enabled: parsed.data.enabled,
    member_ids: parsed.data.memberIds,
    condition: (parsed.data.condition ?? null) as Json,
    subject: parsed.data.subject?.trim() || null,
    include_answers: parsed.data.includeAnswers,
    attach_document: parsed.data.attachDocument ?? null,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = ruleId
    ? await ctx.supabase
        .from("notification_rules")
        .update(row)
        .eq("id", ruleId)
        .eq("form_id", formId)
        .select("id")
    : await ctx.supabase.from("notification_rules").insert(row).select("id");
  if (error || !data?.length)
    return { ok: false, message: "Couldn't save. Please try again." };
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true, id: data[0].id };
}

export async function deleteNotificationRuleAction(
  formId: string,
  ruleId: string,
): Promise<Result> {
  const ctx = await editable(formId);
  if (!ctx)
    return { ok: false, message: "You don't have permission to change this form." };
  const { error } = await ctx.supabase
    .from("notification_rules")
    .delete()
    .eq("id", ruleId)
    .eq("form_id", formId);
  if (error) return { ok: false, message: "Couldn't delete it. Please try again." };
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

const DigestInput = z.object({
  enabled: z.boolean(),
  memberIds: z.array(z.string().uuid()).max(20),
  timeZone: z.string().min(1).max(64),
  frequency: z.enum(["daily", "weekly"]).default("daily"),
});

/** The daily digest (F-25). Turning it off keeps the settings. */
export async function saveDigestAction(
  formId: string,
  input: z.input<typeof DigestInput>,
): Promise<Result> {
  const parsed = DigestInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the fields." };
  if (!isValidTimeZone(parsed.data.timeZone)) {
    return { ok: false, message: "Pick a time zone from the list, like Asia/Kolkata." };
  }
  if (parsed.data.enabled && parsed.data.memberIds.length === 0) {
    return { ok: false, message: "Choose at least one teammate." };
  }
  const ctx = await editable(formId);
  if (!ctx)
    return { ok: false, message: "You don't have permission to change this form." };
  // Turning a digest off is fine on any plan (bug list HF-11).
  const blocked = parsed.data.enabled
    ? await planBlocks(ctx.supabase, ctx.workspace.id, "team_notifications")
    : null;
  if (blocked) return { ok: false, message: blocked };
  if (!(await onlyTeammates(ctx, parsed.data.memberIds))) {
    return { ok: false, message: "Recipients must be teammates who can see responses." };
  }
  if (parsed.data.memberIds.length === 0) {
    await ctx.supabase.from("notification_digests").delete().eq("form_id", formId);
  } else {
    const { error } = await ctx.supabase.from("notification_digests").upsert(
      {
        form_id: formId,
        enabled: parsed.data.enabled,
        member_ids: parsed.data.memberIds,
        time_zone: parsed.data.timeZone,
        frequency: parsed.data.frequency,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "form_id" },
    );
    if (error) return { ok: false, message: "Couldn't save. Please try again." };
  }
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

/**
 * "Send test email" (other screens §3): one email to the signed-in
 * editor, through the same sender as real notifications, to show email
 * works. Never includes response data.
 */
export async function sendTestEmailAction(formId: string): Promise<Result> {
  const ctx = await editable(formId);
  if (!ctx) return { ok: false, message: "You can't change this form." };
  const send = defaultSender();
  if (!send) {
    return { ok: false, message: "Email isn't set up yet, so there's nothing to test." };
  }
  const {
    data: { user },
  } = await ctx.supabase.auth.getUser();
  const to = cleanAddress(user?.email);
  if (!to) return { ok: false, message: "Your account has no email address." };
  // In the email log as a test (OWNER-EMAILS.md §5): it never changes the
  // form's "Sending" status.
  const admin = createAdminClient();
  const { data: row } = await admin
    .from("owner_email_log")
    .insert({
      kind: "test",
      form_id: formId,
      workspace_id: ctx.workspace.id,
      recipient: to,
      idempotency_key: `test:${crypto.randomUUID()}`,
      status: "sending",
      attempts: 1,
    })
    .select("id")
    .single();
  const line =
    "This is a test from Haikuform. New-response emails for your form can reach this address.";
  const result = await send({
    to: [to],
    subject: "Haikuform test email",
    text: line,
    html: renderEmailHtml({
      tag: "Test",
      tagColor: "#e3eaf3",
      title: "Your emails can reach you",
      fine: "You asked for this test from Integrations > Email.",
      body: line,
      sentTo: to,
    }),
    ...(row ? { idempotencyKey: `owner-email/${row.id}` } : {}),
  });
  if (row) {
    await admin
      .from("owner_email_log")
      .update(
        result.ok
          ? {
              status: "sent",
              sent_at: new Date().toISOString(),
              provider_message_id: result.id ?? null,
            }
          : {
              status: "failed",
              last_error: (result.error ?? "The email service refused it.").slice(0, 500),
            },
      )
      .eq("id", row.id);
  }
  return result.ok
    ? { ok: true }
    : { ok: false, message: "The email service refused it. Try again in a minute." };
}

const RecipientsInput = z.object({
  memberIds: z.array(z.string().uuid()).max(20),
});

/**
 * Who else gets the new-response email (OWNER-EMAILS.md §5): the owner
 * always does; teammates who can see responses can be added on plans
 * with team notifications, up to 20.
 */
export async function setEmailRecipientsAction(
  formId: string,
  memberIds: string[],
): Promise<Result> {
  const parsed = RecipientsInput.safeParse({ memberIds: [...new Set(memberIds)] });
  if (!parsed.success) return { ok: false, message: "Choose up to 20 teammates." };
  const ctx = await editable(formId);
  if (!ctx)
    return { ok: false, message: "You don't have permission to change this form." };
  if (parsed.data.memberIds.length > 0) {
    const blocked = await planBlocks(
      ctx.supabase,
      ctx.workspace.id,
      "team_notifications",
    );
    if (blocked) return { ok: false, message: blocked };
    if (!(await onlyTeammates(ctx, parsed.data.memberIds))) {
      return {
        ok: false,
        message: "Recipients must be teammates who can see responses.",
      };
    }
  }
  const { error } = await ctx.supabase
    .from("notification_settings")
    .upsert(
      { form_id: formId, member_ids: parsed.data.memberIds },
      { onConflict: "form_id" },
    );
  if (error) return { ok: false, message: "Couldn't save that. Please try again." };
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}

/** "Resend skipped": the owner's notifications that didn't go since the
 * last one that did (other screens §3). */
export async function resendSkippedNotificationsAction(
  formId: string,
): Promise<{ ok: boolean; sent: number; failed: number; message?: string }> {
  const ctx = await editable(formId);
  if (!ctx)
    return { ok: false, sent: 0, failed: 0, message: "You can't change this form." };
  const health = await getOwnerEmailHealth(ctx.supabase, formId, {
    configured: Boolean(process.env.RESEND_API_KEY),
    enabled: await getNotificationsEnabled(ctx.supabase, formId),
  });
  if (health.state === "off" || health.state === "not_set_up") {
    return { ok: false, sent: 0, failed: 0, message: "Set up email first." };
  }
  if (health.skipped.length === 0) return { ok: true, sent: 0, failed: 0 };
  const result = await resendNotificationsAction(
    formId,
    health.skipped.map((s) => s.responseId),
  );
  revalidatePath(`/forms/${formId}/integrations`);
  return result;
}
