"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  agencyErrorMessage,
  agencyOf,
  agencySlots,
  clientSlugBase,
  HANDOVER_DAYS,
  renewHandover,
  slotAmountMinor,
  type Agency,
} from "@/domains/agencies";
import { audit } from "@/domains/audit";
import { toJson, whiteLabelSettings } from "@/domains/white-label";
import { canAdmin, createInvitation, TeamError } from "@/domains/workspaces";
import { createFormWithDraft, getDraftForEdit } from "@/domains/forms/queries";
import { sendInvitationEmail } from "@/domains/notifications/invite";
import { workspaceEmailBrand } from "@/domains/notifications/branding";
import { appBaseUrlFor } from "@/domains/white-label/app-host";
import { defaultSender } from "@/domains/notifications/mailer";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { PLAN_PRICES_INR } from "@/domains/billing/catalog";
import {
  chargeAmountMinor,
  periodAmountMinor,
  type BillingInterval,
} from "@/domains/billing/checkout/config";
import {
  cancelStripeNow,
  setStripeSlots,
  stripeState,
} from "@/domains/billing/checkout/stripe";
import {
  cancelRazorpaySubscription,
  setRazorpaySlots,
} from "@/domains/billing/checkout/razorpay";
import { applySubscription } from "@/domains/billing/checkout/apply";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The Clients page (P1 spec 1). Every action runs from the agency's own
 * workspace, by its owner or an admin; the database checks the same
 * again (agency_admin) and decides slots under a lock.
 */

export type ClientResult =
  | { ok: true; message?: string; link?: string; workspaceId?: string }
  | { ok: false; message: string };

type Ctx = {
  userId: string;
  userName: string;
  homeId: string;
  agency: Agency;
  admin: ReturnType<typeof createAdminClient>;
};

async function agencyAdmin(): Promise<Ctx | { error: string }> {
  const { user, workspace } = await getCurrentWorkspace();
  const admin = createAdminClient();
  const found = await agencyOf(admin, workspace.id);
  if (!found || found.kind !== "agency_home" || found.agency.status !== "active")
    return { error: "Open your agency's own workspace to manage clients." };
  // The role in the home workspace is the person's own (never an agency row).
  if (!canAdmin(workspace.role))
    return { error: "Only the agency's owner and admins can manage clients." };
  return {
    userId: user.id,
    userName: (user.user_metadata?.full_name as string | undefined) || user.email || "",
    homeId: workspace.id,
    agency: found.agency,
    admin,
  };
}

async function clientOf(ctx: Ctx, workspaceId: string) {
  const { data } = await ctx.admin
    .from("workspaces")
    .select("id, name, archived_at")
    .eq("id", workspaceId)
    .eq("agency_id", ctx.agency.id)
    .eq("kind", "client")
    .maybeSingle();
  return data;
}

function done(message?: string, extra: Partial<ClientResult> = {}): ClientResult {
  revalidatePath("/clients");
  // A client's Members tab lists its invitations (QA BUG-116).
  revalidatePath("/settings");
  return { ok: true, message, ...extra } as ClientResult;
}

const Uuid = z.string().uuid();
const Role = z.enum(["admin", "editor", "viewer"]);

const NewClient = z.object({
  name: z.string().trim().min(1, "Enter the client's name.").max(80),
  startFrom: z.enum(["blank", "theme", "forms"]),
  themeIds: z.array(Uuid).max(20).default([]),
  formIds: z.array(Uuid).max(50).default([]),
  access: z.enum(["all", "chosen"]),
  chosenUserIds: z.array(Uuid).max(200).default([]),
  invites: z
    .array(z.object({ email: z.string().trim().email().max(254), role: Role }))
    .max(20)
    .default([]),
});

