"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Funnel } from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { InPhoneHeader } from "@/components/forms/phone-header-slot";

/**
 * By question's filters on a phone (Formflow steps-m1; QA NF26-25): a
 * funnel in the header opens them in a sheet. A dot on the funnel says
 * some filter is set.
 */
export function StepsPhoneFilters({
  filtered,
  children,
}: {
  filtered: boolean;
  children: React.ReactNode;
}) {
  // Open while the address stays the same: picking a filter is a link,
  // so the sheet closes as the page changes.
  const search = useSearchParams().toString();
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === search;
  const setOpen = (next: boolean) => setOpenAt(next ? search : null);
  return (
    <InPhoneHeader>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={filtered ? "Filters (some set)" : "Filters"}
        data-testid="steps-phone-filters"
        className="fc-focus hover:bg-hover-wash relative grid size-11 shrink-0 place-items-center rounded-full md:hidden"
      >
        <Funnel className="size-5" />
        {filtered && (
          <span
            aria-hidden
            className="bg-primary absolute top-2.5 right-2.5 size-2 rounded-full"
          />
        )}
      </button>
      <BottomSheet open={open} onOpenChange={setOpen} title="Filters">
        {children}
      </BottomSheet>
    </InPhoneHeader>
  );
}
