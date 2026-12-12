"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Columns3, GripVertical, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "cn";

/** One column of the responses table. Question columns carry the
 * builder's number. */
export type TableColumn = {
  key: string;
  label: string;
  number?: number | null;
  /** Width in px. */
  width: number;
  /** Shown until someone changes it. */
  hiddenByDefault?: boolean;
  /** Its question is hidden on the live form (P1 spec 10). */
  hiddenOnForm?: boolean;
};

type Stored = { order: string[]; hidden: string[] };

const EVENT = "fc:cols";

function storageKey(formId: string, view: string) {
  return `fc:cols:${view}:${formId}`;
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

function readStored(raw: string | null): Stored | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Stored>;
    if (!Array.isArray(value.order) || !Array.isArray(value.hidden)) return null;
    return {
      order: value.order.filter((k): k is string => typeof k === "string"),
      hidden: value.hidden.filter((k): k is string => typeof k === "string"),
    };
  } catch {
    return null;
  }
}

/**
 * The column order and hidden set from what was saved (`raw`), fitted
 * to the form's columns today. The first column is pinned: always
 * shown, always first. Columns the form gained since keep their place
 * next to the column before them; ones it lost are dropped.
 */
export function resolveColumns(
  columns: TableColumn[],
  raw: string | null,
): { order: string[]; hidden: Set<string> } {
  const pinned = columns[0]?.key;
  const known = new Map(columns.map((c) => [c.key, c]));
  const stored = readStored(raw);
  const defaults = columns.map((c) => c.key);
  let order = defaults;
  if (stored) {
    order = stored.order.filter((k) => known.has(k) && k !== pinned);
    defaults.forEach((k, i) => {
      if (k === pinned || order.includes(k)) return;
      const before = defaults[i - 1];
      const at = before ? order.indexOf(before) + 1 : 0;
      order.splice(at, 0, k);
    });
    if (pinned) order = [pinned, ...order];
  }
  const hidden = new Set(
    stored
      ? stored.hidden.filter((k) => known.has(k))
      : columns.filter((c) => c.hiddenByDefault).map((c) => c.key),
  );
  // New columns since the choice was saved show unless hidden by default.
  if (stored) {
    for (const c of columns) {
      if (c.hiddenByDefault && !stored.order.includes(c.key)) hidden.add(c.key);
    }
  }
  if (pinned) hidden.delete(pinned);
  return { order, hidden };
}

/**
 * Which columns show, and in what order (other screens §1), saved in
 * this browser for this form. The first column (the form's first
 * question) is pinned: always shown, always first, since it's what a
 * row's link is on. Columns the form gained since keep their place
 * next to the column before them; ones it lost are dropped.
 */
export function useColumnPrefs(formId: string, view: string, columns: TableColumn[]) {
  const key = storageKey(formId, view);
  const raw = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(key),
    () => null,
  );
  const pinned = columns[0]?.key;

  const { order, hidden } = useMemo(() => resolveColumns(columns, raw), [columns, raw]);

  const save = useCallback(
    (next: Stored | null) => {
      if (next) window.localStorage.setItem(key, JSON.stringify(next));
      else window.localStorage.removeItem(key);
      window.dispatchEvent(new Event(EVENT));
    },
    [key],
  );

  const byKey = useMemo(() => new Map(columns.map((c) => [c.key, c])), [columns]);
  const visible = order
    .filter((k) => !hidden.has(k))
    .map((k) => byKey.get(k))
    .filter((c): c is TableColumn => !!c);

  return {
    order,
    hidden,
    visible,
    pinned,
    byKey,
    customised: raw !== null,
    setOrder: (next: string[]) => save({ order: next, hidden: [...hidden] }),
    toggle: (k: string) => {
      if (k === pinned) return;
      const next = new Set(hidden);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      save({ order, hidden: [...next] });
    },
    reset: () => save(null),
  };
}

/** "Columns · 8 of 11": tick to show, drag (or arrow keys on the handle)
 * to reorder. */