/** New client workspace (screen agency-02). */
export async function createClientAction(input: unknown): Promise<ClientResult> {
  const parsed = NewClient.safeParse(input);
  if (!parsed.success)
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  const ctx = await agencyAdmin();
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const v = parsed.data;
  if (
    !(await hitRateLimit(ctx.admin, `agency-client:${ctx.userId}`, 60, 3_600_000)).allowed
  )
    return { ok: false, message: "That's a lot of new workspaces. Try again later." };

  let workspaceId: string | null = null;
  for (let attempt = 0; attempt < 4 && !workspaceId; attempt++) {
    const slug = `${clientSlugBase(v.name)}-${randomBytes(3).toString("hex")}`;
    const { data, error } = await ctx.admin.rpc("agency_create_client", {
      p_agency_id: ctx.agency.id,
      p_actor: ctx.userId,
      p_name: v.name,
      p_slug: slug,
    });
    if (error && error.code !== "23505")
      return { ok: false, message: agencyErrorMessage(error) };
    if (data) workspaceId = data;
  }
  if (!workspaceId) return { ok: false, message: agencyErrorMessage(null) };

  // Agency team access. Owner, admins and anyone set to "all clients"
  // always have it; people limited to chosen clients get this one when
  // everyone is picked, or when they're ticked.
  const { data: limited } = await ctx.admin
    .from("agency_members")
    .select("user_id, default_workspace_role")
    .eq("agency_id", ctx.agency.id)
    .eq("all_clients", false);
  const add = (limited ?? []).filter(
    (m) => v.access === "all" || v.chosenUserIds.includes(m.user_id),
  );
  if (add.length > 0)
    await ctx.admin.from("agency_member_workspaces").insert(
      add.map((m) => ({
        agency_id: ctx.agency.id,
        user_id: m.user_id,
        workspace_id: workspaceId!,
        role: m.default_workspace_role,
      })),
    );

  // White-label (P1 spec 3): a copy of the agency's own settings when it
  // asked for that. The client's copy is its own from now on.
  const homeLabel = await whiteLabelSettings(ctx.admin, ctx.homeId);
  if (homeLabel?.applyToNewClients) {
    await ctx.admin
      .from("workspaces")
      .update({ white_label: toJson({ ...homeLabel, applyToNewClients: undefined }) })
      .eq("id", workspaceId);
  }

  // Start from the agency's brand themes or forms (copies: the client's
  // own from now on).
  if (v.startFrom === "theme" && v.themeIds.length > 0) {
    const { data: themes } = await ctx.admin
      .from("brand_themes")
      .select("name, theme")
      .eq("workspace_id", ctx.homeId)
      .in("id", v.themeIds);
    if (themes?.length)
      await ctx.admin.from("brand_themes").insert(
        themes.map((t) => ({
          workspace_id: workspaceId!,
          name: t.name,
          theme: t.theme,
          created_by: ctx.userId,
        })),
      );
  }
  let copied = 0;
  if (v.startFrom === "forms") {
    for (const formId of v.formIds) {
      const draft = await getDraftForEdit(ctx.admin, formId, ctx.homeId);
      if (!draft) continue;
      await createFormWithDraft(
        ctx.admin,
        workspaceId,
        ctx.userId,
        draft.formTitle,
        draft.schema,
      );
      copied++;
    }
  }

  // Client users. With white-label copied in, invites come from the agency.
  const links: string[] = [];
  const refused: string[] = [];
  const sender = v.invites.length
    ? await workspaceEmailBrand(ctx.admin, workspaceId)
    : undefined;
  for (const invite of v.invites) {
    try {
      const { path } = await createInvitation(ctx.admin, {
        workspaceId,
        email: invite.email,
        role: invite.role,
        invitedBy: ctx.userId,
      });
      // The agency's own sign-in address, when it has one (phase C).
      const link = `${await appBaseUrlFor(ctx.admin, workspaceId)}${path}`;
      const sent = await sendInvitationEmail({
        to: invite.email.toLowerCase(),
        workspaceName: v.name,
        inviterName: ctx.userName,
        role: invite.role,
        link,
        sender,
      });
      if (!sent) links.push(`${invite.email}: ${link}`);
    } catch (error) {
      if (!(error instanceof TeamError)) throw error;
      // Said, not dropped (QA BUG-116: an invite that silently wasn't made).
      refused.push(`${invite.email}: ${error.message}`);
    }
  }

  await audit(ctx.admin, {
    workspaceId: ctx.homeId,
    actorId: ctx.userId,
    action: "agency.client_created",
    target: { type: "workspace", id: workspaceId },
    metadata: {
      agency: ctx.agency.name,
      client: v.name,
      forms_copied: copied,
      invites: v.invites.length,
    },
  });
  return done(
    [
      `${v.name} is ready.`,
      links.length
        ? `We couldn't email every invitation, so share these links: ${links.join(" ")}`
        : "",
      refused.length ? `Not invited: ${refused.join(" ")}` : "",
    ]
      .filter(Boolean)
      .join(" "),
    { workspaceId },
  );
}

