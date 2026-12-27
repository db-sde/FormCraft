"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  downgradeImpactAction,
  requestUpgradeAction,
  withdrawPlanRequestAction,
} from "@/app/(dashboard)/settings/plan-actions";
import {
  formatPrice,
  yearlySavingPercent,
  type Currency,
} from "@/domains/billing/currency";
import { cn } from "cn";
import { LocalTime } from "@/components/local-time";

export type PlanOption = {
  id: string;
  name: string;
  monthly: number;
  annual: number;
  monthlyInr?: number;
  annualInr?: number;
  /** Bigger or smaller than the plan the workspace is on. */
  direction: "up" | "down";
};

/**
 * Asks Haikuform to move the workspace to another plan, bigger or smaller
 * (bug list HF-13), while online checkout isn't switched on. Prices are in
 * the visitor's currency (P0-2), the same numbers as Pricing; the plan
 * and billing period picked there arrive already chosen (P0-3). A smaller
 * plan first lists what stops working. One request at a time: while it's
 * open this shows it, with a way to withdraw it (HF-14).
 */
export function UpgradeRequest({
  plans,
  currency = "USD",
  initialPlan,
  initialInterval = "year",
  pending: initialPending = null,
}: {
  plans: PlanOption[];
  currency?: Currency;
  initialPlan?: string;
  initialInterval?: "month" | "year";
  /** The open request, if there is one. */
  pending?: { planName: string; createdAt: string } | null;
}) {
  const [busy, start] = useTransition();
  const [planId, setPlanId] = useState(
    plans.find((p) => p.id === initialPlan)?.id ??
      // On the biggest plan there's no upgrade: nothing is picked, never
      // a downgrade (round-three retest).
      plans.find((p) => p.direction === "up")?.id ??
      "",
  );
  const [interval, setInterval] = useState<"month" | "year">(initialInterval);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(initialPending);
  // What stops working on the smaller plan picked, once it's loaded.
  const [impact, setImpact] = useState<{ planId: string; lines: string[] } | null>(null);
  const plan = plans.find((p) => p.id === planId);
  const down = plan?.direction === "down";

  useEffect(() => {
    if (!down || pending || impact?.planId === planId) return;
    let cancelled = false;
    // If the check can't run, say so and still let the request go: staff
    // review every plan change anyway.
    const failed = () =>
      setImpact({
        planId,
        lines: [
          "We couldn't check your workspace just now. Staff will check before switching.",
        ],
      });
    downgradeImpactAction(planId).then(
      (r) => {
        if (cancelled) return;
        if (r.ok) setImpact({ planId, lines: r.lines });
        else {
          toast.error(r.message);
          failed();
        }
      },
      () => {
        if (!cancelled) failed();
      },
    );
    return () => {
      cancelled = true;
    };
  }, [down, planId, pending, impact?.planId]);

  if (pending) {
    return (
      <div className="flex flex-col gap-3" data-testid="plan-request-pending">
        <p role="status" className="text-[13.5px]">
          <b>Request sent</b> on <LocalTime iso={pending.createdAt} variant="date" />:
          move to {pending.planName}. We&apos;ll email you when it&apos;s done.
        </p>
        {/* The plan list comes back once it's withdrawn (retest HF-13). */}
        {plans.length > 0 && (
          <p className="text-muted-foreground text-[13px]">
            To choose another plan, withdraw this request first.
          </p>
        )}
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          disabled={busy}
          onClick={() =>
            start(async () => {
              const result = await withdrawPlanRequestAction();
              if (result.ok) {
                setPending(null);
                toast.success("Request withdrawn. Choose another plan below.");
              } else toast.error(result.message);
            })
          }
        >
          {busy && <ButtonSpinner />}
          Withdraw request
        </Button>
      </div>
    );
  }
  if (plans.length === 0) return null;

  // The best yearly saving of the plans offered, so the toggle doesn't
  // change with the plan picked (round-two retest).
  const savingOf = (p: PlanOption) =>
    currency === "INR" && p.monthlyInr !== undefined
      ? yearlySavingPercent({
          monthly: p.monthlyInr,
          annual: p.annualInr ?? p.monthlyInr,
        })
      : yearlySavingPercent(p);
  const saving = Math.max(0, ...plans.map(savingOf));
  const priceOf = (p: PlanOption) => {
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
  const impactReady = !down || impact?.planId === planId;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!plan || !impactReady) return;
        const choice = `${down ? "Downgrade" : "Upgrade"} to ${plan.name}, ${interval === "year" ? "yearly" : "monthly"}, ${priceOf(plan)} a month (${currency}).`;
        start(async () => {
          const result = await requestUpgradeAction(
            planId,
            [choice, note.trim()].filter(Boolean).join("\n").slice(0, 1000),
          );
          if (result.ok)
            setPending({ planName: plan.name, createdAt: new Date().toISOString() });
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
              ? `Yearly · save up to ${saving}%`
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
            <span className="flex items-center gap-1.5">
              <b>{p.name}</b>
              <span className="text-muted-foreground text-[11px] font-semibold">
                {p.direction === "up" ? "Upgrade" : "Downgrade"}
              </span>
            </span>
            <span className="text-muted-foreground block text-xs">
              {priceOf(p)} a month
            </span>
          </button>
        ))}
      </div>
      {down && plan && (
        <div
          className="border-border rounded-sm border px-3 py-2.5 text-[13.5px]"
          data-testid="downgrade-impact"
        >
          <b>What changes on {plan.name}</b>
          {!impactReady ? (
            <p className="text-muted-foreground mt-1">Checking your workspace…</p>
          ) : impact!.lines.length === 0 ? (
            <p className="mt-1">Nothing you use now stops working.</p>
          ) : (
            <ul className="mt-1.5 flex list-disc flex-col gap-1 ps-5">
              {impact!.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          <p className="text-muted-foreground mt-2 text-[12.5px]">
            Nothing is deleted. The plan changes at the end of your current billing
            period, and you can withdraw the request until then.
          </p>
        </div>
      )}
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
        disabled={busy || !plan || !impactReady}
        className="self-start max-md:h-12 max-md:w-full"
      >
        {busy && <ButtonSpinner />}
        {!plan
          ? "Choose a plan above"
          : down
            ? `Request downgrade to ${plan.name}`
            : `Request ${plan.name}`}
      </Button>
      <p className="text-muted-foreground text-xs">
        Online payment isn&apos;t switched on yet, so we switch your plan and send the
        bill. Prices in {currency === "INR" ? "rupees" : "US dollars"}.
      </p>
    </form>
  );
}