export function ColumnsMenu({
  formId,
  view,
  columns,
}: {
  formId: string;
  view: string;
  columns: TableColumn[];
}) {
  const prefs = useColumnPrefs(formId, view, columns);
  const [dragging, setDragging] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");

  const move = (k: string, to: number) => {
    const from = prefs.order.indexOf(k);
    // The pinned column stays first.
    const target = Math.max(prefs.pinned ? 1 : 0, Math.min(prefs.order.length - 1, to));
    if (from < 0 || from === target) return;
    const next = [...prefs.order];
    next.splice(from, 1);
    next.splice(target, 0, k);
    prefs.setOrder(next);
    const c = prefs.byKey.get(k);
    setAnnounce(`${c ? columnName(c) : "Column"} moved to position ${target + 1}.`);
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="font-semibold">
          <Columns3 />
          Columns · {prefs.visible.length} of {columns.length}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[300px] p-0"
        aria-label="Choose columns"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div className="border-border flex items-center gap-2 border-b py-2 pr-2 pl-3.5 text-sm font-bold">
          Columns
          <PopoverClose asChild>
            <Button variant="ghost" size="icon-xs" className="ml-auto" aria-label="Close">
              <X />
            </Button>
          </PopoverClose>
        </div>
        <ul className="flex max-h-[min(60vh,420px)] flex-col gap-0.5 overflow-y-auto p-2">
          {prefs.order.map((k, index) => {
            const c = prefs.byKey.get(k);
            if (!c) return null;
            const isPinned = k === prefs.pinned;
            const id = `col-${view}-${k}`;
            return (
              <li
                key={k}
                draggable={!isPinned}
                onDragStart={(e) => {
                  setDragging(k);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  if (dragging && !isPinned) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragging) move(dragging, index);
                  setDragging(null);
                }}
                onDragEnd={() => setDragging(null)}
                className={cn(
                  "hover:bg-accent flex items-center gap-2 rounded-md px-1 py-1 text-[13px]",
                  dragging === k && "opacity-50",
                )}
              >
                {isPinned ? (
                  <span className="size-6 shrink-0" aria-hidden />
                ) : (
                  <button
                    type="button"
                    className="text-subtle-foreground fc-focus flex size-6 shrink-0 cursor-grab items-center justify-center rounded"
                    aria-label={`Move ${columnName(c)}. Use the up and down arrows.`}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                        e.preventDefault();
                        move(k, index + (e.key === "ArrowUp" ? -1 : 1));
                        // Keep focus on the handle as the row moves.
                        requestAnimationFrame(() =>
                          document
                            .querySelector<HTMLButtonElement>(`[data-handle="${id}"]`)
                            ?.focus(),
                        );
                      }
                    }}
                    data-handle={id}
                  >
                    <GripVertical className="size-4" />
                  </button>
                )}
                <input
                  id={id}
                  type="checkbox"
                  className="accent-ink size-4"
                  checked={!prefs.hidden.has(k)}
                  disabled={isPinned}
                  onChange={() => prefs.toggle(k)}
                />
                <label htmlFor={id} className="min-w-0 flex-1 truncate">
                  {c.number ? `${c.number} · ` : ""}
                  {c.label}
                </label>
                {isPinned && (
                  <span className="text-subtle-foreground text-[11px]">Pinned</span>
                )}
              </li>
            );
          })}
        </ul>
        <div className="border-border flex items-center gap-2 border-t px-3.5 py-2.5">
          <Button
            variant="link"
            size="sm"
            className="text-[13px]"
            disabled={!prefs.customised}
            onClick={() => {
              prefs.reset();
              setAnnounce("Columns reset.");
            }}
          >
            Reset to default
          </Button>
          <span className="text-muted-foreground ml-auto text-xs">
            Saved for you on this form
          </span>
        </div>
        <p className="sr-only" aria-live="polite">
          {announce}
        </p>
      </PopoverContent>
    </Popover>
  );
}

function columnName(c: TableColumn) {
  return c.number ? `${c.number} ${c.label}` : c.label;
}
