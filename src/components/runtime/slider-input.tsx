"use client";

import { useId, useState } from "react";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import {
  formatSliderValue,
  pageStep,
  positions,
  SLIDER_TICKS_UP_TO,
  snap,
  stepCount,
  valueAt,
} from "@/domains/forms/slider";
import { cn } from "cn";
import { sliderRestingValue } from "@/domains/forms/defaults";

type SliderQuestion = Extract<QuestionV1, { type: "slider" }>;

/** Desktop handle size, for keeping the value bubble over the handle. */
const THUMB = 28;

/**
 * The slider (P1 spec 4, screens slider-02 and slider-m1), on a native
 * `<input type="range">` for keyboard and screen readers. Untouched, it
 * has no answer: the handle sits greyed at its start (or the middle)
 * with "Drag to choose" until it's moved, tapped, typed into or moved
 * with a key.
 */
export function SliderInput({
  question,
  value,
  onChange,
  autoFocus,
  invalid,
  idPrefix,
}: {
  question: SliderQuestion;
  value: unknown;
  onChange: (value: unknown) => void;
  autoFocus?: boolean;
  invalid?: boolean;
  idPrefix: string;
}) {
  const s = question.settings;
  const answered = typeof value === "number" && Number.isFinite(value);
  // A "suggest" default (spec 15; the starting position of spec 4).
  const start = sliderRestingValue(question);
  const resting = start !== null ? start : snap(s, (s.min + s.max) / 2);
  const current = answered ? (value as number) : resting;
  const steps = stepCount(s) ?? 1;
  const percent = s.max > s.min ? ((current - s.min) / (s.max - s.min)) * 100 : 0;
  const shown = formatSliderValue(s, current);
  const hintId = useId();
  const [typed, setTyped] = useState<string | null>(null);

  const commit = (n: number) => onChange(snap(s, n));

  return (
    <div className="flex flex-col gap-2" style={{ touchAction: "pan-y" }}>
      <div className="flex items-center gap-3">
        <div className="relative min-w-0 flex-1 pt-9">
          {s.showValue && (
            <span
              aria-hidden
              data-testid="slider-bubble"
              className={cn(
                "absolute top-0 rounded-(--st-cell-br) px-2 py-0.5 text-[15px] font-bold whitespace-nowrap tabular-nums",
                answered
                  ? "bg-(--st-primary) text-(--st-on-primary)"
                  : "border border-(--st-line) bg-(--st-field) text-(--st-muted)",
              )}
              style={{
                left: `calc(${percent}% + ${(0.5 - percent / 100) * THUMB}px)`,
                transform: `translateX(-${percent}%)`,
              }}
            >
              {answered || start !== null ? shown : "Drag to choose"}
            </span>
          )}
          <input
            id={`${idPrefix}-slider`}
            type="range"
            autoFocus={autoFocus}
            min={s.min}
            max={s.max}
            step={s.step}
            value={current}
            aria-label={question.label}
            aria-valuetext={answered ? shown : `Not chosen yet. ${shown}`}
            aria-describedby={!answered && question.required ? hintId : undefined}
            aria-invalid={invalid || undefined}
            data-untouched={!answered || undefined}
            className="hk-slider block w-full"
            style={{ "--fill": `${percent}%` } as React.CSSProperties}
            onChange={(e) => commit(e.target.valueAsNumber)}
            // A tap on the handle where it already sits still counts.
            onPointerUp={(e) => {
              if (!answered) commit((e.target as HTMLInputElement).valueAsNumber);
            }}
            onKeyDown={(e) => {
              const k = Math.round((current - s.min) / s.step);
              let next: number | null = null;
              if (e.key === "Home") next = s.min;
              else if (e.key === "End") next = s.max;
              else if (e.key === "PageUp") next = current + pageStep(s);
              else if (e.key === "PageDown") next = current - pageStep(s);
              else if (!answered && (e.key === "ArrowRight" || e.key === "ArrowUp"))
                next = valueAt(s, Math.min(steps, k + 1));
              else if (!answered && (e.key === "ArrowLeft" || e.key === "ArrowDown"))
                next = valueAt(s, Math.max(0, k - 1));
              if (next === null) return;
              e.preventDefault();
              commit(next);
            }}
          />
        </div>
        {s.typeable && (
          <input
            type="number"
            inputMode="decimal"
            aria-label={`${question.label}: type the value`}
            className="h-11 w-32 shrink-0 rounded-(--st-cell-br) border border-(--st-line) bg-(--st-field) px-2.5 text-base tabular-nums"
            min={s.min}
            max={s.max}
            step={s.step}
            value={typed ?? (answered ? String(value) : "")}
            placeholder={String(resting)}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={() => {
              if (typed !== null && typed.trim() !== "" && Number.isFinite(Number(typed)))
                commit(Number(typed));
              setTyped(null);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || typed === null) return;
              if (typed.trim() !== "" && Number.isFinite(Number(typed))) {
                // Take the value now; Enter then moves on as usual.
                commit(Number(typed));
              }
              setTyped(null);
            }}
          />
        )}
      </div>
      {(positions(s) ?? 0) <= SLIDER_TICKS_UP_TO ? (
        <div
          aria-hidden
          className="flex justify-between px-[13px] text-[12px] text-(--st-muted)"
        >
          {Array.from({ length: steps + 1 }, (_, i) => (
            <span key={i} className="flex w-0 flex-col items-center gap-0.5">
              <span className="h-1.5 w-px bg-(--st-line)" />
              <span className="whitespace-nowrap">
                {formatSliderValue(s, valueAt(s, i))}
              </span>
            </span>
          ))}
        </div>
      ) : null}
      <div
        aria-hidden
        className="flex justify-between gap-4 text-[13px] text-(--st-muted)"
      >
        <span className="flex flex-col">
          {(positions(s) ?? 0) > SLIDER_TICKS_UP_TO && (
            <b className="text-(--st-text)">{formatSliderValue(s, s.min)}</b>
          )}
          {s.leftLabel}
        </span>
        <span className="flex flex-col text-right">
          {(positions(s) ?? 0) > SLIDER_TICKS_UP_TO && (
            <b className="text-(--st-text)">{formatSliderValue(s, s.max)}</b>
          )}
          {s.rightLabel}
        </span>
      </div>
      {!answered && question.required && (
        <p id={hintId} className="text-[13px] text-(--st-muted)">
          Move the slider to choose a value.
        </p>
      )}
    </div>
  );
}
