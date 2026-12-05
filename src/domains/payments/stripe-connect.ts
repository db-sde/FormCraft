import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import {
  deleteCredential,
  loadCredential,
  saveCredential,
} from "@/domains/integrations/credentials";
import { stripeApiBase, type StripeSecrets } from "./stripe";

type Client = SupabaseClient<Database>;
type Fetch = typeof fetch;

/**
 * Stripe Connect, Standard accounts (other screens §6): the creator signs
 * in to Stripe and approves Haikuform; we get a key for their account,
 * create the webhook endpoint on it ourselves, and store both like
 * pasted keys. Nobody copies a URL or a secret.
 *
 * Off until STRIPE_CONNECT_CLIENT_ID (the platform's ca_… id) is set.
 * The code is exchanged with the platform's secret key:
 * STRIPE_CONNECT_SECRET_KEY, else the billing key (same Stripe account).
 */

export const STRIPE_CONNECT_COOKIE = "fc_stripe_connect_nonce";
export const STRIPE_CONNECT_PATH = "/api/integrations/stripe";

/** What the webhook endpoint listens to: what stripe-events.ts handles. */
export const STRIPE_WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
  "charge.refunded",
] as const;

/** Stored with the keys when the account was connected by signing in. */
export type StripeConnectSecrets = StripeSecrets & {
  via?: "oauth" | "keys";
  accountId?: string;
  accountName?: string | null;
  webhookEndpointId?: string;
  livemode?: boolean;
};

export function stripeConnectConfig(
  env: Record<string, string | undefined> = process.env,
): { clientId: string; platformKey: string } | null {
  const clientId = env.STRIPE_CONNECT_CLIENT_ID?.trim();
  const platformKey = (
    env.STRIPE_CONNECT_SECRET_KEY ?? env.STRIPE_BILLING_SECRET_KEY
  )?.trim();
  if (!clientId || !clientId.startsWith("ca_") || !platformKey) return null;
  return { clientId, platformKey };
}

/** connect.stripe.com, or the fake Stripe in tests (STRIPE_API_BASE). */
function connectBase(): string {
  return process.env.STRIPE_API_BASE ?? "https://connect.stripe.com";
}

export function stripeRedirectUri(): string {
  return `${process.env.NEXT_PUBLIC_APP_URL ?? ""}${STRIPE_CONNECT_PATH}/callback`;
}

export function stripeWebhookUrl(workspaceId: string): string {
  return `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/api/payments/stripe/${workspaceId}`;
}

export function stripeAuthorizeUrl(clientId: string, state: string): string {
  const url = new URL("/oauth/authorize", connectBase());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("scope", "read_write");
  url.searchParams.set("state", state);
  url.searchParams.set("redirect_uri", stripeRedirectUri());
  return url.toString();
}

/** "acct_1Nv…7Lq" → "acct_…7Lq". */
export function accountEnding(accountId: string): string {
  return accountId.length > 8 ? `acct_…${accountId.slice(-4)}` : accountId;
}

export class StripeConnectError extends Error {
  constructor(
    readonly step: "token" | "webhook" | "save",
    message: string,
  ) {
    super(message);
  }
}

async function form(
  fetchImpl: Fetch,
  url: string,
  key: string,
  body: URLSearchParams,
  method = "POST",
): Promise<Record<string, unknown>> {
  const res = await fetchImpl(url, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: method === "GET" ? undefined : body,
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = json.error as { message?: string } | string | undefined;
    const message =
      typeof err === "string"
        ? String(json.error_description ?? err)
        : (err?.message ?? `HTTP ${res.status}`);
    throw new Error(message);
  }
  return json;
}

/**
 * The callback's work: swap the code for the account's key, set up the
 * webhook endpoint on that account, name it, and store it all. A
 * connection made before (by signing in) is cleaned up first, so
 * reconnecting doesn't leave a second endpoint behind.
 */
export async function finishStripeConnect(
  admin: Client,
  workspaceId: string,
  code: string,
  fetchImpl: Fetch = fetch,
): Promise<{ label: string; livemode: boolean; accountId: string }> {
  const config = stripeConnectConfig();
  if (!config) throw new StripeConnectError("token", "Stripe Connect is off.");

  let token: Record<string, unknown>;
  try {
    token = await form(
      fetchImpl,
      `${connectBase()}/oauth/token`,
      config.platformKey,
      new URLSearchParams({ grant_type: "authorization_code", code }),
    );
  } catch (err) {
    throw new StripeConnectError("token", (err as Error).message);
  }
  const accessToken = String(token.access_token ?? "");
  const accountId = String(token.stripe_user_id ?? "");
  const livemode = token.livemode === true;
  if (!accessToken || !accountId) {
    throw new StripeConnectError("token", "Stripe didn't return an account.");
  }

  // A previous signed-in connection on this workspace: remove its
  // endpoint (best effort) so events aren't sent twice.
  const previous = await loadCredential<StripeConnectSecrets>(
    admin,
    workspaceId,
    "stripe",
  ).catch(() => null);
  if (previous?.via === "oauth" && previous.webhookEndpointId) {
    await deleteEndpoint(fetchImpl, previous).catch(() => undefined);
  }

  let endpoint: Record<string, unknown>;
  try {
    const body = new URLSearchParams({
      url: stripeWebhookUrl(workspaceId),
      description: "Haikuform payments",
      "metadata[haikuform_workspace]": workspaceId,
    });
    for (const event of STRIPE_WEBHOOK_EVENTS) body.append("enabled_events[]", event);
    endpoint = await form(
      fetchImpl,
      `${stripeApiBase()}/v1/webhook_endpoints`,
      accessToken,
      body,
    );
  } catch (err) {
    throw new StripeConnectError("webhook", (err as Error).message);
  }
  const webhookSecret = String(endpoint.secret ?? "");
  if (!webhookSecret) {
    throw new StripeConnectError("webhook", "Stripe didn't return a signing secret.");
  }

  const account = await form(
    fetchImpl,
    `${stripeApiBase()}/v1/account`,
    accessToken,
    new URLSearchParams(),
    "GET",
  ).catch(() => ({}) as Record<string, unknown>);
  const accountName = accountDisplayName(account);

  const label = `${accountName ? `${accountName} ` : ""}(${accountEnding(accountId)})${
    livemode ? "" : " · test mode"
  }`;
  try {
    await saveCredential(
      admin,
      workspaceId,
      "stripe",
      {
        secretKey: accessToken,
        webhookSecret,
        via: "oauth",
        accountId,
        accountName,
        webhookEndpointId: String(endpoint.id ?? ""),
        livemode,
      } satisfies StripeConnectSecrets,
      label,
    );
  } catch (err) {
    throw new StripeConnectError("save", (err as Error).message);
  }
  return { label, livemode, accountId };
}

