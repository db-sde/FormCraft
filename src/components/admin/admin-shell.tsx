"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Search, X } from "lucide-react";
import { Logo } from "@/components/app-shell/brand";
import { cn } from "cn";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { ZoneNote } from "./admin-time";

export type NavItem = {
  href: string;
  label: string;
  badge?: number;
  /** Which count the badge shows ("approvals"), to refresh it. */
  countKey?: string;
};
export type NavGroup = { label: string; items: NavItem[] };

/** The page a path belongs to: the longest nav link it starts with. */
function activeHref(groups: NavGroup[], path: string): string | null {
  let best: string | null = null;
  for (const g of groups)
    for (const item of g.items) {
      const match =
        item.href === "/admin"
          ? path === "/admin"
          : path === item.href || path.startsWith(`${item.href}/`);
      if (match && (!best || item.href.length > best.length)) best = item.href;
    }
  return best;
}

/** The phone menu (phone fixes P1-10): Home and Approvals are in the
 * bottom bar, so Overview goes; Alerts joins Platform. */
function phoneGroups(groups: NavGroup[]): NavGroup[] {
  const alerts = groups
    .flatMap((g) => g.items)
    .filter((i) => i.href.startsWith("/admin/operations#"));
  return groups
    .filter((g) => g.label !== "Overview")
    .map((g) => (g.label === "Platform" ? { ...g, items: [...alerts, ...g.items] } : g));
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

function Badge({ n, on }: { n?: number; on?: boolean }) {
  if (!n) return null;
  return (
    <span
      className={cn(
        "ml-auto rounded-full px-2 py-px text-xs font-bold tabular-nums",
        on ? "bg-white text-[#17181C]" : "bg-[#C93A23] text-white",
      )}
    >
      <span className="sr-only">(</span>
      {n}
      <span className="sr-only"> waiting)</span>
    </span>
  );
}

function NavList({
  groups,
  path,
  onNavigate,
}: {
  groups: NavGroup[];
  path: string;
  onNavigate?: () => void;
}) {
  const active = activeHref(groups, path);
  return (
    <>
      {groups.map((g) => (
        <div key={g.label} className="flex flex-col gap-0.5">
          <div className="mx-3.5 mt-[18px] mb-1.5 text-[11px] font-bold tracking-[0.08em] text-[#5E626B] uppercase">
            {g.label}
          </div>
          {g.items.map((item) => {
            const on = item.href === active;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "hk-focus flex min-h-10 items-center gap-2.5 rounded-full px-3.5 text-sm font-medium",
                  on
                    ? "bg-[#17181C] text-white"
                    : "text-[#3D4048] hover:bg-[#EAE7E1] hover:text-[#17181C]",
                )}
              >
                {item.label}
                <Badge n={item.badge} on={on} />
              </Link>
            );
          })}
        </div>
      ))}
    </>
  );
}

function Footer({
  name,
  role,
  signOut,
}: {
  name: string;
  role: string;
  signOut: (formData: FormData) => void;
}) {
  return (
    // Pinned to the bottom of the sidebar, so Sign out stays in reach on a
    // short screen such as a phone on its side (QA AD24-15).
    <div className="sticky bottom-0 mt-auto flex flex-col gap-1 border-t border-[#D9D6CF] bg-[#F4F2EE] px-3 pt-4 text-[13px] text-[#3D4048]">
      <span className="font-bold text-[#17181C]">
        {name} · {role}
      </span>
      <ZoneNote />
      <form action={signOut}>
        <SignOutButton className="hk-focus mt-1 min-h-11 rounded-xs text-left font-bold text-[#17181C] underline disabled:no-underline disabled:opacity-70" />
      </form>
    </div>
  );
}

/**
 * The staff portal's frame (admin handoff §3, §5.8): a grouped sidebar
 * with counts, a floating top bar with the breadcrumb, search and a "Live
 * data" pill; on a phone, a menu drawer and a bottom tab bar.
 */
