"use client";

import { useState, useTransition } from "react";
import { useRefreshThenToast } from "../../use-refresh-then-toast";
import { showStaffError } from "../../staff-error";
import { ConfirmDialog, ReasonField } from "@/components/admin/confirm-dialog";
import { buttonClass } from "@/components/admin/ui";
import { requestEndTrialAction } from "../../../actions";

/**
 * "End trial…" (bug list PL-11): asks to put the workspace back on the
 * plan it had before the trial, now. Like any plan change it waits for a
 * second person on Approvals.
 */
export function EndTrial({
  workspaceId,
  name,
  backTo,
}: {
  workspaceId: string;
  name: string;
  /** The plan it goes back to, by name. */
  backTo: string;
}) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  function close() {
    setOpen(false);
    setReason("");
    setError(null);
  }

  return (
    <>
      <button
        type="button"
        className={buttonClass("secondary", "sm")}
        onClick={() => setOpen(true)}
      >
        End trial…
      </button>
      {open && (
        <ConfirmDialog
          open
          onOpenChange={(next) => !next && close()}
          title={`End the trial for ${name}?`}
          description={`They go back to ${backTo} and the limits they had before the trial. Someone else approves it first, on Approvals.`}
          confirmLabel="Ask to end the trial"
          pending={pending}
          disabled={reason.trim().length < 5}
          error={error}
          onConfirm={() =>
            start(async () => {
              const result = await requestEndTrialAction({
                workspaceId,
                reason: reason.trim(),
              });
              if (result.ok) {
                close();
                refreshThen("Asked to end the trial. It waits on Approvals.");
              } else if (
                result.why === "session_idle" ||
                result.why === "session_expired"
              ) {
                showStaffError(result);
              } else {
                setError(result.error);
              }
            })
          }
        >
          <ReasonField value={reason} onChange={setReason} />
        </ConfirmDialog>
      )}
    </>
  );
}
