import { Lock } from "lucide-react";
import { cn } from "cn";

/** "🔒 Starter": the plan a locked thing needs (other screens §7). */
export function PlanBadge({ plan, className }: { plan: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-[#F3C4BA] bg-[#FCE9E5] px-1.5 text-[11px] font-bold whitespace-nowrap text-[#A9301C]",
        className,
      )}
    >
      <Lock className="size-3" aria-hidden />
      {plan}
    </span>
  );
}
