"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { showStaffError } from "../../staff-error";
import { useRefreshThenToast } from "../../use-refresh-then-toast";
import { ConfirmDialog, Field, ReasonField } from "@/components/admin/confirm-dialog";
import { DangerRow, DangerZone, buttonClass, inputClass } from "@/components/admin/ui";
import { requestWorkspaceChangeAction } from "../../../actions";
import { cn } from "cn";

type Status = "active" | "restricted" | "suspended";

const WHAT: Record<
  Status,
  { title: string; effect: string; button: string; confirm: string }
> = {
  restricted: {
    title: "Restrict",
    effect: "No new forms and no publishing. Live forms keep taking responses.",
    button: "Restrict…",
    confirm: "Ask to restrict",
  },
  suspended: {
    title: "Suspend",
    effect:
      "Read-only: nothing can be changed and forms stop taking responses. Data can still be seen and exported.",
    button: "Suspend…",
    confirm: "Ask to suspend",
  },
  active: {
    title: "Restore",
    effect: "The workspace works normally again: editing, publishing and responses.",
    button: "Restore…",
    confirm: "Ask to restore",
  },
};

/** Restrict or suspend (admin handoff §5.3): a red section at the foot of
 * the page, each action in a confirm dialog, never beside plan controls. */
export function StatusActions({
  workspaceId,
  name,
  status,
  liveForms,
  members,
}: {
  workspaceId: string;
  name: string;
  status: string;
  liveForms: number;
  members: number;
}) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState<Status | null>(null);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const choices: Status[] =
    status === "active"
      ? ["restricted", "suspended"]
      : status === "restricted"
        ? ["suspended", "active"]
        : ["restricted", "active"];

  function close() {
    setOpen(null);
    setReason("");
    setMessage("");
  }

  const w = open ? WHAT[open] : null;
  return (
    <>
      <DangerZone
        title="Restrict or suspend"
        intro="These limit what the customer can do. Each one asks for a reason, and a second staff member approves it before it happens."
      >
        {choices.map((s) => (
          <DangerRow
            key={s}
            title={WHAT[s].title}
            body={WHAT[s].effect}
            action={
              <button
                type="button"
                className={buttonClass(
                  s === "suspended"
                    ? "danger-solid"
                    : s === "active"
                      ? "secondary"
                      : "danger",
                )}
                onClick={() => setOpen(s)}
              >
                {WHAT[s].button}
              </button>
            }
          />
        ))}
      </DangerZone>
      {open && w && (
        <ConfirmDialog
          open
          onOpenChange={(next) => !next && close()}
          danger={open !== "active"}
          eyebrow="Needs a second person's approval"
          title={`${w.title} ${name}?`}
          description={
            <>
              {w.effect}{" "}
              {open !== "active" && (
                <>
                  This affects {members.toLocaleString("en-US")} team{" "}
                  {members === 1 ? "member" : "members"} and{" "}
                  {liveForms.toLocaleString("en-US")} live{" "}
                  {liveForms === 1 ? "form" : "forms"}.
                </>
              )}
            </>
          }
          confirmLabel={w.confirm}
          pending={pending}
          disabled={reason.trim().length < 5}
          onConfirm={() =>
            start(async () => {
              const result = await requestWorkspaceChangeAction({
                action: "workspace.status",
                workspaceId,
                status: open,
                message: message.trim() || undefined,
                reason: reason.trim(),
              });
              if (result.ok) {
                close();
                refreshThen("Sent for approval. Someone else approves it on Approvals.");
              } else if (result.why) showStaffError(result);
              else toast.error(result.error);
            })
          }
        >
          {open !== "active" && (
            <Field label="Message the customer sees (optional)">
              {(props) => (
                <textarea
                  {...props}
                  rows={2}
                  maxLength={500}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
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
        </ConfirmDialog>
      )}
    </>
  );
}

export function CopyId({ id }: { id: string }) {
  return (
    <button
      type="button"
      className={buttonClass()}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(id);
          toast.success("Workspace id copied.");
        } catch {
          toast.error(`Couldn't copy. The id is ${id}`);
        }
      }}
    >
      Copy workspace id
    </button>
  );
}
