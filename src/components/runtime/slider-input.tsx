"use client";

import { useEffect, useId, useRef, useState, type RefObject } from "react";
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
/** The typed-value box beside the track (w-32) and its gap (gap-3). */
const TYPE_BOX = 128 + 12;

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
  // Measured, so the bubble sits over the handle and the tick labels fit
  // (retest N-7). Before that (server render), the old estimates.
  const trackRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  const track = useWidth(trackRef);
  const bubble = useWidth(bubbleRef);
  const bubbleLeft =
    track > 0 && bubble > 0 ? bubblePosition(track, bubble, percent) : null;
  const tickLabels = Array.from({ length: steps + 1 }, (_, i) =>
    formatSliderValue(s, valueAt(s, i)),
  );
  const labelled = labelledTicks(tickLabels, track);

  return (
    <div className="flex flex-col gap-2" style={{ touchAction: "pan-y" }}>
      <div className="flex items-center gap-3">
        <div ref={trackRef} className="relative min-w-0 flex-1 pt-9">
          {s.showValue && (
            <span
              ref={bubbleRef}
              aria-hidden
              data-testid="slider-bubble"
              className={cn(
                "absolute top-0 rounded-(--st-cell-br) px-2 py-0.5 text-[15px] font-bold whitespace-nowrap tabular-nums",
                answered
                  ? "bg-(--st-primary) text-(--st-on-primary)"
                  : "border border-(--st-line) bg-(--st-field) text-(--st-muted)",
              )}
              style={
                bubbleLeft !== null
                  ? { left: bubbleLeft }
                  : {
                      left: `calc(${percent}% + ${(0.5 - percent / 100) * THUMB}px)`,
                      transform: `translateX(-${percent}%)`,
                    }
              }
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
          data-testid="slider-ticks"
          // Ticks under the handle's centre at each step: half a handle in.
          style={{
            paddingLeft: THUMB / 2,
            paddingRight: (s.typeable ? TYPE_BOX : 0) + THUMB / 2,
          }}
          className="flex justify-between text-[12px] text-(--st-muted)"
        >
          {tickLabels.map((label, i) => (
            <span
              key={i}
              className={cn(
                "flex w-0 flex-col gap-0.5",
                // The ends stay inside the track.
                i === 0 ? "items-start" : i === steps ? "items-end" : "items-center",
              )}
            >
              <span className="h-1.5 w-px bg-(--st-line)" />
              {labelled.has(i) && <span className="whitespace-nowrap">{label}</span>}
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

/** An element's width, kept up to date; 0 until measured. */
function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry)
        setWidth(entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

/** The bubble's left edge: centred over the handle, kept in the track. */
export function bubblePosition(track: number, bubble: number, percent: number): number {
  const centre = THUMB / 2 + (percent / 100) * (track - THUMB);
  return Math.max(0, Math.min(track - bubble, centre - bubble / 2));
}

/** Average width of a 12px label character, and the space between labels. */
const CHAR = 7;
const LABEL_GAP = 10;

/**
 * Which ticks get a label so none overlap on a track this wide (retest
 * N-7): every k-th, the first and the last always, the one before the
 * last dropped when it would crowd it. All of them until measured.
 */
export function labelledTicks(labels: readonly string[], track: number): Set<number> {
  const last = labels.length - 1;
  const all = new Set(labels.map((_, i) => i));
  if (track <= 0 || last <= 0) return all;
  const widest = Math.max(...labels.map((l) => l.length)) * CHAR + LABEL_GAP;
  const spacing = Math.max(1, track - THUMB) / last;
  const every = Math.max(1, Math.ceil(widest / spacing));
  if (every === 1) return all;
  const shown = new Set<number>([0, last]);
  for (let i = every; i < last; i += every) if (last - i >= every) shown.add(i);
  return shown;
}
