"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, Inbox, LayoutGrid, LayoutTemplate, UserRound } from "lucide-react";
import { cn } from "cn";

/**
 * The app's bottom tab bar on a phone (phone fixes P1-1): Forms,
 * Templates, Inbox and Account. A form's own pages have their own bar.
 */
const TABS = [
  { href: "/dashboard", label: "Forms", icon: LayoutGrid, match: ["/dashboard"] },
  { href: "/templates", label: "Templates", icon: LayoutTemplate, match: ["/templates"] },
  { href: "/inbox", label: "Inbox", icon: Inbox, match: ["/inbox"] },
  { href: "/settings", label: "Account", icon: UserRound, match: ["/settings"] },
] as const;

/** An agency's own workspace swaps Templates for Clients (P1 spec 1,
 * screen agency-m2); Templates stays in the menu. */
const CLIENTS_TAB = {
  href: "/clients",
  label: "Clients",
  icon: Building2,
  match: ["/clients"],
} as const;

/** What the phone header calls the page, for the tab pages. */
export function phoneTitleFor(pathname: string): string | null {
  if (pathname === "/brand-kit") return "Brand kit";
  if (pathname === "/contacts") return "Contacts";
  for (const tab of [...TABS, CLIENTS_TAB]) {
    if (tab.match.some((m) => pathname === m || pathname.startsWith(`${m}/`))) {
      return tab.label;
    }
  }
  return null;
}

export function AppPhoneTabs({ clients = false }: { clients?: boolean }) {
  const pathname = usePathname();
  const tabs = clients ? [TABS[0], CLIENTS_TAB, TABS[2], TABS[3]] : TABS;
  return (
    <nav
      aria-label="App"
      className="border-border bg-card fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t px-2 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {tabs.map(({ href, label, icon: Icon, match }) => {
        const on = match.some((m) => pathname === m || pathname.startsWith(`${m}/`));
        return (
          <Link
            key={href}
            href={href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "fc-focus flex h-[60px] min-w-0 flex-col items-center justify-center gap-[3px] text-[12px]",
              on ? "text-primary font-bold" : "text-muted-foreground",
            )}
          >
            <Icon className="size-[22px]" strokeWidth={on ? 2.2 : 1.9} aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
