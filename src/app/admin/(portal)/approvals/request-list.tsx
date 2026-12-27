"use client";

import { useState, useTransition } from "react";
import { showStaffError } from "../staff-error";
import { useRefreshThenToast } from "../use-refresh-then-toast";
import { AdminTime, ExpiresIn } from "@/components/admin/admin-time";
import {
  CodeField,
  ConfirmDialog,
  Field,
  ReasonField,
  codeReady,
} from "@/components/admin/confirm-dialog";
import { Card, Diff, Pill, buttonClass, inputClass } from "@/components/admin/ui";
import {
  decisionNote,
  requestDiff,
  requestRisk,
  requestTitle,
  roleLabel,
  type RequestLike,
} from "@/lib/admin/requests";
import { decideAction } from "../../actions";
import { cn } from "cn";

export type ChangeRequest = RequestLike & {
  id: string;
  status: string;
  reason: string;
  requested_by_name: string | null;
  requested_at: string;
  expires_at: string;
  executed_at?: string | null;
  decided_at?: string | null;
  emergency: boolean;
  mine: boolean;
  decided_by_name: string | null;
  decision_note: string | null;
  approver_roles: string[] | null;
  /** The caller may approve or decline it (the right role, not theirs). */
  can_decide: boolean;
  /** The caller may carry it out once approved. */
  can_apply: boolean;
};

type Decision = "approve" | "reject" | "apply" | "emergency" | "withdraw";

const DONE: Record<Decision, string> = {
  approve: "Approved and applied. The change is live.",
  reject: "Declined. The person who asked can see your note.",
  apply: "Done. The change is live.",
  emergency: "Approved as an emergency. Every owner has been told.",
  withdraw: "Withdrawn.",
};

const DIALOG: Record<
  Exclude<Decision, "withdraw">,
  {
    eyebrow: string;
    title: string;
    confirm: string;
    danger?: boolean;
    noteLabel: string;
    min: number;
  }
> = {
  approve: {
    eyebrow: "Second person's approval",
    // One step and one code: approving carries it out (decided D-6).
    title: "Approve and apply this change?",
    confirm: "Approve and apply",
    noteLabel: "Note (optional, kept in the audit trail)",
    min: 0,
  },
  reject: {
    eyebrow: "Decline",
    title: "Decline this change?",
    confirm: "Decline",
    danger: true,
    noteLabel: "Why you're declining it (the person who asked sees this)",
    min: 5,
  },
  apply: {
    eyebrow: "Approved, ready to apply",
    title: "Apply this change now?",
    confirm: "Apply now",
    noteLabel: "Note (optional), for example the ticket it closes",
    min: 0,
  },
  emergency: {
    eyebrow: "Emergency approval",
    title: "Approve your own request as an emergency?",
    confirm: "Approve as emergency",
    danger: true,
    noteLabel: "Why this can't wait for a second person",
    min: 10,
  },
};

function rolesText(roles: string[] | null) {
  const names = (roles ?? []).map(roleLabel);
  if (names.length === 0) return "another approver";
  return names.length > 1
    ? `an ${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`
    : `an ${names[0]}`;
}

/**
 * Approval cards (admin handoff §5.5): what changes as before → after,
 * who asked and why, and when it expires. Every decision happens in a
 * dialog that takes the authenticator code; the database checks the code
 * is fresh again before anything changes.
 */
