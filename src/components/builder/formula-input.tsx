"use client";

import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { cn } from "cn";

/** Something a formula can use: a question's answer or a calculation. */
export type FormulaRef = {
  /** How the formula text writes it: q3, subtotal. */
  token: string;
  /** What the chip and the picker show: "3 · Seats", "subtotal". */
  label: string;
  kind: "question" | "calculation";
};

export type FormulaInputHandle = {
  /** Puts a piece in at the caret (or the end): a chip when it's one of
   * the refs' tokens, otherwise text. */
  insert: (piece: string) => void;
  /** The ⌫ key on a phone (calc-m1): takes out the chip or character
   * before the caret, like Backspace. */
  backspace: () => void;
};

const ZWSP = "​";
const CHIP =
  "mx-0.5 inline-flex h-[26px] items-center rounded-full border px-2 align-middle font-sans text-[13px] font-semibold whitespace-nowrap select-none";
const CHIP_OK = "border-ink bg-accent text-foreground";
const CHIP_MISSING =
  "border-destructive bg-[var(--alert-error-bg)] text-[var(--alert-error-fg)]";

// What's typed just before the caret that opens the picker: "@sea", or a
// question number "q3" (Formflow spec: "typing @ or a question number").
const AT_TRIGGER = /(^|[\s​(+\-*/×÷−,<>=])@([^\s@​]*)$/;
const NUMBER_TRIGGER = /(^|[\s​(+\-*/×÷−,<>=])q(\d*)$/i;

/** The text the parser reads, with chips written as their tokens. */
function serialize(node: Node): string {
  let out = "";
  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      out += (child.textContent ?? "").replaceAll(ZWSP, "").replaceAll(" ", " ");
    } else if (child instanceof HTMLElement) {
      if (child.dataset.token) out += ` ${child.dataset.token} `;
      else if (child.tagName === "BR") out += " ";
      else out += serialize(child);
    }
  });
  return out;
}

const normalize = (text: string) => text.replace(/\s+/g, " ").trim();

/** One character of the serialized text: where it came from. */
type Origin = { node: Text; offset: number } | { chip: HTMLElement } | null;

/**
 * The DOM range for characters [start, end) of the formula text as the
 * parser reads it (serialized, then normalized), so a problem can be
 * underlined where it is (QA NF26-19). A chip is marked whole.
 */
export function rangeForSpan(
  root: HTMLElement,
  start: number,
  end: number,
): Range | null {
  const raw: { ch: string; from: Origin }[] = [];
  const walk = (node: Node) => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent ?? "";
        for (let i = 0; i < text.length; i++) {
          if (text[i] === ZWSP) continue;
          raw.push({
            ch: text[i] === "\u00a0" ? " " : text[i],
            from: { node: child as Text, offset: i },
          });
        }
      } else if (child instanceof HTMLElement) {
        if (child.dataset.token) {
          raw.push({ ch: " ", from: null });
          for (const ch of child.dataset.token) raw.push({ ch, from: { chip: child } });
          raw.push({ ch: " ", from: null });
        } else if (child.tagName === "BR") raw.push({ ch: " ", from: null });
        else walk(child);
      }
    });
  };
  walk(root);
  // The same as normalize(): runs of space become one, ends trimmed.
  const norm: Origin[] = [];
  let pendingSpace: Origin | undefined;
  for (const { ch, from } of raw) {
    if (/\s/.test(ch)) {
      if (norm.length > 0 && pendingSpace === undefined) pendingSpace = from;
      continue;
    }
    if (pendingSpace !== undefined) {
      norm.push(pendingSpace);
      pendingSpace = undefined;
    }
    norm.push(from);
  }
  const first = norm[Math.max(0, start)];
  const last = norm[Math.min(norm.length, end) - 1];
  if (!first || !last) return null;
  const range = document.createRange();
  if ("chip" in first) range.setStartBefore(first.chip);
  else range.setStart(first.node, first.offset);
  if ("chip" in last) range.setEndAfter(last.chip);
  else range.setEnd(last.node, last.offset + 1);
  return range;
}

const HIGHLIGHT = "hk-formula-problem";

/** Operators as the keys show them: ×, ÷, −. Text in quotes is kept. */
function pretty(text: string): string {
  return text
    .split(/("[^"]*"|'[^']*')/)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part
            .replaceAll("*", "×")
            .replaceAll("/", "÷")
            // Not the minus in a number like 1e-5.
            .replace(/(?<![0-9][eE])-/g, "−"),
    )
    .join("");
}

function isChip(node: Node | null | undefined): node is HTMLElement {
  return node instanceof HTMLElement && !!node.dataset.token;
}

const blank = (node: Node | null | undefined) =>
  !!node &&
  node.nodeType === Node.TEXT_NODE &&
  (node.textContent ?? "").replaceAll(ZWSP, "") === "";