/** Archive (frees the slot; forms close, data stays) or restore. */
export async function setClientArchivedAction(
  workspaceId: string,
  archived: boolean,
): Promise<ClientResult> {
  if (!Uuid.safeParse(workspaceId).success) return { ok: false, message: "Not found." };
  const ctx = await agencyAdmin();
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const client = await clientOf(ctx, workspaceId);
  if (!client)
    return { ok: false, message: agencyErrorMessage({ message: "not_a_client" }) };
  const { error } = await ctx.admin.rpc("agency_set_archived", {
    p_agency_id: ctx.agency.id,
    p_actor: ctx.userId,
    p_workspace_id: workspaceId,
    p_archived: archived,
  });
  if (error) return { ok: false, message: agencyErrorMessage(error) };
  await audit(ctx.admin, {
    workspaceId: ctx.homeId,
    actorId: ctx.userId,
    action: archived ? "agency.client_archived" : "agency.client_restored",
    target: { type: "workspace", id: workspaceId },
    metadata: { agency: ctx.agency.name, client: client.name },
  });
  return done(archived ? `${client.name} is archived.` : `${client.name} is back.`);
}

/** Deletes a client archived for 30 days, once its name is typed. */
export async function deleteClientAction(
  workspaceId: string,
  typedName: string,
): Promise<ClientResult> {
  if (!Uuid.safeParse(workspaceId).success) return { ok: false, message: "Not found." };
  const ctx = await agencyAdmin();
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { error } = await ctx.admin.rpc("agency_delete_client", {
    p_agency_id: ctx.agency.id,
    p_actor: ctx.userId,
    p_workspace_id: workspaceId,
    p_typed_name: String(typedName ?? "").slice(0, 200),
  });
  if (error) return { ok: false, message: agencyErrorMessage(error) };
  return done("The workspace is deleted.");
}

const handoverHash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Hand over to client (screen agency-04): a 14-day link to the new
 * owner, who picks the workspace's own plan. */
