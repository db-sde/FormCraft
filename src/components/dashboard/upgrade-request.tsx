"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requestUpgradeAction } from "@/app/(dashboard)/settings/plan-actions";
import {
  formatPrice,
  yearlySavingPercent,
  type Currency,
} from "@/domains/billing/currency";
import { cn } from "cn";

/**
 * Asks Haikuform to move the workspace to a bigger plan, while online
 * checkout isn't switched on. Prices are in the visitor's currency
 * (P0-2), the same numbers as Pricing; the plan and billing period
 * picked there arrive already chosen (P0-3).
 */
export function UpgradeRequest({
  plans,
  currency = "USD",
  initialPlan,
  initialInterval = "year",
}: {
  plans: {
    id: string;
    name: string;
    monthly: number;
    annual: number;
    monthlyInr?: number;
    annualInr?: number;
  }[];
  currency?: Currency;
  initialPlan?: string;
  initialInterval?: "month" | "year";
}) {
  const [pending, start] = useTransition();
  const [planId, setPlanId] = useState(
    plans.find((p) => p.id === initialPlan)?.id ?? plans[0]?.id ?? "",
  );
  const [interval, setInterval] = useState<"month" | "year">(initialInterval);
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);
  if (plans.length === 0) return null;
  if (sent) {
    return (
      <p role="status" className="text-[13.5px]">
        Request sent. We&apos;ll be in touch about billing and switch your plan.
      </p>
    );
  }
  // The saving on the yearly side of the toggle, for the plan picked.
  const picked = plans.find((p) => p.id === planId);
  const saving = !picked
    ? 0
    : currency === "INR" && picked.monthlyInr !== undefined
      ? yearlySavingPercent({
          monthly: picked.monthlyInr,
          annual: picked.annualInr ?? picked.monthlyInr,
        })
      : yearlySavingPercent(picked);
  const priceOf = (p: (typeof plans)[number]) => {
    const inr = currency === "INR" && p.monthlyInr !== undefined;
    const amount = inr
      ? interval === "year"
        ? (p.annualInr ?? 0)
        : (p.monthlyInr ?? 0)
      : interval === "year"
        ? p.annual
        : p.monthly;
    return formatPrice(amount, inr ? "INR" : "USD");
  };
  const plan = plans.find((p) => p.id === planId);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const choice = `${plan?.name ?? planId}, ${interval === "year" ? "yearly" : "monthly"}, ${plan ? priceOf(plan) : ""} a month (${currency}).`;
        start(async () => {
          const result = await requestUpgradeAction(
            planId,
            [choice, note.trim()].filter(Boolean).join("\n").slice(0, 1000),
          );
          if (result.ok) setSent(true);
          else toast.error(result.message);
        });
      }}
    >
      <div
        className="border-ink flex self-start rounded-sm border p-1 max-md:grid max-md:w-full max-md:grid-cols-2"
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
              "fc-focus rounded-sm px-3 py-1 text-sm font-semibold max-md:h-10",
              interval === i ? "bg-sumi text-background" : "hover:underline",
            )}
          >
            {i === "year" && saving > 0
              ? `Yearly · save ${saving}%`
              : i === "year"
                ? "Yearly"
                : "Monthly"}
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
              "fc-focus min-h-11 rounded-sm border px-3 py-1.5 text-left text-sm max-md:flex-1",
              planId === p.id ? "border-ink bg-card shadow-card" : "border-border",
            )}
          >
            <b>{p.name}</b>
            <span className="text-muted-foreground block text-xs">
              {priceOf(p)} a month
            </span>
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="upgrade-note" className="text-sm font-semibold">
          Anything we should know (optional)
        </label>
        <Input
          id="upgrade-note"
          maxLength={800}
          className="max-md:h-11 max-md:text-base"
          placeholder="GST number, extra seats…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <Button
        type="submit"
        disabled={pending}
        className="self-start max-md:h-12 max-md:w-full"
      >
        Request {plan?.name ?? "this plan"}
      </Button>
      <p className="text-muted-foreground text-xs">
        Online payment isn&apos;t switched on yet, so we switch your plan and send the
        bill. Prices in {currency === "INR" ? "rupees" : "US dollars"}.
      </p>
    </form>
  );
}
