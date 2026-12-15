"use client";

import { useState, useTransition } from "react";
import { useRefreshThenToast } from "../use-refresh-then-toast";
import { showStaffError } from "../staff-error";
import {
  CodeField,
  codeReady,
  ConfirmDialog,
  ReasonField,
} from "@/components/admin/confirm-dialog";
import { buttonClass } from "@/components/admin/ui";
import { reviewCodeFlagAction, setFormCustomCodeAction } from "../../actions";

/**
 * "Turn custom code off…" and "Turn it back on…" (P2 spec 7): one staff
 * member, with a reason and the code. Its head, body and after-submit
 * code stop running and its HTML blocks stop showing at once; nothing is
 * deleted, and its owners see that support turned it off.
 */
export function FormCodeSwitch({
  formId,
  title,
  off,
}: {
  formId: string;
  title: string;
  off: boolean;
}) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  function close() {
    setOpen(false);
    setReason("");
    setCode("");
    setError(null);
  }
  const name = title || "this form";
  return (
    <>
      <button
        type="button"
        className={buttonClass(off ? "secondary" : "danger")}
        onClick={() => setOpen(true)}
      >
        {off ? "Turn custom code back on…" : "Turn custom code off…"}
      </button>
      {open && (
        <ConfirmDialog
          open
          onOpenChange={(next) => !next && close()}
          danger={!off}
          eyebrow="Takes effect within a minute"
          title={
            off
              ? `Turn custom code back on for ${name}?`
              : `Turn custom code off for ${name}?`
          }
          description={
            off
              ? "Its custom code runs again and its HTML blocks show. Its owners see that support turned it back on."
              : "Its head, body and after-submit code stop running and its HTML blocks stop showing. The form keeps taking responses. Nothing is deleted, and its owners see that support turned it off, with your reason."
          }
          confirmLabel={off ? "Turn it back on" : "Turn custom code off"}
          pending={pending}
          disabled={reason.trim().length < 5 || !codeReady(code)}
          error={error}
          onConfirm={() =>
            start(async () => {
              const result = await setFormCustomCodeAction({
                formId,
                off: !off,
                reason: reason.trim(),
                code,
              });
              if (result.ok) {
                close();
                refreshThen(off ? "Custom code is back on." : "Custom code is off.");
              } else if (
                result.why === "session_idle" ||
                result.why === "session_expired"
              ) {
                showStaffError(result);
              } else {
                setCode("");
                setError(result.error);
              }
            })
          }
        >
          <ReasonField
            value={reason}
            onChange={setReason}
            label="Reason (required; the form's owners see it)"
          />
          <CodeField value={code} onChange={setCode} />
        </ConfirmDialog>
      )}
    </>
  );
}

/** "Mark reviewed…": what was found, kept with the flag. */
export function ReviewFlag({ flagId }: { flagId: string }) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button type="button" className={buttonClass()} onClick={() => setOpen(true)}>
        Mark reviewed…
      </button>
      {open && (
        <ConfirmDialog
          open
          onOpenChange={(next) => {
            if (!next) {
              setOpen(false);
              setNote("");
              setError(null);
            }
          }}
          title="Mark this flag reviewed?"
          description="It leaves the open list. Turn the form's code off first if it's harmful."
          confirmLabel="Mark reviewed"
          pending={pending}
          disabled={note.trim().length < 5}
          error={error}
          onConfirm={() =>
            start(async () => {
              const result = await reviewCodeFlagAction({ flagId, note: note.trim() });
              if (result.ok) {
                setOpen(false);
                setNote("");
                refreshThen("Marked reviewed.");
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
          <ReasonField
            value={note}
            onChange={setNote}
            label="What you found (required, kept with the flag)"
          />
        </ConfirmDialog>
      )}
    </>
  );
}