/**
 * The formula box (Formflow spec, Builder UI; QA NF26-06): answers and
 * calculations show as chips, typing "@" or a question number opens a
 * picker of what can be used, Backspace takes out a whole chip, and a
 * reference to something deleted is a red chip. The value is the
 * formula as text (q3 × q4 + subtotal), which the parser reads.
 */
export const FormulaInput = forwardRef<
  FormulaInputHandle,
  {
    id: string;
    labelledBy: string;
    describedBy?: string;
    value: string;
    refs: FormulaRef[];
    invalid?: boolean;
    /** Where the problem is in the text: underlined in the box. */
    problemAt?: { start: number; end: number } | null;
    placeholder?: string;
    onChange: (text: string) => void;
    /** The "@" picker opened or closed. */
    onPickingChange?: (picking: boolean) => void;
  }
>(function FormulaInput(
  {
    id,
    labelledBy,
    describedBy,
    value,
    refs,
    invalid,
    problemAt,
    placeholder,
    onChange,
    onPickingChange,
  },
  handle,
) {
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();
  // The value last sent up, or last drawn: a new value from outside (a
  // fix applied, another calculation opened) is drawn again, but what's
  // being typed is left alone.
  const drawn = useRef<string | null>(null);
  const saved = useRef<Range | null>(null);
  const byToken = new Map(refs.map((r) => [r.token, r]));
  const [empty, setEmpty] = useState(!value);

  // The picker: which text node, where the trigger starts in it, and
  // what's been typed after it.
  const trigger = useRef<{ node: Text; start: number } | null>(null);
  const [query, setQuery] = useState<{ text: string; mode: "@" | "q" } | null>(null);
  const [active, setActive] = useState(0);
  const shown = query
    ? refs
        .filter((r) => {
          if (query.mode === "q") {
            return r.kind === "question" && r.token.startsWith(`q${query.text}`);
          }
          const q = query.text.toLowerCase();
          return (
            !q ||
            r.label.toLowerCase().includes(q) ||
            r.token.toLowerCase() === q ||
            r.token.toLowerCase().startsWith(q)
          );
        })
        .slice(0, 8)
    : [];
  const open = shown.length > 0;
  // The picker is on screen: a typed number with nothing to pick ("q9")
  // isn't picking, so its problem shows (QA NF26-06).
  const picking = open;

  useEffect(() => {
    onPickingChange?.(picking);
  }, [picking, onPickingChange]);

  // The problem underlined in place (CSS Custom Highlight API: nothing
  // is added to what's being edited). Cleared while picking.
  const marked = !!problemAt && !picking;
  useEffect(() => {
    const highlights = typeof CSS !== "undefined" ? CSS.highlights : undefined;
    const el = root.current;
    if (!highlights || typeof Highlight === "undefined" || !el) return;
    if (!problemAt || picking) {
      highlights.delete(HIGHLIGHT);
      return;
    }
    const range = rangeForSpan(el, problemAt.start, problemAt.end);
    if (range) highlights.set(HIGHLIGHT, new Highlight(range));
    else highlights.delete(HIGHLIGHT);
    return () => {
      highlights.delete(HIGHLIGHT);
    };
  });

  function chip(token: string): HTMLElement {
    const el = document.createElement("span");
    el.contentEditable = "false";
    el.dataset.token = token;
    const ref = byToken.get(token);
    const missing = token.startsWith("{");
    el.className = cn(
      CHIP,
      missing ? CHIP_MISSING : CHIP_OK,
      ref?.kind === "calculation" && "font-mono",
    );
    el.textContent = missing
      ? token.startsWith("{q:")
        ? "Missing question"
        : "Missing calculation"
      : (ref?.label ?? token);
    return el;
  }

  /** Draws the value: text, with every known reference as a chip. */
  function draw(text: string) {
    const el = root.current;
    if (!el) return;
    el.textContent = "";
    const pattern =
      /\{(?:q|calc):[A-Za-z0-9_-]+\}|"[^"]*"|'[^']*'|[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_]+)?/g;
    let last = 0;
    const pieces: (string | HTMLElement)[] = [];
    for (const m of text.matchAll(pattern)) {
      const word = m[0];
      const at = m.index ?? 0;
      const callsAFunction = /^\s*\(/.test(text.slice(at + word.length));
      const asChip = word.startsWith("{") || (byToken.has(word) && !callsAFunction);
      if (!asChip) continue;
      if (at > last) pieces.push(pretty(text.slice(last, at)));
      pieces.push(chip(word));
      last = at + word.length;
    }
    if (last < text.length) pieces.push(pretty(text.slice(last)));
    // A caret needs a text node to sit in beside a chip.
    pieces.forEach((piece, i) => {
      if (typeof piece === "string") {
        el.append(document.createTextNode(piece));
        return;
      }
      if (i === 0 || typeof pieces[i - 1] !== "string") el.append(ZWSP);
      el.append(piece);
      if (i === pieces.length - 1) el.append(ZWSP);
    });
    drawn.current = text;
    setEmpty(!text);
  }

  useLayoutEffect(() => {
    if (value !== drawn.current) draw(value);
  });

  // Renamed questions or calculations: the chips say the new names.
  useEffect(() => {
    root.current?.querySelectorAll<HTMLElement>("[data-token]").forEach((c) => {
      const ref = byToken.get(c.dataset.token!);
      if (ref && c.textContent !== ref.label) c.textContent = ref.label;
    });
  });

  // Where the caret was, so a key or chip clicked below goes there.
  useEffect(() => {
    function remember() {
      const sel = document.getSelection();
      const el = root.current;
      if (sel && sel.rangeCount > 0 && el && el.contains(sel.anchorNode)) {
        saved.current = sel.getRangeAt(0).cloneRange();
      }
    }
    document.addEventListener("selectionchange", remember);
    return () => document.removeEventListener("selectionchange", remember);
  }, []);

  function emit() {
    const el = root.current;
    if (!el) return;
    const text = normalize(serialize(el));
    drawn.current = text;
    setEmpty(!text);
    onChange(text);
  }

  function placeCaret(node: Node, offset: number) {
    const sel = document.getSelection();
    if (!sel) return;
    const range = document.createRange();
    range.setStart(node, offset);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    saved.current = range.cloneRange();
  }

  /** The range to insert at: the caret, or the end of the box. */
  function insertionRange(): Range {
    const el = root.current!;
    const sel = document.getSelection();
    if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
      return sel.getRangeAt(0);
    }
    if (saved.current && el.contains(saved.current.startContainer)) {
      return saved.current;
    }
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    return range;
  }

  /** Puts a chip, then a space, at the range; the caret after them. */
  function putChip(range: Range, token: string) {
    range.deleteContents();
    const space = document.createTextNode(" ");
    range.insertNode(space);
    range.insertNode(chip(token));
    placeCaret(space, 1);
  }

  function putText(range: Range, piece: string) {
    range.deleteContents();
    const container = range.startContainer;
    // " × " after a chip's space: one space between them, not two.
    const before =
      container.nodeType === Node.TEXT_NODE
        ? (container.textContent ?? "").slice(0, range.startOffset).replaceAll(ZWSP, "")
        : "";
    const text = /\s$/.test(before) ? piece.replace(/^\s+/, "") : piece;
    if (container.nodeType === Node.TEXT_NODE) {
      (container as Text).insertData(range.startOffset, text);
      placeCaret(container, range.startOffset + text.length);
      return;
    }
    const node = document.createTextNode(text);
    range.insertNode(node);
    placeCaret(node, text.length);
  }

  useImperativeHandle(handle, () => ({
    insert(piece: string) {
      const el = root.current;
      if (!el) return;
      // Where the caret was (or the end) before focusing moves it: a
      // box never focused would take the piece at its start.
      const range = insertionRange().cloneRange();
      el.focus({ preventScroll: true });
      if (byToken.has(piece)) putChip(range, piece);
      else putText(range, piece);
      closePicker();
      emit();
    },
    backspace() {
      const el = root.current;
      if (!el) return;
      const range = insertionRange().cloneRange();
      el.focus({ preventScroll: true });
      const sel = document.getSelection();
      if (!sel) return;
      sel.removeAllRanges();
      sel.addRange(range);
      if (!range.collapsed) {
        range.deleteContents();
        placeCaret(range.startContainer, range.startOffset);
      } else {
        const target = chipBeside("before");
        if (target) {
          removeChip(target);
        } else {
          // The character before the caret, past the invisible spacers.
          let node: Node | null = range.startContainer;
          let offset = range.startOffset;
          if (node === el) {
            node = el.childNodes[offset - 1] ?? null;
            offset = node?.nodeType === Node.TEXT_NODE ? (node as Text).length : 0;
          }
          while (node && node.nodeType === Node.TEXT_NODE) {
            const text = node as Text;
            while (offset > 0 && text.data[offset - 1] === ZWSP) offset -= 1;
            if (offset > 0) {
              text.deleteData(offset - 1, 1);
              placeCaret(text, offset - 1);
              break;
            }
            const prev: Node | null = text.previousSibling;
            if (!prev || prev.nodeType !== Node.TEXT_NODE) break;
            node = prev;
            offset = (prev as Text).length;
          }
        }
      }
      closePicker();
      emit();
    },
  }));

  function removeChip(target: HTMLElement) {
    const prev = target.previousSibling;
    const next = target.nextSibling;
    target.remove();
    if (prev?.nodeType === Node.TEXT_NODE) placeCaret(prev, (prev as Text).length);
    else if (next?.nodeType === Node.TEXT_NODE) placeCaret(next, 0);
  }

  function closePicker() {
    trigger.current = null;
    setQuery(null);
  }

  /** After typing: open, narrow or close the picker. */
  function updatePicker() {
    const sel = document.getSelection();
    const node = sel?.anchorNode;
    if (!sel?.isCollapsed || !node || node.nodeType !== Node.TEXT_NODE) {
      return closePicker();
    }
    const before = (node.textContent ?? "").slice(0, sel.anchorOffset);
    const at = AT_TRIGGER.exec(before);
    const number = at ? null : NUMBER_TRIGGER.exec(before);
    const match = at ?? number;
    if (!match) return closePicker();
    const typed = match[0].length - match[1].length;
    trigger.current = { node: node as Text, start: sel.anchorOffset - typed };
    setQuery({ text: match[2], mode: at ? "@" : "q" });
    setActive(0);
  }

  function pick(ref: FormulaRef) {
    const t = trigger.current;
    const sel = document.getSelection();
    if (!t || !sel || !t.node.isConnected) return;
    const end = sel.anchorNode === t.node ? sel.anchorOffset : t.node.length;
    const range = document.createRange();
    range.setStart(t.node, t.start);
    range.setEnd(t.node, Math.max(t.start, end));
    putChip(range, ref.token);
    closePicker();
    emit();
  }

  /** The chip right before (or after) the caret, if there's one. */
  function chipBeside(direction: "before" | "after"): HTMLElement | null {
    const sel = document.getSelection();
    if (!sel?.isCollapsed || !sel.anchorNode) return null;
    const step = (n: Node | null) =>
      direction === "before" ? n?.previousSibling : n?.nextSibling;
    let node: Node | null | undefined = null;
    if (sel.anchorNode.nodeType === Node.TEXT_NODE) {
      const text = sel.anchorNode.textContent ?? "";
      const rest =
        direction === "before"
          ? text.slice(0, sel.anchorOffset)
          : text.slice(sel.anchorOffset);
      if (rest.replaceAll(ZWSP, "") !== "") return null;
      node = step(sel.anchorNode);
    } else if (sel.anchorNode === root.current) {
      const kids = root.current.childNodes;
      node = direction === "before" ? kids[sel.anchorOffset - 1] : kids[sel.anchorOffset];
    }
    while (blank(node)) node = step(node!);
    return isChip(node) ? node : null;
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        setActive((i) => (i + step + shown.length) % shown.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        pick(shown[Math.min(active, shown.length - 1)]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closePicker();
        return;
      }
    }
    if (e.key === "Enter") {
      e.preventDefault();
      return;
    }
    if (e.key === "Backspace" || e.key === "Delete") {
      const target = chipBeside(e.key === "Backspace" ? "before" : "after");
      if (target) {
        e.preventDefault();
        removeChip(target);
        closePicker();
        emit();
      }
    }
  }

  function onPaste(e: ClipboardEvent<HTMLDivElement>) {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain").replace(/\s+/g, " ");
    if (!text) return;
    putText(insertionRange(), text);
    closePicker();
    emit();
  }

  const activeId = open ? `${listId}-${Math.min(active, shown.length - 1)}` : undefined;

  return (
    <div className="relative">
      <div
        ref={root}
        id={id}
        role="combobox"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={activeId}
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        data-placeholder={placeholder}
        data-empty={empty || undefined}
        data-problem-at={marked ? `${problemAt!.start}-${problemAt!.end}` : undefined}
        onInput={(e) => {
          emit();
          if (!(e.nativeEvent as InputEvent).isComposing) updatePicker();
        }}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onDrop={(e) => e.preventDefault()}
        onBlur={closePicker}
        className={cn(
          "fc-focus border-input bg-background min-h-[48px] w-full rounded-sm border px-3 py-2.5 font-mono text-[15px] leading-[1.75] break-words whitespace-pre-wrap",
          "data-[empty]:before:text-muted-foreground data-[empty]:before:content-[attr(data-placeholder)]",
          // With the problem underlined, the box itself stays calm.
          invalid && !marked && "border-destructive",
        )}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Insert an answer"
          className="border-ink bg-card text-foreground absolute z-30 mt-1 max-h-64 w-80 max-w-full overflow-y-auto rounded-md border p-1 text-[13px] shadow-md"
        >
          {shown.map((ref, i) => (
            <li
              key={ref.token}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={cn(
                "flex cursor-pointer items-center gap-2 truncate rounded-sm px-2 py-1.5",
                i === active && "bg-accent",
              )}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(ref);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <span className={cn("truncate", ref.kind === "calculation" && "font-mono")}>
                {ref.label}
              </span>
              {ref.kind === "calculation" && (
                <span className="text-muted-foreground ml-auto text-xs">calculation</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});
