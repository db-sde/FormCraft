import { Lock } from "lucide-react";
import { cn } from "cn";

/** "🔒 Starter": the plan a locked thing needs (other screens §7). */
export function PlanBadge({
  plan,
  className,
  locked = true,
}: {
  plan: string;
  className?: string;
  /** False: the plan a feature belongs to, already on it (no lock). */
  locked?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-[#F3C4BA] bg-[#FCE9E5] px-1.5 text-[11px] font-bold whitespace-nowrap text-[#A9301C]",
        className,
      )}
    >
      {locked && <Lock className="size-3" aria-hidden />}
      {/* Read as its own phrase, never run into the label next to it
          ("BusinessCustom code", bug list HF-16 and HF-26). */}
      <span className="sr-only">{locked ? " Needs " : " "}</span>
      {plan}
      <span className="sr-only">{/plan$/i.test(plan) ? ". " : " plan. "}</span>
    </span>
  );
}
