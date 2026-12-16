import { StatusChip, type ChipTone } from "@/components/ui/status-chip";

type Status = "pending" | "succeeded" | "failed" | "exhausted" | "skipped";

const TONE: Record<Status, ChipTone> = {
  succeeded: "live",
  pending: "pending",
  failed: "failed",
  exhausted: "exhausted",
  skipped: "default",
};

const LABEL: Record<Status, string> = {
  succeeded: "Succeeded",
  pending: "Pending",
  failed: "Failed",
  exhausted: "Exhausted",
  // A test response (P3 spec 55).
  skipped: "Skipped",
};

/** One line of a webhook delivery log or a Sheets sync log. */
export function DeliveryRow({
  when,
  detail,
  error,
  status,
  action,
}: {
  when: React.ReactNode;
  detail?: string;
  error?: string | null;
  status: Status;
  /** A control for this line, such as Retry. */
  action?: React.ReactNode;
}) {
  return (
    <div className="border-muted flex min-h-8 flex-wrap items-center gap-x-3 border-t py-1 text-[13.5px]">
      <span className="w-[150px] shrink-0">{when}</span>
      <span
        className="text-muted-foreground min-w-0 flex-1 truncate"
        title={error ?? undefined}
      >
        {[detail, error].filter(Boolean).join(" · ")}
      </span>
      {action}
      <span className="min-w-[90px]">
        <StatusChip tone={TONE[status]} size="sm">
          {LABEL[status]}
        </StatusChip>
      </span>
    </div>
  );
}
