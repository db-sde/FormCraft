import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "cn";

/**
 * List-to-detail on a phone (phone fixes P1-9), like a phone's own
 * settings: a page of grouped rows, each opening one section on a page of
 * its own with a back arrow. Desktop keeps its side list.
 */
export type PhoneSectionRow = {
  href: string;
  label: string;
  /** Short state after the label ("On", "2 active"). */
  meta?: string | null;
  /** A coloured dot before the state. */
  dot?: string;
};

export function PhoneSectionList({
  label,
  groups,
}: {
  label: string;
  groups: { label: string; rows: PhoneSectionRow[] }[];
}) {
  return (
    <nav aria-label={label} className="flex flex-col gap-5 md:hidden">
      {groups.map((group) => (
        <section
          key={group.label}
          aria-label={group.label}
          className="flex flex-col gap-2"
        >
          <h2 className="text-muted-foreground px-1 text-[13px] font-bold">
            {group.label}
          </h2>
          <ul className="border-border bg-card divide-border flex flex-col divide-y overflow-hidden rounded-[14px] border">
            {group.rows.map((row) => (
              <li key={row.href}>
                <Link
                  href={row.href}
                  className="fc-focus hover:bg-hover-wash flex min-h-[52px] items-center gap-3 px-3.5 text-[15px]"
                >
                  <span className="flex-1">{row.label}</span>
                  {row.meta && (
                    <span className="text-muted-foreground flex items-center gap-1.5 text-[14px]">
                      {row.dot && (
                        <span
                          aria-hidden
                          className={cn("size-[7px] rounded-full", row.dot)}
                        />
                      )}
                      {row.meta}
                    </span>
                  )}
                  <ChevronRight
                    className="text-muted-foreground size-[18px] shrink-0"
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  );
}

/** A section's own page on a phone: back to its list, and its name. */
export function PhoneSectionBack({
  href,
  back,
  title,
}: {
  href: string;
  /** What the back arrow is called ("Back to settings"). */
  back: string;
  title: string;
}) {
  return (
    <div className="flex items-center gap-1 md:hidden">
      <Link
        href={href}
        aria-label={back}
        className="fc-focus hover:bg-hover-wash -ml-2 grid size-11 shrink-0 place-items-center rounded-full"
      >
        <ChevronLeft className="size-[22px]" aria-hidden />
      </Link>
      <h2 className="truncate text-[20px] font-bold">{title}</h2>
    </div>
  );
}