export async function startHandoverAction(input: unknown): Promise<ClientResult> {
  const parsed = z
    .object({
      workspaceId: Uuid,
      email: z.string().trim().email("Enter the new owner's email.").max(254),
      keepAccess: z.boolean(),
    })
    .safeParse(input);
  if (!parsed.success)
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  const ctx = await agencyAdmin();
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const client = await clientOf(ctx, parsed.data.workspaceId);
  if (!client)
    return { ok: false, message: agencyErrorMessage({ message: "not_a_client" }) };
  if (client.archived_at)
    return { ok: false, message: "Restore the workspace before handing it over." };
  if (
    !(await hitRateLimit(ctx.admin, `agency-handover:${ctx.userId}`, 30, 3_600_000))
      .allowed
  )
    return { ok: false, message: "Too many handovers. Try again later." };

  const email = parsed.data.email.toLowerCase();
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + HANDOVER_DAYS * 86_400_000);
  const { error } = await ctx.admin.from("workspace_handovers").insert({
    workspace_id: client.id,
    agency_id: ctx.agency.id,
    to_email: email,
    keep_agency_access: parsed.data.keepAccess,
    token_hash: handoverHash(token),
    expires_at: expires.toISOString(),
    created_by: ctx.userId,
  });
  if (error)
    return {
      ok: false,
      message:
        error.code === "23505"
          ? "This workspace already has a handover waiting. Cancel it first."
          : agencyErrorMessage(null),
    };
  const link = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/handover/${token}`;
  const sent = await emailHandover(ctx.agency.name, client.name, email, link);
  await audit(ctx.admin, {
    workspaceId: ctx.homeId,
    actorId: ctx.userId,
    action: "agency.handover_started",
    target: { type: "workspace", id: client.id },
    metadata: {
      agency: ctx.agency.name,
      client: client.name,
      keep_access: parsed.data.keepAccess,
    },
  });
  return done(
    sent.ok
      ? `We emailed ${email} a link. It works for ${HANDOVER_DAYS} days.`
      : "We couldn't email the link, so send it yourself. It works for 14 days.",
    { link },
  );
}

async function emailHandover(
  agencyName: string,
  clientName: string,
  email: string,
  link: string,
): Promise<{ ok: boolean }> {
  const send = defaultSender();
  if (!send) return { ok: false };
  const body = `${agencyName} is handing ${clientName} over to you on Haikuform. Its forms, responses, files and connections come with it. Choose a plan for it (Free is fine) to take it over.`;
  return send({
    to: [email],
    subject: `${clientName} is ready to hand over to you`,
    text: `${body}\n\nTake it over: ${link}\n\nThe link works for ${HANDOVER_DAYS} days, for this email address only.`,
    html: renderEmailHtml({
      tag: "Handover",
      tagColor: "#fcebc4",
      title: `Take over ${clientName}`,
      body,
      button: { label: "Choose a plan", href: link },
      fine: `The link works for ${HANDOVER_DAYS} days, for this email address only.`,
      sentTo: email,
    }),
  });
}

/** A new link for a waiting handover (bug list HF-23): "Resend" emails
 * it, "Copy link" returns it. The old link says it was replaced. */
export async function renewHandoverAction(
  workspaceId: string,
  send: boolean,
): Promise<ClientResult> {
  if (!Uuid.safeParse(workspaceId).success) return { ok: false, message: "Not found." };
  const ctx = await agencyAdmin();
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const client = await clientOf(ctx, workspaceId);
  if (!client)
    return { ok: false, message: agencyErrorMessage({ message: "not_a_client" }) };
  if (
    !(await hitRateLimit(ctx.admin, `agency-handover:${ctx.userId}`, 30, 3_600_000))
      .allowed
  )
    return { ok: false, message: "Too many handovers. Try again later." };
  const renewed = await renewHandover(
    ctx.admin,
    ctx.agency.id,
    workspaceId,
    HANDOVER_DAYS,
  );
  if (!renewed) return { ok: false, message: "No handover is waiting for this client." };
  const link = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/handover/${renewed.token}`;
  await audit(ctx.admin, {
    workspaceId: ctx.homeId,
    actorId: ctx.userId,
    action: send ? "agency.handover_resent" : "agency.handover_link_copied",
    target: { type: "workspace", id: workspaceId },
    metadata: { agency: ctx.agency.name, client: client.name },
  });
  if (!send) return done("New link copied. The old one no longer works.", { link });
  const sent = await emailHandover(ctx.agency.name, client.name, renewed.toEmail, link);
  return done(
    sent.ok
      ? `Sent again to ${renewed.toEmail}. The old link no longer works.`
      : "We couldn't email the link, so send it yourself.",
    { link },
  );
}

export async function cancelHandoverAction(workspaceId: string): Promise<ClientResult> {
  if (!Uuid.safeParse(workspaceId).success) return { ok: false, message: "Not found." };
  const ctx = await agencyAdmin();
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const client = await clientOf(ctx, workspaceId);
  if (!client)
    return { ok: false, message: agencyErrorMessage({ message: "not_a_client" }) };
  await ctx.admin
    .from("workspace_handovers")
    .update({ status: "cancelled" })
    .eq("workspace_id", workspaceId)
    .eq("agency_id", ctx.agency.id)
    .eq("status", "pending");
  await audit(ctx.admin, {
    workspaceId: ctx.homeId,
    actorId: ctx.userId,
    action: "agency.handover_cancelled",
    target: { type: "workspace", id: workspaceId },
    metadata: { agency: ctx.agency.name, client: client.name },
  });
  return done("The handover is cancelled.");
}

/** Add an existing workspace: the owner of both brings it in; its own
 * subscription ends (Stripe now, with prorated credit; Razorpay at its
 * period end). */
