"use client";

import { useMemo, useState } from "react";
import type { CompiledFormV1 } from "@/domains/forms/schema/compile";
import type { AnswerMap } from "@/domains/logic";
import type { EndingExtras } from "@/domains/responses/after-submit";
import { FormRenderer } from "@/components/runtime/form-renderer";
import { LeadChecksContext, createLeadChecker } from "@/components/runtime/lead-checks";
import type { CompleteOutcome } from "@/components/runtime/form-runtime";
import { OptionLimitsProvider } from "@/components/runtime/option-limits";
import type { LimitCounts } from "@/domains/forms/option-limits";
import { useViewerZone } from "@/components/local-time";
import { formatDateTime } from "@/lib/time/format";

/**
 * The form on an edit link (P2 spec 6): no session, no autosave, nothing
 * counted. Locked answers show with a lock; the last button updates the
 * response; the ending says the changes are saved, with no celebration
 * and no redirect.
 */
export function EditFormRuntime({
  token,
  formId,
  versionId,
  limitCounts,
  compiled,
  answers,
  hidden,
  seed,
  version: loadedVersion,
  submittedAt,
  locked,
}: {
  token: string;
  /** For dependent dropdowns' choices and places left (round two). */
  formId: string;
  versionId: string;
  limitCounts: LimitCounts | null;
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
  // The app's one style and clock, as in the form below it (HF-38).
  const viewer = useViewerZone();
  const notice = `You're editing your response from ${formatDateTime(submittedAt, viewer)}. Changes save when you press Update.`;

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
      {/* Places left on limited options, as the page read them with this
          response's own counted as theirs: not read again (the plain
          counts would show their pick as full). The update checks again
          (round-two retest). */}
      <OptionLimitsProvider formId={null} initialCounts={limitCounts}>
        <FormRenderer
          compiled={compiled}
          choices={{ formId, version: versionId }}
          initialAnswers={answers}
          hidden={hidden}
          seed={seed}
          locked={lockedSet}
          submitLabel="Update response"
          notice={notice}
          onComplete={update}
          redirectOnEnding={false}
          schedulingAllowed={false}
          // The whole window, as the live form (round-four list R4-11): the
          // app's own background, dark in dark mode, showed below it.
          className="min-h-dvh"
        />
      </OptionLimitsProvider>
    </LeadChecksContext.Provider>
  );
}
