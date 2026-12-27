"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import {
  applyEdit,
  nameCodes,
  selectedRaw,
  snapSelection,
  toRaw,
  toShown,
  type Selection,
} from "@/lib/named-codes";
import { cn } from "cn";

type Box = HTMLInputElement | HTMLTextAreaElement;

const selectionOf = (el: Box): Selection => ({
  start: el.selectionStart ?? el.value.length,
  end: el.selectionEnd ?? el.value.length,
});

/**
 * A text box whose codes ({{answer:q1}}) show by name, "[Your name]", at
 * rest and while it's edited (round-four retest N-1). It stays an
 * ordinary <input> or <textarea>: spread `field` on it, and put `marks`
 * after it, in a `relative` wrapper, to tint the names. `onEdit` gets
 * the text to save and where the caret is in it.
 */
export function useNamedCodes({
  ref,
  value,
  onEdit,
  pattern,
  nameOf,
  max,
  multiline = false,
}: {
  ref: RefObject<Box | null>;
  value: string;
  onEdit: (next: string, caret: number) => void;
  pattern: RegExp;
  nameOf: (name: string) => string;
  /** The longest text that can be saved, codes and all. */
  max?: number;
  multiline?: boolean;
}) {
  // As the browser keeps it, so places in the two texts agree.
  const text = nameCodes(
    multiline ? value.replace(/\r\n?/g, "\n") : value.replace(/[\r\n]+/g, ""),
    pattern,
    nameOf,
  );
  const latest = useRef(text);
  const known = useRef(new Map<string, string>());
  /** Where the caret goes once the text is drawn, in the saved text. */
  const pending = useRef<number | null>(null);
  const last = useRef<Selection>({ start: 0, end: 0 });
  const layer = useRef<HTMLDivElement | null>(null);

  function moveTo(caret: number) {
    const el = ref.current;
    if (!el) return;
    const at = toShown(latest.current, caret);
    el.setSelectionRange(at, at);
    last.current = { start: at, end: at };
  }

  /** The tints sit where the names are in the box, wherever it's scrolled. */
  function placeMarks() {
    const el = ref.current;
    const to = layer.current;
    if (!el || !to) return;
    // Over the box itself: on the canvas it's wider than its wrapper.
    const over = to.parentElement!.style;
    over.left = `${el.offsetLeft}px`;
    over.top = `${el.offsetTop}px`;
    over.width = `${el.offsetWidth}px`;
    over.height = `${el.offsetHeight}px`;
    const css = getComputedStyle(el);
    for (const side of ["Top", "Right", "Bottom", "Left"] as const)
      to.style[`padding${side}`] =
        `calc(${css[`padding${side}`]} + ${css[`border${side}Width`]})`;
    // Without the scrollbar a long message may have.
    to.style.width = `calc(${el.clientWidth}px + ${css.borderLeftWidth} + ${css.borderRightWidth})`;
    to.style.font = css.font;
    to.style.letterSpacing = css.letterSpacing;
    to.style.textAlign = css.textAlign;
    to.style.transform = `translate(${-el.scrollLeft}px, ${-el.scrollTop}px)`;
  }

  useLayoutEffect(() => {
    latest.current = text;
    for (const c of text.codes) known.current.set(c.shown, c.raw);
    if (pending.current !== null) {
      const caret = pending.current;
      pending.current = null;
      if (document.activeElement === ref.current) moveTo(caret);
    }
    placeMarks();
  });

  // The text wraps anew, and is larger on a phone, when the size changes.
  const hasCodes = text.codes.length > 0;
  const place = useRef(placeMarks);
  useEffect(() => {
    place.current = placeMarks;
  });
  useEffect(() => {
    const el = ref.current;
    if (!hasCodes || !el) return;
    const again = () => place.current();
    const watch =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(again);
    watch?.observe(el);
    window.addEventListener("resize", again);
    return () => {
      watch?.disconnect();
      window.removeEventListener("resize", again);
    };
  }, [hasCodes, ref]);

  function edit(next: string, caret: number) {
    pending.current = caret;
    onEdit(next, caret);
  }

  function onCopy(e: React.ClipboardEvent<Box>) {
    const raw = selectedRaw(text, selectionOf(e.currentTarget));
    if (raw === null) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", raw);
  }

  const field = {
    value: text.shown,
    // The names' lengths aren't the codes': `max` is kept in onChange.
    maxLength: text.codes.length > 0 ? undefined : max,
    onChange(e: React.ChangeEvent<Box>) {
      const el = e.currentTarget;
      const how = (e.nativeEvent as InputEvent).inputType ?? "";
      const back = how.startsWith("history") || how === "insertFromDrop";
      const after = applyEdit(text, el.value, selectionOf(el).end, {
        max,
        known: back ? known.current : undefined,
      });
      // The caret is only moved when the box has to read differently from
      // what was just typed, so an input method isn't interrupted.
      if (after.raw === text.raw) {
        // Nothing to save (it's full): the box goes back to how it was.
        requestAnimationFrame(() => {
          if (document.activeElement === ref.current) moveTo(after.caret);
        });
      } else if (nameCodes(after.raw, pattern, nameOf).shown !== el.value) {
        pending.current = after.caret;
      }
      onEdit(after.raw, after.caret);
    },
    onSelect(e: React.SyntheticEvent<Box>) {
      const el = e.currentTarget;
      const now = selectionOf(el);
      const snapped = snapSelection(text, now, last.current);
      last.current = snapped;
      if (snapped.start !== now.start || snapped.end !== now.end)
        el.setSelectionRange(
          snapped.start,
          snapped.end,
          el.selectionDirection ?? undefined,
        );
      placeMarks();
    },
    onScroll: placeMarks,
    /** Backspace or Delete beside a name: selected first, so the browser
     * takes it out as one piece and its undo brings it back. */
    onKeyDown(e: React.KeyboardEvent<Box>) {
      const back = e.key === "Backspace";
      if ((!back && e.key !== "Delete") || e.metaKey || e.nativeEvent.isComposing) return;
      const el = e.currentTarget;
      const { start, end } = selectionOf(el);
      if (start !== end || el.readOnly) return;
      const c = text.codes.find((x) => (back ? x.end : x.start) === start);
      if (c) el.setSelectionRange(c.start, c.end);
    },
    onCopy,
    onCut(e: React.ClipboardEvent<Box>) {
      onCopy(e);
      if (!e.defaultPrevented || e.currentTarget.readOnly) return;
      const { start, end } = selectionOf(e.currentTarget);
      const from = toRaw(text, start, "start");
      edit(text.raw.slice(0, from) + text.raw.slice(toRaw(text, end, "end")), from);
    },
  };

  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const c of text.codes) {
    parts.push(text.shown.slice(at, c.start));
    parts.push(
      <span key={c.start} className="rounded-[4px] bg-indigo-500/20 box-decoration-clone">
        {c.shown}
      </span>,
    );
    at = c.end;
  }
  parts.push(text.shown.slice(at));

  return {
    text,
    field,
    marks:
      text.codes.length > 0 ? (
        <div
          aria-hidden
          data-named-codes
          className="pointer-events-none absolute top-0 left-0 size-full overflow-hidden text-transparent"
        >
          <div
            ref={layer}
            className={cn(
              "min-h-full",
              multiline
                ? "break-words whitespace-pre-wrap"
                : "flex h-full items-center whitespace-pre",
            )}
          >
            {multiline ? parts : <span>{parts}</span>}
          </div>
        </div>
      ) : null,
    /** Puts a code in where the caret is, or over what's selected. */
    insert(code: string) {
      const now = ref.current ? selectionOf(ref.current) : last.current;
      const from = toRaw(text, now.start, "start");
      const raw = text.raw;
      edit(
        raw.slice(0, from) + code + raw.slice(toRaw(text, now.end, "end")),
        from + code.length,
      );
    },
    /** Focus, with the caret at a place in the saved text. */
    focusAt(caret: number) {
      ref.current?.focus();
      moveTo(caret);
    },
  };
}
