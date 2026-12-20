import type { PublishState } from "@/domains/forms";
import { StatusChip } from "@/components/ui/status-chip";

/** Live / Unpublished changes / Draft / Unpublished, wherever a form's
 * publish state is shown. */
export function FormStatusBadge({
  state,
  hasChanges = false,
  paused = false,
  closed = null,
  className,
}: {
  /** Live, but closed, full or not open yet (retest N-3: the header said
   * "Live" on a closed form; the dashboard already said "Closed"). */
  closed?: "closed" | "full" | "scheduled" | null;
  state: PublishState;
  /** Paused by Haikuform staff: it takes no responses, whatever else. */
  paused?: boolean;
  /** Live, but the draft has edits that aren't published yet. */
  hasChanges?: boolean;
  className?: string;
}) {
  if (paused && state === "live") {
    return (
      <StatusChip tone="failed" className={className}>
        Paused by Haikuform
      </StatusChip>
    );
  }
  if (state === "live" && closed === "scheduled") {
    return (
      <StatusChip tone="progress" className={className}>
        Scheduled
      </StatusChip>
    );
  }
  if (state === "live" && closed) {
    return (
      <StatusChip tone="pending" className={className}>
        {closed === "full" ? "Full" : "Closed"}
      </StatusChip>
    );
  }
  if (state === "live" && hasChanges) {
    return (
      <StatusChip tone="changes" className={className}>
        Unpublished changes
      </StatusChip>
    );
  }
  if (state === "live") {
    return (
      <StatusChip tone="live" className={className}>
        Live
      </StatusChip>
    );
  }
  if (state === "archived") {
    return (
      <StatusChip tone="pending" className={className}>
        Archived
      </StatusChip>
    );
  }
  if (state === "unpublished") {
    return (
      <StatusChip tone="pending" className={className}>
        Unpublished
      </StatusChip>
    );
  }
  return (
    <StatusChip tone="draft" className={className}>
      Draft
    </StatusChip>
  );
}
