import Link from "next/link";
import {
  MINIMUM_PLAN_HINT,
  minimumPlan,
  type Feature,
} from "@/domains/billing/entitlements";
import { PlanBadge } from "./plan-badge";
import { cn } from "cn";

/**
 * The one way a control shows it needs a bigger plan (bug list HF-11):
 * the plan badge, a one-line reason and an Upgrade link to the plan page
 * with that plan picked. The server refuses the setting either way; this
 * only says so before anyone tries.
 */

/** The plan page, with the plan a feature needs picked. */
export function upgradeHref(feature: Feature): string {
  const plan = minimumPlan(feature)?.toLowerCase();
  return plan ? `/settings?tab=plan&plan=${plan}#upgrade` : "/settings?tab=plan";
}

/** "🔒 Pro · Available on Pro and up. Upgrade" */
export function PlanLockNote({
  feature,
  className,
  reason,
}: {
  feature: Feature;
  className?: string;
  /** Instead of "Available on Pro and up." */
  reason?: string;
}) {
  const plan = minimumPlan(feature);
  return (
    <p
      data-testid={`plan-lock-${feature}`}
      className={cn(
        "text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px]",
        className,
      )}
    >
      {plan && <PlanBadge plan={plan} />}
      {/* "": the reason is said nearby already; badge and Upgrade only. */}
      {reason !== "" && <span>{reason ?? MINIMUM_PLAN_HINT[feature]}</span>}
      <Link
        href={upgradeHref(feature)}
        className="fc-focus text-foreground font-semibold underline underline-offset-2"
      >
        Upgrade
      </Link>
    </p>
  );
}

/**
 * Wraps controls a plan doesn't include: when locked they're disabled
 * (a disabled fieldset, so every input, switch and button inside is) and
 * the lock note follows. When allowed it renders the controls as they are.
 */
export function PlanGate({
  feature,
  allowed,
  children,
  className,
  reason,
}: {
  feature: Feature;
  allowed: boolean;
  children: React.ReactNode;
  className?: string;
  reason?: string;
}) {
  if (allowed) return <>{children}</>;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <fieldset disabled aria-disabled className="contents">
        {children}
      </fieldset>
      <PlanLockNote feature={feature} reason={reason} />
    </div>
  );
}
