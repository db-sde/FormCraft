"use client";

import { useState } from "react";
import { COMMENT_MESSAGE, MIN_COMMENT, type Decision } from "@/domains/approvals/flow";

const DONE: Record<Decision, string> = {
  approved: "You approved this step. Thank you.",
  rejected: "You rejected this response. The respondent has been told.",
  changes_requested:
    "You asked for changes. The respondent gets a link to update their answers.",
};

/**
 * The approver's buttons (P3 spec 26). A comment is optional for
 * Approve and needed for the others; sharing it with the respondent is
 * on by default for those. One press posts once.
 */
export function ReviewDecision({ token }: { token: string }) {
  const [comment, setComment] = useState("");
  const [share, setShare] = useState(true);
  const [busy, setBusy] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function submit(decision: Decision) {
    if (busy) return;
    if (decision !== "approved" && comment.trim().length < MIN_COMMENT) {
      setError(COMMENT_MESSAGE);
      return;
    }
    setBusy(decision);
    setError(null);
    try {
      const res = await fetch("/api/approvals/decide", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, decision, comment, share }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      if (res.ok) setDone(DONE[decision]);
      else if (res.status === 409)
        setDone(data.message ?? "No decision is needed from you.");
      else setError(data.message ?? "That didn't work. Try again.");
    } catch {
      setError("That didn't work. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  if (done) {
    return (
      <section
        role="status"
        data-testid="review-done"
        className="bg-card rounded-[14px] border border-[#17181c] px-[18px] py-4 text-[15px] font-semibold"
      >
        {done}
      </section>
    );
  }

  return (
    <section className="bg-card flex flex-col gap-3 rounded-[14px] border border-[#17181c] px-[18px] py-4">
      <label className="flex flex-col gap-1">
        <span className="text-[15px] font-semibold">Comment</span>
        <span className="text-muted-foreground text-[12.5px]">
          Optional for Approve, needed for the others
        </span>
        <textarea
          value={comment}
          onChange={(e) => {
            setComment(e.target.value);
            setError(null);
          }}
          maxLength={2000}
          rows={3}
          aria-invalid={error === COMMENT_MESSAGE}
          className="mt-1 rounded-[10px] border border-[#17181c] bg-white px-3 py-2 text-[15px]"
        />
      </label>
      <label className="flex items-center gap-2 text-[14px]">
        <input
          type="checkbox"
          checked={share}
          onChange={(e) => setShare(e.target.checked)}
          className="size-4"
        />
        Share this comment with the respondent
      </label>
      {error && (
        <p role="alert" className="text-[14px] font-semibold text-[#b42318]">
          {error}
        </p>
      )}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => submit("approved")}
          className="h-11 rounded-[10px] border border-[#17181c] bg-[#17181c] text-[15px] font-semibold text-white disabled:opacity-60"
        >
          {busy === "approved" ? "Approving…" : "Approve"}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => submit("changes_requested")}
          className="h-11 rounded-[10px] border border-[#17181c] bg-white text-[15px] font-semibold disabled:opacity-60"
        >
          {busy === "changes_requested" ? "Sending…" : "Ask for changes"}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => submit("rejected")}
          className="h-11 rounded-[10px] border border-[#b42318] bg-white text-[15px] font-semibold text-[#b42318] disabled:opacity-60"
        >
          {busy === "rejected" ? "Rejecting…" : "Reject"}
        </button>
      </div>
    </section>
  );
}
