import { describe, expect, it } from "vitest";
import {
  bestYearlySaving,
  checkoutPathFor,
  formatPrice,
  monthlyPrice,
  parseBilling,
  planHref,
  visitorCurrency,
  yearlySavingPercent,
} from "@/domains/billing/currency";
import { chargeAmountMinor } from "@/domains/billing/checkout/config";

describe("visitor currency (P0-2)", () => {
  it("is rupees for India and dollars elsewhere", () => {
    expect(visitorCurrency({ country: "IN" })).toBe("INR");
    expect(visitorCurrency({ country: "us" })).toBe("USD");
    expect(visitorCurrency({ acceptLanguage: "en-IN,en;q=0.9" })).toBe("INR");
    expect(visitorCurrency({ acceptLanguage: "en-GB" })).toBe("USD");
    expect(visitorCurrency({})).toBe("USD");
  });

  it("lets the visitor's own choice win", () => {
    expect(visitorCurrency({ choice: "usd", country: "IN" })).toBe("USD");
    expect(visitorCurrency({ cookie: "INR", country: "US" })).toBe("INR");
    expect(visitorCurrency({ choice: "eur", country: "IN" })).toBe("INR");
  });

  it("shows the same numbers in each currency", () => {
    const pro = {
      usd: { monthly: 49, annual: 39 },
      inr: { monthly: 4199, annual: 3299 },
    };
    expect(formatPrice(monthlyPrice(pro, "INR", "yearly"), "INR")).toBe("₹3,299");
    expect(formatPrice(monthlyPrice(pro, "USD", "monthly"), "USD")).toBe("$49");
    expect(yearlySavingPercent(pro.usd)).toBe(20);
    expect(bestYearlySaving([pro.usd, { monthly: 89, annual: 69 }])).toBe(22);
  });

  it("adds GST to rupee checkout only when it's set", () => {
    expect(chargeAmountMinor(329_900, "razorpay", 18)).toBe(389_282);
    expect(chargeAmountMinor(329_900, "razorpay", 0)).toBe(329_900);
    expect(chargeAmountMinor(3_900, "stripe", 18)).toBe(3_900);
  });
});

describe("plan carried to checkout (P0-3)", () => {
  it("sends paid plans through signup with the plan and billing period", () => {
    expect(planHref("pro", "yearly", false)).toBe("/signup?plan=pro&billing=yearly");
    expect(planHref("starter", "monthly", true, "INR")).toBe(
      "/settings?tab=plan&plan=starter&billing=monthly&currency=inr",
    );
    expect(planHref("free", "yearly", false)).toBe("/signup");
  });

  it("turns a signup's plan into the Plan tab, and ignores anything else", () => {
    expect(checkoutPathFor({ plan: "business", billing: "monthly" })).toBe(
      "/settings?tab=plan&plan=business&billing=monthly",
    );
    expect(checkoutPathFor({ plan: "pro", currency: "inr" })).toBe(
      "/settings?tab=plan&plan=pro&billing=yearly&currency=inr",
    );
    expect(checkoutPathFor({ plan: "enterprise" })).toBeNull();
    expect(checkoutPathFor({ plan: "//evil.com" })).toBeNull();
    expect(parseBilling("weekly")).toBe("yearly");
  });
});
