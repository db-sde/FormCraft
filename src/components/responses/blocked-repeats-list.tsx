import Link from "next/link";
import { ShieldBan } from "lucide-react";
import type { BlockedRepeat } from "@/domains/responses/repeats";
import { LocalTime } from "@/components/local-time";

const METHOD_LABEL = {
  answer: "Same answer",
  browser: "Same browser",
  ip: "Same IP address",
} as const;

/** Blocked repeat attempts (P1 spec 8): not responses, so nothing to
 * open. Values are masked; they go after 30 days. */
export function BlockedRepeatsList({
  total,
  items,
  settingsHref,
}: {
  total: number;
  items: BlockedRepeat[];
  settingsHref: string;
}) {
  return (
    <section
      className="border-border bg-card flex flex-col gap-3 rounded-lg border p-4"
      data-testid="blocked-repeats-list"
    >
      <div className="flex items-start gap-2.5">
        <ShieldBan aria-hidden className="text-muted-foreground mt-0.5 size-4 shrink-0" />
        <div className="flex flex-col gap-0.5">
          <h2 className="text-[15px] font-bold">
            {total === 0
              ? "No blocked repeats in the last 30 days"
              : `${total.toLocaleString()} blocked repeat${total === 1 ? "" : "s"} in the last 30 days`}
          </h2>
          <p className="text-muted-foreground text-[13px]">
            {total === 0
              ? "Duplicate blocking is on. When someone who has already responded tries again, the attempt shows here, not as a response; "
              : `Attempts by someone who had already responded. Nothing they sent was saved or sent on. The latest ${Math.min(items.length, 20)} are listed; `}
            <Link
              href={settingsHref}
              className="text-foreground underline underline-offset-2"
            >
              change how repeats are spotted
            </Link>
            .
          </p>
        </div>
      </div>
      {items.length > 0 && (
        <ul className="divide-border divide-y">
          {items.map((b) => (
            <li
              key={b.id}
              className="flex items-center justify-between gap-3 py-2 text-sm"
            >
              <span className="flex items-center gap-2">
                {b.masked && (
                  <span className="bg-hover-wash rounded-full px-2.5 py-0.5 font-semibold tabular-nums">
                    {b.masked}
                  </span>
                )}
                <span className="text-muted-foreground text-xs">
                  {METHOD_LABEL[b.method]}
                </span>
              </span>
              <span className="text-muted-foreground text-xs tabular-nums">
                <LocalTime iso={b.createdAt} variant="day" />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
