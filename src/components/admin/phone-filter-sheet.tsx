"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";

/**
 * The phone's "Filter and sort" button (phone fixes P1-10): the filters a
 * desktop shows in a row, stacked full width in a sheet from the bottom.
 * They apply as they change, like the desktop row.
 */
export function PhoneFilterSheet({
  active,
  children,
}: {
  /** How many filters are set, shown on the button. */
  active: number;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={active > 0 ? `Filter and sort (${active} set)` : "Filter and sort"}
        onClick={() => setOpen(true)}
        className="hk-focus relative grid size-11 shrink-0 place-items-center rounded-[12px] border border-[#C9C6BF] bg-white"
      >
        <SlidersHorizontal className="size-5" aria-hidden />
        {active > 0 && (
          <span
            aria-hidden
            className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-[#C93A23] text-[11px] font-bold text-white"
          >
            {active}
          </span>
        )}
      </button>
      <BottomSheet
        open={open}
        onOpenChange={setOpen}
        title="Filter and sort"
        className="hk-admin bg-white text-[#17181C]"
        footer={
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="hk-focus min-h-12 w-full rounded-[12px] bg-[#C93A23] text-[15px] font-bold text-white"
          >
            Done
          </button>
        }
      >
        {children}
      </BottomSheet>
    </>
  );
}
