import Link from "next/link";
import {
  ChevronLeft,
  Inbox,
  ListOrdered,
  Palette,
  SlidersHorizontal,
} from "lucide-react";
import { cn } from "cn";

/** The four places of a form on a phone (phone fixes P1-3). Integrations
 * and Share live under Settings there. */
export type FormPhoneTab = "questions" | "design" | "settings" | "responses";

export type FormPhoneStatus = {
  text: string;
  tone: "good" | "warn" | "muted" | "bad";
};

const TONE: Record<FormPhoneStatus["tone"], string> = {
  good: "text-[var(--chip-live-fg)]",
  warn: "text-[var(--chip-changes-fg)]",
  muted: "text-muted-foreground",
  bad: "text-destructive",
};

/**
 * One 60px header for every page of a form on a phone: back to the
 * forms, the form's name with its state under it, and the page's own
 * actions (phone fixes P1-3: "the same header on all four tabs").
 */
export function FormPhoneHeader({
  title,
  status,
  actions,
  className,
}: {
  /** The name: text, or the builder's rename field. */
  title: React.ReactNode;
  status: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "border-border bg-card sticky top-0 z-30 flex h-[60px] shrink-0 items-center gap-1 border-b pr-2 pl-1",
        className,
      )}
    >
      <Link
        href="/dashboard"
        aria-label="Back to forms"
        className="fc-focus hover:bg-hover-wash grid size-11 shrink-0 place-items-center rounded-full"
      >
        <ChevronLeft className="size-[22px]" strokeWidth={2.2} />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        {typeof title === "string" ? (
          <h1 className="truncate text-[17px] leading-tight font-bold">{title}</h1>
        ) : (
          title
        )}
        {status}
      </div>
      {actions}
    </header>
  );
}

/** The state line under the name: "Live · All changes saved". */
export function FormPhoneStatusLine({
  status,
  className,
  ...rest
}: {
  status: FormPhoneStatus;
  className?: string;
} & React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      {...rest}
      className={cn(
        "truncate text-xs leading-tight font-medium",
        TONE[status.tone],
        className,
      )}
    >
      {status.text}
    </span>
  );
}

const ITEMS: {
  tab: FormPhoneTab;
  label: string;
  icon: typeof ListOrdered;
  href: (formId: string) => string;
}[] = [
  {
    tab: "questions",
    label: "Questions",
    icon: ListOrdered,
    href: (id) => `/forms/${id}`,
  },
  {
    tab: "design",
    label: "Design",
    icon: Palette,
    href: (id) => `/forms/${id}?pane=design`,
  },
  {
    tab: "settings",
    label: "Settings",
    icon: SlidersHorizontal,
    href: (id) => `/forms/${id}/settings`,
  },
  {
    tab: "responses",
    label: "Responses",
    icon: Inbox,
    href: (id) => `/forms/${id}/responses`,
  },
];

const ITEM =
  "fc-focus flex h-[60px] min-w-0 flex-col items-center justify-center gap-[3px] text-[12px]";

/**
 * The bottom tab bar of a form on a phone: Questions, Design, Settings
 * and Responses (with the count). Inside the builder, Questions and
 * Design switch its panes in place (`onPick`); elsewhere every tab is a
 * link.
 */
export function FormPhoneTabs({
  formId,
  active,
  responseCount,
  onPick,
  viewOnly = false,
  className,
}: {
  formId: string;
  active: FormPhoneTab | null;
  responseCount?: number;
  onPick?: (tab: "questions" | "design") => void;
  /** Viewers only see Responses. */
  viewOnly?: boolean;
  className?: string;
}) {
  const items = viewOnly ? ITEMS.filter((i) => i.tab === "responses") : ITEMS;
  return (
    <nav
      aria-label="Builder"
      className={cn(
        "border-border bg-card fixed inset-x-0 bottom-0 z-30 grid border-t px-2 pb-[env(safe-area-inset-bottom)]",
        viewOnly ? "grid-cols-1" : "grid-cols-4",
        className,
      )}
    >
      {items.map(({ tab, label, icon: Icon, href }) => {
        const on = tab === active;
        const body = (
          <>
            <Icon className="size-[22px]" strokeWidth={on ? 2.2 : 1.9} aria-hidden />
            <span className="flex max-w-full items-center gap-1 truncate">
              {label}
              {tab === "responses" &&
                responseCount !== undefined &&
                responseCount > 0 && (
                  <span className="tabular-nums">{responseCount}</span>
                )}
            </span>
          </>
        );
        const look = cn(ITEM, on ? "text-primary font-bold" : "text-muted-foreground");
        if (onPick && (tab === "questions" || tab === "design")) {
          return (
            <button
              key={tab}
              type="button"
              aria-current={on ? "page" : undefined}
              onClick={() => onPick(tab)}
              className={look}
            >
              {body}
            </button>
          );
        }
        return (
          <Link
            key={tab}
            href={href(formId)}
            aria-current={on ? "page" : undefined}
            className={look}
          >
            {body}
          </Link>
        );
      })}
    </nav>
  );
}

/** Room under a page for the tab bar, so nothing sits behind it. */
export const FORM_PHONE_TABS_PAD = "pb-[calc(60px+env(safe-area-inset-bottom))]";
