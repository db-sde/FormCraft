"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { useRefreshThenToast } from "../use-refresh-then-toast";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { LocalTime } from "@/components/local-time";
import { decideAction, type ActionResult } from "../../actions";

export type ChangeRequest = {
  id: string;
  action: string;
  target_email: string | null;
  target_type: string;
  target_id: string;
  payload: Record<string, unknown>;
  reason: string;
  requested_by_name: string | null;
  requested_at: string;
  expires_at: string;
  emergency: boolean;
  mine: boolean;
  decided_by_name: string | null;
  decision_note: string | null;
  approver_roles: string[] | null;
  /** The caller may approve or reject it (the right role, not theirs). */
  can_decide: boolean;
  /** The caller may carry it out once approved. */
  can_apply: boolean;
};

const ACTION_LABEL: Record<string, string> = {
  "staff.add": "Add staff",
  "staff.set_role": "Change staff role",
  "staff.disable": "Disable staff",
  "staff.enable": "Re-enable staff",
  "staff.invite": "Invite staff",
  "workspace.status": "Change account status",
  "workspace.plan": "Change workspace plan",
  "plan.update": "Change plan entitlements",
  "ai.settings": "Change AI settings",
  "privacy.erase": "Erase a person's data",
  "message.send": "Send a customer notice",
};

const ROLE_NAME: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  billing: "Billing",
  privacy: "Privacy",
};

function rolesText(roles: string[] | null) {
  const names = (roles ?? []).map((r) => ROLE_NAME[r] ?? r);
  return names.length > 1
    ? `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`
    : (names[0] ?? "another approver");
}

const DONE: Record<string, string> = {
  approve: "Approved.",
  reject: "Rejected.",
  apply: "Carried out.",
  emergency: "Approved as an emergency.",
  withdraw: "Withdrawn.",
};

