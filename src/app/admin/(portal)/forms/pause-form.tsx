"use client";

import { useState, useTransition } from "react";
import { useRefreshThenToast } from "../use-refresh-then-toast";
import { showStaffError } from "../staff-error";
import {
  CodeField,
  codeReady,
  ConfirmDialog,
  Field,
  ReasonField,
} from "@/components/admin/confirm-dialog";
import { buttonClass, inputClass } from "@/components/admin/ui";
import { pauseFormAction } from "../../actions";
import { cn } from "cn";

/**
 * "Pause form…" and "Resume form…" (handoff §5.5): one staff member,
 * behind a dialog with what it does, a reason and the code. The form's
 * owners see that Haikuform paused it, with the optional note.
 */
export function PauseForm({
  formId,
  title,
  paused,
  responses7d,
}: {
  formId: string;
  title: string;
  paused: boolean;
  responses7d: number;
}) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  function close() {
    setOpen(false);
    setReason("");
    setMessage("");
    setCode("");
    setError(null);
  }

  const name = title || "this form";
  return (
    <>
      <button
        type="button"
        className={buttonClass(paused ? "secondary" : "danger")}
        onClick={() => setOpen(true)}
      >
        {paused ? "Resume form…" : "Pause form…"}
      </button>
      {open && (
        <ConfirmDialog
          open
          onOpenChange={(next) => !next && close()}
          danger={!paused}
          eyebrow="Takes effect at once"
          title={paused ? `Resume ${name}?` : `Pause ${name}?`}
          description={
            paused
              ? "The form takes responses again. Its owners see that it was resumed."
              : `The form stops taking responses at once: visitors see that it isn't available, and anyone half-way through can't submit. It took ${responses7d.toLocaleString("en-US")} ${responses7d === 1 ? "response" : "responses"} in the last 7 days. Its owners see that Haikuform paused it. Nothing is deleted.`
          }
          confirmLabel={paused ? "Resume form" : "Pause form"}
          pending={pending}
          disabled={reason.trim().length < 5 || !codeReady(code)}
          error={error}
          onConfirm={() =>
            start(async () => {
              const result = await pauseFormAction({
                formId,
                pause: !paused,
                reason: reason.trim(),
                message: message.trim() || undefined,
                code,
              });
              if (result.ok) {
                close();
                refreshThen(paused ? "Form resumed." : "Form paused.");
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
          {!paused && (
            <Field label="Note the form's owners see (optional)">
              {(props) => (
                <textarea
                  {...props}
                  rows={2}
                  maxLength={500}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="For example: this form was reported as asking for bank details."
                  className={cn(inputClass, "min-h-[64px] py-2.5")}
                />
              )}
            </Field>
          )}
          <ReasonField
            value={reason}
            onChange={setReason}
            label="Reason (required, kept in the audit trail)"
          />
          <CodeField value={code} onChange={setCode} />
        </ConfirmDialog>
      )}
    </>
  );
}
