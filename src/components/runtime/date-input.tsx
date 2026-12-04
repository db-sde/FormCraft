"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import {
  addDays,
  addMonths,
  dateBounds,
  formatForLocale,
  isPickable,
  isRealDate,
  monthGrid,
  monthTitle,
  PART_ORDER,
  parsePastedDate,
  readBack,
  todayIso,
  WEEKDAYS,
  weekdayOf,
  type DateFormat,
  type DatePart,
} from "@/domains/forms/date-question";
import { cn } from "cn";

type Parts = Record<DatePart, string>;
const EMPTY: Parts = { d: "", m: "", y: "" };
const LABELS: Record<DatePart, string> = { d: "Day", m: "Month", y: "Year" };
const HOLDERS: Record<DatePart, string> = { d: "DD", m: "MM", y: "YYYY" };
const LENGTH: Record<DatePart, number> = { d: 2, m: 2, y: 4 };

function split(value: unknown): Parts {
  if (typeof value !== "string") return EMPTY;
  const [y = "", m = "", d = ""] = value.split("-");
  return { y, m, d };
}

/** What the boxes hold, as the answer: ISO once whole, undefined when empty. */
function join(p: Parts): string | undefined {
  if (!p.d && !p.m && !p.y) return undefined;
  return `${p.y}-${p.m}-${p.d}`;
}

const noSubscribe = () => () => {};

/** Older forms have no format: they follow the respondent's region. */
function useFormat(format: DateFormat | undefined): DateFormat {
  const fromBrowser = useSyncExternalStore(
    noSubscribe,
    () => formatForLocale(navigator.language),
    () => "DMY" as const,
  );
  return format ?? fromBrowser;
}

/** Phone-sized stage: the calendar opens as a bottom sheet. */
function isPhoneStage(el: HTMLElement | null): boolean {
  const mode = el?.closest<HTMLElement>("[data-mode]")?.dataset.mode;
  if (mode === "phone") return true;
  return mode === "auto" && window.matchMedia("(max-width: 767px)").matches;
}

/**
 * Date (question types §6): three typed boxes in the creator's order,
 * a calendar from a real button (a popover; a bottom sheet on phones)
 * and a read-back in words, so 03/04 can't be misread. Digits jump
 * forward; `/ . -` and → move on; Backspace in an empty box goes back;
 * a pasted date fills all three.
 */
