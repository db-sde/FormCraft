"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ResponseApprovalPanel } from "@/domains/approvals/pages";
import { COMMENT_MESSAGE, MIN_COMMENT, type Decision } from "@/domains/approvals/flow";
import { Button } from "@/components/ui/button";
import { ApprovalChip } from "./approval-chip";
import { LocalTime } from "@/components/local-time";

/**
 * A response's approval on its page (P3 spec 26): where it stands, the
 * signed-in approver's decision box, an admin's overrides (each needs a
 * reason), the timeline by round, and what the respondent sees.
 */
export function ResponseApproval({
  formId,
  responseId,
  panel,
  canOverride,
}: {
  formId: string;
  responseId: string;
  panel: ResponseApprovalPanel;
  canOverride: boolean;
}) {
  const router = useRouter();
  const [comment, setComment] = useState("");
  const [share, setShare] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [override, setOverride] = useState<"approve_all" | "cancel" | null>(null);
  const [reason, setReason] = useState("");

  async function post(body: Record<string, unknown>, key: string) {
    setBusy(key);
    setError(null);
    try {
      const res = await fetch(`/api/forms/${formId}/responses/${responseId}/approval`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        setError(data.message ?? "That didn't work. Try again.");
        return;
      }
      setComment("");
      setReason("");
      setOverride(null);
      router.refresh();
    } catch {
      setError("That didn't work. Check your connection.");
    } finally {
      setBusy(null);
    }
  }

  function decide(decision: Decision) {
    if (decision !== "approved" && comment.trim().length < MIN_COMMENT) {
      setError(COMMENT_MESSAGE);
      return;
    }
    void post({ action: "decide", decision, comment, share }, decision);
  }

  const running = panel.status === "in_review" || panel.status === "changes_requested";
  const rounds = [...new Set(panel.history.map((h) => h.round))].sort((a, b) => a - b);

  return (
    <section
      aria-label="Approval"
      data-testid="response-approval"
      className="border-ink bg-card flex flex-col gap-3 rounded-lg border px-[18px] py-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-[15px]">Approval</b>
        <span data-testid="approval-chip">
          <ApprovalChip status={panel.status} />
        </span>
        {panel.round > 1 && (
          <span className="text-muted-foreground text-xs">Round {panel.round}</span>
        )}
      </div>
      {panel.where && (
        <p className="text-sm">
          <b>{panel.where}.</b> {panel.detail}
        </p>
      )}

      {panel.mine && (
        <div
          className="flex flex-col gap-2 rounded-md border p-3"
          data-testid="my-decision"
        >
          <p className="text-sm font-semibold">Your decision · {panel.mine.stepName}</p>
          <textarea
            aria-label="Comment"
            value={comment}
            maxLength={2000}
            rows={2}
            onChange={(e) => {
              setComment(e.target.value);
              setError(null);
            }}
            placeholder="Optional for Approve, needed for the others"
            className="rounded-md border bg-transparent px-3 py-2 text-sm"
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={share}
              onChange={(e) => setShare(e.target.checked)}
            />
            Share this comment with the respondent
          </label>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy !== null} onClick={() => decide("approved")}>
              {busy === "approved" ? "Approving…" : "Approve"}
            </Button>
            <Button
              variant="outline"
              disabled={busy !== null}
              onClick={() => decide("changes_requested")}
            >
              Ask for changes
            </Button>
            <Button
              variant="outline"
              className="text-destructive"
              disabled={busy !== null}
              onClick={() => decide("rejected")}
            >
              Reject
            </Button>
          </div>
        </div>
      )}

      {canOverride && running && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Admin:</span>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setOverride(override === "approve_all" ? null : "approve_all")
              }
            >
              Approve for everyone
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setOverride(override === "cancel" ? null : "cancel")}
            >
              Cancel approval
            </Button>
            <span className="text-muted-foreground text-xs">Both need a reason</span>
          </div>
          {override && (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void post({ action: override, reason }, override);
              }}
            >
              <input
                aria-label="Reason"
                value={reason}
                minLength={5}
                maxLength={2000}
                required
                onChange={(e) => setReason(e.target.value)}
                placeholder="Why"
                className="h-9 min-w-0 flex-1 rounded-md border bg-transparent px-3 text-sm"
              />
              <Button size="sm" type="submit" disabled={busy !== null}>
                {override === "approve_all" ? "Approve for everyone" : "Cancel approval"}
              </Button>
            </form>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm font-semibold">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Approval timeline</h3>
        <ol className="flex flex-col gap-2" data-testid="approval-timeline">
          {rounds.map((round) => (
            <li key={round} className="flex flex-col gap-1.5">
              {rounds.length > 1 && (
                <span className="text-muted-foreground text-xs font-semibold">
                  Round {round}
                </span>
              )}
              <ul className="flex flex-col gap-1.5">
                {panel.history
                  .filter((h) => h.round === round)
                  .map((h, i) => (
                    <li key={i} className="text-sm">
                      <span className="text-muted-foreground">
                        {h.step ? `Step ${h.step} · ` : ""}
                      </span>
                      {h.text} · <LocalTime iso={h.at} />
                      {h.comment && <p className="text-muted-foreground">{h.comment}</p>}
                    </li>
                  ))}
              </ul>
            </li>
          ))}
          {panel.waiting.map((w, i) => (
            <li key={`w${i}`} className="text-muted-foreground text-sm">
              Step {w.step} · {w.name} · waiting since <LocalTime iso={w.since} />
            </li>
          ))}
          {/* As the respondent's page lists them (round-two retest HF-113). */}
          {(panel.skippedSteps ?? []).map((name) => (
            <li key={`s-${name}`} className="text-muted-foreground text-sm">
              {name} · skipped: its condition doesn&apos;t apply to this response
            </li>
          ))}
        </ol>
      </div>

      {panel.respondentSees && (
        <div className="bg-muted/50 rounded-md px-3 py-2 text-sm">
          <span className="text-muted-foreground">Respondent sees: </span>
          <b>{panel.respondentSees.label}</b>
          {panel.respondentSees.where ? ` · ${panel.respondentSees.where}` : ""}
          <span className="text-muted-foreground block text-xs">
            Approver emails are never shown.
          </span>
        </div>
      )}
    </section>
  );
}
