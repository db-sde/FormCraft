"use client";

import { countOf } from "@/lib/format/count";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Download,
  Eye,
  EyeOff,
  Link2,
  Mail,
  MoreHorizontal,
  Trash2,
} from "lucide-react";
import { MAX_BULK } from "@/domains/approvals/flow";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ExportMenu } from "@/components/shared/export-menu";
import { PlanBadge } from "@/components/shared/plan-badge";
import { resendNotificationsAction } from "@/app/(form)/forms/[id]/(sections)/responses/actions";
import { useColumnPrefs, type TableColumn } from "./table-columns";
import { MAX_TRASH_RESPONSES } from "@/domains/trash/shared";

/** How long a delete can be undone. */
const UNDO_MS = 10_000;

export type TableRow = {
  id: string;
  /** Who this is, for labels and the delete confirmation. */
  who: string;
  /** The first column's text, as the row's link. */
  linkText: string;
  /** In place of linkText when the first column is an encrypted answer:
   * the lock while locked, the answer once unlocked (round-two retest). */
  linkCell?: React.ReactNode;
  /** Rendered on the server, keyed by column. */
  cells: Record<string, React.ReactNode>;
  /** Full text for cells that may be cut short. */
  titles: Record<string, string | undefined>;
};

type Pending = {
  id: number;
  rowIds: string[];
  all: boolean;
  timer: ReturnType<typeof setTimeout>;
};

/**
 * The responses table (other screens §1): tick rows for the bulk bar
 * (export, resend notifications, delete), "Select all N matching", a ⋯
 * menu per row, and columns people choose and order themselves.
 * Deleting asks first, then waits ten seconds so it can be undone; if
 * the page closes in that time the delete is sent on the way out.
 */
