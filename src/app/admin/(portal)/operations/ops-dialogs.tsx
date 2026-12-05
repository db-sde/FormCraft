"use client";

import { useState, useTransition } from "react";
import { useRefreshThenToast } from "../use-refresh-then-toast";
import { showStaffError } from "../staff-error";
import { ConfirmDialog, Field, ReasonField } from "@/components/admin/confirm-dialog";
import { buttonClass, inputClass, labelClass } from "@/components/admin/ui";
import {
  acknowledgeAlertAction,
  recordDrillAction,
  recordRestoreTestAction,
} from "../../actions";
import { DRILL_LABEL } from "./labels";
import { cn } from "cn";

/** "It was me": closes a one-off alert (a new sign-in address, an
 * emergency approval), with a short note kept in the audit trail. */
export function ItWasMe({ id, what }: { id: number; what: string }) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className={buttonClass("secondary", "sm")}
        onClick={() => setOpen(true)}
      >
        It was me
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
          title="Close this alert?"
          description={`${what} Closing it says this was expected. If it wasn't, leave it open and tell an owner.`}
          confirmLabel="Close alert"
          pending={pending}
          disabled={note.trim().length < 2}
          error={error}
          onConfirm={() =>
            start(async () => {
              const result = await acknowledgeAlertAction({ id, note: note.trim() });
              if (result.ok) {
                setOpen(false);
                refreshThen("Alert closed.");
              } else if (result.why) showStaffError(result);
              else setError(result.error);
            })
          }
        >
          <ReasonField
            value={note}
            onChange={setNote}
            min={2}
            label="What it was (kept in the audit trail)"
            placeholder="For example: signed in from the office on a new network"
          />
        </ConfirmDialog>
      )}
    </>
  );
}

const KINDS = [
  ["restore", "Restore from a backup"],
  ...Object.entries(DRILL_LABEL),
] as const;

/**
 * Record a drill (admin handoff §5.6): a restore from backup or an
 * outage, lockout or incident exercise, in one dialog instead of two
 * forms on the page. Nothing is ticked for you: a pass is something you
 * say (QA AR1-25).
 */
export function RecordDrill() {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState("restore");
  const [what, setWhat] = useState("");
  const [result, setResult] = useState("");
  const [followUps, setFollowUps] = useState("");
  const [backupTime, setBackupTime] = useState("");
  const [evidence, setEvidence] = useState("");
  const [succeeded, setSucceeded] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const restore = kind === "restore";

  function reset() {
    setOpen(false);
    setKind("restore");
    setWhat("");
    setResult("");
    setFollowUps("");
    setBackupTime("");
    setEvidence("");
    setSucceeded(null);
    setError(null);
  }

  const evidenceOk = evidence.trim() === "" || /^https:\/\/\S+$/.test(evidence.trim());
  const ready =
    succeeded !== null &&
    what.trim().length >= (restore ? 2 : 5) &&
    result.trim().length >= 5 &&
    evidenceOk;

  return (
    <>
      <button type="button" className={buttonClass()} onClick={() => setOpen(true)}>
        Record a drill…
      </button>
      {open && (
        <ConfirmDialog
          open
          wide
          onOpenChange={(next) => !next && reset()}
          title="Record a drill"
          description="What was practised and how it went. It's kept with the date, your name and the audit trail."
          confirmLabel="Record drill"
          pending={pending}
          disabled={!ready}
          error={error}
          onConfirm={() =>
            start(async () => {
              const out = restore
                ? await recordRestoreTestAction({
                    // The time as typed, in this browser's zone (the
                    // server's would shift it).
                    backupTime: backupTime ? new Date(backupTime).toISOString() : null,
                    restoredTo: what.trim(),
                    checks: result.trim(),
                    evidenceUrl: evidence.trim() || null,
                    succeeded,
                  })
                : await recordDrillAction({
                    kind,
                    scenario: what.trim(),
                    outcome: result.trim(),
                    succeeded,
                    followUps: followUps.trim(),
                    evidenceUrl: evidence.trim() || null,
                  });
              if (out.ok) {
                reset();
                refreshThen("Drill recorded.");
              } else if (out.why) showStaffError(out);
              else setError(out.error);
            })
          }
        >
          <Field label="Drill">
            {(props) => (
              <select
                {...props}
                value={kind}
                onChange={(e) => setKind(e.target.value)}
                className={inputClass}
              >
                {KINDS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {restore && (
            <Field
              label="Backup restored (optional)"
              hint="The time of the backup, in your time zone."
            >
              {(props) => (
                <input
                  {...props}
                  type="datetime-local"
                  value={backupTime}
                  onChange={(e) => setBackupTime(e.target.value)}
                  className={cn(inputClass, "max-w-[260px]")}
                />
              )}
            </Field>
          )}
          <Field
            label={restore ? "Restored into" : "What was tried"}
            hint={restore ? "For example: a new staging project" : undefined}
          >
            {(props) =>
              restore ? (
                <input
                  {...props}
                  value={what}
                  maxLength={200}
                  onChange={(e) => setWhat(e.target.value)}
                  className={inputClass}
                />
              ) : (
                <textarea
                  {...props}
                  rows={2}
                  maxLength={1000}
                  value={what}
                  onChange={(e) => setWhat(e.target.value)}
                  className={cn(inputClass, "min-h-[64px] py-2.5")}
                />
              )
            }
          </Field>
          <Field label={restore ? "What you checked" : "What happened"}>
            {(props) => (
              <textarea
                {...props}
                rows={3}
                maxLength={2000}
                value={result}
                onChange={(e) => setResult(e.target.value)}
                className={cn(inputClass, "min-h-[80px] py-2.5")}
              />
            )}
          </Field>
          {!restore && (
            <Field label="Follow-ups (optional)">
              {(props) => (
                <textarea
                  {...props}
                  rows={2}
                  maxLength={2000}
                  value={followUps}
                  onChange={(e) => setFollowUps(e.target.value)}
                  className={cn(inputClass, "min-h-[64px] py-2.5")}
                />
              )}
            </Field>
          )}
          <Field
            label="Evidence link (optional)"
            error={evidenceOk ? null : "Use a link that starts with https://"}
          >
            {(props) => (
              <input
                {...props}
                type="url"
                value={evidence}
                onChange={(e) => setEvidence(e.target.value)}
                placeholder="https://"
                className={inputClass}
              />
            )}
          </Field>
          <fieldset className="flex flex-col gap-2">
            <legend className={cn(labelClass, "mb-1")}>How did it go?</legend>
            <span className="flex flex-wrap gap-2">
              {(
                [
                  [true, "Worked as planned"],
                  [false, "Needs work"],
                ] as const
              ).map(([value, label]) => (
                <label
                  key={label}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-2 rounded-[12px] border px-4 text-sm font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#17181C]",
                    succeeded === value
                      ? "border-[#17181C] bg-[#17181C] text-white"
                      : "border-[#C9C6BF]",
                  )}
                >
                  <input
                    type="radio"
                    name="drill-result"
                    checked={succeeded === value}
                    onChange={() => setSucceeded(value)}
                    className="sr-only"
                  />
                  {label}
                </label>
              ))}
            </span>
          </fieldset>
        </ConfirmDialog>
      )}
    </>
  );
}
