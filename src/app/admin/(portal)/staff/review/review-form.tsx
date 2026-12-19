"use client";

import { useState, useTransition } from "react";
import { useRefreshThenToast } from "../../use-refresh-then-toast";
import { showStaffError } from "../../staff-error";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { recordAccessReviewAction } from "../../../actions";
import { roleLabel } from "@/lib/admin/requests";

/** The owner ticks each active staff member to confirm they still need
 * their access, then records the review. */
export function AccessReviewForm({
  people,
}: {
  people: { user_id: string; display_name: string; role: string }[];
}) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState("");
  // A practice run is kept, but doesn't move the schedule (HF-95).
  const [practice, setPractice] = useState(false);
  return (
    <form
      className="flex flex-col gap-3 rounded-[14px] border border-[#E6E3DD] bg-white p-5 shadow-[0_1px_2px_rgba(23,24,28,.04),0_6px_20px_rgba(23,24,28,.06)]"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await recordAccessReviewAction({
            reviewed: [...ticked],
            notes,
            practice,
          });
          if (result.ok) {
            setTicked(new Set());
            setNotes("");
            setPractice(false);
            refreshThen(
              practice
                ? "Practice review recorded. The next review is still due as before."
                : "Access review recorded.",
            );
          } else showStaffError(result);
        });
      }}
    >
      <h2 className="font-semibold">Record this month&apos;s review</h2>
      <p className="text-muted-foreground text-sm">
        Tick each person who still needs their role. To change or remove someone&apos;s
        access, ask for it on Staff (it needs a second person) and note it here.
      </p>
      <fieldset className="flex flex-col gap-1">
        <legend className="sr-only">Staff reviewed</legend>
        {people.map((p) => (
          <label key={p.user_id} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={ticked.has(p.user_id)}
              onChange={(e) => {
                const next = new Set(ticked);
                if (e.target.checked) next.add(p.user_id);
                else next.delete(p.user_id);
                setTicked(next);
              }}
            />
            {p.display_name} still needs {roleLabel(p.role)} access
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-1">
        <label htmlFor="ar-notes" className="text-sm font-semibold">
          Notes (changes asked for, anything odd)
        </label>
        <Textarea
          id="ar-notes"
          rows={2}
          maxLength={2000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={practice}
          onChange={(e) => setPractice(e.target.checked)}
        />
        Practice run (kept, but doesn&apos;t count as this month&apos;s review)
      </label>
      <Button type="submit" disabled={pending} className="self-start">
        Record review
      </Button>
    </form>
  );
}
