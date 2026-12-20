"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAudit } from "@/domains/audit/record";
import { canAdmin, canEdit } from "@/domains/workspaces/team";
import { hasPermission } from "@/domains/workspaces/permissions";
import { EntitlementError, requireFeature } from "@/domains/billing/entitlements";
import { hitRateLimit } from "@/domains/abuse";
import { keyring } from "@/domains/encryption/server";
import {
  EncryptionError,
  exportRows,
  remove,
  rotate,
  saveOwnKey,
  saveSettings,
  share,
  turnOn,
  type ExportRow,
} from "@/domains/encryption/manage";
import { RESETS_PER_DAY, RESTORES_PER_HOUR } from "@/domains/encryption/limits";
import type { FormKeyring } from "@/domains/encryption/state";
import { defaultSender } from "@/domains/notifications/mailer";
import { renderEmailHtml } from "@/domains/notifications/email-layout";

/**
 * Encrypted forms (P3 spec 38): the server side of every key action.
 * Keys are made, locked, wrapped and unwrapped in the member's browser;
 * these check who is asking, save what's sent and write the audit log
 * (never keys, passphrases or answers).
 */

export type EncryptionResult<T = object> =
  ({ ok: true } & T) | { ok: false; message: string };

const FormId = z.string().uuid();

/** The signed-in member and the form, in their current workspace. */
async function memberOfForm(formId: string) {
  if (!FormId.safeParse(formId).success) return null;
  const { supabase, user, workspace } = await getCurrentWorkspace();
  const { data } = await supabase
    .from("forms")
    .select("id, title")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!data) return null;
  return { supabase, userId: user.id, email: user.email ?? null, workspace, form: data };
}

async function canPublish(ctx: NonNullable<Awaited<ReturnType<typeof memberOfForm>>>) {
  return (
    canEdit(ctx.workspace.role) &&
    (await hasPermission(ctx.supabase, ctx.workspace.id, "publish"))
  );
}

function refused(error: unknown): { ok: false; message: string } {
  if (error instanceof EncryptionError || error instanceof EntitlementError)
    return { ok: false, message: error.message };
  throw error;
}

const NO_ACCESS = { ok: false as const, message: "You don't have access to this form." };

// --- reading -------------------------------------------------------------------

/** The signed-in member's own locked key and their wrapped copies of
 * this form's keys: what the browser needs to unlock. */
export async function keyringAction(
  formId: string,
): Promise<EncryptionResult<{ keyring: FormKeyring }>> {
  const ctx = await memberOfForm(formId);
  if (!ctx) return NO_ACCESS;
  const ring = await keyring(createAdminClient(), ctx.workspace.id, ctx.userId, formId);
  // Their own locked key always (to change or restore it); the form's
  // keys only while they may see responses.
  if (!(await hasPermission(ctx.supabase, ctx.workspace.id, "view_responses")))
    return { ok: true, keyring: { ...ring, grants: [] } };
  return { ok: true, keyring: ring };
}

/**
 * The ciphertext and plain answers for a decrypted CSV (up to 10,000).
 * Only for people who can read the form's answers; the download is
 * logged, its contents never.
 */
export async function encryptedExportAction(
  formId: string,
): Promise<EncryptionResult<{ rows: ExportRow[]; truncated: boolean }>> {
  const ctx = await memberOfForm(formId);
  if (!ctx) return NO_ACCESS;
  // As the CSV export: seeing and exporting responses, both.
  if (
    !(await hasPermission(ctx.supabase, ctx.workspace.id, "view_responses")) ||
    !(await hasPermission(ctx.supabase, ctx.workspace.id, "export_responses"))
  )
    return { ok: false, message: "You don't have permission to export responses." };
  const admin = createAdminClient();
  const ring = await keyring(admin, ctx.workspace.id, ctx.userId, formId);
  if (ring.grants.length === 0)
    return {
      ok: false,
      message: "You don't have access to this form's encrypted answers.",
    };
  const { rows, truncated } = await exportRows(admin, formId);
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    actorEmail: ctx.email,
    action: "encryption.exported",
    target: { type: "form", id: formId },
    metadata: { responses: rows.length, truncated },
  });
  return { ok: true, rows, truncated };
}

// --- your key ------------------------------------------------------------------

/** First time: the key pair made and locked in the browser. */
export async function setUpKeyAction(
  formId: string,
  key: unknown,
): Promise<EncryptionResult<{ fingerprint: string }>> {
  const ctx = await memberOfForm(formId);
  if (!ctx) return NO_ACCESS;
  try {
    // A plan without encryption sets up no key (HF-110), unless this
    // form already has encrypted answers that someone needs to read.
    const { count } = await ctx.supabase
      .from("form_keys")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId);
    if (!count) await requireFeature(ctx.supabase, ctx.workspace.id, "encrypted_forms");
    const saved = await saveOwnKey(createAdminClient(), {
      workspaceId: ctx.workspace.id,
      memberId: ctx.userId,
      key,
      mode: "setup",
    });
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      actorEmail: ctx.email,
      action: "encryption.key_set_up",
      target: { type: "member", id: ctx.userId },
      metadata: { fingerprint: saved.fingerprint },
    });
    revalidatePath(`/forms/${formId}`, "layout");
    return { ok: true, fingerprint: saved.fingerprint };
  } catch (error) {
    return refused(error);
  }
}

