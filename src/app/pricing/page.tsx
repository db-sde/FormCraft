import type { Metadata } from "next";
import Link from "next/link";
import { QUESTION_TYPES } from "@/domains/forms/schema/question-types";
import { Check, Minus } from "lucide-react";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { ApiLimitsTable } from "@/components/marketing/api-limits-table";
import { SOC2_SHORT } from "@/domains/marketing/claims";
import {
  featureName,
  resolveEntitlements,
  type Entitlements,
} from "@/domains/billing/entitlements";
import { FEATURE_GROUPS } from "@/domains/billing/catalog";
import { cn } from "cn";
import { requestCurrency } from "@/lib/http/visitor-currency";
import { gstPercent } from "@/domains/billing/checkout/config";
import {
  bestYearlySaving,
  formatPrice,
  monthlyPrice,
  parseBilling,
  planHref,
  type Currency,
} from "@/domains/billing/currency";
import {
  PricingPhone,
  type CompareRow,
  type PhonePlan,
} from "@/components/marketing/pricing-phone";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Free forever for unlimited forms and responses. Starter, Pro and Business add branding, teamwork and control, with 0% Haikuform fee on payments.",
};

type Plan = {
  id: string;
  name: string;
  monthly: number;
  annual: number;
  monthlyInr: number;
  annualInr: number;
  tagline: string;
  e: Entitlements;
};

const n = (v: number | null, unit = "") =>
  v === null ? "Unlimited" : `${v.toLocaleString()}${unit}`;
const gb = (mb: number | null) => (mb === null ? "Unlimited" : `${mb / 1000} GB`);