export async function attachWorkspaceAction(workspaceId: string): Promise<ClientResult> {
  if (!Uuid.safeParse(workspaceId).success) return { ok: false, message: "Not found." };
  const ctx = await agencyAdmin();
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const { data: sub } = await ctx.admin
    .from("billing_subscriptions")
    .select("id, provider, provider_subscription_id, status")
    .eq("workspace_id", workspaceId)
    .in("status", ["active", "past_due", "pending"])
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await ctx.admin.rpc("agency_attach_workspace", {
    p_agency_id: ctx.agency.id,
    p_actor: ctx.userId,
    p_workspace_id: workspaceId,
  });
  if (error) return { ok: false, message: agencyErrorMessage(error) };
  let billingNote = "";
  if (sub && sub.status !== "pending") {
    const stopped =
      sub.provider === "stripe"
        ? Boolean(await cancelStripeNow(sub.provider_subscription_id))
        : await cancelRazorpaySubscription(sub.provider_subscription_id);
    if (stopped)
      await ctx.admin
        .from("billing_subscriptions")
        .update({ cancel_at_period_end: true })
        .eq("id", sub.id);
    else
      billingNote =
        " We couldn't cancel its old subscription, so cancel it from its billing page or ask us.";
  }
  const { data: ws } = await ctx.admin
    .from("workspaces")
    .select("name")
    .eq("id", workspaceId)
    .single();
  await audit(ctx.admin, {
    workspaceId: ctx.homeId,
    actorId: ctx.userId,
    action: "agency.client_attached",
    target: { type: "workspace", id: workspaceId },
    metadata: { agency: ctx.agency.name, client: ws?.name ?? "" },
  });
  return done(`${ws?.name ?? "The workspace"} is now one of your clients.${billingNote}`);
}

/**
 * Extra client slots. More are charged at once (prorated) and open when
 * the provider confirms the payment; fewer take effect from the next
 * invoice and can't go below the slots in use.
 */
export async function setExtraSlotsAction(target: number): Promise<ClientResult> {
  if (!Number.isInteger(target) || target < 0 || target > 1000)
    return { ok: false, message: "Choose how many extra slots." };
  const ctx = await agencyAdmin();
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const slots = await agencySlots(ctx.admin, ctx.agency.id);
  const included = slots.allowed - slots.extra;
  if (included + target < slots.used)
    return {
      ok: false,
      message: `${slots.used} client workspaces are in use. Archive or hand one over before removing its slot.`,
    };
  if (target === slots.extra) return done();
  const { data: sub } = await ctx.admin
    .from("billing_subscriptions")
    .select("provider, provider_subscription_id, billing_interval, plan_id, status")
    .eq("workspace_id", ctx.homeId)
    .in("status", ["active", "past_due"])
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!sub || sub.plan_id !== "agency")
    return {
      ok: false,
      message:
        "Extra slots can be bought once the Agency plan is paid. Ask us if you need more during a trial.",
    };
  const interval = sub.billing_interval as BillingInterval;
  const more = target > slots.extra;
  if (sub.provider === "stripe") {
    const updated = await setStripeSlots({
      subscriptionId: sub.provider_subscription_id,
      slots: target,
      interval,
      unitAmountMinor: slotAmountMinor("stripe", interval),
    });
    const state = updated ? stripeState(updated) : null;
    if (!state)
      return { ok: false, message: "Stripe didn't make the change. Try again." };
    await applySubscription(ctx.admin, state);
    const now = (await agencySlots(ctx.admin, ctx.agency.id)).extra;
    if (more && now < target)
      return done(
        "The payment didn't go through, so the slot isn't open yet. Check your card in Billing.",
      );
  } else {
    // The same price checkout charges: the plans table, then the catalog.
    const { data: row } = await ctx.admin
      .from("plans")
      .select("monthly_inr, annual_inr")
      .eq("id", "agency")
      .maybeSingle();
    const agencyPeriod = periodAmountMinor(
      row
        ? { monthly: Number(row.monthly_inr), annual: Number(row.annual_inr) }
        : PLAN_PRICES_INR.agency,
      interval,
    );
    const ok = await setRazorpaySlots(ctx.admin, {
      subscriptionId: sub.provider_subscription_id,
      slots: target,
      more,
      interval,
      amountMinor: chargeAmountMinor(
        agencyPeriod + target * slotAmountMinor("razorpay", interval),
        "razorpay",
      ),
    });
    if (!ok)
      return {
        ok: false,
        message:
          "Razorpay didn't make the change. Subscriptions paid by UPI or e-mandate can't be changed this way: ask us to add slots for you.",
      };
  }
  await audit(ctx.admin, {
    workspaceId: ctx.homeId,
    actorId: ctx.userId,
    action: "agency.slots_changed",
    metadata: {
      agency: ctx.agency.name,
      from: slots.extra,
      to: target,
      provider: sub.provider,
    },
  });
  return done(
    more
      ? sub.provider === "stripe"
        ? `${target - slots.extra === 1 ? "The slot is" : "The slots are"} open.`
        : "Razorpay is charging the difference. The slot opens as soon as it confirms the payment."
      : "Done. You'll pay for fewer slots from the next invoice.",
  );
}

