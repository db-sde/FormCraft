"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Download, Pause, Play, Send, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import { confirmDialog } from "@/components/ui/confirm";
import { LocalTime } from "@/components/local-time";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  CONTACTS_PAGE_SIZE,
  dayLabel,
  RECIPIENT_STATUSES,
  responseRate,
  SEND_STATUS_LABEL,
  skipReasonText,
  STATUS_LABEL,
  type RecipientStatus,
  type Reminder,
  type SendStatus,
} from "@/domains/surveys/model";
import type { RecipientItem, SendStats } from "@/domains/surveys/sends";
import { sendAction } from "@/app/(form)/forms/[id]/(sections)/share/email/actions";
import { SEND_TONE } from "./sends-card";

const ROW_TONE: Record<RecipientStatus, ChipTone> = {
  queued: "pending",
  sent: "default",
  opened: "progress",
  started: "draft",
  completed: "live",
  bounced: "failed",
  unsubscribed: "default",
  skipped: "default",
  failed: "failed",
};

/**
 * How a send is going (P3 spec 40, screens list-02 and list-m1): the
 * summary, every person's status, the reminders and how it went out
 * each day, with pause, resume, cancel the rest and a reminder now.
 */
export function SendStatusView({
  formId,
  send,
  stats,
  recipients,
  filter,
  usage,
  canEdit,
}: {
  formId: string;
  send: {
    id: string;
    name: string;
    status: string;
    listName: string | null;
    startedAt: string | null;
    scheduledAt: string | null;
    pausedReason: string | null;
    autoPaused: boolean;
    manualReminderAt: string | null;
    reminders: Reminder[];
    timeZone: string;
  };
  stats: SendStats;
  recipients: { items: RecipientItem[]; total: number };
  filter: { status: string | null; q: string; page: number };
  usage: { used: number; cap: number | null; planName: string };
  canEdit: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [search, setSearch] = useState(filter.q);
  const [busy, start] = useTransition();
  const status = send.status as SendStatus;
  const c = (k: RecipientStatus) => stats.counts[k] ?? 0;
  // Everyone it went to: opened, started and completed were sent first.
  const sent = c("sent") + c("opened") + c("started") + c("completed") + c("bounced");
  const opened = c("opened") + c("started") + c("completed");
  const started = c("started") + c("completed");
  const completed = c("completed");
  const notCompleted = c("sent") + c("opened") + c("started");
  const bounceRate = sent ? ((c("bounced") / sent) * 100).toFixed(1) : "0.0";
  const all = RECIPIENT_STATUSES.reduce((n, k) => n + c(k), 0);
  const active = status === "sending" || status === "scheduled" || status === "sent";

  const go = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    router.push(`${pathname}?${p.toString()}`);
  };

  const act = (what: "pause" | "resume" | "cancel" | "remind", done: string) =>
    start(async () => {
      const r = await sendAction(formId, send.id, what);
      if (!r.ok) return void toast.error(r.message);
      toast.success(done);
      router.refresh();
    });

  const pages = Math.max(1, Math.ceil(recipients.total / CONTACTS_PAGE_SIZE));
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold">{send.name}</h1>
            <StatusChip tone={SEND_TONE[status] ?? "default"} data-testid="send-status">
              {SEND_STATUS_LABEL[status] ?? status}
            </StatusChip>
          </div>
          <p className="text-muted-foreground mt-1 text-sm">
            {send.listName ?? "A deleted list"}
            {send.startedAt ? (
              <>
                {" · "}started <LocalTime iso={send.startedAt} />
              </>
            ) : send.scheduledAt ? (
              <>
                {" · "}starts <LocalTime iso={send.scheduledAt} />
              </>
            ) : null}
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            {active && status !== "sent" && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => act("pause", "Paused.")}
              >
                <Pause /> Pause sending
              </Button>
            )}
            {status === "paused" && (
              <Button size="sm" disabled={busy} onClick={() => act("resume", "Resumed.")}>
                <Play /> Resume
              </Button>
            )}
            {(active || status === "paused") && c("queued") > 0 && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={async () => {
                  const ok = await confirmDialog({
                    title: "Cancel the rest?",
                    description: `${c("queued").toLocaleString("en-US")} people who haven't been sent it yet won't get it. Anyone already sent it can still answer.`,
                    confirmLabel: "Cancel the rest",
                    destructive: true,
                  });
                  if (ok) act("cancel", "Cancelled the rest.");
                }}
              >
                <XCircle /> Cancel the rest
              </Button>
            )}
          </div>
        )}
      </div>

      {status === "paused" && (send.pausedReason || send.autoPaused) && (
        <p
          role="alert"
          className="rounded-sm border border-[var(--alert-warning-border)] bg-[var(--alert-warning-bg)] px-4 py-3 text-sm text-[var(--alert-warning-fg)]"
        >
          {send.pausedReason ?? "We paused this send. Check the list before resuming."}
        </p>
      )}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5" data-testid="send-summary">
        {(
          [
            ["Sent", sent.toLocaleString("en-US")],
            [
              "Opened",
              `${opened.toLocaleString("en-US")}`,
              "Approximate: some mail apps open every email.",
            ],
            ["Started", started.toLocaleString("en-US")],
            ["Completed", completed.toLocaleString("en-US")],
            ["Response rate", `${responseRate(completed, sent)}%`],
          ] as const
        ).map(([label, value, hint]) => (
          <div key={label} className="border-border rounded-md border p-3" title={hint}>
            <dt className="text-muted-foreground text-xs">
              {label}
              {hint ? " (approx.)" : ""}
            </dt>
            <dd className="text-xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <section className="flex flex-col gap-3">
        <div
          className="flex flex-wrap gap-1.5"
          role="tablist"
          aria-label="Filter by status"
        >
          <FilterChip
            active={!filter.status}
            onClick={() => go({ status: null, page: null })}
          >
            All {all.toLocaleString("en-US")}
          </FilterChip>
          {RECIPIENT_STATUSES.filter((k) => c(k) > 0).map((k) => (
            <FilterChip
              key={k}
              active={filter.status === k}
              onClick={() => go({ status: k, page: null })}
            >
              {STATUS_LABEL[k]} {c(k).toLocaleString("en-US")}
            </FilterChip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              go({ q: search.trim() || null, page: null });
            }}
          >
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by email or name"
              aria-label="Search people"
              className="w-64"
            />
            <Button type="submit" variant="outline">
              Search
            </Button>
          </form>
          <Button asChild variant="outline" size="sm" className="ml-auto">
            <a href={`/api/forms/${formId}/sends/${send.id}/recipients.csv`}>
              <Download /> Export CSV
            </a>
          </Button>
        </div>
        <div className="border-border overflow-x-auto rounded-md border">
          <table className="w-full text-sm" data-testid="send-recipients">
            <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
              <tr>
                <th className="px-3 py-2 font-medium">Person</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Last change</th>
                <th className="px-3 py-2 font-medium">Reminders</th>
                <th className="px-3 py-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {recipients.items.map((r) => {
                const s = r.status as RecipientStatus;
                return (
                  <tr key={r.id} className="border-border border-t">
                    <td className="px-3 py-2">
                      <div className="font-medium">{r.name || r.email}</div>
                      {r.name && (
                        <div className="text-muted-foreground text-xs">{r.email}</div>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <StatusChip tone={ROW_TONE[s] ?? "default"} size="sm">
                        {STATUS_LABEL[s] ?? r.status}
                      </StatusChip>
                      {(s === "skipped" || s === "bounced" || s === "failed") &&
                        r.skipReason && (
                          <div className="text-muted-foreground mt-0.5 text-xs">
                            {s === "skipped"
                              ? skipReasonText(r.skipReason, r.contactStatusAt)
                              : r.skipReason}
                          </div>
                        )}
                    </td>
                    <td className="px-3 py-2">
                      <LocalTime iso={r.lastChangeAt} variant="relative" />
                    </td>
                    <td className="px-3 py-2 tabular-nums">{r.remindersSent}</td>
                    <td className="px-3 py-2 text-right">
                      {r.responseId && (
                        <Link
                          href={`/forms/${formId}/responses/${r.responseId}`}
                          className="underline"
                        >
                          Response
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!recipients.items.length && (
                <tr>
                  <td colSpan={5} className="text-muted-foreground px-3 py-8 text-center">
                    Nobody here.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">
              Page {filter.page} of {pages}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={filter.page <= 1}
                onClick={() => go({ page: String(filter.page - 1) })}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={filter.page >= pages}
                onClick={() => go({ page: String(filter.page + 1) })}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="border-border flex flex-col gap-2 rounded-md border p-4 text-sm">
          <h2 className="text-base font-semibold">Reminders</h2>
          <p data-testid="send-not-completed">
            {notCompleted.toLocaleString("en-US")} haven&apos;t completed yet.
          </p>
          {send.reminders.length ? (
            <ul className="text-muted-foreground flex flex-col gap-1">
              {send.reminders.map((r, i) => (
                <li key={i}>
                  Reminder {i + 1}: {r.days} {r.days === 1 ? "day" : "days"} after each
                  person&apos;s invite, &ldquo;{r.subject}&rdquo;.
                  {i === 0 && stats.waiting[0] > 0 && (
                    <> {stats.waiting[0].toLocaleString("en-US")} waiting for it.</>
                  )}
                  {i === 1 && stats.waiting[1] > 0 && (
                    <> {stats.waiting[1].toLocaleString("en-US")} waiting for it.</>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">No automatic reminders.</p>
          )}
          {canEdit && status !== "cancelled" && notCompleted > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="w-fit"
              disabled={busy}
              onClick={async () => {
                const ok = await confirmDialog({
                  title: `Remind ${notCompleted.toLocaleString("en-US")} people now?`,
                  description:
                    "Everyone who hasn't completed it gets a reminder. You can do this once a day.",
                  confirmLabel: "Send reminder now",
                });
                if (ok) act("remind", "Reminders are on their way.");
              }}
            >
              <Send /> Send reminder now
            </Button>
          )}
        </section>

        <section className="border-border flex flex-col gap-2 rounded-md border p-4 text-sm">
          <h2 className="text-base font-semibold">How it went out</h2>
          {stats.days.length ? (
            <ul className="flex flex-col gap-1">
              {stats.days.map((d) => (
                <li key={d.day} className="flex justify-between">
                  <span>{dayLabel(d.day)}</span>
                  <span className="tabular-nums">
                    {d.sent.toLocaleString("en-US")} sent
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">Nothing has gone yet.</p>
          )}
          <p className="text-muted-foreground">
            Bounce rate {bounceRate}% · {stats.complained.toLocaleString("en-US")} marked
            as spam
          </p>
          <p className="text-muted-foreground" data-testid="send-usage">
            Today {usage.used.toLocaleString("en-US")}
            {usage.cap !== null ? ` of ${usage.cap.toLocaleString("en-US")}` : ""} sent ·{" "}
            {usage.planName} plan
          </p>
        </section>
      </div>
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-[13px] font-medium",
        active
          ? "border-foreground bg-foreground text-background"
          : "border-border bg-card hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}
