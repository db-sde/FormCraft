"use client";

import { confirmDialog } from "@/components/ui/confirm";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import {
  billingPortalAction,
  changePlanAction,
  setCancelAction,
  startCheckoutAction,
} from "@/app/(dashboard)/settings/billing-actions";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { LocalTime } from "@/components/local-time";
import { cn } from "cn";
import { yearlySavingPercent } from "@/domains/billing/currency";

export type CheckoutPlan = {
  id: "starter" | "pro" | "business";
  name: string;
  usd: { monthly: number; annual: number };
  inr: { monthly: number; annual: number };
};

export type CurrentSubscription = {
  provider: "stripe" | "razorpay";
  planId: string;
  interval: "month" | "year";
  status: "pending" | "active" | "past_due";
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
};

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

/**
 * Checkout for a plan (Settings → Plan): Stripe in US dollars or Razorpay
 * in rupees, monthly or yearly. With a subscription: its state, changing
 * plan, cancelling at the period's end, and Stripe's billing portal. The
 * plan itself changes when the provider confirms the payment.
 */
export function PlanCheckout({
  plans,
  providers,
  current,
  currentPlanId,
  initialPlan,
  initialInterval,
  currency = "USD",
  gst = 0,
}: {
  plans: CheckoutPlan[];
  providers: ("stripe" | "razorpay")[];
  current: CurrentSubscription | null;
  currentPlanId: string;
  initialPlan?: string;
  initialInterval?: "month" | "year";
  /** The visitor's currency (P0-2): rupees pay through Razorpay, dollars
   * through Stripe; the other is offered only when this one isn't set up. */
  currency?: "INR" | "USD";
  gst?: number;
}) {
  const router = useRouter();
  const [interval, setInterval] = useState<"month" | "year">(
    current?.interval ?? initialInterval ?? "year",
  );
  const wanted = currency === "INR" ? "razorpay" : "stripe";
  const payWith: "stripe" | "razorpay" | null = providers.includes(wanted)
    ? wanted
    : (providers[0] ?? null);
  const shownCurrency = current
    ? current.provider === "razorpay"
      ? "INR"
      : "USD"
    : payWith === "razorpay"
      ? "INR"
      : "USD";
  // The saving on the yearly side of the toggle (phone fixes P3), for
  // the plan picked.
  const savingOf = (p: CheckoutPlan | undefined) =>
    p ? yearlySavingPercent(shownCurrency === "INR" ? p.inr : p.usd) : 0;
  const priceOf = (p: CheckoutPlan, i: "month" | "year") =>
    shownCurrency === "INR"
      ? inr(i === "year" ? p.inr.annual : p.inr.monthly)
      : usd(i === "year" ? p.usd.annual : p.usd.monthly);
  const totalOf = (p: CheckoutPlan, i: "month" | "year") => {
    if (shownCurrency === "INR") {
      const base = i === "year" ? p.inr.annual * 12 : p.inr.monthly;
      return inr(gst ? Math.round((base * (100 + gst)) / 100) : base);
    }
    return usd(i === "year" ? p.usd.annual * 12 : p.usd.monthly);
  };
  const [planId, setPlanId] = useState<CheckoutPlan["id"]>(
    (plans.find((p) => p.id === initialPlan)?.id ??
      plans.find((p) => p.id !== currentPlanId)?.id ??
      plans[0]?.id) as CheckoutPlan["id"],
  );
  // The best yearly saving of the plans shown, so the toggle doesn't
  // change with the plan picked (round-two retest).
  const saving = Math.max(0, ...plans.map((p) => savingOf(p)));
  const yearlyLabel = saving > 0 ? `Yearly · save up to ${saving}%` : "Yearly";
  const [pending, start] = useTransition();
  const plan = plans.find((p) => p.id === planId);

  function go(
    fn: () => Promise<{ ok: true; url?: string } | { ok: false; message: string }>,
    done?: string,
  ) {
    start(async () => {
      const r = await fn();
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      if (r.url) {
        window.location.assign(r.url);
        return;
      }
      if (done) toast.success(done);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {current && (
        <div className="border-border flex flex-col gap-2 rounded-sm border p-3 text-sm">
          <p>
            <b>
              {plans.find((p) => p.id === current.planId)?.name ?? current.planId},{" "}
              {current.interval === "year" ? "yearly" : "monthly"}
            </b>{" "}
            · {current.provider === "stripe" ? "card (Stripe)" : "Razorpay"} ·{" "}
            {current.status === "pending"
              ? "waiting for the payment to be confirmed"
              : current.status === "past_due"
                ? "the last payment didn't go through"
                : current.cancelAtPeriodEnd
                  ? "cancelled"
                  : "active"}
          </p>
          {current.currentPeriodEnd && (
            <p className="text-muted-foreground">
              {current.cancelAtPeriodEnd ? "Moves to Free on " : "Renews on "}
              <LocalTime iso={current.currentPeriodEnd} variant="date" />. Your forms and
              responses stay either way.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {current.provider === "stripe" && current.status !== "pending" && (
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => go(billingPortalAction)}
              >
                Cards and invoices
              </Button>
            )}
            {current.status !== "pending" &&
              (current.cancelAtPeriodEnd ? (
                current.provider === "stripe" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() =>
                      go(() => setCancelAction(false), "Your plan carries on.")
                    }
                  >
                    Keep my plan
                  </Button>
                )
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={async () => {
                    if (
                      await confirmDialog({
                        title:
                          "Cancel at the end of the paid period? The workspace then moves to Free; nothing is deleted.",
                        confirmLabel: "Cancel at period end",
                        destructive: true,
                        cancelLabel: "Keep my plan",
                      })
                    )
                      go(
                        () => setCancelAction(true),
                        "Cancelled at the end of the period.",
                      );
                  }}
                >
                  Cancel subscription
                </Button>
              ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div
          className="border-ink flex rounded-sm border p-1"
          role="group"
          aria-label="Billing period"
        >
          {(["year", "month"] as const).map((i) => (
            <button
              key={i}
              type="button"
              aria-pressed={interval === i}
              onClick={() => setInterval(i)}
              className={cn(
                "fc-focus rounded-sm px-3 py-1 text-sm font-semibold",
                interval === i ? "bg-sumi text-background" : "hover:underline",
              )}
            >
              {i === "year" ? yearlyLabel : "Monthly"}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Plan">
          {plans.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={planId === p.id}
              onClick={() => setPlanId(p.id)}
              className={cn(
                "fc-focus rounded-sm border px-3 py-1.5 text-left text-sm",
                planId === p.id ? "border-ink bg-card shadow-card" : "border-border",
              )}
            >
              <b>{p.name}</b>
              <span className="text-muted-foreground block text-xs">
                {priceOf(p, interval)} a month
              </span>
            </button>
          ))}
        </div>
      </div>

      {plan &&
        (current && current.status !== "pending" ? (
          <Button
            className="self-start"
            disabled={
              pending || (plan.id === current.planId && interval === current.interval)
            }
            onClick={() =>
              go(() => changePlanAction({ planId, interval }), `Moving to ${plan.name}.`)
            }
          >
            {pending && <ButtonSpinner />} Change to {plan.name},{" "}
            {interval === "year" ? "yearly" : "monthly"}
          </Button>
        ) : (
          payWith && (
            <div className="flex flex-col gap-2">
              <Button
                className="self-start max-md:h-12 max-md:w-full"
                disabled={pending}
                onClick={() =>
                  go(() => startCheckoutAction({ planId, interval, provider: payWith }))
                }
              >
                {pending && <ButtonSpinner />} Pay {totalOf(plan, interval)}
                {payWith === "razorpay" ? " by UPI or card" : " by card"}
              </Button>
              {shownCurrency === "INR" && gst > 0 && (
                <span className="text-muted-foreground text-xs">
                  Includes {gst}% GST.
                </span>
              )}
            </div>
          )
        ))}
      <p className="text-muted-foreground text-xs">
        {interval === "year" ? "Charged yearly" : "Charged monthly"} in{" "}
        {shownCurrency === "INR" ? "rupees" : "US dollars"}, renewing automatically until
        you cancel. Your plan switches as soon as the payment goes through. Card details
        never reach Haikuform.
      </p>
    </div>
  );
}
