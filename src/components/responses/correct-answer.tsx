"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PencilLine } from "lucide-react";
import { toast } from "sonner";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { correctAnswerAction } from "@/app/(form)/forms/[id]/(sections)/responses/records-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** What the editor holds while typing: text for most types. */
function startingDraft(question: QuestionV1, value: unknown): unknown {
  if (value === undefined || value === null) {
    return question.type === "multi_select" ? [] : "";
  }
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "yes" : "no";
  return value;
}

/** The draft as an answer value, the shape the respondent's form sends. */
function draftToValue(question: QuestionV1, draft: unknown): unknown {
  switch (question.type) {
    case "number":
    case "rating":
    case "opinion_scale":
    case "slider": {
      const text = String(draft ?? "").trim();
      return text === "" ? null : Number(text);
    }
    case "yes_no":
      return draft === "yes" ? true : draft === "no" ? false : null;
    case "multi_select":
      return Array.isArray(draft) && draft.length ? draft : null;
    default: {
      const text = typeof draft === "string" ? draft : "";
      return text.trim() === "" ? null : text;
    }
  }
}

/**
 * "Correct" on an answer of a submitted response (roadmap #55): the new
 * value and a reason; the original stays in the history below the answer.
 */
export function CorrectAnswer({
  formId,
  responseId,
  question,
  label,
  value,
}: {
  formId: string;
  responseId: string;
  question: QuestionV1;
  label: string;
  value: unknown;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<unknown>(() => startingDraft(question, value));
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const missingAnswer = draftToValue(question, draft) === null;
  const [pending, start] = useTransition();
  const fieldId = `correct-${question.id}`;
  const router = useRouter();
  // The saved value, until the page's own copy shows it: refreshed now
  // and again if it still hasn't (QA FC24-10, run 24).
  const [awaiting, setAwaiting] = useState<string | null>(null);
  const arrived = awaiting !== null && JSON.stringify(value ?? null) === awaiting;
  useEffect(() => {
    if (awaiting === null || arrived) return;
    router.refresh();
    const timers = [2500, 6000].map((ms) => setTimeout(() => router.refresh(), ms));
    return () => timers.forEach(clearTimeout);
  }, [awaiting, arrived, router]);

  function save() {
    setError(null);
    start(async () => {
      const next = draftToValue(question, draft);
      const result = await correctAnswerAction(
        formId,
        responseId,
        question.id,
        next,
        reason,
      );
      if (result.ok) {
        setAwaiting(JSON.stringify(next ?? null));
        toast.success("Answer corrected", {
          description: "The original is kept in its history.",
        });
        setOpen(false);
        setReason("");
      } else {
        setError(result.message);
      }
    });
  }

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="text-muted-foreground -my-1 ml-auto h-7 shrink-0 px-2 text-xs"
        aria-label={`Correct the answer to “${label}”`}
        onClick={() => {
          setDraft(startingDraft(question, value));
          setError(null);
          setOpen(true);
        }}
      >
        {/* Not "Correct": that read like a quiz verdict (QA FC17-P15). */}
        <PencilLine className="size-3.5" /> Edit answer
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Correct this answer</DialogTitle>
            <DialogDescription>
              {label}. The respondent&apos;s original and every correction stay in the
              answer&apos;s history. Integrations aren&apos;t sent the change unless you
              replay them.
            </DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <label htmlFor={fieldId} className="text-[13px] font-semibold">
              New answer
            </label>
            <ValueEditor
              id={fieldId}
              question={question}
              draft={draft}
              onChange={setDraft}
            />
            <label htmlFor={`${fieldId}-reason`} className="text-[13px] font-semibold">
              Reason
            </label>
            <Textarea
              id={`${fieldId}-reason`}
              rows={2}
              value={reason}
              maxLength={500}
              required
              minLength={3}
              placeholder="Like: respondent emailed to fix a typo in their address"
              onChange={(e) => setReason(e.target.value)}
            />
            {error && (
              <p role="alert" className="text-destructive text-[13px]">
                {error}
              </p>
            )}
            {/* Why Save is off, when it is (QA FC18-08). */}
            {!error && (missingAnswer || reason.trim().length < 3) && (
              <p className="text-muted-foreground text-[13px]">
                {missingAnswer
                  ? "Enter the new answer."
                  : "Give a reason of at least 3 characters."}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  pending ||
                  reason.trim().length < 3 ||
                  // A correction needs a new answer (QA FC17-B11).
                  missingAnswer
                }
              >
                {pending ? "Saving…" : "Save correction"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ValueEditor({
  id,
  question,
  draft,
  onChange,
}: {
  id: string;
  question: QuestionV1;
  draft: unknown;
  onChange: (draft: unknown) => void;
}) {
  const text = typeof draft === "string" ? draft : "";
  const selectClass = "border-input bg-field h-9 w-full rounded-sm border px-2 text-sm";
  switch (question.type) {
    case "long_text":
      return (
        <Textarea
          id={id}
          rows={4}
          value={text}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "single_select":
    case "dropdown":
      return (
        <select
          id={id}
          className={selectClass}
          value={text}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">No answer</option>
          {question.settings.options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      );
    case "multi_select": {
      const chosen = Array.isArray(draft) ? (draft as string[]) : [];
      return (
        <fieldset id={id} className="flex flex-col gap-1.5">
          {question.settings.options.map((o) => (
            <label key={o.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={chosen.includes(o.id)}
                onChange={(e) =>
                  onChange(
                    e.target.checked
                      ? [...chosen, o.id]
                      : chosen.filter((c) => c !== o.id),
                  )
                }
              />
              {o.label}
            </label>
          ))}
        </fieldset>
      );
    }
    case "yes_no":
      return (
        <select
          id={id}
          className={selectClass}
          value={text}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">No answer</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </select>
      );
    case "number":
    case "rating":
    case "opinion_scale":
    case "slider":
      return (
        <Input
          id={id}
          type="number"
          value={text}
          min={
            question.type === "rating"
              ? 1
              : question.type === "opinion_scale" || question.type === "slider"
                ? question.settings.min
                : undefined
          }
          max={
            question.type === "rating"
              ? question.settings.scale
              : question.type === "opinion_scale" || question.type === "slider"
                ? question.settings.max
                : undefined
          }
          step={question.type === "slider" ? question.settings.step : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    default:
      return (
        <Input
          id={id}
          type={
            question.type === "email"
              ? "email"
              : question.type === "date"
                ? "date"
                : question.type === "time"
                  ? "time"
                  : question.type === "phone"
                    ? "tel"
                    : "text"
          }
          value={text}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}
