import { StatusChip, type ChipTone } from "@/components/ui/status-chip";

/** A run's status, as the log and the list show it (P3 spec 27). */
export const RUN_STATUS_LABEL: Record<string, string> = {
  running: "Running",
  waiting: "Waiting",
  retrying: "Retrying",
  done: "Done",
  failed: "Failed",
  stopped: "Stopped",
  over_limit: "Over limit",
};

const TONE: Record<string, ChipTone> = {
  running: "progress",
  waiting: "pending",
  retrying: "changes",
  done: "live",
  failed: "failed",
  stopped: "draft",
  over_limit: "exhausted",
};

export function RunStatus({ status, label }: { status: string; label?: string }) {
  return (
    <StatusChip tone={TONE[status] ?? "default"} size="sm" data-testid="run-status">
      {label ?? RUN_STATUS_LABEL[status] ?? status}
    </StatusChip>
  );
}
