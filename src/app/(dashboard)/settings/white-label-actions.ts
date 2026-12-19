"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/domains/audit";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { notOnPlanMessage } from "@/domains/billing/entitlements";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import {
  canManageWhiteLabel,
  contrastRatio,
  effectiveWhiteLabel,
  isOwnImage,
  MIN_CONTRAST,
  nearestPassing,
  toJson,
  WhiteLabelInput,
  type WhiteLabel,
} from "@/domains/white-label";
import {
  addEmailDomain,
  checkEmailDomain,
  removeEmailDomain,
  resendDomains,
} from "@/domains/white-label/email-domains";
import {
  addAppHost,
  appHostForAgency,
  removeAppHost,
  verifyAppHost,
} from "@/domains/white-label/app-host";
import { DomainError } from "@/domains/domains/custom-domains";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";

type Result =
  { ok: true } | { ok: false; message: string; field?: string; suggestion?: string };

/**
 * Saves a workspace's white-label settings (P1 spec 3). Only the agency's
 * team may: an owner or admin of the agency's own workspace, or an
 * admin who is in a client workspace through the agency. Client users
 * (members of a client workspace in their own right) never can, and the
 * plan must include white-label. The column itself only takes writes
 * from the server (migration 117).
 */
export async function saveWhiteLabelAction(input: unknown): Promise<Result> {
  const { user, workspace } = await getCurrentWorkspace();
  if (!canManageWhiteLabel(workspace)) {
    return { ok: false, message: "Only the agency's admins can change white-label." };
  }
  const admin = createAdminClient();
  const plan = await getWorkspacePlan(admin, workspace.id);
  if (!plan.entitlements.white_label) {
    return { ok: false, message: notOnPlanMessage("white_label") };
  }
  if (!(await hitRateLimit(admin, `white-label:${user.id}`, 60, 3_600_000)).allowed) {
    return { ok: false, message: "That's a lot of changes. Try again in a while." };
  }
  const parsed = WhiteLabelInput.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      message: issue?.message ?? "Check the settings.",
      field: issue?.path.join("."),
    };
  }
  const value = parsed.data as WhiteLabel;
  const primary = value.colours.primary.toUpperCase();
  const text = "#FFFFFF";
  if (contrastRatio(primary, text) < MIN_CONTRAST) {
    const suggestion = nearestPassing(primary, text);
    return {
      ok: false,
      field: "colours.primary",
      message: `White text on ${primary} is ${contrastRatio(primary, text).toFixed(1)} : 1, below 4.5 : 1. ${suggestion} is the nearest colour that passes.`,
      suggestion,
    };
  }
  // Images: this workspace's own uploads, or the agency's own workspace's
  // (settings copied into a new client keep pointing there).
  const homeId = workspace.agencyId
    ? (
        await admin
          .from("agencies")
          .select("home_workspace_id")
          .eq("id", workspace.agencyId)
          .maybeSingle()
      ).data?.home_workspace_id
    : null;
  for (const [field, url] of [
    ["markUrl", value.markUrl],
    ["logoUrl", value.logoUrl],
  ] as const) {
    if (url && !isOwnImage(url, workspace.id) && !(homeId && isOwnImage(url, homeId))) {
      return { ok: false, field, message: "Upload the image again." };
    }
  }
  const saved: WhiteLabel = {
    ...value,
    colours: { primary, primaryText: text },
    // Only an agency's own workspace hands its settings to new clients.
    applyToNewClients:
      workspace.kind === "agency_home" ? value.applyToNewClients === true : undefined,
  };
  const { error } = await admin
    .from("workspaces")
    .update({ white_label: toJson(saved) })
    .eq("id", workspace.id);
  if (error) return { ok: false, message: "Couldn't save. Please try again." };
  await audit(admin, {
    workspaceId: workspace.id,
    actorId: user.id,
    action: "workspace.white_label_changed",
    target: { type: "workspace", id: workspace.id },
    metadata: { enabled: saved.enabled, product_name: saved.productName },
  });
  revalidatePath("/settings");
  return { ok: true };
}

// --- Email from the agency's domain (phase B) -------------------------------

type DomainResult = { ok: true; message?: string } | { ok: false; message: string };

/** The caller may manage white-label here, on a plan that has it. */
async function emailDomainContext() {
  const { user, workspace } = await getCurrentWorkspace();
  if (!canManageWhiteLabel(workspace) || !workspace.agencyId) return null;
  const admin = createAdminClient();
  const plan = await getWorkspacePlan(admin, workspace.id);
  if (!plan.entitlements.white_label) return null;
  return { user, workspace, admin, agencyId: workspace.agencyId };
}

