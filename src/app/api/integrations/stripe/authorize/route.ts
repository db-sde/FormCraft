import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canAdmin } from "@/domains/workspaces";
import { getWorkspacePlan } from "@/domains/billing";
import { createConnectState, CONNECT_TTL_SECONDS } from "@/domains/connectors/oauth";
import {
  STRIPE_CONNECT_COOKIE,
  STRIPE_CONNECT_PATH,
  stripeAuthorizeUrl,
  stripeConnectConfig,
} from "@/domains/payments/stripe-connect";

/**
 * Starts "Connect with Stripe" (other screens §6): only the owner and
 * admins, only on a plan with payments. Binds the flow to this user and
 * browser (signed state, its own key, plus an httpOnly nonce cookie) and
 * sends them to Stripe's own sign-in page.
 */
export async function GET(request: NextRequest) {
  const back = (result: string) => {
    const url = new URL("/settings", request.nextUrl.origin);
    url.searchParams.set("tab", "connections");
    url.searchParams.set("stripe_connect", result);
    return NextResponse.redirect(url);
  };
  const config = stripeConnectConfig();
  if (!config) return back("not_configured");
  const { supabase, workspace, user } = await getCurrentWorkspace();
  if (!canAdmin(workspace.role)) return back("forbidden");
  const { entitlements } = await getWorkspacePlan(supabase, workspace.id);
  if (!entitlements.payments) return back("not_on_plan");

  const { state, nonce } = createConnectState(
    {
      provider: "stripe",
      workspaceId: workspace.id,
      userId: user.id,
      personal: false,
      returnTo: "/settings?tab=connections",
    },
    { purpose: "stripe-connect-state" },
  );
  const response = NextResponse.redirect(stripeAuthorizeUrl(config.clientId, state));
  response.cookies.set(STRIPE_CONNECT_COOKIE, nonce, {
    httpOnly: true,
    sameSite: "lax", // sent on the redirect back from Stripe
    secure: process.env.NODE_ENV === "production",
    path: STRIPE_CONNECT_PATH,
    maxAge: CONNECT_TTL_SECONDS,
  });
  return response;
}
