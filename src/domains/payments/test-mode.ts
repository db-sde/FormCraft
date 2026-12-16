import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { loadCredential } from "@/domains/integrations/credentials";

type Client = SupabaseClient<Database>;

/**
 * Payments in test mode (P3 spec 55). A test response is charged only
 * with the workspace's test keys, kept apart from its live ones
 * (`stripe_test`, `razorpay_test`); with none, the payment is simulated.
 * A test response is never charged with a live key, and a live one never
 * with a test key.
 */

export const LIVE_STRIPE_KEY =
  "That's a live key. Test mode needs a key that starts with sk_test_ or rk_test_.";
export const LIVE_RAZORPAY_KEY =
  "That's a live key. Test mode needs a key id that starts with rzp_test_.";

export function isStripeTestKey(key: string): boolean {
  return /^(sk|rk)_test_/.test(key);
}

/** A simulated attempt's reference: never a provider's. */
export const SIMULATED_REF = /^sim_[0-9a-f]{32}$/;

/** The keys a response is paid with: the test keys for a test, the
 * live ones otherwise. */
export function paymentSecrets<T>(
  admin: Client,
  workspaceId: string,
  provider: "stripe" | "razorpay",
  test: boolean,
): Promise<T | null> {
  return loadCredential<T>(
    admin,
    workspaceId,
    test ? (provider === "stripe" ? "stripe_test" : "razorpay_test") : provider,
  );
}

/** Whether an attempt (by its provider reference) is a test response's. */
export async function attemptIsTest(
  admin: Client,
  providerRef: string,
): Promise<boolean> {
  const { data } = await admin
    .from("payment_attempts")
    .select("responses!inner(is_test)")
    .eq("provider_ref", providerRef)
    .maybeSingle();
  return (data?.responses as { is_test: boolean } | undefined)?.is_test === true;
}
