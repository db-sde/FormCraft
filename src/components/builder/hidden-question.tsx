"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Braces, Calculator, EyeOff, Link2 } from "lucide-react";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { hiddenQuestionUses, type HiddenUse } from "@/domains/forms/hidden";
import { questionAnswerCountAction } from "@/app/(form)/forms/[id]/actions";
import { Switch } from "@/components/ui/switch";
import { SectionHead } from "./panel-ui";
import Link from "next/link";

/**
 * Hiding a question or page on the live form (P1 spec 10, screen
 * hide-01): the banner over the canvas, and the panel's "Show on the
 * live form" switch with everything the hidden question affects.
 */

const counts = new Map<string, number>();

/** How many answers the question has collected; null while loading. */
export function useAnswerCount(formId: string, questionId: string, enabled: boolean) {
  const key = `${formId}:${questionId}`;
  const [count, setCount] = useState<number | null>(counts.get(key) ?? null);
  useEffect(() => {
    if (!enabled || counts.has(key)) return;
    let live = true;
    questionAnswerCountAction(formId, questionId)
      .then((n) => {
        if (n === null) return;
        counts.set(key, n);
        if (live) setCount(n);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [enabled, formId, questionId, key]);
  return enabled ? (counts.get(key) ?? count) : null;
}

function answersText(count: number | null): string {
  if (count === 0) return "It has no answers yet.";
  if (count === null) return "Its answers stay in Responses and CSV.";
  return `Its ${count.toLocaleString()} answer${count === 1 ? "" : "s"} stay${
    count === 1 ? "s" : ""
  } in Responses and CSV.`;
}

/** Over the canvas while the selected question is hidden. */
export function HiddenBanner({
  formId,
  question,
  live,
  onPage,
  onShow,
}: {
  formId: string;
  question: QuestionV1;
  /** The live version already hides it. */
  live: boolean;
  /** Hidden with its page, not by itself. */
  onPage: boolean;
  onShow: () => void;
}) {
  const count = useAnswerCount(formId, question.id, true);
  return (
    <div
      role="status"
      data-testid="hidden-banner"
      className="flex w-full max-w-[860px] items-center gap-2.5 rounded-md border border-[#E8C46A] bg-[#FDF3D7] px-3.5 py-2.5 text-[13.5px] text-[#6B4E00]"
    >
      <EyeOff className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <b>{onPage ? "On a hidden page" : "Hidden on the live form"}</b>{" "}
        {live ? "now." : "from your next publish."} {answersText(count)}
      </span>
      {!onPage && (
        <button
          type="button"
          onClick={onShow}
          className="fc-focus shrink-0 rounded-full border border-[#C9A24A] bg-white px-3 py-1 text-[12.5px] font-semibold"
        >
          Show again
        </button>
      )}
    </div>
  );
}

function describeUse(use: HiddenUse): React.ReactNode {
  switch (use.kind) {
    case "rule":
      return (
        <>
          <b>{use.name}</b>{" "}
          {use.jumps
            ? "jumps here. While it's hidden, people go to the next question shown instead."
            : "uses this question. It will be skipped while the question is hidden."}
        </>
      );
    case "condition":
      return (
        <>
          <b>Question {use.number}</b> is shown or checked using this answer. While
          it&apos;s hidden, the answer counts as empty.
        </>
      );
    case "calculation":
      return (
        <>
          <b>{use.name}</b> counts it as unanswered (0 for numbers) while it&apos;s
          hidden.
        </>
      );
    case "pipe":
      return (
        <>
          <b>Recall in {use.where}</b>{" "}
          {use.fallback
            ? `shows its fallback text, “${use.fallback}”.`
            : "has no fallback, so it shows nothing."}
        </>
      );
    case "prefill":
      return (
        <>
          <b>Prefill</b> <code className="font-mono">?{use.key}=</code> is still accepted
          and saved as an answer.
        </>
      );
    case "required":
      return null;
  }
}

const ICONS: Record<HiddenUse["kind"], typeof AlertTriangle> = {
  rule: AlertTriangle,
  condition: AlertTriangle,
  calculation: Calculator,
  pipe: Braces,
  prefill: Link2,
  required: AlertTriangle,
};

/** "Show on the live form", at the top of the settings panel. */
export function HiddenSection({
  schema,
  question,
  onPage,
  numberOf,
  onToggle,
  repeatsHref,
}: {
  schema: FormSchemaV1;
  question: QuestionV1;
  /** Duplicate blocking matches on this question (P1 spec 8): where to
   * pick another. */
  repeatsHref?: string;
  /** Hidden with its page, not by itself. */
  onPage: boolean;
  numberOf: (id: string) => string;
  onToggle: () => void;
}) {
  const hidden = question.hiddenFromRespondents === true || onPage;
  const uses = hidden ? hiddenQuestionUses(schema, question.id, numberOf) : [];
  const listed = uses.filter((u) => u.kind !== "required");
  const repeats = hidden && repeatsHref !== undefined;
  const page = question.type === "page_break";
  return (
    <div className="col-span-full flex flex-col gap-2 border-b pb-3.5">
      <label className="flex items-center gap-2.5 text-[14px] font-semibold">
        <Switch
          checked={!question.hiddenFromRespondents}
          disabled={onPage && !question.hiddenFromRespondents}
          onCheckedChange={onToggle}
          aria-label={page ? "Show this page on the live form" : "Show on the live form"}
        />
        <span className="flex-1">
          {page ? "Show this page" : "Show on the live form"}
        </span>
        {hidden && <EyeOff className="text-muted-foreground size-4" aria-hidden />}
      </label>
      <p className="text-muted-foreground text-[12.5px] leading-snug">
        {onPage && !question.hiddenFromRespondents
          ? "Its page is hidden. Show the page again to bring it back."
          : page
            ? "Turn off to take every question on this page off the form without deleting them. Turn back on any time."
            : "Turn off to take it off the form without deleting it. Turn back on any time."}
      </p>
      {(listed.length > 0 || repeats) && (
        <>
          <SectionHead>Used elsewhere</SectionHead>
          <ul className="flex flex-col gap-2" data-testid="hidden-uses">
            {repeats && (
              <li className="flex gap-2 rounded-md bg-[#FDF3D7] px-3 py-2.5 text-[12.5px] leading-snug text-[#6B4E00]">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>
                  <b>Duplicate blocking</b> matches on this question, so nobody is checked
                  while it&apos;s hidden.{" "}
                  <Link href={repeatsHref} className="underline underline-offset-2">
                    Pick another question
                  </Link>
                  .
                </span>
              </li>
            )}
            {listed.map((use, i) => {
              const Icon = ICONS[use.kind];
              const warn = use.kind === "rule" || use.kind === "condition";
              return (
                <li
                  key={i}
                  className={
                    warn
                      ? "flex gap-2 rounded-md bg-[#FDF3D7] px-3 py-2.5 text-[12.5px] leading-snug text-[#6B4E00]"
                      : "bg-hover-wash flex gap-2 rounded-md px-3 py-2.5 text-[12.5px] leading-snug"
                  }
                >
                  <Icon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  <span>{describeUse(use)}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {hidden && uses.some((u) => u.kind === "required") && (
        <p className="text-[12.5px]">
          <b>Required</b>{" "}
          <span className="text-muted-foreground">
            is ignored while it&apos;s hidden, so nobody gets stuck.
          </span>
        </p>
      )}
    </div>
  );
}
