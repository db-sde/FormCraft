"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { WORKSPACE_COOKIE } from "@/lib/auth/current-workspace";
import { agencyErrorMessage, findHandover, handoverOpen } from "@/domains/agencies";
import { audit } from "@/domains/audit";
import { PLAN_NAMES } from "@/domains/billing/catalog";
import {
  billingProviders,
  chargeAmountMinor,
  periodAmountMinor,
  type BillingInterval,
} from "@/domains/billing/checkout/config";
import { startStripeCheckout } from "@/domains/billing/checkout/stripe";
import { startRazorpaySubscription } from "@/domains/billing/checkout/razorpay";
import { featureEnabled, SWITCHED_OFF } from "@/domains/flags";
import { rateLimit } from "@/domains/abuse/limit";

/**
 * The handover link (P1 spec 1): the new owner, signed in with the
 * address it was sent to, picks the workspace's own plan. Free takes it
 * over at once; a paid plan takes it over when Stripe or Razorpay
 * confirms the payment (billing_apply_subscription).
 */

export type HandoverResult = { ok: true; url?: string } | { ok: false; message: string };

const Choice = z.object({
  planId: z.enum(["free", "starter", "pro", "business"]),
  interval: z.enum(["month", "year"]),
  provider: z.enum(["stripe", "razorpay"]).optional(),
});

async function selectWorkspace(workspaceId: string) {
  (await cookies()).set(WORKSPACE_COOKIE, workspaceId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
}

export async function chooseHandoverPlanAction(
  token: string,
  input: unknown,
): Promise<HandoverResult> {
  const parsed = Choice.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Choose a plan." };
  const { user } = await requireUser();
  const h = await findHandover(createAdminClient(), String(token ?? ""), user.email);
  if (!h || !handoverOpen(h))
    return { ok: false, message: agencyErrorMessage({ message: "handover_not_open" }) };
  if ((user.email ?? "").toLowerCase() !== h.to_email)
    return { ok: false, message: `Sign in as ${h.to_email} to take it over.` };
  if (h.claimed_by && h.claimed_by !== user.id)
    return { ok: false, message: agencyErrorMessage({ message: "handover_not_open" }) };
  const admin = createAdminClient();
  if (!h.claimed_by)
    await admin
      .from("workspace_handovers")
      .update({ claimed_by: user.id })
      .eq("id", h.id)
      .eq("status", "pending")
      .is("claimed_by", null);

  const { planId, interval } = parsed.data;
  if (planId === "free") {
    const { error } = await admin.rpc("agency_accept_handover_free", {
      p_handover_id: h.id,
      p_actor: user.id,
    });
    if (error) return { ok: false, message: agencyErrorMessage(error) };
    await selectWorkspace(h.workspace_id);
    redirect("/dashboard");
  }

  const provider = parsed.data.provider;
  if (!provider || !billingProviders().includes(provider))
    return { ok: false, message: "That way of paying isn't set up yet." };
  if (!(await featureEnabled("checkout", h.workspace_id)))
    return { ok: false, message: SWITCHED_OFF };
  if (!(await rateLimit(`checkout:${h.workspace_id}`, 20, 3_600_000)).allowed)
    return { ok: false, message: "Too many tries. Try again in a little while." };
  const { data: row } = await admin
    .from("plans")
    .select("monthly_usd, annual_usd, monthly_inr, annual_inr")
    .eq("id", planId)
    .eq("is_public", true)
    .single();
  if (!row) return { ok: false, message: "Choose a plan." };
  const price =
    provider === "stripe"
      ? { monthly: Number(row.monthly_usd), annual: Number(row.annual_usd) }
      : { monthly: Number(row.monthly_inr), annual: Number(row.annual_inr) };
  const amountMinor = chargeAmountMinor(
    periodAmountMinor(price, interval as BillingInterval),
    provider,
  );
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  const url =
    provider === "stripe"
      ? await startStripeCheckout({
          workspaceId: h.workspace_id,
          planId,
          planName: PLAN_NAMES[planId],
          interval,
          amountMinor,
          email: user.email ?? null,
          customerId: null,
          successUrl: `${appUrl}/handover/complete?ws=${h.workspace_id}&session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${appUrl}/handover/complete?ws=${h.workspace_id}&cancelled=1`,
        })
      : await startRazorpaySubscription(admin, {
          workspaceId: h.workspace_id,
          planId,
          planName: PLAN_NAMES[planId],
          interval,
          amountMinor,
        });
  if (!url) return { ok: false, message: "Checkout didn't start. Please try again." };
  return { ok: true, url };
}

/** After the handover: open the workspace that's now theirs. */
export async function openHandedOverAction(workspaceId: string): Promise<void> {
  if (!z.string().uuid().safeParse(workspaceId).success) return;
  const { user } = await requireUser();
  const { data } = await createAdminClient()
    .from("workspaces")
    .select("id")
    .eq("id", workspaceId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!data) return;
  await selectWorkspace(workspaceId);
  redirect("/dashboard");
}

/** The new owner says no, from their dashboard (bug list HF-23). */
export async function declineHandoverAction(handoverId: string): Promise<HandoverResult> {
  const { user } = await requireUser();
  const admin = createAdminClient();
  const h = await findHandover(admin, String(handoverId ?? ""), user.email);
  if (!h || !handoverOpen(h))
    return { ok: false, message: agencyErrorMessage({ message: "handover_not_open" }) };
  await admin
    .from("workspace_handovers")
    .update({ status: "cancelled" })
    .eq("id", h.id)
    .eq("status", "pending");
  const { data: agency } = await admin
    .from("agencies")
    .select("home_workspace_id")
    .eq("id", h.agency_id)
    .maybeSingle();
  if (agency)
    await audit(admin, {
      workspaceId: agency.home_workspace_id,
      actorId: user.id,
      action: "agency.handover_declined",
      target: { type: "workspace", id: h.workspace_id },
    });
  revalidatePath("/dashboard");
  return { ok: true };
}
