/**
 * One currency per visitor (phone fixes P0-2): rupees for India, US
 * dollars everywhere else, the same on pricing, upgrade and checkout.
 * Rupee prices are shown GST extra.
 */
export type Currency = "INR" | "USD";
export type BillingChoice = "monthly" | "yearly";

export const CURRENCY_COOKIE = "hf_currency";

/** A `?currency=` or cookie value, if it names one. */
export function parseCurrency(value: unknown): Currency | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toUpperCase();
  return v === "INR" || v === "USD" ? v : null;
}

/**
 * The visitor's currency: their own choice first (`?currency=` or the
 * cookie it sets), then the country the host reports
 * (`x-vercel-ip-country`), then an Indian browser language.
 */
export function visitorCurrency(input: {
  choice?: unknown;
  cookie?: unknown;
  country?: string | null;
  acceptLanguage?: string | null;
}): Currency {
  const chosen = parseCurrency(input.choice) ?? parseCurrency(input.cookie);
  if (chosen) return chosen;
  const country = input.country?.trim().toUpperCase();
  if (country) return country === "IN" ? "INR" : "USD";
  return /\b[a-z]{2,3}-IN\b/i.test(input.acceptLanguage ?? "") ? "INR" : "USD";
}

/** `?billing=` → the plan's billing period; yearly unless monthly. */
export function parseBilling(value: unknown): BillingChoice {
  return value === "monthly" || value === "month" ? "monthly" : "yearly";
}

export function formatPrice(amount: number, currency: Currency): string {
  return currency === "INR"
    ? `₹${amount.toLocaleString("en-IN")}`
    : `$${amount.toLocaleString("en-US")}`;
}

export type PlanPrices = {
  usd: { monthly: number; annual: number };
  inr: { monthly: number; annual: number };
};

/** What one plan costs a month in the visitor's currency. */
export function monthlyPrice(
  prices: PlanPrices,
  currency: Currency,
  billing: BillingChoice,
): number {
  const p = currency === "INR" ? prices.inr : prices.usd;
  return billing === "monthly" ? p.monthly : p.annual;
}

/** The yearly saving against paying monthly, as a whole percent. */
export function yearlySavingPercent(price: { monthly: number; annual: number }): number {
  if (price.monthly <= 0) return 0;
  return Math.round((1 - price.annual / price.monthly) * 100);
}

/** The best yearly saving across plans, for the toggle's label. */
export function bestYearlySaving(prices: { monthly: number; annual: number }[]): number {
  return prices.reduce((best, p) => Math.max(best, yearlySavingPercent(p)), 0);
}

/** Where a pricing button goes: signup with the plan, or straight to
 * the Plan tab when signed in (P0-3). */
export function planHref(
  planId: string,
  billing: BillingChoice,
  signedIn: boolean,
  currency?: Currency,
): string {
  if (planId === "free") return signedIn ? "/dashboard" : "/signup";
  const q = new URLSearchParams({ plan: planId, billing });
  if (currency) q.set("currency", currency.toLowerCase());
  return signedIn ? `/settings?tab=plan&${q}` : `/signup?${q}`;
}

/** After signing up for a paid plan: the Plan tab with it chosen. */
export function checkoutPathFor(params: {
  plan?: unknown;
  billing?: unknown;
  currency?: unknown;
}): string | null {
  const plan = typeof params.plan === "string" ? params.plan : "";
  if (!["starter", "pro", "business"].includes(plan)) return null;
  const q = new URLSearchParams({
    tab: "plan",
    plan,
    billing: parseBilling(params.billing),
  });
  const currency = parseCurrency(params.currency);
  if (currency) q.set("currency", currency.toLowerCase());
  return `/settings?${q}`;
}
