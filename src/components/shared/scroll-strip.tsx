"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A row of tabs that may not fit: the current one (aria-current) is
 * scrolled into view, and an edge fades where there's more to scroll
 * to, so nothing reads as cut off (QA FC24-P01, FC24-P02).
 */
export function ScrollStrip({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ start: false, end: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({
      block: "nearest",
      inline: "center",
    });
    const measure = () => {
      const start = el.scrollLeft > 2;
      const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setMore((m) => (m.start === start && m.end === end ? m : { start, end }));
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, []);

  const mask =
    more.start && more.end
      ? "linear-gradient(to right, transparent, black 28px, black calc(100% - 28px), transparent)"
      : more.end
        ? "linear-gradient(to right, black calc(100% - 28px), transparent)"
        : more.start
          ? "linear-gradient(to right, transparent, black 28px)"
          : undefined;

  return (
    <div
      ref={ref}
      className={cn(className)}
      style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
    >
      {children}
    </div>
  );
}
