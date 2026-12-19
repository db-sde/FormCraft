"use client";

import { useRef, useState, useTransition } from "react";
import { useRefreshThenToast } from "../use-refresh-then-toast";
import { showStaffError } from "../staff-error";
import { ConfirmDialog, Field, ReasonField } from "@/components/admin/confirm-dialog";
import { buttonClass, inputClass } from "@/components/admin/ui";
import { ROLE_LABEL } from "@/lib/admin/requests";
import { requestStaffChangeAction } from "../../actions";
import { cn } from "cn";

const ROLES = [
  "owner",
  "admin",
  "support",
  "support_responses",
  "engineer",
  "billing",
  "privacy",
  "read_only",
] as const;
type Role = (typeof ROLES)[number];

export type StaffChange =
  "staff.add" | "staff.set_role" | "staff.disable" | "staff.enable";

const COPY: Record<
  StaffChange,
  { button: string; title: (n: string) => string; body: string; confirm: string }
> = {
  "staff.add": {
    button: "Add an existing login…",
    title: () => "Make an existing login staff?",
    body: "For a staff-only login that isn't staff yet. For someone new, invite them instead.",
    confirm: "Ask to add",
  },
  "staff.set_role": {
    button: "Change role…",
    title: (n) => `Change ${n}'s role?`,
    body: "Their access changes once someone else approves it.",
    confirm: "Ask to change role",
  },
  "staff.disable": {
    button: "Disable…",
    title: (n) => `Disable ${n}?`,
    body: "They're signed out and can't sign in to the staff portal. Their history stays in the audit trail.",
    confirm: "Ask to disable",
  },
  "staff.enable": {
    button: "Re-enable…",
    title: (n) => `Re-enable ${n}?`,
    body: "They can sign in again with their password and authenticator.",
    confirm: "Ask to re-enable",
  },
};

/**
 * One staff change in a dialog (admin handoff §6 Staff): opened from the
 * person's own row, so nothing needs filling in twice. Someone else
 * approves it on Approvals.
 */
export function StaffChangeButton({
  action,
  email = "",
  name,
  currentRole,
}: {
  action: StaffChange;
  email?: string;
  name?: string;
  currentRole?: string;
}) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [typedEmail, setTypedEmail] = useState(email);
  // Opens on their current role, never the highest (bug list HF-94); a
  // new person starts on Support.
  const startRole = (
    ROLES.includes(currentRole as Role) ? currentRole : "support"
  ) as Role;
  const [role, setRole] = useState<Role>(startRole);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [displayName, setDisplayName] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const c = COPY[action];
  const adding = action === "staff.add";
  const withRole = adding || action === "staff.set_role";

  function close() {
    setOpen(false);
    setReason("");
    setRole(startRole);
    setError(null);
    // Back to the button that opened it (bug list HF-94).
    requestAnimationFrame(() => triggerRef.current?.focus());
    if (adding) {
      setTypedEmail("");
      setDisplayName("");
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={buttonClass(
          action === "staff.disable" ? "danger" : "secondary",
          adding ? "default" : "sm",
        )}
        onClick={() => setOpen(true)}
      >
        {c.button}
        {name && <span className="sr-only"> {name}</span>}
      </button>
      {open && (
        <ConfirmDialog
          open
          onOpenChange={(next) => !next && close()}
          danger={action === "staff.disable"}
          eyebrow="Needs a second person's approval"
          title={c.title(name ?? "this person")}
          description={c.body}
          confirmLabel={pending ? "Sending…" : c.confirm}
          pending={pending}
          disabled={
            reason.trim().length < 5 ||
            // Nothing to ask for until the role changes.
            (action === "staff.set_role" && role === currentRole) ||
            (adding && !/^\S+@\S+\.\S+$/.test(typedEmail.trim()))
          }
          error={error}
          onConfirm={() =>
            start(async () => {
              const result = await requestStaffChangeAction({
                action,
                email: typedEmail.trim(),
                role: withRole ? role : undefined,
                displayName: displayName.trim() || undefined,
                reason: reason.trim(),
              });
              if (result.ok) {
                close();
                refreshThen("Sent for approval. Someone else approves it on Approvals.");
              } else if (result.why) showStaffError(result);
              else setError(result.error);
            })
          }
        >
          {adding && (
            <>
              <Field label="Their staff email">
                {(props) => (
                  <input
                    {...props}
                    type="email"
                    value={typedEmail}
                    onChange={(e) => setTypedEmail(e.target.value)}
                    className={inputClass}
                  />
                )}
              </Field>
              <Field label="Name (optional)">
                {(props) => (
                  <input
                    {...props}
                    value={displayName}
                    maxLength={80}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className={inputClass}
                  />
                )}
              </Field>
            </>
          )}
          {withRole && (
            <Field label={currentRole ? "New role" : "Role"}>
              {(props) => (
                <select
                  {...props}
                  value={role}
                  onChange={(e) => setRole(e.target.value as Role)}
                  className={cn(inputClass, "max-w-[260px]")}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r] ?? r}
                      {r === currentRole ? " (current)" : ""}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          <ReasonField value={reason} onChange={setReason} />
        </ConfirmDialog>
      )}
    </>
  );
}