export function RequestCards({
  requests,
  isOwner,
  empty,
}: {
  requests: ChangeRequest[];
  isOwner: boolean;
  empty: string;
}) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState<{
    id: string;
    decision: Exclude<Decision, "withdraw">;
  } | null>(null);
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  function close() {
    setOpen(null);
    setWithdrawing(null);
    setNote("");
    setCode("");
    setError(null);
  }

  function run(id: string, decision: Decision, action: string) {
    start(async () => {
      const result = await decideAction({
        id,
        decision,
        action,
        note: note.trim() || undefined,
        code: decision === "withdraw" ? undefined : code,
      });
      if (result.ok) {
        close();
        refreshThen(result.message ?? DONE[decision]);
      } else if (result.why === "session_idle" || result.why === "session_expired") {
        showStaffError(result);
      } else {
        setCode("");
        setError(result.error);
      }
    });
  }

  if (requests.length === 0)
    return <Card className="p-8 text-center text-[15px] text-[#3D4048]">{empty}</Card>;

  const current = open ? requests.find((r) => r.id === open.id) : null;
  const dialog = open ? DIALOG[open.decision] : null;
  const withdrawReq = withdrawing ? requests.find((r) => r.id === withdrawing) : null;

  return (
    <>
      <ul className="flex flex-col gap-4">
        {requests.map((r) => {
          const risk = requestRisk(r);
          const title = requestTitle(r);
          const diff = requestDiff(r);
          const approved = r.status === "approved";
          return (
            <Card
              as="li"
              key={r.id}
              className="flex flex-col gap-4 p-5"
              aria-label={title}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <h3 className="text-[17px] font-bold [overflow-wrap:anywhere]">
                    {title}
                  </h3>
                  <span className="text-[13px] text-[#5E626B]">
                    Asked by {r.mine ? "you" : (r.requested_by_name ?? "a teammate")} ·{" "}
                    <AdminTime iso={r.requested_at} mode="day" />
                    {approved && (
                      <>
                        {" "}
                        · Approved by{" "}
                        {r.emergency
                          ? "an owner (emergency)"
                          : (r.decided_by_name ?? "a teammate")}
                      </>
                    )}
                  </span>
                </div>
                <span className="flex flex-wrap gap-2">
                  {r.emergency && <Pill tone="bad">Emergency</Pill>}
                  {approved ? (
                    <Pill tone="good">Approved</Pill>
                  ) : (
                    <Pill tone={risk.tone}>{risk.label}</Pill>
                  )}
                  <Pill tone="warn">
                    <ExpiresIn iso={r.expires_at} />
                  </Pill>
                </span>
              </div>
              {diff.length > 0 && (
                <Diff
                  rows={diff}
                  className="rounded-[12px] border border-[#E6E3DD] px-4"
                />
              )}
              <p className="text-sm [overflow-wrap:anywhere]">
                <b>Reason:</b> {r.reason}
              </p>
              {approved && r.decision_note && (
                <p className="text-sm [overflow-wrap:anywhere]">
                  <b>Approval note:</b> {decisionNote(r.decision_note)}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#E6E3DD] pt-4 max-[820px]:[&>button]:min-h-12 max-[820px]:[&>button]:basis-full max-[820px]:[&>span]:basis-full">
                {!approved && r.mine && (
                  <span className="mr-auto text-[13px] text-[#5E626B]">
                    You asked for this, so someone else has to approve it.
                  </span>
                )}
                {!approved && !r.mine && !r.can_decide && (
                  <span className="mr-auto text-[13px] text-[#5E626B]">
                    Needs {rolesText(r.approver_roles)} to approve.
                  </span>
                )}
                {approved && r.action === "staff.invite" && (
                  <span className="mr-auto text-[13px] text-[#5E626B]">
                    Approved: their invite link works now.
                  </span>
                )}
                {r.mine && (
                  <button
                    type="button"
                    className={buttonClass("ghost")}
                    disabled={pending}
                    onClick={() => setWithdrawing(r.id)}
                  >
                    Withdraw…
                  </button>
                )}
                {!approved && r.mine && isOwner && (
                  <button
                    type="button"
                    className={buttonClass("danger")}
                    disabled={pending}
                    onClick={() => setOpen({ id: r.id, decision: "emergency" })}
                  >
                    Emergency approve…
                  </button>
                )}
                {!approved && !r.mine && r.can_decide && (
                  <>
                    <button
                      type="button"
                      className={buttonClass()}
                      disabled={pending}
                      onClick={() => setOpen({ id: r.id, decision: "reject" })}
                    >
                      Decline…
                    </button>
                    <button
                      type="button"
                      className={buttonClass("primary")}
                      disabled={pending}
                      onClick={() => setOpen({ id: r.id, decision: "approve" })}
                    >
                      Approve with code
                    </button>
                  </>
                )}
                {approved && r.can_apply && r.action !== "staff.invite" && (
                  <button
                    type="button"
                    className={buttonClass("primary")}
                    disabled={pending}
                    onClick={() => setOpen({ id: r.id, decision: "apply" })}
                  >
                    Apply now with code
                  </button>
                )}
              </div>
            </Card>
          );
        })}
      </ul>

      {open && current && dialog && (
        <ConfirmDialog
          open
          onOpenChange={(next) => !next && close()}
          eyebrow={dialog.eyebrow}
          title={dialog.title}
          danger={dialog.danger}
          description={
            <>
              <b className="text-[#17181C]">{requestTitle(current)}</b>
              {open.decision === "apply"
                ? ". This carries it out now, as approved. Undoing it takes a new request."
                : open.decision === "emergency"
                  ? ". Only when no one else can approve. Every owner is told, and it's marked as an emergency in the audit trail."
                  : `. Asked by ${current.requested_by_name ?? "a teammate"}: “${current.reason}”`}
            </>
          }
          confirmLabel={pending ? "Checking…" : dialog.confirm}
          pending={pending}
          disabled={!codeReady(code) || note.trim().length < dialog.min}
          error={error}
          onConfirm={() => run(current.id, open.decision, current.action)}
        >
          {requestDiff(current).length > 0 && (
            <Diff
              rows={requestDiff(current)}
              className="rounded-[12px] border border-[#E6E3DD] px-4"
            />
          )}
          {dialog.min > 0 ? (
            <ReasonField
              value={note}
              onChange={setNote}
              label={dialog.noteLabel}
              min={dialog.min}
            />
          ) : (
            <Field label={dialog.noteLabel}>
              {(props) => (
                <textarea
                  {...props}
                  rows={2}
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className={cn(inputClass, "min-h-[64px] py-2.5")}
                />
              )}
            </Field>
          )}
          <CodeField value={code} onChange={setCode} />
        </ConfirmDialog>
      )}

      {withdrawReq && (
        <ConfirmDialog
          open
          onOpenChange={(next) => !next && close()}
          title="Withdraw this request?"
          description={
            <>
              <b className="text-[#17181C]">{requestTitle(withdrawReq)}</b> can&apos;t be
              approved or applied after this. You can ask again later.
            </>
          }
          confirmLabel="Withdraw"
          pending={pending}
          error={error}
          onConfirm={() => run(withdrawReq.id, "withdraw", withdrawReq.action)}
        />
      )}
    </>
  );
}