/** Which clients one agency teammate can open, and as what. */
export async function setTeamAccessAction(input: unknown): Promise<ClientResult> {
  const parsed = z
    .object({
      userId: Uuid,
      allClients: z.boolean(),
      role: Role,
      workspaceIds: z.array(Uuid).max(1000).default([]),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the form." };
  const ctx = await agencyAdmin();
  if ("error" in ctx) return { ok: false, message: ctx.error };
  const v = parsed.data;
  const { data: member } = await ctx.admin
    .from("workspace_members")
    .select("role, profiles(full_name, email)")
    .eq("workspace_id", ctx.homeId)
    .eq("user_id", v.userId)
    .maybeSingle();
  if (!member) return { ok: false, message: "They aren't on the agency team." };
  if (member.role === "owner" || member.role === "admin")
    return {
      ok: false,
      message: "The owner and admins are admins in every client workspace.",
    };
  const { data: clients } = await ctx.admin
    .from("workspaces")
    .select("id")
    .eq("agency_id", ctx.agency.id)
    .eq("kind", "client")
    .in(
      "id",
      v.workspaceIds.length ? v.workspaceIds : ["00000000-0000-0000-0000-000000000000"],
    );
  const chosen = (clients ?? []).map((c) => c.id);
  const { error } = await ctx.admin.from("agency_members").upsert({
    agency_id: ctx.agency.id,
    user_id: v.userId,
    all_clients: v.allClients,
    default_workspace_role: v.role,
  });
  if (error) return { ok: false, message: agencyErrorMessage(null) };
  await ctx.admin
    .from("agency_member_workspaces")
    .delete()
    .eq("agency_id", ctx.agency.id)
    .eq("user_id", v.userId);
  if (!v.allClients && chosen.length > 0)
    await ctx.admin.from("agency_member_workspaces").insert(
      chosen.map((id) => ({
        agency_id: ctx.agency.id,
        user_id: v.userId,
        workspace_id: id,
        role: v.role,
      })),
    );
  const profile = Array.isArray(member.profiles) ? member.profiles[0] : member.profiles;
  await audit(ctx.admin, {
    workspaceId: ctx.homeId,
    actorId: ctx.userId,
    action: "agency.access_changed",
    target: { type: "user", id: v.userId },
    metadata: {
      agency: ctx.agency.name,
      member: profile?.email ?? "",
      all_clients: v.allClients,
      role: v.role,
      clients: v.allClients ? null : chosen.length,
    },
  });
  return done("Access saved.");
}

/** The support email client users see on their Plan page. */
export async function setSupportEmailAction(email: string): Promise<ClientResult> {
  const value = String(email ?? "")
    .trim()
    .toLowerCase();
  if (value && !z.string().email().max(254).safeParse(value).success)
    return { ok: false, message: "Enter a valid email address, or leave it empty." };
  const ctx = await agencyAdmin();
  if ("error" in ctx) return { ok: false, message: ctx.error };
  await ctx.admin
    .from("agencies")
    .update({ support_email: value || null })
    .eq("id", ctx.agency.id);
  await audit(ctx.admin, {
    workspaceId: ctx.homeId,
    actorId: ctx.userId,
    action: "agency.settings_changed",
    metadata: { agency: ctx.agency.name, support_email: value || null },
  });
  return done("Saved.");
}
