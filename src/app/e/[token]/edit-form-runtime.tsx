"use client";

import { useMemo, useState } from "react";
import type { CompiledFormV1 } from "@/domains/forms/schema/compile";
import type { AnswerMap } from "@/domains/logic";
import type { EndingExtras } from "@/domains/responses/after-submit";
import { FormRenderer } from "@/components/runtime/form-renderer";
import { LeadChecksContext, createLeadChecker } from "@/components/runtime/lead-checks";
import type { CompleteOutcome } from "@/components/runtime/form-runtime";

const WHEN = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

/**
 * The form on an edit link (P2 spec 6): no session, no autosave, nothing
 * counted. Locked answers show with a lock; the last button updates the
 * response; the ending says the changes are saved, with no celebration
 * and no redirect.
 */
export function EditFormRuntime({
  token,
  compiled,
  answers,
  hidden,
  seed,
  version: loadedVersion,
  submittedAt,
  locked,
}: {
  token: string;
  compiled: CompiledFormV1;
  answers: AnswerMap;
  hidden: Record<string, string>;
  seed?: string;
  version: number;
  submittedAt: string;
  locked: string[];
}) {
  const [version] = useState(loadedVersion);
  const lockedSet = useMemo(() => new Set(locked), [locked]);
  const notice = `You're editing your response from ${WHEN.format(new Date(submittedAt))}. Changes save when you press Update.`;

  const [leadChecker] = useState(() => createLeadChecker({ pro: false }));

  async function update(next: AnswerMap): Promise<CompleteOutcome> {
    try {
      const res = await fetch("/api/responses/edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        referrerPolicy: "no-referrer",
        body: JSON.stringify({ token, version, answers: next }),
      });
      const data = (await res.json().catch(() => null)) as
        | ({ endingId: string } & EndingExtras)
        | {
            error?: {
              code?: string;
              message?: string;
              errors?: { questionId: string; message: string }[];
            };
          }
        | null;
      if (res.ok && data && "endingId" in data) {
        return {
          ok: true,
          endingId: data.endingId,
          extras: {
            pollResults: data.pollResults,
            resultsLater: data.resultsLater,
            review: data.review,
            changesSaved: true,
          },
        };
      }
      const error = data && "error" in data ? data.error : undefined;
      if (res.status === 429) {
        return { ok: false, message: "Too many changes. Please try again later." };
      }
      return {
        ok: false,
        message: error?.message ?? "Your changes couldn't be saved. Please try again.",
        errors: error?.errors,
      };
    } catch {
      return {
        ok: false,
        message: "Your changes couldn't be saved. Check your connection and try again.",
      };
    }
  }

  return (
    // Phone checks run here as on the form (P2 spec 5); email checks run
    // when the update is sent.
    <LeadChecksContext.Provider value={leadChecker}>
      <FormRenderer
        compiled={compiled}
        initialAnswers={answers}
        hidden={hidden}
        seed={seed}
        locked={lockedSet}
        submitLabel="Update response"
        notice={notice}
        onComplete={update}
        redirectOnEnding={false}
        schedulingAllowed={false}
      />
    </LeadChecksContext.Provider>
  );
}