/** "Change passphrase" or "Forgot passphrase" (a recovery file): the
 * same key pair, locked again. Restores are limited to 5 an hour. */
export async function relockKeyAction(
  formId: string,
  key: unknown,
  how: "change" | "restore",
): Promise<EncryptionResult> {
  const ctx = await memberOfForm(formId);
  if (!ctx) return NO_ACCESS;
  const admin = createAdminClient();
  if (how === "restore") {
    const limit = await hitRateLimit(
      admin,
      `encryption-restore:${ctx.userId}`,
      RESTORES_PER_HOUR,
      60 * 60 * 1000,
    );
    if (!limit.allowed)
      return {
        ok: false,
        message: "Too many restores in the last hour. Try again later.",
      };
  }
  try {
    const saved = await saveOwnKey(admin, {
      workspaceId: ctx.workspace.id,
      memberId: ctx.userId,
      key,
      mode: "rewrap",
    });
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      actorEmail: ctx.email,
      action:
        how === "restore" ? "encryption.key_restored" : "encryption.passphrase_changed",
      target: { type: "member", id: ctx.userId },
      metadata: { fingerprint: saved.fingerprint },
    });
    return { ok: true };
  } catch (error) {
    return refused(error);
  }
}

/** "Lost both": a new key pair. Every form shared with the old key must
 * be shared again. Typed RESET; 3 a day. */
export async function resetKeyAction(
  formId: string,
  key: unknown,
  typed: string,
): Promise<EncryptionResult<{ removedGrants: number }>> {
  if (typed !== "RESET") return { ok: false, message: "Type RESET to reset your key." };
  const ctx = await memberOfForm(formId);
  if (!ctx) return NO_ACCESS;
  const admin = createAdminClient();
  const limit = await hitRateLimit(
    admin,
    `encryption-reset:${ctx.userId}`,
    RESETS_PER_DAY,
    24 * 60 * 60 * 1000,
  );
  if (!limit.allowed)
    return {
      ok: false,
      message: "You've reset your key 3 times today. Try again tomorrow.",
    };
  try {
    const saved = await saveOwnKey(admin, {
      workspaceId: ctx.workspace.id,
      memberId: ctx.userId,
      key,
      mode: "reset",
    });
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      actorEmail: ctx.email,
      action: "encryption.key_reset",
      target: { type: "member", id: ctx.userId },
      metadata: { fingerprint: saved.fingerprint, removedGrants: saved.removedGrants },
    });
    revalidatePath(`/forms/${formId}`, "layout");
    return { ok: true, removedGrants: saved.removedGrants };
  } catch (error) {
    return refused(error);
  }
}

// --- the form ------------------------------------------------------------------

/** Turning encryption on: the form's first key, shared with you. */
export async function turnOnEncryptionAction(
  formId: string,
  input: { settings: unknown; key: unknown; grant: unknown },
): Promise<EncryptionResult<{ version: number }>> {
  const ctx = await memberOfForm(formId);
  if (!ctx || !(await canPublish(ctx)))
    return { ok: false, message: "You don't have permission to change this." };
  try {
    await requireFeature(ctx.supabase, ctx.workspace.id, "encrypted_forms");
    const made = await turnOn(createAdminClient(), {
      formId,
      actorId: ctx.userId,
      ...input,
    });
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      actorEmail: ctx.email,
      action: "encryption.turned_on",
      target: { type: "form", id: formId },
      metadata: { keyVersion: made.version },
    });
    revalidatePath(`/forms/${formId}`, "layout");
    return { ok: true, version: made.version };
  } catch (error) {
    return refused(error);
  }
}

/** What to encrypt, the relock time, or off. Turning it off never needs
 * the plan. */
export async function saveEncryptionSettingsAction(
  formId: string,
  settings: unknown,
): Promise<EncryptionResult> {
  const ctx = await memberOfForm(formId);
  if (!ctx || !(await canPublish(ctx)))
    return { ok: false, message: "You don't have permission to change this." };
  try {
    if ((settings as { enabled?: unknown } | null)?.enabled === true)
      await requireFeature(ctx.supabase, ctx.workspace.id, "encrypted_forms");
    const saved = await saveSettings(createAdminClient(), {
      formId,
      actorId: ctx.userId,
      settings,
    });
    const action = !saved.settings.enabled
      ? "encryption.turned_off"
      : saved.was?.enabled
        ? "encryption.settings_changed"
        : "encryption.turned_on";
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      actorEmail: ctx.email,
      action,
      target: { type: "form", id: formId },
      metadata: {
        scope: saved.settings.scope,
        questions: saved.settings.questionIds.length,
        relockMinutes: saved.settings.relockMinutes,
      },
    });
    revalidatePath(`/forms/${formId}`, "layout");
    return { ok: true };
  } catch (error) {
    return refused(error);
  }
}

