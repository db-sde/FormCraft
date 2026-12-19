"use server";

import { recordAudit } from "@/domains/audit/record";

import { revalidatePath } from "next/cache";
import { getWorkspacePlan, type Feature } from "@/domains/billing";
import {
  deleteCredential,
  maskSecret,
  saveCredential,
  type Provider,
} from "@/domains/integrations/credentials";
import { isHubspotToken, verifyHubspotToken } from "@/domains/integrations/hubspot";
import { isStripeSecretKey, isStripeWebhookSecret } from "@/domains/payments";
import { releaseStripe } from "@/domains/payments/stripe-connect";
import {
  isRazorpayKeyId,
  isRazorpaySecret,
  isTestKey,
  verifyRazorpayKeys,
} from "@/domains/payments/razorpay";
import { canAdmin } from "@/domains/workspaces";
import {
  isStripeTestKey,
  LIVE_RAZORPAY_KEY,
  LIVE_STRIPE_KEY,
} from "@/domains/payments/test-mode";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { notOnPlanMessage } from "@/domains/billing/entitlements";
import {
  disconnectOAuth,
  emailDisconnected,
} from "@/domains/connectors/workspace-connections";

export type ConnectionResult =
  { ok: true; message?: string } | { ok: false; message: string };

async function adminWithFeature(feature: Feature) {
  const ctx = await getCurrentWorkspace();
  if (!canAdmin(ctx.workspace.role))
    return { error: "Only the owner and admins can connect accounts." };
  const { entitlements } = await getWorkspacePlan(createAdminClient(), ctx.workspace.id);
  if (!entitlements[feature]) return { error: notOnPlanMessage(feature) };
  return { ctx };
}

/** Stripe: the workspace's own secret key and webhook signing secret,
 * checked with Stripe before they're stored (encrypted). */
export async function connectStripeAction(
  secretKey: string,
  webhookSecret: string,
): Promise<ConnectionResult> {
  const key = secretKey.trim();
  const whsec = webhookSecret.trim();
  if (!isStripeSecretKey(key)) {
    return {
      ok: false,
      message:
        "Paste a Stripe secret key (sk_live_… or sk_test_…) or a restricted key (rk_…).",
    };
  }
  if (!isStripeWebhookSecret(whsec)) {
    return {
      ok: false,
      message:
        "Paste the webhook signing secret (whsec_…) from the endpoint you added in Stripe.",
    };
  }
  const allowed = await adminWithFeature("payments");
  if ("error" in allowed) return { ok: false, message: allowed.error ?? "Not allowed." };
  const base = process.env.STRIPE_API_BASE ?? "https://api.stripe.com";
  const check = await fetch(`${base}/v1/balance`, {
    headers: { Authorization: `Bearer ${key}` },
  }).catch(() => null);
  if (!check?.ok) return { ok: false, message: "Stripe didn't accept that key." };
  // Replacing an account connected by signing in: take down its webhook
  // endpoint and Haikuform's access there first.
  await releaseStripe(createAdminClient(), allowed.ctx.workspace.id, {
    keepCredential: true,
  });
  await saveCredential(
    createAdminClient(),
    allowed.ctx.workspace.id,
    "stripe",
    { secretKey: key, webhookSecret: whsec, via: "keys" },
    `${maskSecret(key)}${key.includes("_test_") ? " (test mode)" : ""}`,
  );
  await recordAudit({
    workspaceId: allowed.ctx.workspace.id,
    actorId: allowed.ctx.user.id,
    action: "integration.connected",
    metadata: { provider: "stripe", mode: key.includes("_test_") ? "test" : "live" },
  });
  revalidatePath("/settings");
  return { ok: true, message: "Stripe connected." };
}

/** Razorpay (F-35): the workspace's key id and secret, checked with
 * Razorpay before they're stored (encrypted), and the webhook secret
 * chosen when adding the webhook in the Razorpay dashboard. */
export async function connectRazorpayAction(
  keyId: string,
  keySecret: string,
  webhookSecret: string,
): Promise<ConnectionResult> {
  const id = keyId.trim();
  const secret = keySecret.trim();
  const hook = webhookSecret.trim();
  if (!isRazorpayKeyId(id)) {
    return {
      ok: false,
      message: "Paste a Razorpay key id (rzp_live_… or rzp_test_…).",
    };
  }
  if (!isRazorpaySecret(secret)) {
    return { ok: false, message: "Paste the key secret shown with that key id." };
  }
  if (hook.length < 8 || hook.length > 100) {
    return {
      ok: false,
      message:
        "Paste the webhook secret you set on the webhook in Razorpay (8+ characters).",
    };
  }
  const allowed = await adminWithFeature("payments");
  if ("error" in allowed) return { ok: false, message: allowed.error ?? "Not allowed." };
  if (!(await verifyRazorpayKeys({ keyId: id, keySecret: secret }))) {
    return { ok: false, message: "Razorpay didn't accept that key id and secret." };
  }
  await saveCredential(
    createAdminClient(),
    allowed.ctx.workspace.id,
    "razorpay",
    { keyId: id, keySecret: secret, webhookSecret: hook },
    `${id}${isTestKey(id) ? " (test mode)" : ""}`,
  );
  await recordAudit({
    workspaceId: allowed.ctx.workspace.id,
    actorId: allowed.ctx.user.id,
    action: "integration.connected",
    metadata: { provider: "razorpay", mode: isTestKey(id) ? "test" : "live" },
  });
  revalidatePath("/settings");
  return { ok: true, message: "Razorpay connected." };
}

/**
 * Test keys (P3 spec 55): Stripe's or Razorpay's test keys, kept apart
 * from the live ones and used only for test responses. A live key is
 * refused. No webhook secret: a test payment is confirmed by asking the
 * provider when the respondent comes back.
 */
