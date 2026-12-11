"use client";

import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { checkboxText, isTicked } from "@/domains/forms/toggles";
import { cn } from "cn";
import { InlineText } from "./range-consent-inputs";

/**
 * Switch and checkbox (P1 spec 16, screens fields-01 and fields-02).
 */

/** A yes/no as one switch: a `button role="switch"`, 52 × 32, with the
 * whole label row tappable. Off is a real answer (false). */
export function SwitchInput({
  question,
  value,
  onChange,
  autoFocus,
  invalid,
}: {
  question: Extract<QuestionV1, { type: "yes_no" }>;
  value: unknown;
  onChange: (value: unknown) => void;
  autoFocus?: boolean;
  invalid?: boolean;
}) {
  const on = value === true;
  const label = question.settings.switchLabel?.trim() || question.label;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-invalid={invalid || undefined}
      autoFocus={autoFocus}
      data-fc="switch"
      onClick={() => onChange(!on)}
      className="fc-focus flex min-h-11 w-fit max-w-(--st-tile-max) items-center gap-3.5 rounded-(--st-tile-br) py-1.5 pe-2 text-left text-(length:--st-tile) text-(--st-text)"
    >
      <span
        aria-hidden
        className={cn(
          "relative inline-flex h-8 w-[52px] shrink-0 items-center rounded-full border transition-colors",
          on
            ? "border-(--st-primary) bg-(--st-primary)"
            : "border-(--st-line) bg-(--st-field)",
        )}
      >
        <span
          className={cn(
            "absolute top-[3px] size-6 rounded-full shadow-sm transition-[left]",
            on ? "left-[23px] bg-(--st-on-primary)" : "left-[3px] bg-(--st-muted)",
          )}
        />
      </span>
      <span>{label}</span>
    </button>
  );
}

/** One box to tick: a real checkbox, 24 px, in a 44 px tap area. Links
 * in the text open in a new tab and don't tick the box (a link inside a
 * label is its own control). Unticked is sent as false, which clears a
 * tick saved earlier. */
export function CheckboxInput({
  question,
  value,
  onChange,
  idPrefix,
  autoFocus,
  invalid,
}: {
  question: Extract<QuestionV1, { type: "checkbox" }>;
  value: unknown;
  onChange: (value: unknown) => void;
  idPrefix: string;
  autoFocus?: boolean;
  invalid?: boolean;
}) {
  const id = `${idPrefix}-box`;
  const ticked = isTicked(value);
  return (
    <label
      htmlFor={id}
      data-fc="checkbox"
      className="flex max-w-(--st-tile-max) cursor-pointer items-start gap-1 text-(length:--st-tile) leading-snug text-(--st-text)"
    >
      <span className="-m-2.5 me-0 grid size-11 shrink-0 place-items-center">
        <input
          id={id}
          type="checkbox"
          autoFocus={autoFocus}
          checked={ticked}
          aria-invalid={invalid || undefined}
          onChange={(e) => onChange(e.target.checked)}
          className="size-6 cursor-pointer accent-(--st-primary)"
        />
      </span>
      <span className="pt-0.5">
        {/* Required shows on the title, as on every question. */}
        <InlineText text={checkboxText(question)} />
      </span>
    </label>
  );
}