/** Sharing access: wrapped for them in your (unlocked) browser. */
export async function shareAccessAction(
  formId: string,
  grants: unknown,
): Promise<EncryptionResult> {
  const ctx = await memberOfForm(formId);
  if (!ctx) return NO_ACCESS;
  try {
    await requireFeature(ctx.supabase, ctx.workspace.id, "encrypted_forms");
    const shared = await share(createAdminClient(), {
      formId,
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      grants,
    });
    // A copy someone already holds is never replaced.
    if (shared.added === 0)
      return { ok: false, message: "They can already read this form's answers." };
    for (const memberId of shared.memberIds) {
      await recordAudit({
        workspaceId: ctx.workspace.id,
        actorId: ctx.userId,
        actorEmail: ctx.email,
        action: "encryption.access_shared",
        target: { type: "form", id: formId },
        metadata: { memberId },
      });
    }
    revalidatePath(`/forms/${formId}`, "layout");
    return { ok: true };
  } catch (error) {
    return refused(error);
  }
}

export async function removeAccessAction(
  formId: string,
  memberId: string,
): Promise<EncryptionResult> {
  if (!FormId.safeParse(memberId).success)
    return { ok: false, message: "Invalid member." };
  const ctx = await memberOfForm(formId);
  if (!ctx) return NO_ACCESS;
  try {
    const removed = await remove(createAdminClient(), {
      formId,
      actorId: ctx.userId,
      memberId,
      isAdmin: canAdmin(ctx.workspace.role),
    });
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      actorEmail: ctx.email,
      action: "encryption.access_removed",
      target: { type: "form", id: formId },
      metadata: { memberId, keys: removed },
    });
    revalidatePath(`/forms/${formId}`, "layout");
    return { ok: true };
  } catch (error) {
    return refused(error);
  }
}

/** "Rotate the form key": new for future responses. */
export async function rotateFormKeyAction(
  formId: string,
  input: { key: unknown; grants: unknown },
): Promise<EncryptionResult<{ version: number }>> {
  const ctx = await memberOfForm(formId);
  // A publisher on the list: the wrapped copies for everyone else come
  // from their browser, and the server can't check them.
  if (!ctx || !(await canPublish(ctx)))
    return { ok: false, message: "You don't have permission to change this." };
  try {
    const made = await rotate(createAdminClient(), {
      formId,
      actorId: ctx.userId,
      ...input,
    });
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      actorEmail: ctx.email,
      action: "encryption.key_rotated",
      target: { type: "form", id: formId },
      metadata: { keyVersion: made.version },
    });
    revalidatePath(`/forms/${formId}`, "layout");
    return { ok: true, version: made.version };
  } catch (error) {
    return refused(error);
  }
}

/** A teammate without a key gets an email asking them to set one up. */
export async function askToSetUpKeyAction(
  formId: string,
  memberId: string,
): Promise<EncryptionResult> {
  if (!FormId.safeParse(memberId).success)
    return { ok: false, message: "Invalid member." };
  const ctx = await memberOfForm(formId);
  if (!ctx) return NO_ACCESS;
  const admin = createAdminClient();
  const limit = await hitRateLimit(
    admin,
    `encryption-ask:${ctx.userId}:${memberId}`,
    3,
    24 * 60 * 60 * 1000,
  );
  if (!limit.allowed) return { ok: false, message: "You asked them already today." };
  const { data: member } = await admin
    .from("workspace_members")
    .select("user_id, profiles(email, full_name)")
    .eq("workspace_id", ctx.workspace.id)
    .eq("user_id", memberId)
    .maybeSingle();
  const to = (member?.profiles as { email: string | null } | null)?.email;
  if (!to) return { ok: false, message: "That person isn't in this workspace." };
  const send = defaultSender();
  if (!send) return { ok: false, message: "Email isn't set up here." };
  const url = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/forms/${formId}/settings?section=encryption`;
  const body = `You've been asked to read the encrypted answers to “${ctx.form.title}”. Sign in and set up your personal key, then a teammate can share access with you.`;
  await send({
    to: [to],
    subject: `Set up your key to read “${ctx.form.title}”`,
    text: `${body}\n\nSet up your key: ${url}`,
    html: renderEmailHtml({
      tag: "Encryption",
      tagColor: "#e8eefc",
      title: "Set up your key",
      body,
      button: { label: "Set up your key", href: url },
      fine: "Your passphrase never leaves your browser.",
    }),
  });
  return { ok: true };
}
