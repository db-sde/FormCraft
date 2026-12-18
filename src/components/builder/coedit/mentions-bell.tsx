"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { markMentionsReadAction } from "@/app/(form)/forms/[id]/coedit-actions";
import type { MentionItem } from "@/domains/coedit/server";
import { cn } from "cn";

const POLL_MS = 60_000;

/** The in-app bell (P3 spec 50): "Ana Fernandes mentioned you on
 * Question 4", each opening that question's comments. */
export function MentionsBell({ className }: { className?: string }) {
  const [items, setItems] = useState<MentionItem[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let alive = true;
    // A plain GET, not a server action: those queue ahead of the
    // person's own clicks and refresh the page when they finish.
    const load = () =>
      void fetch("/api/mentions", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<{ mentions: MentionItem[] }>) : null))
        .then((r) => {
          if (alive && r) setItems(r.mentions);
        })
        .catch(() => undefined);
    load();
    const timer = setInterval(load, POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  const unread = items.filter((m) => !m.read);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next && unread.length > 0) {
          void markMentionsReadAction(unread.map((m) => m.id));
          setItems((list) => list.map((m) => ({ ...m, read: true })));
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={unread.length ? `Mentions, ${unread.length} new` : "Mentions"}
          data-testid="mentions-bell"
          className={cn(
            "fc-focus hover:bg-hover-wash relative grid size-9 shrink-0 place-items-center rounded-full",
            className,
          )}
        >
          <Bell className="size-[18px]" />
          {unread.length > 0 && (
            <span className="bg-primary absolute top-1 right-1 grid min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold text-white">
              {unread.length}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[320px] p-0">
        <div className="border-border border-b px-3.5 py-2.5 text-[13px] font-bold">
          Mentions
        </div>
        {items.length === 0 ? (
          <p className="text-muted-foreground px-3.5 py-4 text-[13px]">
            When a teammate @mentions you in a comment, it shows here.
          </p>
        ) : (
          <ul className="max-h-[360px] overflow-y-auto">
            {items.map((m) => (
              <li key={m.id}>
                <Link
                  href={`/forms/${m.formId}/comments?target=${encodeURIComponent(m.target)}&mention=${m.id}`}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "hover:bg-hover-wash flex flex-col gap-0.5 px-3.5 py-2.5 text-[13px]",
                    !m.read && "bg-[var(--chip-progress-bg)]/40",
                  )}
                >
                  <span>
                    <b>{m.author}</b> mentioned you on {m.where}
                  </span>
                  <span className="text-muted-foreground truncate">
                    {m.formTitle} · “{m.body}”
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
