"use client";

import { useCallback, useSyncExternalStore } from "react";
import { Columns3, List, Workflow } from "lucide-react";
import { cn } from "cn";

/** The Build tab's List or Map choice (Formflow features, stage 4),
 * remembered per form in this browser's local storage. */

/** "page" (P1 spec 7): the classic layout's page as rows. */
export type BuildView = "list" | "map" | "page";

const key = (formId: string) => `hf-build-view:${formId}`;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function read(formId: string): BuildView {
  try {
    const stored = localStorage.getItem(key(formId));
    return stored === "map" || stored === "page" ? stored : "list";
  } catch {
    return "list";
  }
}

export function useBuildView(formId: string): [BuildView, (view: BuildView) => void] {
  const view = useSyncExternalStore(
    subscribe,
    () => read(formId),
    () => "list" as const,
  );
  const set = useCallback(
    (next: BuildView) => {
      try {
        if (next !== "list") localStorage.setItem(key(formId), next);
        else localStorage.removeItem(key(formId));
      } catch {
        /* private mode: it just isn't remembered */
      }
      for (const listener of listeners) listener();
    },
    [formId],
  );
  return [view, set];
}

export function BuildViewSwitch({
  view,
  onChange,
  className,
  pageAvailable,
}: {
  view: BuildView;
  onChange: (view: BuildView) => void;
  className?: string;
  /** The classic layout: its pages can be laid out in rows. */
  pageAvailable?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Build view"
      className={cn(
        "border-ink bg-card shadow-raised flex h-10 items-center gap-0.5 rounded-[10px] border p-1",
        className,
      )}
    >
      {(
        [
          ["list", "List", List],
          ["map", "Map", Workflow],
          ["page", "Page", Columns3],
        ] as const
      )
        .filter(([id]) => id !== "page" || pageAvailable)
        .map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={view === id}
            onClick={() => onChange(id)}
            className={cn(
              "fc-focus flex h-full items-center gap-1.5 rounded-[7px] px-3 text-[13.5px] font-semibold",
              view === id
                ? "bg-secondary text-secondary-foreground"
                : "hover:bg-hover-wash",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </button>
        ))}
    </div>
  );
}
