"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useOptimistic,
  useTransition,
  type KeyboardEvent,
} from "react";
import { cn } from "cn";

type Tabs = {
  /** The tab to show as selected: the clicked one at once. */
  shown: string;
  pending: boolean;
  open: (id: string, href: string, scroll?: boolean) => void;
};
const TabsContext = createContext<Tabs | null>(null);

/**
 * Tabs that are links to the same page with other search params. The
 * server takes a moment to answer and the old page stays meanwhile, so
 * the clicked tab is the selected one at once (retest N-6: the first
 * click looked like it only focused the tab, and people clicked again;
 * the pulse alone wasn't enough, round-three retest).
 */
export function TabList({
  label,
  selected,
  className,
  children,
}: {
  label: string;
  /** The open page's tab. */
  selected: string;
  className?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [shown, show] = useOptimistic(selected);

  // Arrow keys move between the tabs, as a tab list's do.
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')];
    const at = tabs.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const to =
      e.key === "ArrowRight"
        ? (at + 1) % tabs.length
        : e.key === "ArrowLeft"
          ? (at - 1 + tabs.length) % tabs.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? tabs.length - 1
              : null;
    if (to === null) return;
    e.preventDefault();
    tabs[to]?.focus();
  }

  return (
    <TabsContext.Provider
      value={{
        shown,
        pending,
        open: (id, href, scroll) =>
          start(() => {
            show(id);
            router.push(href, { scroll });
          }),
      }}
    >
      <div role="tablist" aria-label={label} className={className} onKeyDown={onKeyDown}>
        {children}
      </div>
    </TabsContext.Provider>
  );
}

export function TabLink({
  id,
  href,
  className,
  selectedClassName,
  idleClassName,
  scroll,
  children,
}: {
  id: string;
  href: string;
  className?: string;
  selectedClassName?: string;
  idleClassName?: string;
  scroll?: boolean;
  children: React.ReactNode;
}) {
  const tabs = useContext(TabsContext);
  const selected = tabs?.shown === id;
  return (
    <Link
      role="tab"
      aria-selected={selected}
      href={href}
      scroll={scroll}
      // Not called for a click that opens a new tab or window.
      onNavigate={(e) => {
        if (!tabs) return;
        e.preventDefault();
        tabs.open(id, href, scroll);
      }}
      onKeyDown={(e) => {
        if (e.key !== " ") return;
        e.preventDefault();
        e.currentTarget.click();
      }}
      className={cn(className, selected ? selectedClassName : idleClassName)}
    >
      {selected && tabs?.pending && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 animate-pulse rounded-[inherit] bg-current opacity-10"
        />
      )}
      {children}
    </Link>
  );
}
