"use client";

import { useState, useTransition } from "react";
import { cn } from "cn";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { chooseHandoverPlanAction } from "../actions";
import type { Currency } from "@/domains/billing/currency";

export type HandoverPlan = {
  id: "free" | "starter" | "pro" | "business";
  name: string;
  tagline: string;
  usd: { monthly: number; annual: number };
  inr: { monthly: number; annual: number };
};

/** The plan picker on the handover page: Free, Starter, Pro or Business,
 * monthly or yearly, in dollars or rupees. */
export function HandoverPlans({
  token,
  plans,
  providers,
  initialCurrency,
}: {
  token: string;
  plans: HandoverPlan[];
  providers: ("stripe" | "razorpay")[];
  initialCurrency: Currency;
}) {
  const [interval, setInterval] = useState<"month" | "year">("year");
  const [currency, setCurrency] = useState<Currency>(
    providers.includes(initialCurrency === "INR" ? "razorpay" : "stripe")
      ? initialCurrency
      : providers.includes("stripe")
        ? "USD"
        : "INR",
  );
  const [chosen, setChosen] = useState<HandoverPlan["id"]>("free");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const provider = currency === "INR" ? "razorpay" : "stripe";
  const canPay = providers.includes(provider);
  const symbol = currency === "INR" ? "₹" : "$";

  const toggle = <T extends string>(
    label: string,
    value: T,
    set: (v: T) => void,
    options: readonly (readonly [T, string])[],
  ) => (
    <div role="radiogroup" aria-label={label} className="bg-muted flex rounded-full p-1">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => set(v)}
          className={cn(
            "fc-focus min-h-9 rounded-full px-3.5 text-[13.5px] font-semibold",
            value === v ? "bg-foreground text-background" : "text-muted-foreground",
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {toggle("Billing", interval, setInterval, [
          ["year", "Yearly"],
          ["month", "Monthly"],
        ] as const)}
        {providers.length > 1 &&
          toggle("Currency", currency, setCurrency, [
            ["USD", "USD"],
            ["INR", "INR"],
          ] as const)}
      </div>
      <div role="radiogroup" aria-label="Plan" className="grid gap-2 sm:grid-cols-2">
        {plans.map((p) => {
          const price = (currency === "INR" ? p.inr : p.usd)[
            interval === "month" ? "monthly" : "annual"
          ];
          const disabled = p.id !== "free" && !canPay;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={chosen === p.id}
              disabled={disabled}
              onClick={() => setChosen(p.id)}
              className={cn(
                "fc-focus flex min-h-[88px] flex-col gap-1 rounded-lg border p-3.5 text-left disabled:opacity-50",
                chosen === p.id ? "border-foreground bg-accent" : "border-border",
              )}
            >
              <span className="flex items-baseline justify-between gap-2">
                <b className="text-[16px]">{p.name}</b>
                <span className="text-[14px] font-semibold">
                  {price === 0
                    ? "Free"
                    : `${symbol}${price.toLocaleString("en-US")} / month`}
                </span>
              </span>
              <span className="text-muted-foreground text-[13px]">
                {p.tagline}
                {price > 0 && interval === "year" ? " · billed yearly" : ""}
              </span>
            </button>
          );
        })}
      </div>
      {!canPay && (
        <p className="text-muted-foreground text-[13px]">
          Paid plans can&apos;t be bought here right now. Take it over on Free and upgrade
          from Settings → Plan.
        </p>
      )}
      <Button
        className="self-start"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await chooseHandoverPlanAction(token, {
              planId: chosen,
              interval,
              provider: chosen === "free" ? undefined : provider,
            });
            if (!r.ok) return setError(r.message);
            if (r.url) window.location.assign(r.url);
          })
        }
      >
        {pending && <ButtonSpinner />}
        {chosen === "free" ? "Take it over on Free" : "Continue to payment"}
      </Button>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
