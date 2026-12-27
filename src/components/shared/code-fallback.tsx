"use client";

import { useState } from "react";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";

/**
 * A code used in a text, by name, under its box: a click sets what shows
 * when there's no answer. The box itself never shows the code (round-four
 * retest N-1), so this is where its fallback is read and changed.
 */
export function CodeFallback({
  name,
  fallback,
  max,
  onFallback,
}: {
  name: string;
  fallback: string;
  max: number;
  onFallback: (next: string) => void;
}) {
  const [draft, setDraft] = useState(fallback);
  const save = () => {
    if (draft.trim() !== fallback) onFallback(draft.trim());
  };
  return (
    <Popover
      onOpenChange={(open) => {
        if (open) setDraft(fallback);
        else save();
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className="fc-focus inline-flex max-w-full items-center gap-1 rounded-md bg-indigo-50 px-1.5 py-0.5 text-left text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
        >
          <span className="truncate">{name}</span>
          <span className="shrink-0 font-normal text-indigo-600">
            {fallback ? `or “${fallback}”` : "· if blank"}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-3 text-[13px]">
        <label className="flex flex-col gap-1">
          <span>If there&apos;s no answer, show</span>
          <Input
            value={draft}
            maxLength={max}
            placeholder="Nothing"
            onChange={(e) => setDraft(e.target.value.replace(/["{}|]/g, ""))}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              // Not the form around it.
              e.preventDefault();
              save();
            }}
          />
        </label>
        <div className="mt-2 flex justify-end">
          <PopoverClose asChild>
            <button
              type="button"
              className="fc-focus rounded-md border px-3 py-1 text-[12.5px] font-semibold"
            >
              Done
            </button>
          </PopoverClose>
        </div>
      </PopoverContent>
    </Popover>
  );
}
