import type { PublishState } from "@/domains/forms";
import { StatusChip } from "@/components/ui/status-chip";

/** Live / Unpublished changes / Draft / Unpublished, wherever a form's
 * publish state is shown. */
export function FormStatusBadge({
  state,
  hasChanges = false,
  paused = false,
  className,
}: {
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
