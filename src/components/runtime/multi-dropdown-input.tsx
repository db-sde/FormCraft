"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { OTHER_PREFIX } from "@/domains/logic";
import { cn } from "cn";
import { useOptionStates } from "./option-limits";

/**
 * The multi-select dropdown (P1 spec 16, screens fields-02 and fields-m1):
 * a multiple-choice question shown as a box of picked chips with a list
 * that opens below it, with a search box and a checkbox per choice.
 * Picking doesn't close the list. On a phone the list is a bottom sheet
 * with a sticky "Done · 2 picked".
 *
 * ARIA: the box is a combobox controlling a listbox with
 * aria-multiselectable; a polite live region says how many are picked.
 */

type Question = Extract<QuestionV1, { type: "multi_select" }>;

const OTHER_ID = "__other__";
/** The stage a phone's bottom sheet covers (as the date picker's does),
 * or null for the list below the box. */
function phoneStage(from: HTMLElement | null): HTMLElement | null {
  const mode = from?.closest<HTMLElement>("[data-mode]")?.dataset.mode;
  const phone =
    mode === "phone" ||
    (mode === "auto" && window.matchMedia("(max-width: 767px)").matches);
  return phone ? (from?.closest<HTMLElement>(".fc-stage") ?? null) : null;
}