export function accountDisplayName(account: Record<string, unknown>): string | null {
  const settings = account.settings as { dashboard?: { display_name?: unknown } } | null;
  const profile = account.business_profile as { name?: unknown } | null;
  const name =
    settings?.dashboard?.display_name ?? profile?.name ?? account.email ?? null;
  return typeof name === "string" && name.trim() ? name.trim().slice(0, 80) : null;
}

async function deleteEndpoint(fetchImpl: Fetch, secrets: StripeConnectSecrets) {
  if (!secrets.webhookEndpointId) return;
  await form(
    fetchImpl,
    `${stripeApiBase()}/v1/webhook_endpoints/${encodeURIComponent(secrets.webhookEndpointId)}`,
    secrets.secretKey,
    new URLSearchParams(),
    "DELETE",
  );
}

/**
 * Disconnecting (or replacing with pasted keys): for an account
 * connected by signing in, remove the webhook endpoint we made and
 * revoke Haikuform's access on Stripe, then forget the keys. Stripe
 * failing doesn't stop the disconnect; the keys are gone either way.
 */
export async function releaseStripe(
  admin: Client,
  workspaceId: string,
  options: { keepCredential?: boolean; fetchImpl?: Fetch } = {},
): Promise<void> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const secrets = await loadCredential<StripeConnectSecrets>(
    admin,
    workspaceId,
    "stripe",
  ).catch(() => null);
  if (secrets?.via === "oauth") {
    await deleteEndpoint(fetchImpl, secrets).catch(() => undefined);
    const config = stripeConnectConfig();
    if (config && secrets.accountId) {
      await form(
        fetchImpl,
        `${connectBase()}/oauth/deauthorize`,
        config.platformKey,
        new URLSearchParams({
          client_id: config.clientId,
          stripe_user_id: secrets.accountId,
        }),
      ).catch(() => undefined);
    }
  }
  if (!options.keepCredential) await deleteCredential(admin, workspaceId, "stripe");
}

export type PaymentAccountSummary = {
  via: "oauth" | "keys";
  accountName: string | null;
  accountEnding: string | null;
  livemode: boolean;
};

/** What the connected card shows: never a key. */
export async function stripeAccountSummary(
  admin: Client,
  workspaceId: string,
): Promise<PaymentAccountSummary | null> {
  const secrets = await loadCredential<StripeConnectSecrets>(
    admin,
    workspaceId,
    "stripe",
  ).catch(() => null);
  if (!secrets) return null;
  if (secrets.via === "oauth") {
    return {
      via: "oauth",
      accountName: secrets.accountName ?? null,
      accountEnding: secrets.accountId ? accountEnding(secrets.accountId) : null,
      livemode: secrets.livemode === true,
    };
  }
  return {
    via: "keys",
    accountName: null,
    accountEnding: null,
    livemode: !secrets.secretKey.includes("_test_"),
  };
}

export type ProviderUsage = {
  /** Live forms charging through this provider (archived ones aside). */
  forms: { id: string; title: string }[];
  /** When a payment last moved past pending: Stripe or Razorpay told us. */
  lastEventAt: string | null;
};

/**
 * Which forms use each payment provider, and when its webhooks last
 * reached us. Read as the caller (row-level security keeps it to their
 * workspace).
 */
export async function paymentProviderUsage(
  supabase: Client,
  workspaceId: string,
): Promise<Record<"stripe" | "razorpay", ProviderUsage>> {
  const [forms, events] = await Promise.all([
    supabase
      .from("forms")
      .select("id, title, payment_config")
      .eq("workspace_id", workspaceId)
      .is("deleted_at", null)
      .is("archived_at", null)
      .not("payment_config", "is", null)
      .order("updated_at", { ascending: false })
      .limit(200),
    supabase
      .from("payments")
      .select("provider, updated_at, forms!inner(workspace_id)")
      .eq("forms.workspace_id", workspaceId)
      .neq("status", "pending")
      .order("updated_at", { ascending: false })
      .limit(100),
  ]);
  const usage: Record<"stripe" | "razorpay", ProviderUsage> = {
    stripe: { forms: [], lastEventAt: null },
    razorpay: { forms: [], lastEventAt: null },
  };
  for (const f of forms.data ?? []) {
    const provider =
      (f.payment_config as { provider?: string } | null)?.provider === "razorpay"
        ? "razorpay"
        : "stripe";
    usage[provider].forms.push({ id: f.id, title: f.title || "Untitled form" });
  }
  for (const e of events.data ?? []) {
    const provider = e.provider === "razorpay" ? "razorpay" : "stripe";
    usage[provider].lastEventAt ??= e.updated_at;
  }
  return usage;
}
