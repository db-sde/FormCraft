"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Minus } from "lucide-react";
import {
  formatPrice,
  monthlyPrice,
  planHref,
  yearlySavingPercent,
  type BillingChoice,
  type Currency,
  type PlanPrices,
} from "@/domains/billing/currency";
import { cn } from "cn";

export type PhonePlan = PlanPrices & {
  id: string;
  name: string;
  bullets: string[];
};

export type CompareRow =
  | { kind: "group"; label: string }
  | { kind: "row"; label: string; values: Record<string, string | boolean> };

/**
 * Pricing on a phone (phone fixes P1-8, `designs/08-pricing.html`): the
 * billing toggle with its saving, plan tabs with Pro open, one plan's
 * card in the visitor's currency, "Compare every feature" for the
 * chosen plan, billing questions, and a sticky button that carries the
 * plan and billing period to signup (P0-3).
 */
export function PricingPhone({
  plans,
  rows,
  faq,
  currency,
  gst,
  initialBilling,
  initialPlan,
  signedIn,
  otherCurrencyHref,
}: {
  plans: PhonePlan[];
  rows: CompareRow[];
  faq: { q: string; a: string }[];
  currency: Currency;
  gst: number;
  initialBilling: BillingChoice;
  initialPlan: string;
  signedIn: boolean;
  otherCurrencyHref: string;
}) {
  const [billing, setBilling] = useState<BillingChoice>(initialBilling);
  const [planId, setPlanId] = useState(
    plans.some((p) => p.id === initialPlan)
      ? initialPlan
      : (plans[2]?.id ?? plans[0]?.id),
  );
  const [compareOpen, setCompareOpen] = useState(false);
  const [faqOpen, setFaqOpen] = useState(false);
  const plan = plans.find((p) => p.id === planId) ?? plans[0];
  if (!plan) return null;
  const local = currency === "INR" ? plan.inr : plan.usd;
  const price = monthlyPrice(plan, currency, billing);
  const saving = yearlySavingPercent(local);
  const usdAbout = monthlyPrice(plan, "USD", billing);
  const popular = plan.id === "pro";

  return (
    <div className="flex flex-col gap-3.5 pb-[calc(96px+env(safe-area-inset-bottom))] md:hidden">
      <h1 className="font-heading text-[26px] leading-tight font-bold">
        Pick a plan that fits
      </h1>

      <div
        role="tablist"
        aria-label="Billing"
        className="bg-muted grid grid-cols-2 gap-1 rounded-xl p-1"
      >
        {(["monthly", "yearly"] as const).map((b) => (
          <button
            key={b}
            type="button"
            role="tab"
            aria-selected={billing === b}
            onClick={() => setBilling(b)}
            className={cn(
              "fc-focus h-11 rounded-[9px] text-sm",
              billing === b
                ? "bg-card text-foreground font-bold shadow-[0_1px_2px_rgba(23,24,28,.1)]"
                : "text-body-secondary",
            )}
          >
            {b === "monthly"
              ? "Monthly"
              : saving > 0
                ? `Yearly · save ${saving}%`
                : "Yearly"}
          </button>
        ))}
      </div>

      <div role="tablist" aria-label="Plans" className="flex gap-1.5">
        {plans.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={p.id === plan.id}
            aria-controls="pricing-plan-card"
            onClick={() => setPlanId(p.id)}
            className={cn(
              "fc-focus h-11 min-w-0 flex-1 rounded-full px-1 text-[15px] max-[370px]:text-[14px]",
              p.id === plan.id
                ? "bg-sumi text-background font-bold"
                : "border-input bg-card text-foreground border",
            )}
          >
            {p.name}
          </button>
        ))}
      </div>

      <section
        id="pricing-plan-card"
        aria-label={`${plan.name} plan`}
        className={cn(
          "bg-card text-card-foreground flex flex-col gap-3 rounded-[14px] p-[18px]",
          popular ? "border-primary border-2" : "border-border border",
        )}
      >
        <div className="flex items-center justify-between">
          <span className="text-xl font-bold">{plan.name}</span>
          {popular && (
            <span className="flex h-6 items-center rounded-full bg-[var(--chip-changes-bg)] px-2.5 text-xs font-bold text-[var(--chip-changes-fg)]">
              Most popular
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="text-4xl font-bold">{formatPrice(price, currency)}</span>
          <span className="text-muted-foreground text-[15px]">
            {price === 0
              ? "forever"
              : billing === "yearly"
                ? "a month, billed yearly"
                : "a month"}
          </span>
        </div>
        {price > 0 && (
          <p className="text-muted-foreground text-[13px]">
            {currency === "INR"
              ? `Prices in rupees${gst ? `, GST extra (${gst}%)` : ""}. About ${formatPrice(usdAbout, "USD")} a month.`
              : "Prices in US dollars."}{" "}
            <Link href={otherCurrencyHref} className="underline underline-offset-2">
              {currency === "INR" ? "Show dollars" : "Paying from India? Show rupees"}
            </Link>
          </p>
        )}
        <ul className="flex flex-col gap-2.5 text-[15px]">
          {plan.bullets.map((b) => (
            <li key={b} className="flex gap-2.5">
              <Check
                aria-hidden
                className="mt-0.5 size-5 shrink-0 text-[var(--chip-live-fg)]"
                strokeWidth={2.6}
              />
              {b}
            </li>
          ))}
        </ul>
      </section>

      <Disclosure
        label="Compare every feature"
        open={compareOpen}
        onToggle={() => setCompareOpen((o) => !o)}
      >
        <p className="text-muted-foreground px-4 pb-2 text-[13px]">
          Showing {plan.name}. Pick another plan above to see its column.
        </p>
        <dl className="flex flex-col">
          {rows.map((r, i) =>
            r.kind === "group" ? (
              <dt
                key={`g-${r.label}`}
                className="border-border bg-muted border-t px-4 py-2 text-[13px] font-bold"
              >
                {r.label}
              </dt>
            ) : (
              <div
                key={`r-${r.label}-${i}`}
                className="border-border flex min-h-11 items-center justify-between gap-3 border-t px-4 py-2 text-[14px]"
              >
                <dt>{r.label}</dt>
                <dd className="shrink-0 text-right font-medium">
                  {typeof r.values[plan.id] === "boolean" ? (
                    r.values[plan.id] ? (
                      <Check
                        className="size-[18px] text-[var(--chip-live-fg)]"
                        aria-label="Included"
                      />
                    ) : (
                      <Minus
                        className="text-subtle-foreground size-[18px]"
                        aria-label="Not included"
                      />
                    )
                  ) : (
                    r.values[plan.id]
                  )}
                </dd>
              </div>
            ),
          )}
        </dl>
      </Disclosure>

      <Disclosure
        label="Questions about billing"
        open={faqOpen}
        onToggle={() => setFaqOpen((o) => !o)}
      >
        <div className="flex flex-col gap-3 px-4 pb-4">
          {faq.map((f) => (
            <div key={f.q} className="flex flex-col gap-1">
              <b className="text-[15px]">{f.q}</b>
              <p className="text-body-secondary text-[14px]">{f.a}</p>
            </div>
          ))}
        </div>
      </Disclosure>

      <div className="border-border fixed inset-x-0 bottom-0 z-30 flex flex-col gap-1.5 border-t bg-white px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
        <Link
          href={planHref(plan.id, billing, signedIn, currency)}
          className="fc-focus bg-primary hover:bg-primary-hover flex h-[52px] items-center justify-center rounded-full text-base font-bold text-white"
        >
          {plan.id === "free"
            ? signedIn
              ? "Go to your forms"
              : "Start free"
            : signedIn
              ? `Choose ${plan.name}`
              : `Start ${plan.name}`}
        </Link>
      </div>
    </div>
  );
}

function Disclosure({
  label,
  open,
  onToggle,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-card text-card-foreground overflow-hidden rounded-[14px]">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="fc-focus flex min-h-[52px] w-full items-center justify-between px-4 text-left text-[15px] font-medium"
      >
        {label}
        <ChevronDown
          aria-hidden
          className={cn(
            "text-muted-foreground size-[18px] transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      {open && children}
    </div>
  );
}
