"use client";

import { useCallback, useSyncExternalStore } from "react";
import { List, Workflow } from "lucide-react";
import { cn } from "cn";

/** The Build tab's List or Map choice (Formflow features, stage 4),
 * remembered per form in this browser's local storage. */

export type BuildView = "list" | "map";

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
    return localStorage.getItem(key(formId)) === "map" ? "map" : "list";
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
        if (next === "map") localStorage.setItem(key(formId), "map");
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
}: {
  view: BuildView;
  onChange: (view: BuildView) => void;
  className?: string;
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
        ] as const
      ).map(([id, label, Icon]) => (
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
