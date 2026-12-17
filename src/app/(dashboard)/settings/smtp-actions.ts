"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAudit } from "@/domains/audit/record";
import { canAdmin } from "@/domains/workspaces";
import { getWorkspacePlan } from "@/domains/billing";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { refreshDns, resendHeld, testAndSave, turnOffSmtp } from "@/domains/smtp/manage";
import { TESTS_PER_HOUR, type DnsChecks } from "@/domains/smtp/settings";

/**
 * Settings → Email → Sending (P3 spec 39), owners and admins only. The
 * password never comes back from any of these.
 */

type Result =
  | { ok: true; message: string; reply?: string | null; dns?: DnsChecks | null }
  | { ok: false; message: string; reply?: string | null };

const ADMINS_ONLY = {
  ok: false as const,
  message: "Only the owner and admins can do this.",
};

/** "Test and save" (and "Send a test email" with `testOnly`). */
export async function saveSmtpAction(input: {
  settings: unknown;
  to?: string | null;
  testOnly?: boolean;
}): Promise<Result> {
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canAdmin(workspace.role)) return ADMINS_ONLY;
  const admin = createAdminClient();
  if (
    !(await hitRateLimit(admin, `smtp-test:${user.id}`, TESTS_PER_HOUR, 3_600_000))
      .allowed
  ) {
    return { ok: false, message: "That's 10 test emails this hour. Try again later." };
  }
  const to = z
    .string()
    .trim()
    .toLowerCase()
    .email()
    .max(254)
    .safeParse(input.to ?? user.email);
  if (!to.success)
    return { ok: false, message: "Enter the address to send the test to." };
  const { entitlements } = await getWorkspacePlan(supabase, workspace.id);
  const result = await testAndSave(
    admin,
    {
      workspaceId: workspace.id,
      userId: user.id,
      to: to.data,
      entitled: entitlements.custom_smtp,
      testOnly: input.testOnly === true,
    },
    input.settings,
  );
  await recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action: "smtp.tested",
    outcome: result.ok ? "succeeded" : "failed",
  });
  if (!result.ok) return { ok: false, message: result.message, reply: result.reply };
  if (input.testOnly) return { ok: true, message: result.message, reply: result.reply };
  await recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action: "smtp.saved",
    metadata: { changed: result.changed.join(", ").slice(0, 300) || "nothing" },
  });
  revalidatePath("/settings");
  return { ok: true, message: result.message, reply: result.reply, dns: result.dns };
}

/** Back to Haikuform's email. */
export async function turnOffSmtpAction(): Promise<Result> {
  const { user, workspace } = await getCurrentWorkspace();
  if (!canAdmin(workspace.role)) return ADMINS_ONLY;
  const changed = await turnOffSmtp(createAdminClient(), workspace.id, user.id);
  if (changed) {
    await recordAudit({
      workspaceId: workspace.id,
      actorId: user.id,
      action: "smtp.turned_off",
    });
  }
  revalidatePath("/settings");
  return { ok: true, message: "Saved. Emails go through Haikuform's email again." };
}

/** "Check again" on the DNS panel. */
export async function checkDnsAction(): Promise<Result> {
  const { user, workspace } = await getCurrentWorkspace();
  if (!canAdmin(workspace.role)) return ADMINS_ONLY;
  const admin = createAdminClient();
  if (!(await hitRateLimit(admin, `smtp-dns:${user.id}`, 20, 3_600_000)).allowed) {
    return { ok: false, message: "Try again in a few minutes." };
  }
  const { data } = await admin
    .from("smtp_settings")
    .select("from_address, dkim_selector")
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!data) return { ok: false, message: "Save your server first." };
  const dns = await refreshDns(
    admin,
    workspace.id,
    data.from_address,
    data.dkim_selector,
  );
  revalidatePath("/settings");
  return { ok: true, message: "Checked.", dns };
}

/** Puts held emails back in the queue, once the server works again. */
export async function resendHeldAction(emailId: string | null): Promise<Result> {
  const { user, workspace } = await getCurrentWorkspace();
  if (!canAdmin(workspace.role)) return ADMINS_ONLY;
  const id = emailId === null ? null : z.string().uuid().safeParse(emailId);
  if (id && !id.success) return { ok: false, message: "That email isn't here." };
  const count = await resendHeld(createAdminClient(), workspace.id, id ? id.data : null);
  await recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action: "smtp.resent",
    metadata: { emails: count },
  });
  revalidatePath("/settings");
  return {
    ok: true,
    message:
      count === 1 ? "1 email will be sent again." : `${count} emails will be sent again.`,
  };
}
