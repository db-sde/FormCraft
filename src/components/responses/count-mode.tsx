"use client";

import { useSyncExternalStore } from "react";
import { cn } from "cn";

/** How the summary shows each answer's share: both, counts or percents
 * (other screens §2). Remembered in this browser. */
export type CountMode = "both" | "cnt" | "pct";

const KEY = "fc:summary-count-mode";
const EVENT = "fc:summary-count-mode";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

function read(): CountMode {
  const v = window.localStorage.getItem(KEY);
  return v === "cnt" || v === "pct" ? v : "both";
}

const OPTIONS: { mode: CountMode; label: string; name: string }[] = [
  { mode: "both", label: "Both", name: "Counts and percentages" },
  { mode: "cnt", label: "#", name: "Counts" },
  { mode: "pct", label: "%", name: "Percentages" },
];

/**
 * The "Show Both # %" switch, and the wrapper its choice applies to:
 * counts carry `in-data-[count-mode=pct]:hidden`, percents
 * `in-data-[count-mode=cnt]:hidden`.
 */
export function CountModeArea({ children }: { children: React.ReactNode }) {
  const mode = useSyncExternalStore(subscribe, read, () => "both" as CountMode);
  return (
    <div data-count-mode={mode} className="flex flex-col gap-3">
      <div className="flex items-center justify-end gap-2 text-[13px]">
        <span id="count-mode-label" className="text-muted-foreground font-semibold">
          Show
        </span>
        <div
          role="radiogroup"
          aria-labelledby="count-mode-label"
          className="border-ink bg-card inline-flex rounded-[7px] border-[1.5px] p-0.5"
        >
          {OPTIONS.map((o) => (
            <button
              key={o.mode}
              type="button"
              role="radio"
              aria-checked={mode === o.mode}
              aria-label={o.name}
              onClick={() => {
                window.localStorage.setItem(KEY, o.mode);
                window.dispatchEvent(new Event(EVENT));
              }}
              className={cn(
                "fc-focus rounded-[5px] px-2.5 py-0.5 text-xs font-bold",
                mode === o.mode
                  ? "bg-secondary text-secondary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
      {children}
    </div>
  );
}