export async function connectTestKeysAction(
  provider: "stripe" | "razorpay",
  key: string,
  secret?: string,
): Promise<ConnectionResult> {
  const id = key.trim();
  const value = (secret ?? "").trim();
  if (provider === "stripe") {
    if (/^(sk|rk)_live_/.test(id)) return { ok: false, message: LIVE_STRIPE_KEY };
    if (!isStripeSecretKey(id) || !isStripeTestKey(id))
      return {
        ok: false,
        message: "Paste a Stripe test secret key (sk_test_… or rk_test_…).",
      };
  } else {
    if (id.startsWith("rzp_live_")) return { ok: false, message: LIVE_RAZORPAY_KEY };
    if (!isRazorpayKeyId(id) || !isTestKey(id))
      return { ok: false, message: "Paste a Razorpay test key id (rzp_test_…)." };
    if (!isRazorpaySecret(value))
      return { ok: false, message: "Paste the key secret shown with that key id." };
  }
  const allowed = await adminWithFeature("payments");
  if ("error" in allowed) return { ok: false, message: allowed.error ?? "Not allowed." };
  if (provider === "stripe") {
    const base = process.env.STRIPE_API_BASE ?? "https://api.stripe.com";
    const check = await fetch(`${base}/v1/balance`, {
      headers: { Authorization: `Bearer ${id}` },
    }).catch(() => null);
    if (!check?.ok) return { ok: false, message: "Stripe didn't accept that key." };
    await saveCredential(
      createAdminClient(),
      allowed.ctx.workspace.id,
      "stripe_test",
      { secretKey: id, webhookSecret: "" },
      maskSecret(id),
    );
  } else {
    if (!(await verifyRazorpayKeys({ keyId: id, keySecret: value })))
      return { ok: false, message: "Razorpay didn't accept that key id and secret." };
    await saveCredential(
      createAdminClient(),
      allowed.ctx.workspace.id,
      "razorpay_test",
      { keyId: id, keySecret: value, webhookSecret: "" },
      `${id.slice(0, 9)}••••${id.slice(-4)}`,
    );
  }
  await recordAudit({
    workspaceId: allowed.ctx.workspace.id,
    actorId: allowed.ctx.user.id,
    action: "integration.connected",
    metadata: { provider: `${provider}_test`, mode: "test" },
  });
  revalidatePath("/settings");
  return { ok: true, message: "Test keys saved." };
}

/** HubSpot: a private-app access token, checked with HubSpot first. */
export async function connectHubspotAction(token: string): Promise<ConnectionResult> {
  const value = token.trim();
  if (!isHubspotToken(value)) {
    return {
      ok: false,
      message: "Paste a HubSpot private app access token (it starts with pat-).",
    };
  }
  const allowed = await adminWithFeature("business_apps");
  if ("error" in allowed) return { ok: false, message: allowed.error ?? "Not allowed." };
  if (!(await verifyHubspotToken(value))) {
    return {
      ok: false,
      message: "HubSpot didn't accept that token. Check its contact scopes.",
    };
  }
  await saveCredential(
    createAdminClient(),
    allowed.ctx.workspace.id,
    "hubspot",
    { token: value },
    maskSecret(value),
  );
  await recordAudit({
    workspaceId: allowed.ctx.workspace.id,
    actorId: allowed.ctx.user.id,
    action: "integration.connected",
    metadata: { provider: "hubspot" },
  });
  revalidatePath("/settings");
  return { ok: true, message: "HubSpot connected." };
}

export async function disconnectAction(provider: Provider): Promise<ConnectionResult> {
  if (
    provider !== "stripe" &&
    provider !== "hubspot" &&
    provider !== "razorpay" &&
    provider !== "stripe_test" &&
    provider !== "razorpay_test"
  )
    return { ok: false, message: "Unknown." };
  const ctx = await getCurrentWorkspace();
  if (!canAdmin(ctx.workspace.role))
    return { ok: false, message: "Only the owner and admins can do this." };
  if (provider === "stripe") await releaseStripe(createAdminClient(), ctx.workspace.id);
  else await deleteCredential(createAdminClient(), ctx.workspace.id, provider);
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "integration.disconnected",
    metadata: { provider },
  });
  revalidatePath("/settings");
  return { ok: true, message: "Disconnected." };
}

/** Disconnects an account signed in from another app (bug list HF-84):
 * the provider revokes the token, forms using it stop and show
 * "Reconnect", and the owner and admins get a notice. */
export async function disconnectAccountAction(key: string): Promise<ConnectionResult> {
  if (!/^(sheets|app:[0-9a-f-]{36})$/.test(key))
    return { ok: false, message: "Unknown." };
  const ctx = await getCurrentWorkspace();
  if (!canAdmin(ctx.workspace.role))
    return { ok: false, message: "Only the owner and admins can do this." };
  const admin = createAdminClient();
  const done = await disconnectOAuth(admin, ctx.workspace.id, key);
  if (!done) return { ok: false, message: "That connection is already gone." };
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "integration.disconnected",
    metadata: { connection: key, name: done.name, forms: done.forms.length },
  });
  if (done.forms.length) {
    const { data: forms } = await admin
      .from("forms")
      .select("title")
      .in("id", done.forms);
    await emailDisconnected(admin, {
      workspaceId: ctx.workspace.id,
      name: done.name,
      formTitles: (forms ?? []).map((f) => f.title || "Untitled form"),
      by: ctx.user.email ?? null,
    }).catch(() => false);
  }
  revalidatePath("/settings");
  return {
    ok: true,
    message: done.forms.length
      ? `${done.name} disconnected. ${done.forms.length === 1 ? "1 form" : `${done.forms.length} forms`} stopped sending to it.`
      : `${done.name} disconnected.`,
  };
}
