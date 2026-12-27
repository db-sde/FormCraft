"use client";

import { useContext } from "react";
import { Lock } from "lucide-react";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { answerZoneTitle, formatAnswerValue } from "@/domains/responses/format";
import { UploadNamesContext } from "./upload-names";
import { useViewerZone } from "@/components/local-time";

/**
 * An answer that can't be changed from an edit link (P2 spec 6): shown
 * as plain text with a lock, in place of the question's input.
 */
export function LockedAnswer({
  question,
  value,
  note = "This can't be changed",
}: {
  question: QuestionV1;
  value: unknown;
  note?: string;
}) {
  const uploadNames = useContext(UploadNamesContext) ?? undefined;
  const zone = useViewerZone();
  const text = formatAnswerValue(question, value, { uploadNames, zone, dateWords: true });
  return (
    <div data-locked-answer className="flex flex-col gap-1.5">
      <p
        title={answerZoneTitle(question, value)}
        className="text-(length:--st-input) leading-[1.45] break-words whitespace-pre-wrap text-(--st-text)"
      >
        {text || <span className="text-(--st-muted)">No answer</span>}
      </p>
      <p className="flex items-center gap-1.5 text-[13px] text-(--st-muted)">
        <Lock aria-hidden className="size-3.5 shrink-0" />
        {note}
      </p>
    </div>
  );
}