/** The rows of the comparison: limits first, then features by group. */
const LIMIT_ROWS: { label: string; value: (e: Entitlements) => string }[] = [
  { label: "Forms", value: () => "Unlimited" },
  {
    label: "Responses (fair use)",
    value: (e) =>
      e.responses_per_month === null
        ? "Unlimited"
        : `Unlimited; reviewed above ${e.responses_per_month.toLocaleString()}/mo`,
  },
  { label: "Seats", value: (e) => n(e.members) },
  { label: "File storage", value: (e) => gb(e.storage_mb) },
  // The rows the Plan tab shows too (QA FC17-P17).
  {
    label: "File size, each",
    value: (e) => (e.upload_mb === null ? "Any size" : `${e.upload_mb} MB`),
  },
  {
    label: "API requests",
    value: (e) =>
      e.api_requests_per_minute === null
        ? "No limit"
        : `${e.api_requests_per_minute.toLocaleString()}/min (details below)`,
  },
  {
    label: "Custom domains",
    value: (e) => (e.custom_domains === 0 ? "—" : n(e.custom_domains)),
  },
  {
    label: "AI credits / month",
    value: (e) => (e.ai_credits_per_month === 0 ? "—" : n(e.ai_credits_per_month)),
  },
  { label: "Notification emails / month", value: (e) => n(e.emails_per_month) },
  {
    label: "Address suggestions / month",
    value: (e) =>
      e.address_lookups_per_month === 0 ? "—" : n(e.address_lookups_per_month),
  },
  {
    label: "Video and audio answers",
    value: (e) =>
      e.recording_seconds === null
        ? "Any length"
        : `${Math.round(e.recording_seconds / 60)} min`,
  },
  {
    label: "Booking types",
    value: (e) => n(e.booking_types),
  },
  { label: "Haikuform fee on payments", value: () => "0%" },
];

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ billing?: string; currency?: string; plan?: string }>;
}) {
  const params = await searchParams;
  const billing = parseBilling(params.billing);
  const monthly = billing === "monthly";
  // One currency per visitor (P0-2): rupees for India, dollars elsewhere.
  const currency: Currency = await requestCurrency(params.currency);
  const gst = gstPercent();
  const supabase = await createServerSupabaseClient();
  const [{ data: rows }, { data: auth }] = await Promise.all([
    supabase.rpc("public_plans"),
    supabase.auth.getUser(),
  ]);
  const signedIn = Boolean(auth.user);
  const plans: Plan[] = (rows ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    monthly: Number(r.monthly_usd ?? 0),
    annual: Number(r.annual_usd ?? 0),
    monthlyInr: Number(r.monthly_inr ?? 0),
    annualInr: Number(r.annual_inr ?? 0),
    tagline: r.tagline ?? "",
    e: resolveEntitlements(r.entitlements, null),
  }));

  const withParams = (next: { billing?: string; currency?: string }) => {
    const q = new URLSearchParams();
    const b = next.billing ?? (monthly ? "monthly" : undefined);
    if (b === "monthly") q.set("billing", "monthly");
    const c = next.currency ?? params.currency;
    if (c) q.set("currency", c);
    return q.size ? `/pricing?${q}` : "/pricing";
  };
  const otherCurrencyHref = withParams({
    currency: currency === "INR" ? "usd" : "inr",
  });
  const saving = bestYearlySaving(
    plans.map((p) =>
      currency === "INR"
        ? { monthly: p.monthlyInr, annual: p.annualInr }
        : { monthly: p.monthly, annual: p.annual },
    ),
  );
  const prices = (p: Plan) => ({
    usd: { monthly: p.monthly, annual: p.annual },
    inr: { monthly: p.monthlyInr, annual: p.annualInr },
  });

  // The phone layout's data (P1-8): each plan's key points and the
  // comparison as one column per plan.
  const phonePlans: PhonePlan[] = plans.map((p, i) => {
    const before = plans[i - 1];
    const added = before
      ? FEATURE_GROUPS.flatMap((g) => g.features).filter((f) => p.e[f] && !before.e[f])
      : [];
    return {
      id: p.id,
      name: p.name,
      ...prices(p),
      bullets: [
        ...((p.e.client_workspace_slots ?? 0) > 0
          ? [
              `Your workspace + ${p.e.client_workspace_slots} client workspaces, limits shared`,
            ]
          : []),
        "Unlimited forms and responses",
        `${n(p.e.members)} ${p.e.members === 1 ? "seat" : "seats"}, ${gb(p.e.storage_mb)} file storage`,
        p.e.remove_branding
          ? "Your logo, no Haikuform badge"
          : "Every question type, logic and payments",
        ...(added.length
          ? [
              `Everything in ${before!.name}, plus ${added.slice(0, 2).map(featureName).join(" and ")}`,
            ]
          : [`${n(p.e.emails_per_month)} notification emails a month`]),
      ],
    };
  });
  const compareRows: CompareRow[] = [
    ...LIMIT_ROWS.map((row): CompareRow => ({
      kind: "row",
      label: row.label,
      values: Object.fromEntries(plans.map((p) => [p.id, row.value(p.e)])),
    })),
    ...FEATURE_GROUPS.flatMap((group): CompareRow[] => [
      { kind: "group", label: group.title },
      ...group.features.map((f): CompareRow => ({
        kind: "row",
        label: featureName(f),
        values: Object.fromEntries(plans.map((p) => [p.id, Boolean(p.e[f])])),
      })),
    ]),
    {
      kind: "row",
      label: SOC2_SHORT,
      values: Object.fromEntries(plans.map((p) => [p.id, true])),
    },
  ];
  const faq = [
    {
      q: "How do I pay?",
      a:
        currency === "INR"
          ? `In rupees by UPI or card${gst ? `, with ${gst}% GST added at checkout` : ""}. Sign up free, then pay for the plan you picked. It switches as soon as the payment goes through.`
          : "By card in US dollars. Sign up free, then pay for the plan you picked. It switches as soon as the payment goes through.",
    },
    {
      q: "Can I change or cancel later?",
      a: "Yes. Move to another plan any time from Account, Plan. If you cancel, you keep the plan until the end of the paid period, then move to Free. Your forms and responses stay.",
    },
    {
      q: "What happens if I go over an allowance?",
      a: "Nothing is lost. Notification emails switch to one summary a day, address fields fall back to typing, and AI pauses until the 1st. Responses are always saved.",
    },
  ];

  const toggle = (label: string, active: boolean, href: string) => (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "fc-focus rounded-sm px-3 py-1.5 text-sm font-semibold",
        active ? "bg-sumi text-background" : "hover:underline",
      )}
    >
      {label}
    </Link>
  );

  return (
    <div className="bg-background flex-1">
      <SiteHeader signedIn={signedIn} current="pricing" />

      <main className="mx-auto box-content flex max-w-[1200px] flex-col gap-8 px-[clamp(16px,4vw,40px)] pt-6 pb-16 max-md:gap-0 max-md:px-4 max-md:pt-[18px] max-md:pb-0">
        <PricingPhone
          plans={phonePlans}
          rows={compareRows}
          faq={faq}
          currency={currency}
          gst={gst}
          initialBilling={billing}
          initialPlan={typeof params.plan === "string" ? params.plan : "pro"}
          signedIn={signedIn}
          otherCurrencyHref={otherCurrencyHref}
        />
        <div className="flex flex-col gap-3 max-md:hidden">
          <h1 className="font-heading text-[clamp(36px,5vw,56px)] leading-none font-bold tracking-[-0.015em]">
            Pricing
          </h1>
          <p className="text-muted-foreground max-w-[640px] text-[17px]">
            Unlimited forms and responses on every plan, including Free. Pay for branding,
            teamwork and control, never for the number of submissions.
          </p>
          <div
            className="border-ink flex self-start rounded-sm border p-1"
            role="group"
            aria-label="Billing period"
          >
            {toggle(
              saving > 0 ? `Yearly · save up to ${saving}%` : "Yearly",
              !monthly,
              withParams({ billing: "yearly" }),
            )}
            {toggle("Monthly", monthly, withParams({ billing: "monthly" }))}
          </div>
        </div>

        <section
          className="grid gap-4 max-md:hidden sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
          aria-label="Plans"
        >
          {plans.map((p) => {
            const price = monthlyPrice(prices(p), currency, billing);
            const highlight = p.id === "pro";
            return (
              <article
                key={p.id}
                className={cn(
                  "border-ink bg-card flex flex-col gap-3 rounded-xl border p-5",
                  highlight && "shadow-lift",
                )}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-heading text-xl font-bold">{p.name}</h2>
                  {highlight && (
                    <span className="bg-primary rounded-full px-2 py-0.5 text-xs font-bold">
                      Recommended
                    </span>
                  )}
                </div>
                <p className="text-muted-foreground text-sm">{p.tagline}</p>
                <p>
                  <span className="font-heading text-4xl font-bold">
                    {formatPrice(price, currency)}
                  </span>
                  <span className="text-muted-foreground text-sm">
                    {price === 0
                      ? " forever"
                      : monthly
                        ? " / month"
                        : " / month, billed yearly"}
                  </span>
                  {price > 0 && currency === "INR" && (
                    <span className="text-muted-foreground block text-sm">
                      {gst ? `GST extra (${gst}%). ` : ""}About{" "}
                      {formatPrice(monthlyPrice(prices(p), "USD", billing), "USD")} a
                      month.
                    </span>
                  )}
                </p>
                <ul className="flex flex-col gap-1.5 text-sm">
                  {(p.e.client_workspace_slots ?? 0) > 0 && (
                    <li className="font-semibold">
                      Your workspace + {p.e.client_workspace_slots} client workspaces,
                      limits shared
                    </li>
                  )}
                  <li>
                    {n(p.e.members)} {p.e.members === 1 ? "seat" : "seats"}
                  </li>
                  <li>{gb(p.e.storage_mb)} file storage</li>
                  <li>{n(p.e.emails_per_month)} notification emails / month</li>
                  {p.e.ai_credits_per_month !== 0 && (
                    <li>{n(p.e.ai_credits_per_month)} AI credits / month</li>
                  )}
                  {p.e.custom_domains !== 0 && (
                    <li>
                      {n(p.e.custom_domains)} custom domain
                      {p.e.custom_domains === 1 ? "" : "s"}
                    </li>
                  )}
                </ul>
                <Link
                  href={planHref(p.id, billing, signedIn, currency)}
                  className={cn(
                    "fc-focus border-ink mt-auto flex h-10 items-center justify-center rounded-sm border px-4 text-sm font-bold",
                    highlight ? "bg-primary" : "bg-background",
                  )}
                >
                  {p.id === "free"
                    ? "Start free"
                    : signedIn
                      ? `Choose ${p.name}`
                      : `Start with ${p.name}`}
                </Link>
              </article>
            );
          })}
        </section>
        <p className="text-muted-foreground text-sm max-md:hidden">
          {currency === "INR"
            ? `Prices in rupees${gst ? `, GST extra (${gst}%)` : ""}. Pay by UPI or card.`
            : "Prices in US dollars. Pay by card."}{" "}
          Your plan is chosen when you sign up, and you pay right after. Cancel any time;
          your forms and responses stay.{" "}
          <Link href={otherCurrencyHref} className="underline underline-offset-2">
            {currency === "INR"
              ? "Show prices in US dollars"
              : "Paying from India? Show rupees"}
          </Link>
        </p>

        <section aria-labelledby="compare" className="flex flex-col gap-3 max-md:hidden">
          <h2 id="compare" className="font-heading text-2xl font-bold">
            Compare plans
          </h2>
          <div className="border-ink overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-card">
                <tr>
                  <th className="px-3 py-2.5">
                    <span className="sr-only">Feature</span>
                  </th>
                  {plans.map((p) => (
                    <th key={p.id} className="font-heading px-3 py-2.5">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {LIMIT_ROWS.map((row) => (
                  <tr key={row.label} className="border-border border-t">
                    <th scope="row" className="px-3 py-2 font-normal">
                      {row.label}
                    </th>
                    {plans.map((p) => (
                      <td key={p.id} className="px-3 py-2">
                        {row.value(p.e)}
                      </td>
                    ))}
                  </tr>
                ))}
                {FEATURE_GROUPS.map((group) => (
                  <FeatureGroupRows key={group.title} group={group} plans={plans} />
                ))}
                <tr className="border-border border-t">
                  <th scope="row" className="px-3 py-2 font-normal">
                    {SOC2_SHORT}
                  </th>
                  {plans.map((p) => (
                    <td key={p.id} className="px-3 py-2">
                      <Check
                        className="size-4 text-[var(--chip-live-dot)]"
                        aria-label="Included"
                      />
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-muted-foreground text-sm">
            Every plan includes all {QUESTION_TYPES.length} question types, logic and
            quizzes, themes, payments through your own Stripe or Razorpay account,
            webhooks, Google Sheets, two-factor sign-in, privacy requests and account
            deletion. Some features need their provider set up first, such as Google
            sign-in for Sheets. See{" "}
            <Link className="underline" href="/security">
              security
            </Link>{" "}
            for how Haikuform protects your data.
          </p>
          <h3 id="api-limits" className="font-heading mt-4 text-xl font-bold">
            API limits
          </h3>
          <ApiLimitsTable />
          <p className="text-muted-foreground text-sm">
            Per workspace, across all its keys. Details on the{" "}
            <Link className="underline" href="/developers">
              developer page
            </Link>
            .
          </p>
          <p className="text-muted-foreground text-sm">
            When a monthly allowance runs out, nothing is lost: notification emails switch
            to one summary a day, address fields fall back to typing, and AI pauses until
            the 1st. Responses above the fair-use level are always saved and delivered; we
            may get in touch about a plan that fits.
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

function FeatureGroupRows({
  group,
  plans,
}: {
  group: (typeof FEATURE_GROUPS)[number];
  plans: Plan[];
}) {
  return (
    <>
      <tr className="border-border bg-card/60 border-t">
        <th
          colSpan={plans.length + 1}
          scope="colgroup"
          className="px-3 py-2 font-semibold"
        >
          {group.title}
        </th>
      </tr>
      {group.features.map((f) => (
        <tr key={f} className="border-border border-t">
          <th scope="row" className="px-3 py-2 font-normal">
            {featureName(f)}
          </th>
          {plans.map((p) => (
            <td key={p.id} className="px-3 py-2">
              {p.e[f] ? (
                <Check
                  className="size-4 text-[var(--chip-live-dot)]"
                  aria-label="Included"
                />
              ) : (
                <Minus
                  className="text-muted-foreground size-4"
                  aria-label="Not included"
                />
              )}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}
