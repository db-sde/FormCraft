"use client";

import { PlanBadge } from "@/components/shared/plan-badge";
import { Suspense, useRef, useState, useSyncExternalStore } from "react";
import { BlockedCreateNotice } from "@/components/dashboard/blocked-create-notice";
import {
  usePendingFormDeletes,
  usePendingArchives,
} from "@/components/dashboard/pending-form-count";
import { useStoredValue } from "@/lib/hooks/use-stored-value";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import {
  Building2,
  Palette,
  Check,
  ChevronsUpDown,
  EllipsisVertical,
  LayoutGrid,
  LayoutTemplate,
  Library,
  ListTree,
  CalendarCheck,
  LogOut,
  Moon,
  Settings,
  Trash2,
  UserRound,
  UsersRound,
  Contact,
  X,
} from "lucide-react";
import { cn } from "cn";
import { MentionsBell } from "@/components/builder/coedit/mentions-bell";
import { Dialog } from "radix-ui";
import { NewFormButton } from "@/components/dashboard/new-form-dialog";
import { logOutAction } from "@/app/(auth)/actions";
import { forgetAllKeptKeys } from "@/components/encryption/kept-key";
import type { OnboardingStep } from "@/domains/workspaces";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Brand, ProductMark } from "./brand";
import { useProductBrand, type ProductBrand } from "./product-brand";
import {
  PhoneWorkspaceSheet,
  WorkspaceSwitcher,
  type AgencyChoice,
  type WorkspaceChoice,
} from "./workspace-switcher";
import { AppPhoneTabs, phoneTitleFor } from "./app-phone-tabs";

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutGrid;
  match: string[];
  count?: number;
  /** The plan it needs, shown as a badge (bug list HF-11). */
  locked?: string;
};

