"use client";

import Link, { useLinkStatus } from "next/link";
import { cn } from "cn";

/**
 * A tab that's a link to the same page with other search params. The
 * server takes a moment to answer and the old page stays meanwhile, so
 * the clicked tab shows it's on its way at once (retest N-6: the first
 * click looked like it only focused the tab, and people clicked again).
 */
export function TabLink({
  href,
  selected,
  className,
  pendingClassName,
  scroll,
  children,
}: {
  href: string;
  selected: boolean;
  className?: string;
  /** Added while the clicked tab's page loads. */
  pendingClassName?: string;
  scroll?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      role="tab"
      aria-selected={selected}
      href={href}
      scroll={scroll}
      className={className}
    >
      <Pending className={pendingClassName} />
      {children}
    </Link>
  );
}

function Pending({ className }: { className?: string }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 animate-pulse rounded-[inherit] bg-current opacity-10",
        className,
      )}
    />
  );
}
