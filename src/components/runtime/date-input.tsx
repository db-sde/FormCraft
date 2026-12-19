"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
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
import { touchScreen } from "./autofocus";

type Parts = Record<DatePart, string>;
const EMPTY: Parts = { d: "", m: "", y: "" };
const LABELS: Record<DatePart, string> = { d: "Day", m: "Month", y: "Year" };
const HOLDERS: Record<DatePart, string> = { d: "DD", m: "MM", y: "YYYY" };
const LENGTH: Record<DatePart, number> = { d: 2, m: 2, y: 4 };
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const NAV = "grid size-9 place-items-center rounded-[8px] border border-(--st-text)";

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
  const touch = useSyncExternalStore(noSubscribe, touchScreen, () => false);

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

  // Phones and tablets (bug list HF-66): the device's own date picker,
  // which writes the date the way the phone is set to (not always
  // MM/DD/YYYY) and needs no typing. The answer is still ISO.
  if (touch) {
    const bounds = dateBounds(settings, todayIso());
    return (
      <div className="flex max-w-(--st-tile-max) flex-col">
        <label className="flex flex-col gap-1.5">
          <span className="sr-only">{question.label}</span>
          <input
            type="date"
            autoFocus={autoFocus}
            aria-invalid={invalid || undefined}
            value={whole ?? ""}
            min={bounds.min}
            max={bounds.max}
            onChange={(e) => {
              const iso = e.target.value;
              commit(iso && isRealDate(iso) ? split(iso) : EMPTY);
            }}
            className={cn(
              "h-14 w-full max-w-[260px] rounded-(--st-tile-br) border border-(--st-text) bg-(--st-field) px-3 text-[18px] font-semibold text-(--st-text) [color-scheme:light_dark] outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(--st-text)",
              invalid &&
                "border-[#b42318] bg-[color-mix(in_oklab,#b42318_6%,var(--st-field))]",
            )}
          />
        </label>
        <p aria-live="polite" className="mt-3 min-h-5 text-sm text-(--st-muted)">
          {whole ? readBack(whole, format) : ""}
        </p>
      </div>
    );
  }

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
                  "h-14 rounded-(--st-tile-br) border border-(--st-text) bg-(--st-field) p-0 text-center text-[22px] font-bold text-(--st-text) tabular-nums outline-none placeholder:font-medium placeholder:text-(--st-muted)/60 focus-visible:shadow-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(--st-text)",
                  part === "y"
                    ? "w-[104px] in-data-[mode=phone]:w-[88px] max-md:in-data-[mode=auto]:w-[88px]"
                    : "w-[72px] in-data-[mode=phone]:w-16 max-md:in-data-[mode=auto]:w-16",
                  invalid &&
                    "border-[#b42318] bg-[color-mix(in_oklab,#b42318_6%,var(--st-field))]",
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
            "ml-1.5 grid size-14 place-items-center rounded-(--st-tile-br) border border-(--st-text) bg-(--st-field) text-(--st-text) focus-visible:shadow-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(--st-text) in-data-[mode=phone]:w-[52px]",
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
  const { min, max } = dateBounds(rules, today);
  const start = value ?? (min && min > today ? min : today);
  const [focused, setFocused] = useState(() => firstPickable(start, 1) ?? start);
  const [chosen, setChosen] = useState(value);
  // The title opens month, then year, grids: a birth date is a few taps,
  // not decades of "previous month" (phone fixes P2-3).
  const [view, setView] = useState<"days" | "months" | "years">("days");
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

  // Focus follows the roving day (or the current month or year cell).
  useEffect(() => {
    const target = view === "days" ? `[data-day="${focused}"]` : `[data-cell="current"]`;
    dialog.current
      ?.querySelector<HTMLButtonElement>(target)
      ?.focus({ preventScroll: sheet });
  }, [focused, sheet, view]);

  const year = +focused.slice(0, 4);
  const month = +focused.slice(5, 7);
  /** The focused date moved to another month or year, on a day it can be picked. */
  function jumpTo(y: number, m: number) {
    const target = addMonths(focused, (y - year) * 12 + (m - month));
    const first = `${target.slice(0, 7)}-01`;
    const inMonth = (iso: string | null) => iso && iso.slice(0, 7) === first.slice(0, 7);
    const pick = isPickable(target, rules, today)
      ? target
      : [firstPickable(first, 1)].find(inMonth);
    setFocused(pick ?? target);
  }
  const monthOut = (y: number, m: number) => {
    const first = `${y}-${String(m).padStart(2, "0")}-01`;
    const last = addDays(addMonths(first, 1), -1);
    return (!!min && last < min) || (!!max && first > max);
  };
  const yearOut = (y: number) =>
    (!!min && `${y}-12-31` < min) || (!!max && `${y}-01-01` > max);
  const decade = year - (year % 12);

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
          // Out of the month or year grid first, then out of the calendar.
          if (view !== "days") setView("days");
          else onClose();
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
          ? "absolute inset-x-0 bottom-0 z-50 rounded-t-[20px] border-t border-(--st-text) px-4 pt-2.5 pb-[calc(20px+env(safe-area-inset-bottom))]"
          : "mt-2 w-[300px] rounded-[14px] border border-(--st-text) p-3.5 shadow-[3px_3px_0_var(--st-text)]",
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
          aria-label={
            view === "days"
              ? "Previous month"
              : view === "months"
                ? "Previous year"
                : "Previous years"
          }
          onClick={() =>
            view === "days"
              ? setFocused(addMonths(focused, -1))
              : jumpTo(year - (view === "months" ? 1 : 12), month)
          }
          className={NAV}
        >
          <ChevronLeft aria-hidden className="size-4" />
        </button>
        {view === "years" ? (
          <b id={titleId} aria-live="polite" className="text-[15px]">
            {decade} to {decade + 11}
          </b>
        ) : (
          <button
            type="button"
            id={titleId}
            aria-live="polite"
            title={view === "days" ? "Choose month and year" : "Choose year"}
            onClick={() => setView(view === "days" ? "months" : "years")}
            className="flex min-h-9 items-center gap-1 rounded-[8px] px-2 text-[15px] font-bold not-disabled:pointer-fine:hover:bg-(--st-hover)"
          >
            {view === "days" ? monthTitle(focused) : year}
            <ChevronDown aria-hidden className="size-4" />
          </button>
        )}
        <button
          type="button"
          aria-label={
            view === "days"
              ? "Next month"
              : view === "months"
                ? "Next year"
                : "Next years"
          }
          onClick={() =>
            view === "days"
              ? setFocused(addMonths(focused, 1))
              : jumpTo(year + (view === "months" ? 1 : 12), month)
          }
          className={NAV}
        >
          <ChevronRight aria-hidden className="size-4" />
        </button>
      </div>
      {view !== "days" && (
        <div
          role="group"
          aria-label={view === "months" ? `Months of ${year}` : "Years"}
          className="grid grid-cols-3 gap-1.5"
        >
          {(view === "months"
            ? MONTHS.map((name, i) => ({
                key: name,
                text: name,
                label: `${name} ${year}`,
                current: i + 1 === month,
                out: monthOut(year, i + 1),
                go: () => {
                  jumpTo(year, i + 1);
                  setView("days");
                },
              }))
            : Array.from({ length: 12 }, (_, i) => decade + i).map((y) => ({
                key: String(y),
                text: String(y),
                label: String(y),
                current: y === year,
                out: yearOut(y),
                go: () => {
                  jumpTo(y, month);
                  setView("months");
                },
              }))
          ).map((cell) => (
            <button
              key={cell.key}
              type="button"
              data-cell={cell.current ? "current" : undefined}
              aria-label={cell.label}
              aria-pressed={cell.current}
              disabled={cell.out}
              onClick={cell.go}
              className={cn(
                "h-11 rounded-[8px] text-sm font-medium outline-none focus-visible:outline-2 focus-visible:outline-(--st-text) disabled:cursor-not-allowed disabled:text-(--st-muted)/60",
                sheet && "h-12",
                "not-disabled:pointer-fine:hover:bg-(--st-hover)",
                cell.current &&
                  "bg-(--st-primary) font-bold text-(--st-on-primary) shadow-[inset_0_0_0_1.5px_var(--st-text)]",
              )}
            >
              {cell.text}
            </button>
          ))}
        </div>
      )}
      <table
        hidden={view !== "days"}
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
            className="h-12 flex-1 rounded-(--st-br) border border-(--st-text) font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!chosen}
            onClick={() => onPick(chosen)}
            className="h-12 flex-1 rounded-(--st-br) border border-(--st-text) bg-(--st-primary) font-semibold text-(--st-on-primary) disabled:opacity-55"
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

/**
 * The same date field for a date inside another question (a date range's
 * ends, a date and time's date), so every date in a form looks and works
 * alike (HF-66). `value` and `onChange` are a whole ISO date or "".
 */
export function DatePartInput({
  label,
  value,
  onChange,
  min,
  max,
  allowedDays,
  invalid,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  allowedDays?: number[];
  invalid?: boolean;
  autoFocus?: boolean;
}) {
  const question = {
    id: "date-part",
    type: "date",
    order: 0,
    label,
    settings: {
      ...(min ? { minDate: min } : {}),
      ...(max ? { maxDate: max } : {}),
      ...(allowedDays ? { allowedDays } : {}),
    },
  } as unknown as Extract<QuestionV1, { type: "date" }>;
  return (
    <DateInput
      question={question}
      value={value}
      onChange={(v) => onChange(typeof v === "string" && isRealDate(v) ? v : "")}
      invalid={invalid}
      autoFocus={autoFocus}
    />
  );
}