/** A domain this workspace's settings may change: its own, or (on the
 * agency's own workspace) the agency's shared one. */
async function ownedDomain(
  ctx: NonNullable<Awaited<ReturnType<typeof emailDomainContext>>>,
  domainId: unknown,
) {
  if (typeof domainId !== "string" || !/^[0-9a-f-]{36}$/i.test(domainId)) return null;
  const { data } = await ctx.admin
    .from("email_domains")
    .select("id, domain, agency_id, workspace_id")
    .eq("id", domainId)
    .maybeSingle();
  if (!data || data.agency_id !== ctx.agencyId) return null;
  const mine =
    data.workspace_id === ctx.workspace.id ||
    (data.workspace_id === null && ctx.workspace.kind === "agency_home");
  return mine ? data : null;
}

const NOT_ALLOWED = "Only the agency's admins can change white-label.";

export async function addEmailDomainAction(input: {
  domain?: unknown;
  fromLocal?: unknown;
}): Promise<DomainResult> {
  const ctx = await emailDomainContext();
  if (!ctx) return { ok: false, message: NOT_ALLOWED };
  const provider = resendDomains();
  if (!provider) return { ok: false, message: "Email isn't set up on this server yet." };
  if (
    !(await hitRateLimit(ctx.admin, `email-domain:${ctx.user.id}`, 10, 3_600_000)).allowed
  ) {
    return { ok: false, message: "That's a lot of domains. Try again in a while." };
  }
  try {
    const added = await addEmailDomain(ctx.admin, provider, {
      agencyId: ctx.agencyId,
      // The agency's own workspace adds the domain all its workspaces share.
      workspaceId: ctx.workspace.kind === "agency_home" ? null : ctx.workspace.id,
      domain: typeof input.domain === "string" ? input.domain : "",
      fromLocal: typeof input.fromLocal === "string" ? input.fromLocal : undefined,
    });
    await audit(ctx.admin, {
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "workspace.email_domain_added",
      target: { type: "workspace", id: ctx.workspace.id },
      metadata: { domain: added.domain, shared: added.workspaceId === null },
    });
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, message: error.message };
    return { ok: false, message: "Couldn't add the domain. Please try again." };
  }
  revalidatePath("/settings");
  return { ok: true, message: "Added. Now add the records at your DNS provider." };
}

export async function checkEmailDomainAction(domainId: unknown): Promise<DomainResult> {
  const ctx = await emailDomainContext();
  if (!ctx) return { ok: false, message: NOT_ALLOWED };
  const row = await ownedDomain(ctx, domainId);
  if (!row) return { ok: false, message: "That domain isn't here any more." };
  const provider = resendDomains();
  if (!provider) return { ok: false, message: "Email isn't set up on this server yet." };
  if (
    !(await hitRateLimit(ctx.admin, `email-domain-check:${row.id}`, 30, 3_600_000))
      .allowed
  ) {
    return {
      ok: false,
      message: "Checked a lot already. We keep checking every 10 minutes.",
    };
  }
  const checked = await checkEmailDomain(ctx.admin, provider, row.id);
  revalidatePath("/settings");
  return {
    ok: true,
    message:
      checked.status === "verified"
        ? `Verified. Emails now come from ${checked.fromAddress}.`
        : (checked.lastError ?? "Not verified yet. DNS changes can take a while."),
  };
}

export async function removeEmailDomainAction(domainId: unknown): Promise<DomainResult> {
  const ctx = await emailDomainContext();
  if (!ctx) return { ok: false, message: NOT_ALLOWED };
  const row = await ownedDomain(ctx, domainId);
  if (!row) return { ok: false, message: "That domain isn't here any more." };
  try {
    await removeEmailDomain(ctx.admin, resendDomains(), row.id);
  } catch {
    return {
      ok: false,
      message: "Couldn't remove it from the email provider. Try again.",
    };
  }
  await audit(ctx.admin, {
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "workspace.email_domain_removed",
    target: { type: "workspace", id: ctx.workspace.id },
    metadata: { domain: row.domain },
  });
  revalidatePath("/settings");
  return { ok: true, message: "Removed. Emails go from our address again." };
}

