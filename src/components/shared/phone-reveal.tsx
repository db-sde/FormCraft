"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "cn";

/**
 * On a phone, a section behind one row ("Put it on your website ›") that
 * opens it in place; on a bigger screen the section is simply shown
 * (phone fixes P1-6: no raw code on a phone unless asked for).
 */
export function PhoneReveal({
  label,
  hint,
  defaultOpen = false,
  children,
}: {
  label: string;
  hint?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={false}
          className="fc-focus border-border bg-card flex min-h-14 w-full items-center justify-between gap-3 rounded-[14px] border px-4 py-2.5 text-left md:hidden"
        >
          <span className="flex flex-col">
            <span className="text-[15px] font-medium">{label}</span>
            {hint && <span className="text-muted-foreground text-[13px]">{hint}</span>}
          </span>
          <ChevronRight className="text-muted-foreground size-5 shrink-0" />
        </button>
      )}
      <div className={cn(!open && "max-md:hidden")}>{children}</div>
    </>
  );
}
