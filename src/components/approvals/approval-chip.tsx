import { STATUS_LABEL, type ApprovalStatus } from "@/domains/approvals/flow";
import { cn } from "cn";

const STYLE: Record<ApprovalStatus, string> = {
  none: "bg-muted text-muted-foreground",
  in_review: "bg-[var(--chip-draft-bg)] text-[var(--chip-draft-fg)]",
  changes_requested: "bg-[#fdecc8] text-[#7a4a00]",
  approved: "bg-[var(--chip-live-bg)] text-[var(--chip-live-fg)]",
  rejected: "bg-[#fbe0dc] text-[#9b1c1c]",
  cancelled: "bg-muted text-muted-foreground",
};

/** A response's approval (P3 spec 26) in the responses table. */
export function ApprovalChip({ status }: { status: ApprovalStatus }) {
  return (
    <span
      data-testid="approval-cell"
      className={cn(
        "inline-flex rounded-full px-2.5 py-0.5 text-[12px] font-bold whitespace-nowrap",
        STYLE[status] ?? STYLE.none,
      )}
    >
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}