export function ResponsesTable({
  formId,
  view,
  columns,
  rows,
  totalCount,
  exportHref,
  filterParams,
  sortedColumn,
  canDelete,
  canDeleteForever = false,
  notifyBlocked,
  pdfLockedPlan,
  canApprove = false,
}: {
  formId: string;
  view: "completed" | "incomplete";
  columns: TableColumn[];
  rows: TableRow[];
  totalCount: number;
  /** The export for the table's current filters. */
  exportHref: string;
  /** The table's filters, as in its URL (for "all matching"). */
  filterParams: Record<string, string>;
  /** The column the table is sorted by (newest first). */
  sortedColumn: string;
  canDelete: boolean;
  /** Admins may delete more than Trash takes, for good (P1 spec 11). */
  canDeleteForever?: boolean;
  /** Why notifications can't be resent, if they can't. */
  notifyBlocked: string | null;
  /** The plan PDFs need, if this workspace isn't on it. */
  pdfLockedPlan: string | null;
  /** Approvals (P3 spec 26): "Approve" for the ones waiting for you. */
  canApprove?: boolean;
}) {
  const router = useRouter();
  const prefs = useColumnPrefs(formId, view, columns);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const [confirm, setConfirm] = useState<{ rowIds: string[]; all: boolean } | null>(null);
  const [exported, setExported] = useState(false);
  const [purging, setPurging] = useState(false);
  const [resending, startResend] = useTransition();
  const pending = useRef<Pending[]>([]);
  const nextId = useRef(1);
  const headerBox = useRef<HTMLInputElement>(null);

  // A row deleted elsewhere (or a page change) drops out of the choice.
  const shown = rows.filter((r) => !removed.has(r.id));
  const shownIds = new Set(shown.map((r) => r.id));
  const chosen = [...selected].filter((id) => shownIds.has(id));
  const count = allMatching ? totalCount : chosen.length;
  const pageAll = shown.length > 0 && chosen.length === shown.length;
  const pageSome = chosen.length > 0 && !pageAll;

  useEffect(() => {
    if (headerBox.current) headerBox.current.indeterminate = pageSome;
  }, [pageSome]);

  const send = useCallback(
    (p: Pick<Pending, "rowIds" | "all">, keepalive = false) =>
      fetch(`/api/forms/${formId}/responses/delete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive,
        body: JSON.stringify(
          p.all ? { all: { view, params: filterParams } } : { ids: p.rowIds },
        ),
      }),
    [filterParams, formId, view],
  );

  const latestSend = useRef(send);
  useEffect(() => {
    latestSend.current = send;
  });

  // Closing or leaving the page during the undo window sends the
  // delete on the way out. (Only then: a refresh of the page's data
  // while waiting mustn't cut the undo short.)
  useEffect(() => {
    const flush = () => {
      for (const p of pending.current) {
        clearTimeout(p.timer);
        void latestSend.current(p, true).catch(() => {});
      }
      pending.current = [];
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  const clear = () => {
    setSelected(new Set());
    setAllMatching(false);
  };

  function startDelete(rowIds: string[], all: boolean) {
    const n = all ? totalCount : rowIds.length;
    const hide = all ? shown.map((r) => r.id) : rowIds;
    setRemoved((prev) => new Set([...prev, ...hide]));
    clear();
    const id = nextId.current++;
    const undo = () => {
      const p = pending.current.find((x) => x.id === id);
      if (!p) return;
      clearTimeout(p.timer);
      pending.current = pending.current.filter((x) => x.id !== id);
      setRemoved((prev) => {
        const next = new Set(prev);
        hide.forEach((r) => next.delete(r));
        return next;
      });
      toast(n === 1 ? "Response restored." : `${n.toLocaleString()} responses restored.`);
    };
    toast(
      n === 1 ? "Response moved to Trash" : `${countOf(n, "response")} moved to Trash`,
      {
        duration: UNDO_MS,
        action: { label: "Undo", onClick: undo },
      },
    );
    const timer = setTimeout(async () => {
      const p = pending.current.find((x) => x.id === id);
      if (!p) return;
      pending.current = pending.current.filter((x) => x.id !== id);
      const res = await send(p).catch(() => null);
      if (res?.ok) {
        router.refresh();
      } else {
        setRemoved((prev) => {
          const next = new Set(prev);
          hide.forEach((r) => next.delete(r));
          return next;
        });
        toast.error(
          n === 1 ? "Couldn't delete that response." : "Couldn't delete those responses.",
          { description: "Nothing was removed. Try again." },
        );
      }
    }, UNDO_MS);
    pending.current.push({ id, rowIds, all, timer });
  }

  const [approving, startApprove] = useTransition();
  function approve() {
    if (allMatching || chosen.length > MAX_BULK) {
      toast(`Choose up to ${MAX_BULK} responses on this page to approve.`);
      return;
    }
    startApprove(async () => {
      const res = await fetch(`/api/forms/${formId}/approvals/bulk`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: chosen }),
      }).catch(() => null);
      const data = (await res?.json().catch(() => null)) as {
        approved?: number;
        skipped?: number;
        message?: string;
      } | null;
      if (!res?.ok || !data) {
        toast.error("Couldn't approve those responses.", {
          description: data?.message ?? "Try again.",
        });
        return;
      }
      const approved = data.approved ?? 0;
      const skipped = data.skipped ?? 0;
      if (approved > 0) {
        toast.success(
          approved === 1 ? "1 response approved." : `${approved} responses approved.`,
          skipped
            ? { description: `${skipped} weren't waiting for your decision.` }
            : undefined,
        );
      } else {
        toast("None of those were waiting for your decision.");
      }
      router.refresh();
    });
  }

  function resend() {
    if (notifyBlocked) {
      toast(notifyBlocked);
      return;
    }
    if (allMatching) {
      toast("Choose the responses on this page to resend their emails.");
      return;
    }
    startResend(async () => {
      const result = await resendNotificationsAction(formId, chosen);
      if (result.sent > 0) {
        toast.success(
          result.sent === 1
            ? "Notification sent again."
            : `${result.sent} notifications sent again.`,
          result.failed
            ? {
                description: `${result.failed} couldn't be sent. ${result.message ?? ""}`,
              }
            : undefined,
        );
      } else {
        toast.error("Couldn't resend those notifications.", {
          description: result.message ?? "Nothing was sent. Try again.",
        });
      }
    });
  }

  const confirmRows = confirm
    ? confirm.all
      ? []
      : rows.filter((r) => confirm.rowIds.includes(r.id))
    : [];
  const confirmCount = confirm ? (confirm.all ? totalCount : confirm.rowIds.length) : 0;
  // More than Trash takes (P1 spec 11): export, then delete for good.
  const tooMany = !!confirm?.all && confirmCount > MAX_TRASH_RESPONSES;

  async function deleteForeverNow() {
    setPurging(true);
    const res = await fetch(`/api/forms/${formId}/responses/delete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: { view, params: filterParams }, permanent: true }),
    }).catch(() => null);
    setPurging(false);
    setConfirm(null);
    setExported(false);
    clear();
    if (res?.ok) {
      const { deleted } = (await res.json()) as { deleted: number };
      toast(`${countOf(deleted, "response")} deleted forever.`);
      router.refresh();
    } else {
      toast.error("Couldn't delete those responses.", {
        description: "Nothing was removed. Try again.",
      });
    }
  }
  const selectedExport = allMatching
    ? exportHref
    : `${exportHref}${exportHref.includes("?") ? "&" : "?"}ids=${chosen.join(",")}`;

  const [first] = prefs.visible;

  return (
    <div className="flex flex-col gap-2.5">
      {count > 0 && (
        <div
          role="region"
          aria-label="Bulk actions"
          className="bg-secondary text-secondary-foreground shadow-card flex min-h-[46px] flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-3 py-2"
        >
          <input
            type="checkbox"
            className="accent-primary size-4"
            checked
            aria-label="Clear selection"
            onChange={clear}
          />
          <b className="text-sm" aria-live="polite">
            {allMatching
              ? `All ${totalCount.toLocaleString()} selected`
              : `${count.toLocaleString()} selected`}
          </b>
          {!allMatching && pageAll && totalCount > shown.length && (
            <button
              type="button"
              className="text-primary fc-focus rounded text-[13px] font-semibold underline underline-offset-2"
              onClick={() => setAllMatching(true)}
            >
              Select all {totalCount.toLocaleString()} matching
            </button>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <ExportMenu
              href={selectedExport}
              label="Export selected"
              size="sm"
              className="border-card"
            />
            {view === "completed" && canApprove && (
              <Button
                variant="outline"
                size="sm"
                className="border-card font-semibold"
                aria-disabled={allMatching || approving}
                onClick={approving ? undefined : approve}
              >
                <Check />
                {approving ? "Approving…" : "Approve"}
              </Button>
            )}
            {view === "completed" && canDelete && (
              <Button
                variant="outline"
                size="sm"
                className="border-card font-semibold"
                aria-disabled={!!notifyBlocked || allMatching || resending}
                onClick={resending ? undefined : resend}
                title={notifyBlocked ?? undefined}
              >
                <Mail />
                {resending ? "Sending…" : "Resend notifications"}
              </Button>
            )}
            {canDelete && (
              <Button
                variant="destructive"
                size="sm"
                className="border-card font-semibold shadow-none hover:shadow-none"
                disabled={count === 0}
                onClick={() => {
                  // Never "Delete 0 responses?" (bug list HF-45).
                  if (count > 0) setConfirm({ rowIds: chosen, all: allMatching });
                }}
              >
                <Trash2 />
                Delete
              </Button>
            )}
          </div>
        </div>
      )}

      <div className="border-ink bg-card relative overflow-x-auto rounded-lg border">
        <table className="w-max min-w-full table-fixed border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-muted-foreground text-left text-[12.5px] font-semibold">
              <th
                scope="col"
                className="bg-background border-ink sticky top-0 w-[44px] border-b pr-1 pl-3.5"
              >
                <input
                  ref={headerBox}
                  type="checkbox"
                  className="accent-ink size-4 align-middle"
                  aria-label="Select all on this page"
                  checked={pageAll || allMatching}
                  onChange={() => {
                    setAllMatching(false);
                    setSelected(pageAll ? new Set() : new Set(shown.map((r) => r.id)));
                  }}
                />
              </th>
              {prefs.visible.map((c) => (
                <th
                  key={c.key}
                  id={c.key.startsWith("q:") ? `col-${c.key.slice(2)}` : undefined}
                  scope="col"
                  style={{ width: c.width }}
                  aria-sort={c.key === sortedColumn ? "descending" : undefined}
                  title={c.label}
                  className="bg-background border-ink truncate border-b px-2.5 py-2.5 font-semibold target:bg-[var(--qt-text-bg)]"
                >
                  {c.number != null && (
                    <span className="border-border bg-card text-foreground mr-1.5 inline-flex size-[18px] items-center justify-center rounded-[4px] border align-[1px] text-[10.5px] font-bold">
                      {c.number}
                    </span>
                  )}
                  {c.number != null && " "}
                  {c.hiddenOnForm && (
                    // P1 spec 10: kept, with its earlier answers.
                    <EyeOff
                      className="mr-1 inline size-3.5 align-[-2px]"
                      aria-label="Hidden from respondents"
                    />
                  )}
                  {c.label}
                  {c.key === sortedColumn && <span aria-hidden> ↓</span>}
                </th>
              ))}
              <th
                scope="col"
                className="bg-background border-ink sticky right-0 w-[48px] border-b px-2"
              >
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => {
              const isSelected = allMatching || selected.has(row.id);
              const href = `/forms/${formId}/responses/${row.id}`;
              return (
                <tr
                  key={row.id}
                  data-selected={isSelected || undefined}
                  className="group"
                >
                  <td className="border-border bg-card h-[48px] border-b pr-1 pl-3.5 group-last:border-b-0 group-hover:bg-[color-mix(in_oklab,var(--ink)_4%,var(--card))] group-data-selected:bg-[color-mix(in_oklab,var(--primary)_22%,var(--card))]">
                    <input
                      type="checkbox"
                      className="accent-ink size-4 align-middle"
                      aria-label={`Select response from ${row.who}`}
                      checked={isSelected}
                      onChange={() => {
                        if (allMatching) {
                          // Leaving "all matching": keep this page, minus this row.
                          setAllMatching(false);
                          setSelected(
                            new Set(shown.map((r) => r.id).filter((id) => id !== row.id)),
                          );
                          return;
                        }
                        setSelected((prev) => {
                          const next = new Set(prev);
                          if (next.has(row.id)) next.delete(row.id);
                          else next.add(row.id);
                          return next;
                        });
                      }}
                    />
                  </td>
                  {prefs.visible.map((c) => (
                    <td
                      key={c.key}
                      title={row.titles[c.key]}
                      className="border-border bg-card border-b px-2.5 group-last:border-b-0 group-hover:bg-[color-mix(in_oklab,var(--ink)_4%,var(--card))] group-data-selected:bg-[color-mix(in_oklab,var(--primary)_22%,var(--card))]"
                    >
                      <div style={{ maxWidth: c.width - 20 }} className="truncate">
                        {c.key === first?.key ? (
                          <Link
                            href={href}
                            aria-label={
                              row.linkCell ? `Open response from ${row.who}` : undefined
                            }
                            className="fc-focus rounded-sm font-semibold hover:underline"
                          >
                            {row.linkCell ?? row.linkText}
                          </Link>
                        ) : (
                          row.cells[c.key]
                        )}
                      </div>
                    </td>
                  ))}
                  <td className="border-border bg-card sticky right-0 border-b px-2 text-right group-last:border-b-0 group-hover:bg-[color-mix(in_oklab,var(--ink)_4%,var(--card))] group-data-selected:bg-[color-mix(in_oklab,var(--primary)_22%,var(--card))]">
                    <RowMenu
                      who={row.who}
                      href={href}
                      pdfHref={
                        view === "completed"
                          ? `/api/forms/${formId}/responses/${row.id}/documents/summary`
                          : null
                      }
                      pdfLockedPlan={pdfLockedPlan}
                      onDelete={
                        canDelete
                          ? () => setConfirm({ rowIds: [row.id], all: false })
                          : null
                      }
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <AlertDialog
        // Closes if what it would delete is gone (a refresh emptied the
        // selection), rather than offering to delete 0.
        open={!!confirm && confirmCount > 0}
        onOpenChange={(open) => {
          if (!open) {
            setConfirm(null);
            setExported(false);
          }
        }}
      >
        <AlertDialogContent>
          {tooMany ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  Delete {countOf(confirmCount, "response")} forever?
                </AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="flex flex-col gap-2">
                    <p>
                      Up to {MAX_TRASH_RESPONSES.toLocaleString()} responses go to Trash
                      at a time. This many are deleted for good, with their uploaded
                      files, and can&apos;t be restored. Export them first.
                    </p>
                    {canDeleteForever ? (
                      <>
                        <a
                          href={selectedExport}
                          className="text-foreground font-semibold underline underline-offset-2"
                        >
                          Export these responses (CSV)
                        </a>
                        <label className="text-foreground flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="size-4"
                            checked={exported}
                            onChange={(e) => setExported(e.target.checked)}
                          />
                          I&apos;ve exported them
                        </label>
                      </>
                    ) : (
                      <p>
                        Only an admin can delete this many at once. Narrow the filters to
                        send up to {MAX_TRASH_RESPONSES.toLocaleString()} to Trash.
                      </p>
                    )}
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                {canDeleteForever && (
                  <AlertDialogAction
                    className="border-[#B42318] bg-[#B42318] text-white hover:bg-[#B42318]"
                    disabled={!exported || purging}
                    onClick={(e) => {
                      e.preventDefault();
                      void deleteForeverNow();
                    }}
                  >
                    Delete {confirmCount.toLocaleString()} forever
                  </AlertDialogAction>
                )}
              </AlertDialogFooter>
            </>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  Delete{" "}
                  {confirmCount === 1
                    ? "this response"
                    : `${confirmCount.toLocaleString()} responses`}
                  ?
                </AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="flex flex-col gap-2">
                    <p>
                      {confirm?.all
                        ? `Every response that matches the table's filters. `
                        : `${namesList(confirmRows.map((r) => r.who))}. `}
                      They go to Trash with any uploaded files, and are left out of the
                      table, summary and exports. Integrations that already received them
                      keep their copy.
                    </p>
                    <p>
                      You can undo for 10 seconds, or restore them from Trash for 30 days.
                    </p>
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() => {
                    if (confirm) startDelete(confirm.rowIds, confirm.all);
                    setConfirm(null);
                  }}
                >
                  Delete{" "}
                  {confirmCount === 1
                    ? "response"
                    : `${confirmCount.toLocaleString()} responses`}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function RowMenu({
  who,
  href,
  pdfHref,
  pdfLockedPlan,
  onDelete,
}: {
  who: string;
  href: string;
  pdfHref: string | null;
  pdfLockedPlan: string | null;
  onDelete: (() => void) | null;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`More actions for ${who}`}
          className="size-7"
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[220px]">
        <DropdownMenuItem asChild>
          <Link href={href}>
            <Eye /> Open response
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            const url = new URL(href, window.location.origin).toString();
            navigator.clipboard.writeText(url).then(
              () => toast.success("Link copied."),
              () => toast.error("Couldn't copy the link."),
            );
          }}
        >
          <Link2 /> Copy link to response
        </DropdownMenuItem>
        {pdfHref &&
          (pdfLockedPlan ? (
            <DropdownMenuItem disabled>
              <Download /> Download PDF
              <PlanBadge plan={pdfLockedPlan} className="ml-auto" />
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem asChild>
              <a href={pdfHref} download>
                <Download /> Download PDF
              </a>
            </DropdownMenuItem>
          ))}
        {onDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              <Trash2 /> Delete response…
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "Marco, Sofia and Emma" — or "Marco, Sofia, Emma and 4 others". */
function namesList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "This response";
  if (names.length <= 3) {
    return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  }
  const rest = names.length - 3;
  return `${names.slice(0, 3).join(", ")} and ${rest} other${rest === 1 ? "" : "s"}`;
}
