import Link from "next/link";
import { cn } from "cn";
import type { Tone } from "@/lib/admin/format";
import type { DiffRow } from "@/lib/admin/requests";

/**
 * The staff portal's building blocks (admin handoff §2, §4): pills, cards,
 * stat tiles, tables, saved views, pagination, banners, danger zones and
 * before/after rows. Server-safe: no hooks.
 */

const TONE: Record<Tone, string> = {
  good: "bg-[#DDF0E3] text-[#1A6B43]",
  bad: "bg-[#FDECEA] text-[#B42318]",
  warn: "bg-[#FCEBC4] text-[#7A4E00]",
  info: "bg-[#E3EAF3] text-[#1E3A5F]",
  neutral: "bg-[#F4F2EE] text-[#3D4048]",
  strong: "bg-[#17181C] text-white",
  brand: "bg-[#FCE9E5] text-[#A9301C]",
};

export function Pill({
  tone = "neutral",
  className,
  children,
  title,
}: {
  tone?: Tone;
  className?: string;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-[3px] text-xs font-bold whitespace-nowrap",
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Buttons: secondary by default, one primary per view, danger outlined or solid. */
export function buttonClass(
  variant: "secondary" | "primary" | "danger" | "danger-solid" | "ghost" = "secondary",
  size: "default" | "sm" = "default",
): string {
  return cn(
    "hk-focus inline-flex items-center justify-center gap-2 rounded-[12px] border font-medium whitespace-nowrap no-underline transition-colors disabled:cursor-not-allowed disabled:opacity-50",
    size === "sm"
      ? "min-h-11 px-3.5 text-[13px] sm:min-h-9"
      : "min-h-11 px-[18px] text-sm",
    variant === "secondary" &&
      "border-[#C9C6BF] bg-white text-[#17181C] hover:border-[#17181C] disabled:hover:border-[#C9C6BF]",
    variant === "primary" &&
      "border-[#C93A23] bg-[#C93A23] font-bold text-white hover:border-[#A9301C] hover:bg-[#A9301C]",
    variant === "danger" && "border-[#B42318] bg-white text-[#B42318] hover:bg-[#FEF5F3]",
    variant === "danger-solid" &&
      "border-[#B42318] bg-[#B42318] font-bold text-white hover:bg-[#8F1B12]",
    variant === "ghost" && "border-transparent text-[#17181C] hover:bg-[#F4F2EE]",
  );
}

export const inputClass =
  "hk-field min-h-11 w-full rounded-[12px] border border-[#C9C6BF] bg-white px-3.5 text-sm text-[#17181C] placeholder:text-[#5E626B] focus:border-[#1E3A5F] focus:outline-3 focus:outline-[#1E3A5F]/20 aria-invalid:border-[#B42318]";

export const labelClass = "text-[13px] font-bold text-[#17181C]";

export function Card({
  className,
  children,
  as: As = "div",
  ...props
}: {
  className?: string;
  children: React.ReactNode;
  as?: "div" | "section" | "article" | "li" | "aside" | "figure";
} & React.HTMLAttributes<HTMLElement>) {
  return (
    <As
      className={cn(
        "rounded-[14px] border border-[#E6E3DD] bg-white shadow-[0_1px_2px_rgba(23,24,28,.04),0_6px_20px_rgba(23,24,28,.06)]",
        className,
      )}
      {...props}
    >
      {children}
    </As>
  );
}

export function PageHead({
  title,
  subtitle,
  actions,
  crumbs,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  crumbs?: { href?: string; label: string }[];
}) {
  // On a phone the trail is a back arrow to the nearest page it names.
  const back = [...(crumbs ?? [])]
    .slice(0, -1)
    .reverse()
    .find((c) => c.href) as { href: string; label: string } | undefined;
  return (
    <div className="flex flex-col gap-3">
      {back && (
        <Link
          href={back.href}
          className="hk-focus -ml-1 inline-flex min-h-11 items-center gap-1 self-start rounded-xs text-sm font-bold text-[#17181C] min-[820px]:hidden"
        >
          <span aria-hidden className="text-lg leading-none">
            ‹
          </span>
          Back to {back.label}
        </Link>
      )}
      {crumbs && crumbs.length > 0 && (
        <nav
          aria-label="Breadcrumb"
          className="text-sm text-[#5E626B] max-[820px]:hidden"
        >
          {crumbs.map((c, i) => (
            <span key={`${c.label}-${i}`}>
              {i > 0 && <span aria-hidden> / </span>}
              {c.href ? (
                <Link
                  href={c.href}
                  className="hk-focus rounded-xs text-[#17181C] underline"
                >
                  {c.label}
                </Link>
              ) : (
                <span aria-current="page">{c.label}</span>
              )}
            </span>
          ))}
        </nav>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 className="text-[32px] leading-tight font-bold tracking-[-0.02em] text-[#17181C] max-sm:text-[26px]">
            {title}
          </h1>
          {subtitle && <p className="text-[15px] text-[#5E626B]">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
    </div>
  );
}

export function SectionTitle({
  id,
  children,
  className,
}: {
  id?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <h2 id={id} className={cn("text-lg font-bold text-[#17181C]", className)}>
      {children}
    </h2>
  );
}

export function StatTile({
  label,
  value,
  sub,
  subTone,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  subTone?: "good" | "bad" | "muted";
}) {
  return (
    <Card className="flex flex-col gap-1.5 p-5">
      <span className="text-[13px] font-bold text-[#5E626B]">{label}</span>
      <span className="text-[28px] leading-none font-bold text-[#17181C] tabular-nums">
        {value}
      </span>
      {sub && (
        <span
          className={cn(
            "text-[13px]",
            subTone === "good"
              ? "text-[#1A6B43]"
              : subTone === "bad"
                ? "font-bold text-[#B42318]"
                : "text-[#5E626B]",
          )}
        >
          {sub}
        </span>
      )}
    </Card>
  );
}

/** Saved views with counts, as links that keep the rest of the query. */
export function ViewTabs({
  label,
  items,
}: {
  label: string;
  items: { href: string; label: string; count?: number; on: boolean }[];
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {items.map((v) => (
        <Link
          key={v.label}
          href={v.href}
          aria-current={v.on ? "true" : undefined}
          className={cn(
            "hk-focus inline-flex min-h-11 items-center gap-2 rounded-[12px] border px-[18px] text-sm font-medium",
            v.on
              ? "border-[#17181C] bg-[#17181C] text-white"
              : "border-[#C9C6BF] bg-white text-[#17181C] hover:border-[#17181C]",
          )}
        >
          {v.label}
          {v.count !== undefined && (
            <span
              className={cn("tabular-nums", v.on ? "text-white/80" : "text-[#5E626B]")}
            >
              {v.count.toLocaleString("en-US")}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}

/** Underlined section tabs (links): Approvals, the customer page. */
export function UnderlineTabs({
  label,
  items,
}: {
  label: string;
  /** `short`: what a phone shows instead ("For me"). */
  items: { href: string; label: string; short?: string; badge?: number; on: boolean }[];
}) {
  return (
    <nav
      aria-label={label}
      className="flex [scrollbar-width:none] gap-1 overflow-x-auto border-b border-[#E6E3DD]"
    >
      {items.map((t) => (
        <Link
          key={t.label}
          href={t.href}
          aria-current={t.on ? "page" : undefined}
          className={cn(
            "hk-focus -mb-px inline-flex min-h-11 items-center gap-2 border-b-[3px] px-[18px] text-sm whitespace-nowrap max-[820px]:flex-1 max-[820px]:justify-center max-[820px]:px-3",
            t.on
              ? "border-[#C93A23] font-bold text-[#17181C]"
              : "border-transparent font-medium text-[#3D4048] hover:text-[#17181C]",
          )}
        >
          {t.short ? (
            <>
              <span className="max-[820px]:hidden">{t.label}</span>
              <span className="min-[820px]:hidden">{t.short}</span>
            </>
          ) : (
            t.label
          )}
          {t.badge ? (
            <span className="rounded-full bg-[#C93A23] px-2 text-xs font-bold text-white">
              {t.badge}
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}

export function Pagination({
  from,
  to,
  total,
  prevHref,
  nextHref,
  noun = "",
}: {
  from: number;
  to: number;
  total: number;
  prevHref: string | null;
  nextHref: string | null;
  noun?: string;
}) {
  const disabled = cn(buttonClass("secondary"), "pointer-events-none opacity-50");
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <span className="text-sm text-[#3D4048]" role="status">
        {total === 0
          ? "Nothing to show"
          : `Showing ${from.toLocaleString("en-US")} to ${to.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}${noun ? ` ${noun}` : ""}`}
      </span>
      <span className="flex gap-2">
        {prevHref ? (
          <Link href={prevHref} className={buttonClass()}>
            Previous
          </Link>
        ) : (
          <span aria-disabled className={disabled}>
            Previous
          </span>
        )}
        {nextHref ? (
          <Link href={nextHref} className={buttonClass()}>
            Next
          </Link>
        ) : (
          <span aria-disabled className={disabled}>
            Next
          </span>
        )}
      </span>
    </div>
  );
}

export function Banner({
  tone = "warn",
  title,
  children,
  action,
}: {
  tone?: "warn" | "bad" | "info";
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div
      role="note"
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[12px] border px-[18px] py-3.5 text-sm",
        tone === "warn" && "border-[#7A4E00] bg-[#FCEBC4] text-[#3D2A00]",
        tone === "bad" && "border-[#B42318] bg-[#FEF5F3] text-[#17181C]",
        tone === "info" && "border-[#1E3A5F] bg-[#E3EAF3] text-[#17181C]",
      )}
    >
      <strong>{title}</strong>
      {children && <span className="flex-[1_1_16rem]">{children}</span>}
      {action && <span className="ml-auto font-bold [&_a]:underline">{action}</span>}
    </div>
  );
}

export function DangerZone({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby="danger-zone"
      className="flex flex-col gap-3 rounded-[14px] border border-[#B42318] bg-[#FEF5F3] p-5"
    >
      <h2 id="danger-zone" className="text-base font-bold text-[#B42318]">
        {title}
      </h2>
      {intro && <p className="text-sm text-[#3D4048]">{intro}</p>}
      <div className="grid gap-3 md:grid-cols-2">{children}</div>
    </section>
  );
}

export function DangerRow({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#E6E3DD] bg-white px-4 py-3">
      <span className="flex flex-col">
        <b className="text-sm">{title}</b>
        <span className="text-sm text-[#5E626B]">{body}</span>
      </span>
      {action}
    </div>
  );
}

/** Before/after rows: the old value struck through, an arrow, the new one. */
export function Diff({ rows, className }: { rows: DiffRow[]; className?: string }) {
  if (rows.length === 0) return null;
  return (
    <dl className={cn("flex flex-col", className)}>
      {rows.map((r, i) => (
        <div
          key={`${r.label}-${i}`}
          className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-[#E6E3DD] py-2 text-sm last:border-b-0"
        >
          <dt className="text-[#3D4048]">{r.label}</dt>
          <dd className="flex items-baseline gap-2 [overflow-wrap:anywhere]">
            {r.before !== undefined && r.before !== r.after && (
              <>
                <s className="text-[#5E626B]">
                  <span className="sr-only">was </span>
                  {r.before}
                </s>
                <span aria-hidden>→</span>
                <span className="sr-only">now </span>
              </>
            )}
            <b>{r.after}</b>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-5 py-8 text-center text-sm text-[#5E626B]">{children}</p>;
}

/** Table cells: header 12px bold muted over an ink rule; rows on a line. */
export const th =
  "border-b-[1.5px] border-[#17181C] px-3.5 py-2.5 text-left text-xs font-bold whitespace-nowrap text-[#5E626B]";
export const td = "border-b border-[#E6E3DD] px-3.5 py-3 align-middle text-sm";
export const num = "text-right tabular-nums";

/**
 * Below 820px (where the portal switches to its phone frame) a table's
 * rows become cards (phone fixes P1-10): the first cell and a status on
 * top, the rest on lines under them. Add these next to th/td.
 */
export const stack = {
  table: "max-[820px]:block max-[820px]:min-w-0",
  head: "max-[820px]:hidden",
  body: "max-[820px]:block",
  row: "max-[820px]:grid max-[820px]:grid-cols-[minmax(0,1fr)_auto] max-[820px]:items-center max-[820px]:gap-x-3 max-[820px]:gap-y-1.5 max-[820px]:border-b max-[820px]:border-[#E6E3DD] max-[820px]:px-4 max-[820px]:py-3.5 max-[820px]:last:border-b-0",
  cell: "max-[820px]:border-0 max-[820px]:p-0",
  /** A cell on a line of its own. */
  full: "max-[820px]:col-span-2",
  /** A label shown before a value only on a phone ("Last run "). */
  label: "text-[#5E626B] min-[820px]:hidden",
};

/** "Your role (Support) can't open Plans. Ask an owner." */
/** Skeleton rows in the page's shape while it loads (§7). */
export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("block animate-pulse rounded-[8px] bg-[#EAE7E1]", className)}
    />
  );
}
