"use client";

import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** An (i) button that explains a term: opens on click or tap, so it
 * works on touch screens and from the keyboard alike. */
export function InfoTip({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={label}
        className="fc-focus text-muted-foreground hover:text-foreground inline-flex size-5 items-center justify-center rounded"
      >
        <Info className="size-3.5" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="bg-secondary text-secondary-foreground w-[260px] border-0 p-3 text-[12.5px] leading-relaxed"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