function initials(name: string): string {
  const parts = name
    .trim()
    .split(/[\s@._-]+/)
    .filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

function useIsActive() {
  const pathname = usePathname();
  return (match: string[]) =>
    match.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Light / Dark / System, persisted by next-themes (Account settings has
 * the same control). */
function ThemeSegment() {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const current = mounted ? (theme ?? "system") : "system";
  const options = [
    ["system", "Auto"],
    ["light", "Light"],
    ["dark", "Dark"],
  ] as const;
  return (
    <span
      role="radiogroup"
      aria-label="Theme"
      className="border-border flex gap-px rounded-sm border p-0.5 text-[11.5px] font-semibold"
    >
      {options.map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={current === value}
          onClick={(e) => {
            e.preventDefault();
            setTheme(value);
          }}
          className={cn(
            "fc-focus rounded-xs px-1.5 py-0.5",
            current === value
              ? "bg-secondary text-secondary-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </span>
  );
}

const CHECKLIST_KEY = "fc-checklist-dismissed";

function GettingStarted({ steps }: { steps: OnboardingStep[] }) {
  // Hidden on the server pass so a dismissed card never flashes in.
  const [stored, store] = useStoredValue(CHECKLIST_KEY, "1");
  const dismissed = stored === "1";

  const done = steps.filter((s) => s.done).length;
  if (dismissed || done === steps.length) return null;
  const next = steps.findIndex((s) => !s.done);

  return (
    <div className="border-ink bg-background relative flex flex-col gap-2.5 rounded-lg border border-dashed p-3.5">
      <div className="dark:text-primary text-[11px] leading-none font-bold tracking-[0.1em] text-[var(--chip-draft-fg)] uppercase">
        Getting started · {done} of {steps.length}
      </div>
      <div className="font-heading text-base leading-[1.2] font-bold">
        Let&apos;s get your first responses in
      </div>
      <ol className="flex flex-col gap-1">
        {steps.map((step, i) => (
          <li key={step.id}>
            <Link
              href={step.href}
              className={cn(
                "fc-focus flex items-center gap-2 rounded-sm border px-2 py-1.5",
                i === next
                  ? "border-ink bg-primary text-primary-foreground"
                  : "hover:bg-hover-wash border-transparent",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "border-ink grid size-[18px] shrink-0 place-items-center rounded-full border text-[9px] font-bold",
                  step.done ? "bg-secondary text-secondary-foreground" : "bg-card",
                )}
              >
                {step.done ? <Check className="size-2.5 stroke-[3]" /> : null}
              </span>
              <span
                className={cn(
                  "text-[13px] font-semibold",
                  step.done && "text-muted-foreground line-through",
                )}
              >
                {step.label}
                {step.done && <span className="sr-only"> (done)</span>}
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <button
        type="button"
        aria-label="Hide getting started"
        onClick={() => store("1")}
        className="fc-focus text-muted-foreground hover:bg-hover-wash absolute top-2 right-2 grid size-6 place-items-center rounded-xs"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

/** On an agency's own sign-in address (white-label phase C): who runs the
 * plan and how to reach them, in place of plan and upgrade links. */
function ManagedNote({ product }: { product: ProductBrand }) {
  if (!product.agencyName && !product.supportEmail) return null;
  return (
    <p className="border-border text-muted-foreground mb-1.5 rounded-[8px] border p-3 text-[13.5px]">
      {product.agencyName && <>Your plan is managed by {product.agencyName}. </>}
      {product.supportEmail && (
        <>
          Questions?{" "}
          <a
            className="fc-focus text-foreground font-semibold underline"
            href={`mailto:${product.supportEmail}`}
          >
            {product.supportEmail}
          </a>
        </>
      )}
    </p>
  );
}

function MenuPlan({
  plan,
  onNavigate,
}: {
  plan: NonNullable<Parameters<typeof AppShell>[0]["plan"]>;
  onNavigate: () => void;
}) {
  const limit = plan.responseLimit ?? null;
  const used = plan.responses ?? 0;
  const percent = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div className="border-border mb-1.5 flex flex-col gap-2 rounded-[8px] border p-3">
      <span className="flex items-baseline justify-between gap-3">
        <b className="text-[14.5px]">{plan.name} plan</b>
        <Link
          href="/settings?tab=plan"
          onClick={onNavigate}
          className="fc-focus text-primary -my-2 flex min-h-11 items-center rounded-xs text-[14px] font-bold"
        >
          {plan.free ? "Upgrade" : "Manage plan"}
        </Link>
      </span>
      {plan.responses !== undefined && (
        <>
          <span className="text-muted-foreground text-[13px]">
            {used.toLocaleString("en-US")}
            {limit === null
              ? " responses this month"
              : ` of ${limit.toLocaleString("en-US")} responses this month`}
          </span>
          {limit !== null && (
            <span
              role="meter"
              aria-label="Responses this month"
              aria-valuemin={0}
              aria-valuemax={limit}
              aria-valuenow={Math.min(used, limit)}
              className="bg-muted block h-1.5 overflow-hidden rounded-full"
            >
              <span className="bg-indigo block h-full" style={{ width: `${percent}%` }} />
            </span>
          )}
        </>
      )}
    </div>
  );
}

function AccountMenu({ userName, userEmail }: { userName: string; userEmail: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Account menu"
          className="fc-focus hover:bg-hover-wash aria-expanded:bg-hover-wash flex w-full items-center gap-2.5 rounded-sm p-1.5 text-left"
        >
          <span className="border-ink bg-primary text-primary-foreground grid size-[34px] shrink-0 place-items-center rounded-full border text-xs leading-none font-bold">
            {initials(userName || userEmail)}
          </span>
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="truncate text-[13.5px] font-semibold">
              {userName || "Your account"}
            </span>
            <span className="text-muted-foreground truncate text-xs">{userEmail}</span>
          </span>
          <EllipsisVertical className="text-muted-foreground size-4 shrink-0" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-[248px]">
        <div className="flex flex-col gap-0.5 px-2.5 py-2">
          <b className="truncate text-sm">{userName || "Your account"}</b>
          <span className="text-muted-foreground truncate text-[12.5px]">
            {userEmail}
          </span>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings">
            <UserRound /> Account settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={(e) => e.preventDefault()}
          className="focus:bg-transparent"
        >
          <Moon />
          <span className="flex-1">Theme</span>
          <ThemeSegment />
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <form action={logOutAction} onSubmit={() => void forgetAllKeptKeys()}>
          <DropdownMenuItem asChild>
            <button type="submit" className="w-full">
              <LogOut /> Log out
            </button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "New form": a blank one, only a welcome screen (QA FC4-26). The
 * short starter is "Start from scratch" on the templates page. */
function Sidebar({
  nav,
  workspaceName,
  workspaceId,
  workspaces,
  agencies,
  canEdit,
  memberCount,
  userName,
  userEmail,
  steps,
  showChecklist,
  aiLocked = false,
}: {
  /** AI drafting isn't on the plan: the New form dialog locks it (HF-11). */
  aiLocked?: boolean;
  nav: NavItem[];
  workspaceName: string;
  workspaceId: string;
  workspaces: WorkspaceChoice[];
  agencies: AgencyChoice[];
  canEdit: boolean;
  memberCount: number;
  userName: string;
  userEmail: string;
  steps: OnboardingStep[];
  showChecklist: boolean;
}) {
  const isActive = useIsActive();
  return (
    <div className="flex h-full flex-col gap-[18px] px-4 py-[22px]">
      <div className="flex items-center justify-between gap-2 px-1.5">
        <Brand href="/dashboard" />
        {/* @mentions in builder comments (P3 spec 50). */}
        <MentionsBell />
      </div>
      <WorkspaceSwitcher
        name={workspaceName}
        memberCount={memberCount}
        workspaceId={workspaceId}
        workspaces={workspaces}
        agencies={agencies}
      />
      {canEdit && <NewFormButton aiLocked={aiLocked} />}
      <nav aria-label="Main" className="flex flex-col gap-1">
        {nav.map((item) => {
          const active = isActive(item.match);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "fc-focus flex h-10 items-center gap-3 rounded-sm px-3 text-[14.5px] transition-colors",
                active
                  ? "bg-sidebar-primary text-sidebar-primary-foreground font-semibold"
                  : "text-muted-foreground hover:bg-hover-wash hover:text-foreground font-medium",
              )}
            >
              <Icon className="size-[18px] shrink-0 stroke-[1.75]" />
              <span className="flex-1">{item.label}</span>
              {item.count !== undefined && <span className="text-xs">{item.count}</span>}
              {item.locked && <PlanBadge plan={item.locked} />}
            </Link>
          );
        })}
      </nav>
      <div className="flex-1" />
      {showChecklist && <GettingStarted steps={steps} />}
      <AccountMenu userName={userName} userEmail={userEmail} />
    </div>
  );
}

/**
 * The creator workspace frame (Part 3): a 256px sidebar on desktop
 * (logo, workspace, New form, nav, getting-started card, account menu)
 * and, on phones, a top bar whose menu opens a bottom sheet.
 */
export function AppShell({
  workspaceName,
  workspaceId,
  workspaces,
  agencies = [],
  isAgencyHome = false,
  agencyUpsell = false,
  canEdit,
  memberCount,
  formCount,
  trashCount,
  steps,
  userName,
  userEmail,
  phoneHeader,
  phoneFooter,
  plan,
  children,
}: {
  /** The workspace's plan, for the phone header's chip and the new-form
   * sheet's "Paid plans" badge (P1-1, P1-2). */
  plan?: {
    name: string;
    free: boolean;
    aiLocked: boolean;
    /** The plan the block library needs, when it isn't on this one. */
    blocksNeed?: string | null;
    /** Completed responses this month, and the plan's limit (null: none). */
    responses?: number;
    responseLimit?: number | null;
  };
  /** A form's own header on a phone, in place of the app's (P1-3). */
  phoneHeader?: React.ReactNode;
  /** A form's bottom tab bar on a phone (P1-3). */
  phoneFooter?: React.ReactNode;
  workspaceName: string;
  workspaceId: string;
  workspaces: WorkspaceChoice[];
  /** The agencies behind the workspaces listed (P1 spec 1). */
  agencies?: AgencyChoice[];
  /** The agency's own workspace: the menu gets Clients. */
  isAgencyHome?: boolean;
  /** An owner or admin of a workspace outside any agency: Clients shows,
   * locked with the Agency badge, instead of not at all (HF-11). */
  agencyUpsell?: boolean;
  /** Editors and up can create forms; viewers only look. */
  canEdit: boolean;
  memberCount: number;
  formCount: number;
  /** What the person sees in Trash (P1 spec 11); none for viewers. */
  trashCount?: number;
  steps: OnboardingStep[];
  userName: string;
  userEmail: string;
  children: React.ReactNode;
}) {
  const product = useProductBrand();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const isActive = useIsActive();
  const pathname = usePathname();
  const phoneTitle = phoneTitleFor(pathname);
  // Deletes still in their Undo window, or not yet in these numbers
  // (QA NF26-28): the counts match the list straight away.
  const pendingDeletes = usePendingFormDeletes(formCount);
  const pendingArchives = usePendingArchives();

  const nav: NavItem[] = [
    {
      href: "/dashboard",
      label: "Forms",
      icon: LayoutGrid,
      // A form's own pages live under /forms/*.
      match: ["/dashboard", "/forms"],
      count: Math.max(0, formCount - pendingDeletes + pendingArchives),
    },
    ...(agencyUpsell && !isAgencyHome && !product.whiteLabel
      ? [
          {
            href: "/clients",
            label: "Clients",
            icon: Building2,
            match: ["/clients"],
            locked: "Agency",
          },
        ]
      : []),
    ...(isAgencyHome
      ? [
          { href: "/clients", label: "Clients", icon: Building2, match: ["/clients"] },
          // The shared brand kit (P1 spec 12).
          {
            href: "/brand-kit",
            label: "Brand kit",
            icon: Palette,
            match: ["/brand-kit"],
          },
        ]
      : []),
    { href: "/leads", label: "Leads", icon: UsersRound, match: ["/leads"] },
    // Contact lists for survey sends (P3 spec 40).
    { href: "/contacts", label: "Contacts", icon: Contact, match: ["/contacts"] },
    {
      href: "/templates",
      label: "Templates",
      icon: LayoutTemplate,
      match: ["/templates"],
    },
    {
      href: "/blocks",
      label: "Blocks",
      icon: Library,
      match: ["/blocks"],
      // Badged like the page itself says (round-four retest).
      ...(plan?.blocksNeed && !product.whiteLabel ? { locked: plan.blocksNeed } : {}),
    },
    // Dependent dropdowns' lists (P3 spec 57).
    { href: "/lists", label: "Lists", icon: ListTree, match: ["/lists"] },
    { href: "/bookings", label: "Bookings", icon: CalendarCheck, match: ["/bookings"] },
    { href: "/settings", label: "Settings", icon: Settings, match: ["/settings"] },
    // Trash (P1 spec 11): editors and admins; viewers have none.
    ...(canEdit
      ? [
          {
            href: "/trash",
            label: "Trash",
            icon: Trash2,
            match: ["/trash"],
            count: (trashCount ?? 0) + pendingDeletes,
          },
        ]
      : []),
  ];
  // The checklist lives with the forms, not on templates or settings.
  const showChecklist =
    !pathname.startsWith("/templates") && !pathname.startsWith("/settings");

  return (
    <div className="bg-canvas flex min-h-dvh">
      <Suspense fallback={null}>
        <BlockedCreateNotice />
      </Suspense>
      <aside className="border-sidebar-border bg-sidebar sticky top-0 hidden h-dvh w-64 shrink-0 overflow-y-auto border-r md:block">
        <Sidebar
          nav={nav}
          workspaceName={workspaceName}
          workspaceId={workspaceId}
          workspaces={workspaces}
          agencies={agencies}
          canEdit={canEdit}
          memberCount={memberCount}
          userName={userName}
          userEmail={userEmail}
          steps={steps}
          showChecklist={showChecklist}
          aiLocked={plan?.aiLocked}
        />
      </aside>

      {/* Phones: a real modal bottom sheet, so Escape closes it, Tab
          stays inside it, and focus goes back to the menu button. */}
      <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="bg-scrim data-open:animate-in data-open:fade-in-0 fixed inset-0 z-50 md:hidden" />
          <Dialog.Content
            className="border-ink bg-card data-open:animate-in data-open:slide-in-from-bottom-6 fixed inset-x-0 bottom-0 z-50 flex max-h-[calc(100dvh-24px)] flex-col gap-1.5 overflow-y-auto overscroll-contain rounded-t-[20px] border-t px-4 pt-3 pb-7 outline-none md:hidden"
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              // There's no Dialog.Trigger (the button lives in the top
              // bar), so say where focus goes back to.
              event.preventDefault();
              menuButtonRef.current?.focus();
            }}
          >
            <Dialog.Title className="sr-only">Menu</Dialog.Title>
            <span
              aria-hidden
              className="bg-input mb-2.5 h-1 w-10 self-center rounded-full"
            />
            {/* The account row; with more than one workspace it opens
                "Switch workspace" (P1 spec 1, screen agency-m1). */}
            <button
              type="button"
              disabled={workspaces.length < 2}
              onClick={() => setSwitchOpen(true)}
              aria-label={
                workspaces.length < 2 ? undefined : `Switch workspace: ${workspaceName}`
              }
              className="fc-focus border-border bg-background mb-1.5 flex min-h-14 items-center gap-3 rounded-[8px] border p-2.5 text-left disabled:cursor-default"
            >
              <span className="border-ink bg-primary text-primary-foreground grid size-9 shrink-0 place-items-center rounded-full border text-xs font-bold">
                {initials(userName || userEmail)}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <b className="truncate text-[14.5px]">{workspaceName}</b>
                <span className="text-muted-foreground truncate text-[12.5px]">
                  {userEmail}
                </span>
              </span>
              {workspaces.length > 1 && (
                <ChevronsUpDown className="text-muted-foreground size-4 shrink-0" />
              )}
            </button>
            {/* The plan and this month's responses, with the way up
                (phone fixes P2-14). The sheet closes from its scrim,
                Escape or a link, so no close button in the account row. */}
            {product.whiteLabel ? (
              <ManagedNote product={product} />
            ) : (
              plan && <MenuPlan plan={plan} onNavigate={() => setMobileOpen(false)} />
            )}
            {/* Starting a form from a phone (F-52). */}
            {canEdit && <NewFormButton className="mb-1.5" aiLocked={plan?.aiLocked} />}
            {nav.map((item) => {
              const active = isActive(item.match);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "fc-focus flex h-[52px] items-center gap-3.5 rounded-[8px] px-3.5 text-base",
                    active
                      ? "bg-secondary text-secondary-foreground font-semibold"
                      : "hover:bg-hover-wash",
                  )}
                >
                  <Icon className="size-5 stroke-[1.75]" />
                  {item.label}
                </Link>
              );
            })}
            <form
              action={logOutAction}
              onSubmit={() => void forgetAllKeptKeys()}
              className="border-border border-t"
            >
              <button
                type="submit"
                className="fc-focus hover:bg-hover-wash flex h-[52px] w-full items-center gap-3.5 rounded-[8px] px-3.5 text-base"
              >
                <LogOut className="size-5 stroke-[1.75]" />
                Log out
              </button>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <PhoneWorkspaceSheet
        open={switchOpen}
        onOpenChange={setSwitchOpen}
        workspaceId={workspaceId}
        workspaces={workspaces}
        agencies={agencies}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {phoneHeader && <div className="sticky top-0 z-30 md:hidden">{phoneHeader}</div>}
        <header
          className={cn(
            // The pill header, as on the public site and the staff portal
            // (phone fixes P2-17): one header style everywhere.
            "border-border bg-card/90 sticky top-3 z-30 mx-3 mt-3 flex h-14 items-center gap-2.5 rounded-full border pr-1 pl-4 shadow-[0_8px_32px_rgba(23,24,28,.08)] backdrop-blur-xl md:hidden",
            phoneHeader && "hidden",
          )}
        >
          {phoneTitle ? (
            <>
              <Link
                href="/dashboard"
                aria-label="Home"
                className="fc-focus shrink-0 rounded-xs"
              >
                <ProductMark size={26} />
              </Link>
              <span className="min-w-0 truncate text-[20px] leading-tight font-bold">
                {phoneTitle}
              </span>
            </>
          ) : (
            <Brand href="/dashboard" size="sm" />
          )}
          <div className="flex-1" />
          <MentionsBell />
          {plan && !product.whiteLabel && (
            <Link
              href="/settings?tab=plan"
              className="fc-focus border-input flex h-8 shrink-0 items-center rounded-full border px-3 text-[13px] font-medium"
            >
              {plan.free ? (
                <>
                  Free ·<span className="text-primary ml-1 font-bold">Upgrade</span>
                </>
              ) : (
                plan.name
              )}
            </Link>
          )}
          <button
            ref={menuButtonRef}
            type="button"
            aria-label="Open menu"
            onClick={() => setMobileOpen(true)}
            className="fc-focus grid size-11 shrink-0 place-items-center rounded-full"
          >
            <span className="bg-indigo grid size-9 place-items-center rounded-full text-[13px] font-bold text-white">
              {initials(userName || userEmail)}
            </span>
          </button>
        </header>
        <main
          className={cn(
            "flex-1",
            // Room for whichever tab bar the phone shows.
            "max-md:pb-[calc(60px+env(safe-area-inset-bottom))]",
          )}
        >
          <div
            className={cn(
              "mx-auto w-full px-4 py-5 sm:px-10 sm:py-8",
              // The responses table runs full width (Part 8 §2); every
              // other page keeps a 1200px column.
              /^\/forms\/[^/]+\/responses\/?$/.test(pathname)
                ? "max-w-none"
                : "max-w-[1200px]",
            )}
          >
            {children}
          </div>
        </main>
        {phoneFooter ? (
          <div className="md:hidden">{phoneFooter}</div>
        ) : (
          <AppPhoneTabs clients={isAgencyHome} />
        )}
      </div>
    </div>
  );
}