export function RequestList({
  requests,
  mode,
  isOwner,
}: {
  requests: ChangeRequest[];
  mode: "pending" | "approved";
  isOwner: boolean;
}) {
  const router = useRouter();
  const refreshThen = useRefreshThenToast();
  const path = usePathname();
  const [pending, start] = useTransition();
  const [emergencyFor, setEmergencyFor] = useState<string | null>(null);
  // Apply asks to confirm, with an optional note (QA AR1-04).
  const [applyFor, setApplyFor] = useState<string | null>(null);
  const [note, setNote] = useState("");
  // The note or reason typed for each request (QA AR1-04).
  const [notes, setNotes] = useState<Record<string, string>>({});

  const run = (
    id: string,
    decision: "approve" | "reject" | "apply" | "emergency" | "withdraw",
    text?: string,
    action?: string,
  ) =>
    start(async () => {
      const result: ActionResult = await decideAction({
        id,
        decision,
        note: text,
        action,
      });
      if (result.ok) {
        setEmergencyFor(null);
        setApplyFor(null);
        setNote("");
        setNotes((n) => ({ ...n, [id]: "" }));
        refreshThen(result.message ?? DONE[decision] ?? "Done.");
      } else if (result.why === "step_up_required") {
        router.push(`/admin/two-factor?next=${encodeURIComponent(path)}`);
      } else if (result.why === "session_idle" || result.why === "session_expired") {
        router.push("/admin/login?expired=1");
      } else {
        toast.error(result.error);
      }
    });

  if (requests.length === 0) {
    return <p className="text-muted-foreground text-sm">Nothing here.</p>;
  }
  return (
    <ul className="flex flex-col gap-3">
      {requests.map((r) => (
        <li
          key={r.id}
          className="border-border flex flex-col gap-2 rounded-lg border-[1.5px] p-3.5"
        >
          <div className="flex flex-wrap items-baseline gap-2">
            <b>{ACTION_LABEL[r.action] ?? r.action}</b>
            <span className="text-sm">
              {r.target_type === "staff_invite" ? (
                // Who and as what, not the invite's id (1 Dec 2026).
                <>
                  {String(r.payload.display_name ?? "")} ({String(r.payload.email ?? "")})
                  as {String(r.payload.role ?? "").replace("_", " ")}
                </>
              ) : (
                (r.target_email ??
                (r.target_type === "workspace" ? (
                  <a className="underline" href={`/admin/customers/${r.target_id}`}>
                    workspace {r.target_id.slice(0, 8)}
                  </a>
                ) : (
                  r.target_id
                )))
              )}
            </span>
            {Object.keys(r.payload).length > 0 && r.target_type !== "staff_invite" && (
              <code className="text-muted-foreground text-xs">
                {JSON.stringify(r.payload)}
              </code>
            )}
            {r.emergency && (
              <span className="rounded-full bg-[var(--alert-error-bg)] px-2 text-xs font-semibold text-[var(--alert-error-fg)]">
                emergency
              </span>
            )}
          </div>
          <p className="text-sm [overflow-wrap:anywhere]">“{r.reason}”</p>
          <p className="text-muted-foreground text-xs">
            Asked by {r.mine ? "you" : (r.requested_by_name ?? "a teammate")}{" "}
            <LocalTime iso={r.requested_at} /> · expires <LocalTime iso={r.expires_at} />
            {mode === "approved" && (
              <>
                {" "}
                · approved by{" "}
                {r.emergency ? "an owner (emergency)" : (r.decided_by_name ?? "—")}
              </>
            )}
          </p>
          {mode === "approved" && r.decision_note && (
            <p className="text-sm [overflow-wrap:anywhere]">
              Approval note: “{r.decision_note}”
            </p>
          )}
          {mode === "pending" && !r.mine && r.can_decide && (
            <Textarea
              rows={2}
              maxLength={500}
              value={notes[r.id] ?? ""}
              onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
              placeholder="Note (optional to approve, needed to reject). Kept in the audit trail."
              aria-label={`Note for ${ACTION_LABEL[r.action] ?? r.action}`}
            />
          )}
          {mode === "pending" && !r.mine && !r.can_decide && (
            // QA AR1-15: say who can, instead of a button that refuses.
            <p className="text-muted-foreground text-sm">
              Needs {rolesText(r.approver_roles)} to approve.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {mode === "pending" && !r.mine && r.can_decide && (
              <>
                <Button
                  size="sm"
                  disabled={pending}
                  onClick={() => run(r.id, "approve", notes[r.id]?.trim() || undefined)}
                >
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending || (notes[r.id] ?? "").trim().length < 5}
                  title="Say why first (5 characters or more)"
                  onClick={() => run(r.id, "reject", notes[r.id]?.trim())}
                >
                  Reject
                </Button>
              </>
            )}
            {r.mine && (
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => {
                  if (
                    window.confirm("Withdraw this request? It can't be approved after.")
                  )
                    run(r.id, "withdraw");
                }}
              >
                Withdraw
              </Button>
            )}
            {mode === "pending" && r.mine && isOwner && (
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => setEmergencyFor(r.id)}
              >
                Emergency approve…
              </Button>
            )}
            {mode === "approved" && r.action === "staff.invite" && (
              // An invite is carried out by the person opening their link.
              <p className="text-muted-foreground text-sm">
                Approved: their invite link works now.
              </p>
            )}
            {mode === "approved" &&
              r.can_apply &&
              r.action !== "staff.invite" &&
              applyFor !== r.id && (
                <Button size="sm" disabled={pending} onClick={() => setApplyFor(r.id)}>
                  Apply now…
                </Button>
              )}
          </div>
          {applyFor === r.id && (
            <div className="bg-background flex flex-col gap-2 rounded-sm border-[1.5px] p-3">
              <p className="text-sm">
                This carries out “{ACTION_LABEL[r.action] ?? r.action}” now, as approved.
                Undoing it takes a new request.
              </p>
              <Textarea
                rows={2}
                maxLength={500}
                value={notes[r.id] ?? ""}
                onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                placeholder="Note (optional), for example the ticket it closes. Kept in the audit trail."
                aria-label="Apply note"
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    run(r.id, "apply", notes[r.id]?.trim() || undefined, r.action)
                  }
                >
                  Confirm and apply
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => setApplyFor(null)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
          {emergencyFor === r.id && (
            <div className="flex flex-col gap-2 rounded-sm bg-[var(--alert-error-bg)] p-3">
              <p className="text-sm">
                Only when no one else can approve. Every owner is told, and it&apos;s
                marked as an emergency in the audit trail.
              </p>
              <Textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Why this can't wait for a second person"
                aria-label="Emergency reason"
              />
              <Button
                size="sm"
                variant="destructive"
                disabled={pending || note.trim().length < 10}
                onClick={() => run(r.id, "emergency", note)}
              >
                Approve as emergency
              </Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