export function DateInput({
  question,
  value,
  onChange,
  invalid,
  autoFocus,
}: {
  question: Extract<QuestionV1, { type: "date" }>;
  value: unknown;
  onChange: (value: unknown) => void;
  invalid?: boolean;
  autoFocus?: boolean;
}) {
  const settings = question.settings;
  const format = useFormat(settings.format);
  const order = PART_ORDER[format];
  const separator = settings.separator ?? "/";
  const [parts, setParts] = useState<Parts>(() => split(value));
  const [open, setOpen] = useState(false);
  /** The stage a phone's bottom sheet covers; null for the popover. */
  const [sheet, setSheet] = useState<HTMLElement | null>(null);
  const boxes = useRef<Partial<Record<DatePart, HTMLInputElement | null>>>({});
  const button = useRef<HTMLButtonElement>(null);
  const groupId = useId();

  // An answer set from outside (going back, a prefill) shows in the boxes.
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (typeof value === "string" && value !== join(parts) && isRealDate(value))
      setParts(split(value));
    if (value === undefined && join(parts) !== undefined) setParts(EMPTY);
  }

  // Handlers read the boxes from here: when a full box moves focus on,
  // its blur runs inside the same event, before React re-renders.
  const latest = useRef(parts);
  useEffect(() => {
    latest.current = parts;
  }, [parts]);

  function commit(patch: Partial<Parts>) {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setParts(next);
    onChange(join(next));
  }

  function focusPart(part: DatePart | undefined) {
    if (!part) return;
    const el = boxes.current[part];
    el?.focus();
    el?.select();
  }

  /** "4" in Day can't start a longer day: it's 04, and on to the next box. */
  function pad(part: DatePart, raw: string): string {
    if (part !== "y" && raw.length === 1 && raw !== "0") return `0${raw}`;
    return raw;
  }

  function type(part: DatePart, raw: string) {
    const digits = raw.replace(/\D/g, "").slice(0, LENGTH[part]);
    let next = digits;
    const lone = digits.length === 1 ? +digits : -1;
    const done =
      digits.length === LENGTH[part] ||
      (part === "d" && lone > 3) ||
      (part === "m" && lone > 1);
    if (done && digits.length === 1) next = `0${digits}`;
    commit({ [part]: next });
    if (done) focusPart(order[order.indexOf(part) + 1]);
  }

  const complete = join(parts);
  const whole = complete && isRealDate(complete) ? complete : null;

  function pick(iso: string | null) {
    commit(iso ? split(iso) : EMPTY);
    setOpen(false);
    button.current?.focus();
  }

  return (
    <div className="flex max-w-(--st-tile-max) flex-col">
      <div
        role="group"
        aria-labelledby={`${groupId}-label`}
        className="flex flex-wrap items-end gap-2.5 in-data-[mode=phone]:gap-1.5 max-md:in-data-[mode=auto]:gap-1.5"
      >
        <span id={`${groupId}-label`} className="sr-only">
          {question.label}
        </span>
        {order.map((part, i) => (
          <div key={part} className="flex items-end gap-2.5 in-data-[mode=phone]:gap-1.5">
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-bold tracking-[.04em] text-(--st-muted) uppercase">
                {LABELS[part]}
              </span>
              <input
                ref={(el) => {
                  boxes.current[part] = el;
                }}
                autoFocus={autoFocus && i === 0}
                inputMode="numeric"
                autoComplete="off"
                maxLength={LENGTH[part]}
                placeholder={HOLDERS[part]}
                aria-invalid={invalid || undefined}
                value={parts[part]}
                onChange={(e) => type(part, e.target.value)}
                onBlur={() => {
                  const now = latest.current[part];
                  const padded = pad(part, now);
                  if (padded !== now) commit({ [part]: padded });
                }}
                onKeyDown={(e) => {
                  const el = e.currentTarget;
                  const atEnd = el.selectionStart === el.value.length;
                  if (
                    ["/", ".", "-"].includes(e.key) ||
                    (e.key === "ArrowRight" && atEnd)
                  ) {
                    e.preventDefault();
                    const now = latest.current[part];
                    const padded = pad(part, now);
                    if (padded !== now) commit({ [part]: padded });
                    focusPart(order[i + 1]);
                  } else if (
                    (e.key === "Backspace" && !el.value) ||
                    (e.key === "ArrowLeft" && el.selectionStart === 0)
                  ) {
                    e.preventDefault();
                    focusPart(order[i - 1]);
                  }
                }}
                onPaste={(e) => {
                  const pasted = parsePastedDate(e.clipboardData.getData("text"), format);
                  if (!pasted) return;
                  e.preventDefault();
                  commit(pasted);
                  focusPart(order[2]);
                }}
                className={cn(
                  "h-14 rounded-(--st-tile-br) border-[1.5px] border-(--st-text) bg-(--st-field) p-0 text-center text-[22px] font-bold text-(--st-text) tabular-nums outline-none placeholder:font-medium placeholder:text-(--st-muted)/60 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(--st-text)",
                  part === "y"
                    ? "w-[104px] in-data-[mode=phone]:w-[88px] max-md:in-data-[mode=auto]:w-[88px]"
                    : "w-[72px] in-data-[mode=phone]:w-16 max-md:in-data-[mode=auto]:w-16",
                  invalid &&
                    "border-[#c8372d] bg-[color-mix(in_oklab,#c8372d_6%,var(--st-field))]",
                )}
              />
            </label>
            {i < 2 && (
              <span aria-hidden className="pb-3.5 text-2xl text-(--st-muted)">
                {separator}
              </span>
            )}
          </div>
        ))}
        <button
          ref={button}
          type="button"
          aria-label="Choose a date from a calendar"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => {
            setSheet(
              isPhoneStage(button.current)
                ? (button.current?.closest<HTMLElement>(".fc-stage") ?? null)
                : null,
            );
            setOpen((o) => !o);
          }}
          className={cn(
            "ml-1.5 grid size-14 place-items-center rounded-(--st-tile-br) border-[1.5px] border-(--st-text) bg-(--st-field) text-(--st-text) focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(--st-text) in-data-[mode=phone]:w-[52px]",
            open &&
              "bg-(--st-primary) text-(--st-on-primary) shadow-[2px_2px_0_var(--st-text)]",
          )}
        >
          <Calendar aria-hidden className="size-[22px]" />
        </button>
      </div>
      <p aria-live="polite" className="mt-3 min-h-5 text-sm text-(--st-muted)">
        {whole ? readBack(whole, format) : ""}
      </p>
      {open && (
        <CalendarDialog
          value={whole}
          rules={{ ...settings, format }}
          sheet={sheet}
          anchor={button}
          onPick={pick}
          onClose={() => {
            setOpen(false);
            button.current?.focus();
          }}
        />
      )}
    </div>
  );
}