export function MultiDropdownInput({
  question,
  value,
  onChange,
  autoFocus,
  invalid,
}: {
  question: Question;
  value: unknown;
  onChange: (value: unknown) => void;
  autoFocus?: boolean;
  invalid?: boolean;
}) {
  const s = question.settings;
  const selected = useMemo(
    () =>
      (Array.isArray(value)
        ? (value as unknown[]).filter((v) => typeof v === "string")
        : []) as string[],
    [value],
  );
  const otherEntry = selected.find((v) => v.startsWith(OTHER_PREFIX));
  const options = useMemo(() => {
    const list = s.options.map((o) => ({
      id: o.id,
      label: o.label || "Untitled option",
    }));
    if (s.sort === "az")
      list.sort((a, b) =>
        a.label.localeCompare(b.label, undefined, { sensitivity: "base" }),
      );
    if (s.allowOther) list.push({ id: OTHER_ID, label: s.otherLabel || "Other" });
    return list;
  }, [s.options, s.sort, s.allowOther, s.otherLabel]);
  const labelOf = (v: string) =>
    v.startsWith(OTHER_PREFIX)
      ? `Other${v.length > OTHER_PREFIX.length ? `: ${v.slice(OTHER_PREFIX.length)}` : ""}`
      : (options.find((o) => o.id === v)?.label ?? v);
  const searchable = s.search ?? s.options.length > 8;
  const max = s.maxSelections;
  const count = selected.length;

  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<HTMLElement | null>(null);
  const sheet = stage !== null;
  const [filter, setFilter] = useState("");
  const [active, setActive] = useState(0);
  const [limitHit, setLimitHit] = useState(false);
  const id = useId();
  const listId = `${id}-list`;
  const rootRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLInputElement & HTMLButtonElement>(null);
  const otherRef = useRef<HTMLInputElement>(null);

  // Limits per option (P2 spec 12): full ones can't be picked, or hide.
  const { stateOf } = useOptionStates(question);
  // A long list from a sheet (P2 spec 11) shows the first 200 matches:
  // typing narrows it.
  const visible = options
    .filter(
      (o) =>
        o.label.toLowerCase().includes(filter.trim().toLowerCase()) &&
        (!stateOf(o.id).hidden || selected.includes(o.id)),
    )
    .slice(0, 200);
  const isPicked = (optionId: string) =>
    optionId === OTHER_ID ? otherEntry !== undefined : selected.includes(optionId);

  function toggle(optionId: string) {
    if (isPicked(optionId)) {
      setLimitHit(false);
      onChange(
        optionId === OTHER_ID
          ? selected.filter((v) => v !== otherEntry)
          : selected.filter((v) => v !== optionId),
      );
      return;
    }
    if (stateOf(optionId).full) return;
    // A fourth pick with a maximum of 3 is stopped and explained.
    if (max !== undefined && count >= max) {
      setLimitHit(true);
      return;
    }
    setLimitHit(false);
    onChange([...selected, optionId === OTHER_ID ? OTHER_PREFIX : optionId]);
    if (optionId === OTHER_ID) setTimeout(() => otherRef.current?.focus(), 0);
  }

  function openList() {
    if (open) return;
    setStage(phoneStage(rootRef.current));
    setOpen(true);
    setActive(0);
  }
  function close(focusBox = true) {
    setOpen(false);
    setFilter("");
    setLimitHit(false);
    if (focusBox) boxRef.current?.focus();
  }

  // Clicking away closes the list (not the sheet: it has its own Done).
  useEffect(() => {
    if (!open || sheet) return;
    function away(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) close(false);
    }
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  });

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) openList();
      else setActive((i) => Math.min(visible.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" || (e.key === " " && !searchable)) {
      // Picking, not "next question".
      if (!open) return;
      e.preventDefault();
      if (visible[active]) toggle(visible[active].id);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Backspace" && filter === "" && selected.length > 0) {
      onChange(selected.slice(0, -1));
    }
  }

  const summary =
    count === 0
      ? "None picked"
      : `${count} picked${max !== undefined ? ` of up to ${max}` : ""}`;
  const limitText = max !== undefined ? `Pick up to ${max}` : "";
  const placeholder =
    s.placeholder?.trim() ||
    (count
      ? searchable
        ? "Search or pick more"
        : "Pick more"
      : searchable
        ? "Search or pick"
        : "Choose");

  const optionRows = (big: boolean) =>
    visible.map((o, i) => {
      const picked = isPicked(o.id);
      const places = stateOf(o.id);
      const blocked = !picked && ((max !== undefined && count >= max) || places.full);
      return (
        <li
          key={o.id}
          id={`${listId}-${o.id}`}
          role="option"
          aria-selected={picked}
          aria-disabled={blocked || undefined}
          onMouseEnter={() => setActive(i)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => toggle(o.id)}
          className={cn(
            "flex cursor-pointer items-center gap-3 text-(--st-text)",
            big
              ? "min-h-12 rounded-(--st-tile-br) border px-3.5 py-2.5 text-base"
              : "min-h-10 rounded-[6px] px-2.5 py-2 text-[14.5px]",
            big &&
              (picked
                ? "border-transparent bg-(--st-hover) font-semibold"
                : "border-(--st-line)"),
            !big && i === active && "bg-(--st-hover)",
            blocked && "opacity-55",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "grid size-[22px] shrink-0 place-items-center rounded-[5px] border",
              picked
                ? "border-(--st-primary) bg-(--st-primary) text-(--st-on-primary)"
                : "border-(--st-line) bg-(--st-field-solid,white)",
            )}
          >
            {picked && <Check className="size-3.5" strokeWidth={3} />}
          </span>
          <span className="flex-1">{o.label}</span>
          {places.full ? (
            <span className="shrink-0 text-[13px] font-semibold text-(--st-muted)">
              {places.leftLabel ?? "Full"}
            </span>
          ) : places.leftLabel ? (
            <span className="shrink-0 text-[13px] font-semibold text-(--st-primary-ink)">
              {places.leftLabel}
            </span>
          ) : null}
        </li>
      );
    });

  const searchBox = (big: boolean) => (
    <label
      className={cn(
        "flex items-center gap-2 text-(--st-muted)",
        big
          ? "rounded-(--st-tile-br) border border-(--st-line) px-3.5 py-2.5"
          : "border-b border-(--st-line) px-3.5 py-2.5 text-sm",
      )}
    >
      <Search aria-hidden className="size-[16px]" />
      <input
        autoFocus
        value={filter}
        placeholder="Search"
        aria-label="Search the choices"
        aria-controls={listId}
        aria-activedescendant={
          visible[active] ? `${listId}-${visible[active].id}` : undefined
        }
        onChange={(e) => {
          setFilter(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        // 16 px so iOS doesn't zoom in.
        className="min-w-0 flex-1 bg-transparent text-base text-(--st-text) outline-none placeholder:text-(--st-muted) focus-visible:shadow-none"
      />
    </label>
  );

  return (
    <div
      ref={rootRef}
      className="relative flex max-w-(--st-tile-max) flex-col gap-2"
      data-fc="multi-dropdown"
    >
      <div
        onClick={() => {
          openList();
          boxRef.current?.focus();
        }}
        className={cn(
          "flex min-h-(--st-btn-h) w-full cursor-text flex-wrap items-center gap-1.5 rounded-(--st-tile-br) border bg-(--st-field) py-1.5 ps-2 pe-3",
          open
            ? "border-(--st-primary)"
            : invalid
              ? "border-(--st-error,#c0392b)"
              : "border-(--st-line)",
        )}
      >
        {selected.map((v) => (
          <span
            key={v}
            className="inline-flex items-center gap-1 rounded-[6px] bg-(--st-hover) py-1 ps-2.5 pe-1 text-[14px] font-semibold text-(--st-text)"
          >
            {labelOf(v)}
            <button
              type="button"
              aria-label={`Remove ${labelOf(v)}`}
              onClick={(e) => {
                e.stopPropagation();
                setLimitHit(false);
                onChange(selected.filter((x) => x !== v));
              }}
              className="fc-focus grid size-6 place-items-center rounded-[4px] text-(--st-muted) hover:text-(--st-text)"
            >
              <X aria-hidden className="size-3.5" />
            </button>
          </span>
        ))}
        {searchable && !sheet ? (
          <input
            ref={boxRef}
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-haspopup="listbox"
            aria-autocomplete="list"
            aria-label={question.label}
            aria-describedby={`${id}-count`}
            aria-activedescendant={
              open && visible[active] ? `${listId}-${visible[active].id}` : undefined
            }
            aria-invalid={invalid || undefined}
            autoFocus={autoFocus}
            value={filter}
            placeholder={placeholder}
            onFocus={() => {}}
            onChange={(e) => {
              setFilter(e.target.value);
              setActive(0);
              openList();
            }}
            onKeyDown={onKeyDown}
            className="min-w-[8rem] flex-1 bg-transparent px-1.5 text-base text-(--st-text) outline-none placeholder:text-(--st-muted) focus-visible:shadow-none"
          />
        ) : (
          <button
            ref={boxRef}
            type="button"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-haspopup="listbox"
            aria-label={question.label}
            aria-describedby={`${id}-count`}
            aria-activedescendant={
              open && !sheet && visible[active]
                ? `${listId}-${visible[active].id}`
                : undefined
            }
            aria-invalid={invalid || undefined}
            autoFocus={autoFocus}
            onClick={(e) => {
              e.stopPropagation();
              if (open) close();
              else openList();
            }}
            onKeyDown={onKeyDown}
            className="fc-focus min-h-8 flex-1 px-1.5 text-left text-base text-(--st-muted)"
          >
            {placeholder}
          </button>
        )}
        <ChevronDown aria-hidden className="size-[18px] shrink-0 text-(--st-text)" />
      </div>

      <p id={`${id}-count`} aria-live="polite" className="text-sm text-(--st-muted)">
        {limitHit ? (
          <span className="font-semibold text-(--st-text)">{limitText}</span>
        ) : (
          summary
        )}
      </p>

      {otherEntry !== undefined && (
        <input
          ref={otherRef}
          aria-label="Other, please say"
          placeholder={s.otherPlaceholder || "Other, please say"}
          value={otherEntry.slice(OTHER_PREFIX.length)}
          onChange={(e) =>
            onChange(
              selected.map((v) =>
                v === otherEntry ? `${OTHER_PREFIX}${e.target.value}` : v,
              ),
            )
          }
          className="h-11 rounded-(--st-tile-br) border border-(--st-line) bg-(--st-field) px-3 text-base text-(--st-text) outline-none focus:border-(--st-primary)"
        />
      )}

      {open && !sheet && (
        <div className="absolute top-[calc(var(--st-btn-h)+6px)] right-0 left-0 z-20 overflow-hidden rounded-(--st-tile-br) border border-(--st-line) bg-(--st-field-solid,white) shadow-lg">
          <ul
            id={listId}
            role="listbox"
            aria-multiselectable="true"
            aria-label={question.label}
            className="max-h-72 overflow-auto p-1.5"
          >
            {optionRows(false)}
            {visible.length === 0 && (
              <li className="px-3.5 py-2.5 text-[14.5px] text-(--st-muted)">
                No matches
              </li>
            )}
          </ul>
        </div>
      )}

      {open &&
        sheet &&
        createPortal(
          <div
            className="absolute inset-0 z-40 flex flex-col justify-end"
            data-fc="multi-sheet"
          >
            <div
              aria-hidden
              className="absolute inset-0 bg-[rgba(30,26,22,.35)]"
              onClick={() => close()}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label={question.label}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  close();
                }
              }}
              className="relative flex max-h-[85dvh] flex-col gap-3 rounded-t-[20px] bg-(--st-bg,white) px-4 pt-2.5 pb-[max(16px,env(safe-area-inset-bottom))] text-(--st-text)"
            >
              <span
                aria-hidden
                className="mx-auto h-1 w-10 rounded-full bg-(--st-line)"
              />
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-lg font-bold">{question.label}</h2>
                <span className="text-sm text-(--st-muted)">{count} picked</span>
              </div>
              {searchable && searchBox(true)}
              {limitHit && (
                <p role="status" className="text-sm font-semibold">
                  {limitText}
                </p>
              )}
              <ul
                id={listId}
                role="listbox"
                aria-multiselectable="true"
                aria-label={question.label}
                className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto"
              >
                {optionRows(true)}
                {visible.length === 0 && (
                  <li className="px-1 py-2.5 text-base text-(--st-muted)">No matches</li>
                )}
              </ul>
              <button
                type="button"
                onClick={() => close()}
                className="fc-focus h-12 shrink-0 rounded-full bg-(--st-primary) text-base font-bold text-(--st-on-primary)"
              >
                Done · {count} picked
              </button>
            </div>
          </div>,
          stage!,
        )}
    </div>
  );
}
