"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Lock, Star, X } from "lucide-react";
import { LocalTime } from "@/components/local-time";
import { usePendingDeletes } from "./pending-delete";
import { cn } from "cn";

/** One response in the phone inbox (phone fixes P1-7). */
export type InboxRow = {
  id: string;
  name: string | null;
  initials: string | null;
  at: string;
  preview: string;
  isNew: boolean;
  starred: boolean;
  /** Unfinished: where they stopped. */
  stoppedAt: { number: number; total: number } | null;
  unfinished: boolean;
  /** Has answers only the team's key can read (P3 spec 38, HF-107). */
  encrypted?: boolean;
  /** "#12" (retest HF-45). */
  number?: number | null;
};

/** Avatar colours, picked by the response id so a person keeps theirs. */
const AVATARS = [
  "bg-[#1E3A5F] text-white",
  "bg-[#1A6B43] text-white",
  "bg-[#7A4E00] text-white",
  "bg-[#6B2C5F] text-white",
  "bg-[#A9301C] text-white",
];

function avatarFor(row: InboxRow): string {
  if (!row.initials) return "border-border bg-accent text-muted-foreground border";
  if (!row.isNew) return "bg-[var(--alert-info-bg)] text-indigo";
  let hash = 0;
  for (const ch of row.id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATARS[hash % AVATARS.length];
}

/** The people who answered, newest first: who, when, and a line of what
 * they said. New ones are tinted until someone opens them. */
export function PhoneInboxList({ rows, base }: { rows: InboxRow[]; base: string }) {
  const hidden = usePendingDeletes();
  const shown = rows.filter((r) => !hidden.has(r.id));
  return (
    <ul
      aria-label="People who answered"
      className="border-border -mx-4 flex flex-col border-t"
    >
      {shown.map((row) => (
        <li key={row.id}>
          <Link
            href={`${base}/${row.id}`}
            className={cn(
              "fc-focus border-border flex gap-3 border-b px-4 py-3.5",
              row.isNew ? "bg-[var(--chip-changes-bg)]" : "bg-card",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "grid size-10 shrink-0 place-items-center rounded-full text-[14px] font-bold",
                avatarFor(row),
              )}
            >
              {row.initials ?? "?"}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-baseline justify-between gap-2">
                <span
                  className={cn(
                    "flex min-w-0 items-center gap-1 truncate text-[15px]",
                    row.isNew ? "font-bold" : "font-medium",
                  )}
                >
                  {row.number != null && (
                    <span className="text-muted-foreground shrink-0 font-medium tabular-nums">
                      #{row.number}
                    </span>
                  )}
                  <span className="truncate">{row.name ?? "No name given"}</span>
                  {row.starred && (
                    <Star
                      aria-label="Starred"
                      className="size-3.5 shrink-0 fill-current text-[var(--chip-changes-fg)]"
                    />
                  )}
                  {row.isNew && <span className="sr-only">, new</span>}
                </span>
                <LocalTime
                  iso={row.at}
                  variant="inbox"
                  className={cn(
                    "shrink-0 text-[12px]",
                    row.isNew
                      ? "font-bold text-[var(--chip-changes-fg)]"
                      : "text-muted-foreground",
                  )}
                />
              </span>
              <span
                className={cn(
                  "truncate text-[14px]",
                  row.unfinished
                    ? "text-warning"
                    : row.isNew
                      ? "text-foreground/80"
                      : "text-muted-foreground",
                )}
              >
                {row.unfinished
                  ? row.stoppedAt
                    ? `Stopped at question ${row.stoppedAt.number} of ${row.stoppedAt.total}`
                    : "Left before answering"
                  : row.preview ||
                    (row.encrypted ? (
                      <span className="inline-flex items-center gap-1">
                        <Lock aria-hidden className="size-3" /> Encrypted
                      </span>
                    ) : (
                      "No answers to show"
                    ))}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const TIP_KEY = "hf_inbox_tip_hidden";
const noSubscribe = () => () => {};

/** One small tip under the list, until it's closed (never above the
 * answers; P1-7). */
export function InboxTip({
  text,
  href,
  linkLabel,
}: {
  text: string;
  href: string;
  linkLabel: string;
}) {
  const stored = useSyncExternalStore(
    noSubscribe,
    () => window.localStorage.getItem(TIP_KEY) === "1",
    () => true,
  );
  const [closed, setClosed] = useState(false);
  if (stored || closed) return null;
  return (
    <aside className="flex items-center gap-3 rounded-[14px] bg-[var(--alert-info-bg)] py-1 pr-1 pl-3.5 text-[var(--alert-info-fg)] md:hidden">
      <span className="flex-1 text-[14px]">{text}</span>
      <Link
        href={href}
        className="fc-focus shrink-0 py-3 text-[14px] font-bold underline"
      >
        {linkLabel}
      </Link>
      <button
        type="button"
        aria-label="Hide this tip"
        onClick={() => {
          window.localStorage.setItem(TIP_KEY, "1");
          setClosed(true);
        }}
        className="fc-focus hover:bg-hover-wash grid size-11 shrink-0 place-items-center rounded-full"
      >
        <X className="size-4" />
      </button>
    </aside>
  );
}