type Rules = Extract<QuestionV1, { type: "date" }>["settings"] & { format: DateFormat };

/**
 * The WAI-ARIA date picker dialog: arrows move by day and week, PageUp /
 * PageDown by month, Home / End to the week's ends, Enter picks, Esc
 * closes and returns focus to the calendar button. Days that can't be
 * picked are struck through and skipped.
 */
function CalendarDialog({
  value,
  rules,
  sheet: stage,
  anchor,
  onPick,
  onClose,
}: {
  value: string | null;
  rules: Rules;
  /** The stage to cover with a bottom sheet; null for a popover. */
  sheet: HTMLElement | null;
  anchor: React.RefObject<HTMLButtonElement | null>;
  onPick: (iso: string | null) => void;
  onClose: () => void;
}) {
  const sheet = stage !== null;
  const today = todayIso();
  const { min } = dateBounds(rules, today);
  const start = value ?? (min && min > today ? min : today);
  const [focused, setFocused] = useState(() => firstPickable(start, 1) ?? start);
  const [chosen, setChosen] = useState(value);
  const dialog = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const weekStart = rules.weekStart === "sun" ? 0 : 1;
  const heads = Array.from({ length: 7 }, (_, i) => WEEKDAYS[(weekStart + i) % 7]);

  function firstPickable(from: string, step: number): string | null {
    let day = from;
    for (let i = 0; i < 400; i++) {
      if (isPickable(day, rules, today)) return day;
      day = addDays(day, step);
    }
    return null;
  }

  // Focus follows the roving day.
  useEffect(() => {
    dialog.current
      ?.querySelector<HTMLButtonElement>(`[data-day="${focused}"]`)
      ?.focus({ preventScroll: sheet });
  }, [focused, sheet]);

  // A click outside the popover closes it (the sheet has its scrim).
  useEffect(() => {
    if (sheet) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!dialog.current?.contains(t) && !anchor.current?.contains(t)) onClose();
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [sheet, anchor, onClose]);

  function move(e: React.KeyboardEvent) {
    const intoWeek = (weekdayOf(focused) - weekStart + 7) % 7;
    const steps: Record<string, () => [string, number]> = {
      ArrowLeft: () => [addDays(focused, -1), -1],
      ArrowRight: () => [addDays(focused, 1), 1],
      ArrowUp: () => [addDays(focused, -7), -7],
      ArrowDown: () => [addDays(focused, 7), 7],
      PageUp: () => [addMonths(focused, -1), -1],
      PageDown: () => [addMonths(focused, 1), 1],
      Home: () => [addDays(focused, -intoWeek), -1],
      End: () => [addDays(focused, 6 - intoWeek), 1],
    };
    const step = steps[e.key];
    if (!step) return;
    e.preventDefault();
    const [target, dir] = step();
    const next = firstPickable(target, dir > 0 ? 1 : -1);
    if (next) setFocused(next);
  }

  function choose(iso: string) {
    if (sheet) setChosen(iso);
    else onPick(iso);
  }

  const weeks = monthGrid(focused, rules.weekStart);
  const body = (
    <div
      ref={dialog}
      role="dialog"
      aria-modal={sheet || undefined}
      aria-labelledby={titleId}
      onKeyDown={(e) => {
        // The form's own keys (Enter moves on, letters pick) stay out of it.
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
        if (e.key === "Tab") {
          const all = Array.from(
            dialog.current?.querySelectorAll<HTMLElement>(
              "button:not([disabled]):not([tabindex='-1'])",
            ) ?? [],
          );
          const first = all[0];
          const last = all[all.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last?.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first?.focus();
          }
        }
      }}
      className={cn(
        "bg-(--st-field) text-(--st-text)",
        sheet
          ? "absolute inset-x-0 bottom-0 z-50 rounded-t-[20px] border-t-[1.5px] border-(--st-text) px-4 pt-2.5 pb-[calc(20px+env(safe-area-inset-bottom))]"
          : "mt-2 w-[300px] rounded-[14px] border-[1.5px] border-(--st-text) p-3.5 shadow-[3px_3px_0_var(--st-text)]",
      )}
    >
      {sheet && (
        <div
          aria-hidden
          className="mx-auto mb-3 h-[5px] w-10 rounded-full bg-(--st-line)"
        />
      )}
      <div className="mb-2.5 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => setFocused(addMonths(focused, -1))}
          className="grid size-9 place-items-center rounded-[8px] border-[1.5px] border-(--st-text)"
        >
          <ChevronLeft aria-hidden className="size-4" />
        </button>
        <b id={titleId} aria-live="polite" className="text-[15px]">
          {monthTitle(focused)}
        </b>
        <button
          type="button"
          aria-label="Next month"
          onClick={() => setFocused(addMonths(focused, 1))}
          className="grid size-9 place-items-center rounded-[8px] border-[1.5px] border-(--st-text)"
        >
          <ChevronRight aria-hidden className="size-4" />
        </button>
      </div>
      <table
        role="grid"
        aria-labelledby={titleId}
        className="w-full border-separate border-spacing-1 text-center"
        onKeyDown={move}
      >
        <thead>
          <tr>
            {heads.map((h) => (
              <th
                key={h}
                scope="col"
                abbr={h}
                className="py-1 text-[11px] font-bold text-(--st-muted)"
              >
                {h.slice(0, 2)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, w) => (
            <tr key={w}>
              {week.map((iso, i) =>
                iso ? (
                  <td
                    key={iso}
                    className="p-0"
                    aria-selected={iso === (sheet ? chosen : value)}
                  >
                    <button
                      type="button"
                      data-day={iso}
                      tabIndex={iso === focused ? 0 : -1}
                      disabled={!isPickable(iso, rules, today)}
                      aria-current={iso === today ? "date" : undefined}
                      aria-label={readBack(iso, rules.format)}
                      onClick={() => choose(iso)}
                      onFocus={() => setFocused(iso)}
                      className={cn(
                        "h-9 w-full rounded-[8px] text-sm font-medium outline-none focus-visible:outline-2 focus-visible:outline-(--st-text) disabled:cursor-not-allowed disabled:text-(--st-muted)/60 disabled:line-through",
                        sheet && "h-[42px]",
                        "not-disabled:pointer-fine:hover:bg-(--st-hover)",
                        iso === today && "shadow-[inset_0_0_0_1.5px_var(--st-text)]",
                        iso === (sheet ? chosen : value) &&
                          "bg-(--st-primary) font-bold text-(--st-on-primary) shadow-[inset_0_0_0_1.5px_var(--st-text)]",
                      )}
                    >
                      {+iso.slice(8)}
                    </button>
                  </td>
                ) : (
                  <td key={`pad-${w}-${i}`} />
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {sheet ? (
        <div className="mt-3.5 flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-12 flex-1 rounded-(--st-br) border-[1.5px] border-(--st-text) font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!chosen}
            onClick={() => onPick(chosen)}
            className="h-12 flex-1 rounded-(--st-br) border-[1.5px] border-(--st-text) bg-(--st-primary) font-semibold text-(--st-on-primary) disabled:opacity-55"
          >
            Use this date
          </button>
        </div>
      ) : (
        <div className="mt-2.5 flex justify-between text-[13px]">
          <button
            type="button"
            onClick={() => onPick(null)}
            className="font-bold underline"
          >
            Clear
          </button>
          <button type="button" onClick={onClose} className="font-bold underline">
            Close
          </button>
        </div>
      )}
    </div>
  );

  if (!stage) return body;
  // The sheet sits over the whole stage, not just the question's box.
  return createPortal(
    <>
      <div
        aria-hidden
        onClick={onClose}
        className="absolute inset-0 z-40 bg-[rgba(30,26,22,.35)]"
      />
      {body}
    </>,
    stage,
  );
}