export async function resumeEmailDomainAction(domainId: unknown): Promise<DomainResult> {
  const ctx = await emailDomainContext();
  if (!ctx) return { ok: false, message: NOT_ALLOWED };
  const row = await ownedDomain(ctx, domainId);
  if (!row) return { ok: false, message: "That domain isn't here any more." };
  const { error } = await ctx.admin
    .from("email_domains")
    .update({ paused_at: null, paused_reason: null })
    .eq("id", row.id);
  if (error) return { ok: false, message: "Couldn't resume. Please try again." };
  await audit(ctx.admin, {
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "workspace.email_domain_resumed",
    target: { type: "workspace", id: ctx.workspace.id },
    metadata: { domain: row.domain },
  });
  revalidatePath("/settings");
  return { ok: true, message: `Sending from ${row.domain} again.` };
}

// --- Client login on the agency's own address (phase C) ---------------------

/** The agency's own workspace only: one sign-in address per agency. */
async function appHostContext() {
  const ctx = await emailDomainContext();
  return ctx && ctx.workspace.kind === "agency_home" ? ctx : null;
}

const HOME_ONLY =
  "Only the agency's admins can change this, in the agency's own workspace.";

export async function addAppHostAction(input: { host?: unknown }): Promise<DomainResult> {
  const ctx = await appHostContext();
  if (!ctx) return { ok: false, message: HOME_ONLY };
  if (
    !(await hitRateLimit(ctx.admin, `app-host:${ctx.user.id}`, 10, 3_600_000)).allowed
  ) {
    return { ok: false, message: "That's a lot of addresses. Try again in a while." };
  }
  try {
    const added = await addAppHost(
      ctx.admin,
      ctx.agencyId,
      typeof input.host === "string" ? input.host : "",
    );
    await audit(ctx.admin, {
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "workspace.app_host_added",
      target: { type: "workspace", id: ctx.workspace.id },
      metadata: { host: added.host },
    });
  } catch (error) {
    if (error instanceof DomainError) return { ok: false, message: error.message };
    return { ok: false, message: "Couldn't add the address. Please try again." };
  }
  revalidatePath("/settings");
  return { ok: true, message: "Added. Now add the two records at your DNS provider." };
}

/** The check's result with the host's new state, so the page can show
 * it straight away instead of waiting for a refresh (QA BUG-58). */
export type AppHostCheckResult = DomainResult & {
  host?: {
    host: string;
    status: "pending" | "verified" | "error";
    lastError: string | null;
  };
};

export async function checkAppHostAction(): Promise<AppHostCheckResult> {
  const ctx = await appHostContext();
  if (!ctx) return { ok: false, message: HOME_ONLY };
  const host = await appHostForAgency(ctx.admin, ctx.agencyId);
  if (!host) return { ok: false, message: "That address isn't here any more." };
  if (
    !(await hitRateLimit(ctx.admin, `app-host-check:${host.id}`, 30, 3_600_000)).allowed
  ) {
    return { ok: false, message: "Checked a lot already. We keep checking every hour." };
  }
  const checked = await verifyAppHost(ctx.admin, host.id);
  revalidatePath("/settings");
  const state = {
    host: checked.host,
    status: checked.status,
    lastError: checked.lastError,
  };
  // Same condition as the sign-in page there: white-label must be on
  // (bug list HF-22).
  const live =
    checked.status === "verified" &&
    (await effectiveWhiteLabel(ctx.admin, ctx.workspace.id).catch(() => null)) !== null;
  return checked.status === "verified"
    ? {
        ok: true,
        message: live
          ? `Verified. Your clients can sign in at ${checked.host}.`
          : `Verified. Client sign-in at ${checked.host} starts once white-label is on.`,
        host: state,
      }
    : {
        ok: false,
        message: checked.lastError ?? "Not verified yet. DNS changes can take a while.",
        host: state,
      };
}

export async function removeAppHostAction(): Promise<DomainResult> {
  const ctx = await appHostContext();
  if (!ctx) return { ok: false, message: HOME_ONLY };
  const host = await appHostForAgency(ctx.admin, ctx.agencyId);
  if (!host) return { ok: true };
  await removeAppHost(ctx.admin, host.id);
  await audit(ctx.admin, {
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "workspace.app_host_removed",
    target: { type: "workspace", id: ctx.workspace.id },
    metadata: { host: host.host },
  });
  revalidatePath("/settings");
  return { ok: true, message: "Removed. Clients sign in on our address again." };
}