export function AdminShell({
  groups,
  name,
  role,
  live,
  approvals,
  signOut,
  refreshCounts,
  children,
}: {
  groups: NavGroup[];
  name: string;
  role: string;
  /** This is the production database. */
  live: boolean;
  approvals?: number;
  signOut: (formData: FormData) => void;
  /** The counts now, asked for on each page change (AD-4). */
  refreshCounts?: () => Promise<Record<string, number> | null>;
  children: React.ReactNode;
}) {
  const path = usePathname() ?? "/admin";
  const [fresh, setFresh] = useState<{
    base: NavGroup[];
    counts: Record<string, number>;
  } | null>(null);
  const started = useRef(false);
  const latestGroups = useRef(groups);
  useEffect(() => {
    latestGroups.current = groups;
  }, [groups]);
  useEffect(() => {
    // The layout's own counts are new on the first page; after that it
    // stays mounted, so ask again whenever the page changes.
    if (!started.current || !refreshCounts) {
      started.current = true;
      return;
    }
    let live = true;
    const base = latestGroups.current;
    refreshCounts()
      .then((counts) => {
        if (live && counts) setFresh({ base, counts });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [path, refreshCounts]);
  // Counts asked for since the layout last drew, else the layout's own.
  const shown: NavGroup[] =
    fresh && fresh.base === groups
      ? groups.map((g) => ({
          ...g,
          items: g.items.map((i) =>
            i.countKey ? { ...i, badge: fresh.counts[i.countKey] ?? 0 } : i,
          ),
        }))
      : groups;
  const approvalsShown =
    fresh && fresh.base === groups ? (fresh.counts.approvals ?? approvals) : approvals;
  const [open, setOpen] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  /** The button that opened the phone menu, to hand focus back (QA-2). */
  const menuOpener = useRef<HTMLElement | null>(null);
  const openMenu = (e: React.MouseEvent<HTMLElement>) => {
    menuOpener.current = e.currentTarget;
    setOpen(true);
  };
  const canSearch = groups.some((g) =>
    g.items.some((i) => i.href === "/admin/customers"),
  );
  const hasApprovals = groups.some((g) =>
    g.items.some((i) => i.href === "/admin/approvals"),
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)))
        return;
      if (!search.current || search.current.offsetParent === null) return;
      e.preventDefault();
      search.current.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const livePill = (
    <span
      className={cn(
        "rounded-full px-2.5 py-[3px] text-xs font-bold whitespace-nowrap",
        live ? "bg-[#DDF0E3] text-[#1A6B43]" : "bg-[#F4F2EE] text-[#3D4048]",
      )}
      title={
        live ? "This is production: changes reach real customers." : "Not production."
      }
    >
      {live ? "Live data" : "Test data"}
    </span>
  );

  return (
    <div className="hk-admin flex min-h-dvh bg-white text-[#17181C]">
      <nav
        aria-label="Staff portal"
        className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col overflow-y-auto bg-[#F4F2EE] px-4 pt-5 pb-5 min-[820px]:flex"
      >
        <Link
          href="/admin"
          aria-label="Haikuform staff home"
          className="hk-focus flex items-end gap-2 self-start rounded-xs px-3"
        >
          <Logo height={24} />
          <span className="text-sm font-medium text-[#5E626B]">staff</span>
        </Link>
        <NavList groups={shown} path={path} />
        <Footer name={name} role={role} signOut={signOut} />
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Desktop top bar */}
        <header className="sticky top-3.5 z-20 mx-6 mt-3.5 hidden flex-wrap items-center gap-x-4 gap-y-2 rounded-[28px] border border-[rgba(23,24,28,.08)] bg-white/85 py-2 pr-2 pl-[22px] shadow-[0_8px_32px_rgba(23,24,28,.08)] backdrop-blur-xl min-[820px]:flex">
          {/* The page's own linked trail says where you are; the bar
              doesn't repeat it (phone fixes P2-10). */}
          {canSearch && (
            <form
              action="/admin/search"
              role="search"
              className="ml-auto max-w-[380px] min-w-[260px] flex-1"
            >
              <label className="sr-only" htmlFor="admin-search">
                Search customers, forms and emails
              </label>
              <input
                ref={search}
                id="admin-search"
                name="q"
                type="search"
                minLength={2}
                maxLength={120}
                placeholder="Search customers, forms, emails  ( / )"
                className="hk-focus min-h-11 w-full rounded-full border border-transparent bg-[#F4F2EE] px-4 text-sm placeholder:text-[#5E626B] focus:border-[#1E3A5F] focus:bg-white"
              />
            </form>
          )}
          <span className={canSearch ? "" : "ml-auto"}>{livePill}</span>
        </header>

        {/* Phone top bar */}
        <header className="sticky top-3 z-20 mx-3 mt-3 flex items-center gap-2 rounded-full border border-[rgba(23,24,28,.08)] bg-white/90 p-1.5 shadow-[0_8px_32px_rgba(23,24,28,.08)] backdrop-blur-xl min-[820px]:hidden">
          <Link
            href="/admin"
            aria-label="Haikuform staff home"
            className="hk-focus ml-2 flex items-end gap-1.5 rounded-xs"
          >
            <Logo height={20} />
            <span className="text-xs font-medium text-[#5E626B]">staff</span>
          </Link>
          <span className="ml-auto">{livePill}</span>
          {canSearch && (
            <Link
              href="/admin/search"
              aria-label="Search"
              className="hk-focus grid size-11 place-items-center rounded-full"
            >
              <Search className="size-5" />
            </Link>
          )}
          {/* On the right, the side the menu opens from (P1-10). */}
          <button
            type="button"
            aria-label="Open the menu"
            aria-expanded={open}
            onClick={openMenu}
            className="hk-focus grid size-11 place-items-center rounded-full bg-[#17181C] text-white"
          >
            <Menu className="size-5" />
          </button>
        </header>

        <main
          id="admin-main"
          className="mx-auto flex w-full max-w-[1160px] flex-col gap-6 px-8 pt-8 pb-16 max-[820px]:px-4 max-[820px]:pt-5 max-[820px]:pb-28"
        >
          {children}
        </main>
      </div>

      {/* Phone bottom tabs */}
      <nav
        aria-label="Quick links"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-[#E6E3DD] bg-[#F4F2EE] pb-[env(safe-area-inset-bottom)] min-[820px]:hidden"
      >
        {[
          { href: "/admin", label: "Home", show: true },
          { href: "/admin/customers", label: "Customers", show: canSearch },
          {
            href: "/admin/approvals",
            label: "Approvals",
            show: hasApprovals,
            badge: approvalsShown,
          },
        ]
          .filter((t) => t.show)
          .map((t) => {
            const on = activeHref(groups, path) === t.href;
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "hk-focus flex min-h-14 items-center justify-center gap-1 border-t-[3px] text-sm",
                  on
                    ? "border-[#C93A23] font-bold"
                    : "border-transparent font-medium text-[#3D4048]",
                )}
              >
                {t.label}
                {t.badge ? (
                  <span className="text-xs font-bold text-[#C93A23]">{t.badge}</span>
                ) : null}
              </Link>
            );
          })}
        <button
          type="button"
          onClick={openMenu}
          className="hk-focus col-start-4 flex min-h-14 items-center justify-center border-t-[3px] border-transparent text-sm font-medium text-[#3D4048]"
        >
          More
        </button>
      </nav>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          onCloseAutoFocus={(e) => {
            if (menuOpener.current?.isConnected) {
              e.preventDefault();
              menuOpener.current.focus();
            }
          }}
          className="top-0 right-0 left-auto flex h-dvh w-[min(320px,88vw)] max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 border-l border-[#E6E3DD] bg-[#F4F2EE] p-0 min-[820px]:hidden sm:max-w-none"
        >
          <DialogTitle className="sr-only">Menu</DialogTitle>
          <DialogDescription className="sr-only">
            Every staff portal page you can open.
          </DialogDescription>
          <div className="flex items-center gap-3 border-b border-[#E6E3DD] px-4 py-3">
            <span
              aria-hidden
              className="grid size-10 shrink-0 place-items-center rounded-full bg-[#1E3A5F] text-sm font-bold text-white"
            >
              {initials(name)}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[15px] font-bold">{name}</span>
              {/* Wraps rather than cutting "Times shown in IST" (QA AD24-12). */}
              <span className="text-[13px] [overflow-wrap:anywhere] text-[#5E626B]">
                {role} · <ZoneNote />
              </span>
            </span>
            <DialogClose
              aria-label="Close the menu"
              className="hk-focus grid size-11 shrink-0 place-items-center rounded-full"
            >
              <X className="size-5" />
            </DialogClose>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4">
            <NavList
              groups={phoneGroups(shown)}
              path={path}
              onNavigate={() => setOpen(false)}
            />
          </div>
          {/* Always in view, never below the fold (P2-9). */}
          <form
            action={signOut}
            className="border-t border-[#E6E3DD] px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]"
          >
            <SignOutButton className="hk-focus min-h-12 w-full rounded-[12px] border border-[#C9C6BF] bg-white text-[15px] font-bold disabled:opacity-70" />
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Says it's working at once: ending every session takes a moment, and
 * the page used to sit unchanged until the redirect (QA AD24-09). */
function SignOutButton({ className }: { className: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-live="polite" className={className}>
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}
