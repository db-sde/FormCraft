import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlanBadge } from "./plan-badge";

/** The plan page with the plan picked (bug list HF-11). */
function planHref(plan: string): string {
  const id = plan.toLowerCase().replace(/ plan$/, "");
  return `/settings?tab=plan&plan=${encodeURIComponent(id)}#upgrade`;
}

/**
 * A locked feature shown with sample data instead of a one-line dead
 * end (other screens §7). The sample is decoration (hidden from screen
 * readers and marked as an example); the panel says what the feature
 * does and which plan has it.
 */
export function LockedPreview({
  plan,
  title,
  description,
  bullets = [],
  sample,
}: {
  plan: string;
  title: string;
  description: string;
  bullets?: string[];
  sample: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="border-ink bg-card grid overflow-hidden rounded-lg border md:grid-cols-[1fr_300px]"
    >
      <div
        aria-hidden
        className="bg-muted/40 relative min-w-0 overflow-hidden p-5 select-none"
      >
        <span className="mb-4 inline-flex h-5 items-center rounded-full border border-[#E7C66A] bg-[#FFF1CF] px-2 text-[11px] font-bold text-[#7A5608]">
          Example with sample numbers
        </span>
        <div className="pointer-events-none">{sample}</div>
      </div>
      <aside className="border-ink bg-background flex flex-col gap-3 border-t p-5 md:border-t-0 md:border-l">
        <PlanBadge plan={`${plan} plan`} className="self-start" />
        <h2 className="font-heading text-lg leading-tight font-bold">{title}</h2>
        <p className="text-muted-foreground text-[13.5px] leading-relaxed">
          {description}
        </p>
        {bullets.length > 0 && (
          <ul className="flex flex-col gap-1.5 text-[13px]">
            {bullets.map((b) => (
              <li key={b} className="flex items-start gap-2">
                <Check className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                {b}
              </li>
            ))}
          </ul>
        )}
        <Button asChild className="mt-auto">
          <Link href={planHref(plan)}>Upgrade to {plan}</Link>
        </Button>
        <p className="text-muted-foreground text-center text-xs">
          Your data stays as it is if you don&apos;t upgrade.
        </p>
      </aside>
    </section>
  );
}

/** The small version, for a card inside a page (drop-off, for one):
 * blurred sample bars under a short pitch. */
export function LockedCard({
  plan,
  title,
  meta,
  pitch,
  description,
  sample,
}: {
  plan: string;
  title: string;
  meta?: string;
  pitch: string;
  description: string;
  sample: React.ReactNode;
}) {
  return (
    <section className="border-ink bg-card relative overflow-hidden rounded-lg border p-4">
      <h3 className="font-heading text-[15px] font-bold">{title}</h3>
      {meta && <p className="text-muted-foreground mt-1 text-[12.5px]">{meta}</p>}
      <div
        aria-hidden
        className="pointer-events-none mt-3 opacity-55 blur-[2.2px] select-none"
      >
        {sample}
      </div>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-b from-transparent via-[color-mix(in_oklab,var(--background)_94%,transparent)] to-[var(--background)] p-5 text-center">
        <PlanBadge plan={plan} />
        <b className="text-sm">{pitch}</b>
        <p className="text-muted-foreground max-w-[280px] text-[13px] leading-snug">
          {description}
        </p>
        <Button asChild size="sm">
          <Link href={planHref(plan)}>Upgrade to {plan}</Link>
        </Button>
      </div>
    </section>
  );
}
