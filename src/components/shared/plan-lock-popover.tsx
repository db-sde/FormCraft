"use client";

import { useEffect, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Feature } from "@/domains/billing/entitlements";
import { PlanLockNote } from "./plan-gate";

/**
 * A locked button where there's no room for the usual line under it (the
 * builder's header): pointing at it, or pressing it, shows the badge, the
 * reason and Upgrade (round-three retest HF-11).
 */
export function PlanLockPopover({
  feature,
  label,
  children,
}: {
  feature: Feature;
  /** What the locked button does, for screen readers. */
  label: string;
  /** The button itself. */
  children: React.ReactElement;
}) {
  const [open, setOpen] = useState(false);
  // Opened by pointing: focus stays where the person was typing.
  const pointed = useRef(false);
  const leaving = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stay = () => {
    if (leaving.current) clearTimeout(leaving.current);
    leaving.current = null;
  };
  // Time to cross the gap between the button and the note.
  const leave = () => {
    stay();
    if (pointed.current) leaving.current = setTimeout(() => setOpen(false), 200);
  };
  useEffect(
    () => () => {
      if (leaving.current) clearTimeout(leaving.current);
    },
    [],
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        asChild
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse") return;
          stay();
          if (!open) pointed.current = true;
          setOpen(true);
        }}
        onPointerLeave={leave}
        onClick={(e) => {
          // Pointing at it opened the note already: a click keeps it open
          // rather than closing it.
          e.preventDefault();
          if (!open) pointed.current = false;
          setOpen(true);
        }}
      >
        {children}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        aria-label={label}
        className="w-auto max-w-[300px]"
        onPointerEnter={stay}
        onPointerLeave={leave}
        onOpenAutoFocus={(e) => {
          if (pointed.current) e.preventDefault();
        }}
        onCloseAutoFocus={(e) => {
          if (pointed.current) e.preventDefault();
        }}
      >
        <PlanLockNote feature={feature} />
      </PopoverContent>
    </Popover>
  );
}
