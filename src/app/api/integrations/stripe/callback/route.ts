import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canAdmin } from "@/domains/workspaces";
import { getWorkspacePlan } from "@/domains/billing";
import { verifyConnectState } from "@/domains/connectors/oauth";
import {
  finishStripeConnect,
  STRIPE_CONNECT_COOKIE,
  STRIPE_CONNECT_PATH,
  StripeConnectError,
} from "@/domains/payments/stripe-connect";
import { recordAudit } from "@/domains/audit/record";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Stripe sends the browser back here with `code` (approved) or `error`
 * (declined). The state must be one this user's browser started for
 * this workspace; the user must still be an owner or admin on a plan
 * with payments. Then the code is exchanged and the webhook endpoint
 * created (stripe-connect.ts). Always lands on Settings → Connections
 * with `stripe_connect=<result>`, which the waiting window picks up.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const done = (result: string) => {
    const url = new URL("/settings", request.nextUrl.origin);
    url.searchParams.set("tab", "connections");
    url.searchParams.set("stripe_connect", result);
    const res = NextResponse.redirect(url);
    // Single use.
    res.cookies.delete({ name: STRIPE_CONNECT_COOKIE, path: STRIPE_CONNECT_PATH });
    return res;
  };

  const { supabase, workspace, user } = await getCurrentWorkspace();
  const verified = verifyConnectState(
    params.get("state"),
    { userId: user.id, cookieNonce: request.cookies.get(STRIPE_CONNECT_COOKIE)?.value },
    { purpose: "stripe-connect-state" },
  );
  if (
    !verified.ok ||
    verified.value.provider !== "stripe" ||
    verified.value.workspaceId !== workspace.id
  ) {
    return done("expired");
  }
  if (params.get("error") || !params.get("code")) return done("declined");
  if (!canAdmin(workspace.role)) return done("forbidden");
  const { entitlements } = await getWorkspacePlan(supabase, workspace.id);
  if (!entitlements.payments) return done("not_on_plan");

  try {
    const result = await finishStripeConnect(
      createAdminClient(),
      workspace.id,
      params.get("code") ?? "",
    );
    await recordAudit({
      workspaceId: workspace.id,
      actorId: user.id,
      action: "integration.connected",
      metadata: {
        provider: "stripe",
        via: "oauth",
        mode: result.livemode ? "live" : "test",
      },
    });
    return done("connected");
  } catch (err) {
    // The step and Stripe's message, never the code or a key.
    console.error("stripe_connect_failed", {
      step: err instanceof StripeConnectError ? err.step : "unknown",
      message: (err as Error)?.message,
    });
    return done(err instanceof StripeConnectError ? `failed_${err.step}` : "failed");
  }
}
