import { describe, expect, it } from "vitest";
import {
  accountDisplayName,
  accountEnding,
  stripeAuthorizeUrl,
  stripeConnectConfig,
} from "@/domains/payments/stripe-connect";
import { createConnectState, verifyConnectState } from "@/domains/connectors/oauth";

const SECRET = "x".repeat(40);

describe("Stripe Connect", () => {
  it("is off until a ca_ client id and a platform key are set", () => {
    expect(stripeConnectConfig({})).toBeNull();
    expect(stripeConnectConfig({ STRIPE_CONNECT_CLIENT_ID: "ca_1" })).toBeNull();
    expect(
      stripeConnectConfig({
        STRIPE_CONNECT_CLIENT_ID: "pk_wrong",
        STRIPE_CONNECT_SECRET_KEY: "sk_test_1",
      }),
    ).toBeNull();
    expect(
      stripeConnectConfig({
        STRIPE_CONNECT_CLIENT_ID: "ca_1",
        STRIPE_BILLING_SECRET_KEY: "sk_test_billing",
      }),
    ).toEqual({ clientId: "ca_1", platformKey: "sk_test_billing" });
    expect(
      stripeConnectConfig({
        STRIPE_CONNECT_CLIENT_ID: "ca_1",
        STRIPE_CONNECT_SECRET_KEY: "sk_test_connect",
        STRIPE_BILLING_SECRET_KEY: "sk_test_billing",
      })?.platformKey,
    ).toBe("sk_test_connect");
  });

  it("asks Stripe for read_write with the state and our callback", () => {
    const url = new URL(stripeAuthorizeUrl("ca_123", "the.state"));
    expect(url.pathname).toBe("/oauth/authorize");
    expect(url.searchParams.get("client_id")).toBe("ca_123");
    expect(url.searchParams.get("scope")).toBe("read_write");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("state")).toBe("the.state");
    expect(url.searchParams.get("redirect_uri")).toMatch(
      /\/api\/integrations\/stripe\/callback$/,
    );
  });

  it("names the account from its dashboard name, business name or email", () => {
    expect(
      accountDisplayName({
        settings: { dashboard: { display_name: "Moholkar Studio" } },
        business_profile: { name: "Other" },
      }),
    ).toBe("Moholkar Studio");
    expect(accountDisplayName({ business_profile: { name: "Biz" } })).toBe("Biz");
    expect(accountDisplayName({ email: "a@b.co" })).toBe("a@b.co");
    expect(accountDisplayName({})).toBeNull();
    expect(accountEnding("acct_1Nv0000007Lq")).toBe("acct_…07Lq");
  });

  it("its state has its own key: a connector callback can't take it, nor it theirs", () => {
    const input = {
      provider: "stripe",
      workspaceId: "w1",
      userId: "u1",
      personal: false,
      returnTo: "/settings",
    };
    const stripe = createConnectState(input, {
      secret: SECRET,
      purpose: "stripe-connect-state",
    });
    const expected = { userId: "u1", cookieNonce: stripe.nonce };
    expect(
      verifyConnectState(stripe.state, expected, {
        secret: SECRET,
        purpose: "stripe-connect-state",
      }).ok,
    ).toBe(true);
    expect(verifyConnectState(stripe.state, expected, { secret: SECRET }).ok).toBe(false);

    const connector = createConnectState(input, { secret: SECRET });
    expect(
      verifyConnectState(
        connector.state,
        { userId: "u1", cookieNonce: connector.nonce },
        { secret: SECRET, purpose: "stripe-connect-state" },
      ).ok,
    ).toBe(false);
  });
});
