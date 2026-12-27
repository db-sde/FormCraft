/**
 * Text with codes in it ({{answer:q1}}) as a person edits it: each code
 * stands as its name, "[Your name]", and the box never shows the code
 * itself (round-four retest N-1). These map between the two texts; the
 * hook that uses them is components/shared/use-named-codes.tsx.
 */

/** One code: where it is in the saved text, and its name in the shown one. */
export type NamedCode = {
  /** The pattern's groups: "answer:q1", and what shows when it's blank. */
  name: string;
  fallback: string;
  raw: string;
  rawStart: number;
  rawEnd: number;
  shown: string;
  start: number;
  end: number;
};

export type NamedText = { raw: string; shown: string; codes: NamedCode[] };

export type Selection = { start: number; end: number };

/** `raw` with every code of `pattern` as its name in brackets. */
export function nameCodes(
  raw: string,
  pattern: RegExp,
  nameOf: (name: string) => string,
): NamedText {
  const codes: NamedCode[] = [];
  let shown = "";
  let last = 0;
  for (const m of raw.matchAll(pattern)) {
    shown += raw.slice(last, m.index);
    // One line, or a box that drops line breaks would no longer match.
    const name = `[${nameOf(m[1] ?? "").replace(/\s+/g, " ")}]`;
    codes.push({
      name: m[1] ?? "",
      fallback: (m[2] ?? "").trim(),
      raw: m[0],
      rawStart: m.index,
      rawEnd: m.index + m[0].length,
      shown: name,
      start: shown.length,
      end: shown.length + name.length,
    });
    shown += name;
    last = m.index + m[0].length;
  }
  return { raw, shown: shown + raw.slice(last), codes };
}

/** A place in the shown text, in the saved one. Inside a name it's that
 * code's `edge`. */
export function toRaw(text: NamedText, at: number, edge: "start" | "end"): number {
  let shift = 0;
  for (const c of text.codes) {
    if (at <= c.start) break;
    if (at < c.end) return edge === "start" ? c.rawStart : c.rawEnd;
    shift = c.rawEnd - c.end;
  }
  return at + shift;
}

/** A place in the saved text, in the shown one. */
export function toShown(text: NamedText, at: number): number {
  let shift = 0;
  for (const c of text.codes) {
    if (at <= c.rawStart) break;
    if (at < c.rawEnd) return c.end;
    shift = c.end - c.rawEnd;
  }
  return at + shift;
}

function commonEnd(a: string, b: string): number {
  const most = Math.min(a.length, b.length);
  let n = 0;
  while (n < most && a[a.length - 1 - n] === b[b.length - 1 - n]) n += 1;
  return n;
}

/**
 * The saved text after an edit in the box, which now reads `next` with
 * the caret at `caret`. An edit that touches part of a name takes the
 * whole code out; one typed inside a name goes after it.
 */
export function applyEdit(
  text: NamedText,
  next: string,
  caret: number,
  options: {
    /** The longest saved text; what's typed past it is left out. */
    max?: number;
    /** Names to read as codes again (undo, or text dragged back in). */
    known?: ReadonlyMap<string, string>;
  } = {},
): { raw: string; caret: number } {
  const old = text.shown;
  // What follows the caret wasn't edited; when that doesn't hold (some
  // undos), whatever the two still have in common at the end.
  const after = next.length - caret;
  const tail =
    after >= 0 && old.endsWith(next.slice(caret)) ? after : commonEnd(old, next);
  const room = Math.min(old.length, next.length) - tail;
  let head = 0;
  while (head < room && old[head] === next[head]) head += 1;
  const to = old.length - tail;

  let typed = next.slice(head, next.length - tail);
  for (const [shown, raw] of options.known ?? []) typed = typed.split(shown).join(raw);

  const rawEnd = toRaw(text, to, "end");
  const rawStart = head === to ? rawEnd : toRaw(text, head, "start");
  const over =
    options.max === undefined
      ? 0
      : text.raw.length - (rawEnd - rawStart) + typed.length - options.max;
  // Never half a code.
  if (over > 0)
    typed = typed.includes("{{") ? "" : typed.slice(0, Math.max(0, typed.length - over));
  return {
    raw: text.raw.slice(0, rawStart) + typed + text.raw.slice(rawEnd),
    caret: rawStart + typed.length,
  };
}

/**
 * The selection with no edge inside a name: the caret steps over it as
 * one piece, and a selection takes the whole of it. `last` is where the
 * selection was, for which way it's moving.
 */
export function snapSelection(
  text: NamedText,
  now: Selection,
  last: Selection,
): Selection {
  const inside = (at: number) => text.codes.find((c) => at > c.start && at < c.end);
  if (now.start === now.end) {
    const c = inside(now.start);
    if (!c) return now;
    const at =
      last.end <= c.start
        ? c.end
        : last.start >= c.end
          ? c.start
          : // A click: the nearer side.
            now.start - c.start < c.end - now.start
            ? c.start
            : c.end;
    return { start: at, end: at };
  }
  const first = inside(now.start);
  const second = inside(now.end);
  // Shift and an arrow giving a name back, rather than taking it in.
  const leavesFirst = first && last.start === first.start && now.end === last.end;
  const leavesSecond = second && last.end === second.end && now.start === last.start;
  return {
    start: first ? (leavesFirst ? first.end : first.start) : now.start,
    end: second ? (leavesSecond ? second.start : second.end) : now.end,
  };
}

/** The saved text of a selection, or null when there's no code in it. */
export function selectedRaw(text: NamedText, now: Selection): string | null {
  if (!text.codes.some((c) => c.start < now.end && c.end > now.start)) return null;
  return text.raw.slice(toRaw(text, now.start, "start"), toRaw(text, now.end, "end"));
}
