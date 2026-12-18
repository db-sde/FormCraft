"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, ExternalLink, KeyRound, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import { confirmDialog } from "@/components/ui/confirm";
import { LocalTime } from "@/components/local-time";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { TOOLS, type ImportTool } from "@/domains/importers/tools";
import {
  canUndo,
  kindLabel,
  needsALook,
  resultLabel,
  reviewTotals,
  undoUntil,
  type ImportCounts,
  type ReviewItem,
} from "@/domains/importers/rules";
import type { ImportView } from "@/domains/importers/manage";
import {
  resumeImportAction,
  stopSyncAction,
  undoImportAction,
} from "@/app/(dashboard)/imports/actions";
import { ToolBadge } from "./import-chooser";

/**
 * An import's review (P3 spec 60, screen imp-02): totals, every item
 * that changed or wasn't imported with the reason, the CSV, undo for 7
 * days, the token's state and the sync line. While the job runs the
 * page refreshes itself.
 */

const STATUS: Record<string, { tone: ChipTone; label: string }> = {
  queued: { tone: "pending", label: "Queued" },
  running: { tone: "progress", label: "Importing" },
  paused_limit: { tone: "changes", label: "Paused" },
  done: { tone: "live", label: "Done" },
  failed: { tone: "failed", label: "Stopped" },
  undone: { tone: "default", label: "Undone" },
};

const RESULT_TONE: Record<ReviewItem["result"], ChipTone> = {
  imported: "live",
  changed: "changes",
  skipped: "failed",
};

export function ImportReview({
  row,
  items,
  batch,
  canEdit,
  canUndoImport = canEdit,
}: {
  row: ImportView;
  items: ReviewItem[];
  batch: ImportView[];
  canEdit: boolean;
  /** Whoever ran the import, or an owner or admin. */
  canUndoImport?: boolean;
}) {
  const router = useRouter();
  const [now] = useState(() => Date.now());
  const [view, setView] = useState<"look" | "all">("look");
  const [token, setToken] = useState("");
  const [subdomain, setSubdomain] = useState("");
  const [pending, start] = useTransition();
  const tool = row.tool as ImportTool;
  const info = TOOLS[tool];
  const counts = (row.counts ?? {}) as ImportCounts & { synced?: number };
  const totals = reviewTotals(counts);
  const look = needsALook(items);
  const shown = view === "look" ? look : items;
  const working = row.status === "queued" || row.status === "running";
  const syncing = !!row.sync_until && Date.parse(row.sync_until) > now;

  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(timer);
  }, [working, router]);

  const undo = () =>
    start(async () => {
      const yes = await confirmDialog({
        title: "Undo this import?",
        description: `The new form and its ${(counts.responses ?? 0).toLocaleString("en")} imported responses are deleted for good. This can't be undone.`,
        destructive: true,
        confirmLabel: "Undo import",
      });
      if (!yes) return;
      const result = await undoImportAction(row.id);
      if (!result.ok) toast.error(result.message);
      else {
        toast("Import undone.");
        router.refresh();
      }
    });

  const stopSync = () =>
    start(async () => {
      const result = await stopSyncAction(row.id);
      if (!result.ok) toast.error(result.message);
      else {
        toast("Stopped. The token is deleted.");
        router.refresh();
      }
    });

  const resume = () =>
    start(async () => {
      const result = await resumeImportAction(row.id, {
        tool,
        token,
        ...(info.subdomain ? { subdomain } : {}),
      });
      setToken("");
      if (!result.ok) toast.error(result.message);
      else router.refresh();
    });

  const status = STATUS[row.status] ?? STATUS.queued;
  const formLink =
    row.form_id && row.status !== "undone" ? `/forms/${row.form_id}` : null;

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
      <div className="bg-card border-input flex min-w-0 flex-1 flex-col gap-3.5 rounded-lg border px-4 py-4 sm:px-[22px] sm:py-[18px]">
        <div className="flex items-start gap-3">
          <ToolBadge tool={tool} />
          <div className="min-w-0 grow">
            <h1 className="font-heading truncate text-[22px] leading-tight font-bold">
              {row.source_name || "Imported form"}
            </h1>
            <p className="text-muted-foreground text-[13px]">
              Imported from {info.name} on <LocalTime iso={row.created_at} />
            </p>
          </div>
          <StatusChip tone={status.tone}>{status.label}</StatusChip>
        </div>

        {working && (
          <p className="rounded-md bg-[var(--chip-progress-bg)] px-3 py-2 text-[13.5px]">
            {row.phase === "form"
              ? "Reading the form…"
              : `Bringing in responses… ${(counts.responses ?? 0).toLocaleString("en")} so far.`}{" "}
            You can leave this page; the import carries on.
          </p>
        )}
        {(row.status === "paused_limit" || row.status === "failed") && row.error && (
          <div className="flex flex-col gap-2 rounded-md bg-[var(--chip-changes-bg)] px-3 py-2.5 text-[13.5px]">
            <p>{row.error}</p>
            {canEdit && info.access === "api" && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  type="password"
                  autoComplete="off"
                  value={token}
                  placeholder={info.credentialLabel}
                  onChange={(e) => setToken(e.target.value)}
                  aria-label={info.credentialLabel}
                  className="font-mono"
                />
                {info.subdomain && (
                  <Input
                    value={subdomain}
                    placeholder={info.subdomain.label}
                    onChange={(e) => setSubdomain(e.target.value)}
                    aria-label={info.subdomain.label}
                  />
                )}
                <Button disabled={pending || !token.trim()} onClick={resume}>
                  <KeyRound /> Continue the import
                </Button>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <Total
            cap="Questions"
            big={totals.questions.big}
            line={totals.questions.line}
          />
          <Total cap="Logic" big={totals.logic.big} line={totals.logic.line} />
          <Total
            cap="Past responses"
            big={row.include_responses ? totals.responses : "—"}
            line={
              row.include_responses
                ? "with their original dates"
                : info.access === "link"
                  ? "can't come from a public link"
                  : "not included"
            }
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground text-[11.5px] font-bold tracking-[0.1em] uppercase">
            Changed or not imported
          </span>
          <span className="grow" />
          <div
            role="tablist"
            className="border-input flex rounded-full border p-0.5 text-[13px]"
          >
            {(
              [
                ["look", `Needs a look ${look.length}`],
                ["all", `Everything ${items.length}`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                role="tab"
                aria-selected={view === key}
                onClick={() => setView(key)}
                className={cn(
                  "fc-focus rounded-full px-3 py-1",
                  view === key ? "bg-foreground text-background font-bold" : "",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {shown.length === 0 ? (
          <p className="text-muted-foreground text-[13.5px]">
            {working
              ? "The list fills in as the import runs."
              : "Everything came across as it was."}
          </p>
        ) : (
          <ul className="divide-input flex flex-col divide-y">
            {shown.map((item, i) => (
              <li
                key={`${item.kind}-${item.source_ref}-${i}`}
                className="flex flex-col gap-1.5 py-2.5 sm:flex-row sm:items-start sm:gap-3"
              >
                <span className="flex items-center gap-2 sm:w-[190px] sm:flex-none">
                  <StatusChip tone={RESULT_TONE[item.result]} size="sm">
                    {resultLabel(item.result)}
                  </StatusChip>
                  <span className="text-muted-foreground text-[12.5px]">
                    {kindLabel(item)}
                  </span>
                </span>
                <span className="min-w-0 grow text-[13.5px]">
                  <b className="block">{item.label}</b>
                  {item.note && (
                    <span className="text-muted-foreground block text-[12.5px]">
                      {item.note}
                    </span>
                  )}
                </span>
                {item.question_id && item.result === "changed" && formLink && (
                  <Button asChild variant="outline" size="sm" className="self-start">
                    <Link
                      href={`${formLink}?question=${encodeURIComponent(item.question_id)}`}
                    >
                      Show in builder
                    </Link>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <aside className="flex w-full flex-col gap-3 lg:w-[340px] lg:flex-none">
        <div className="bg-card border-input flex flex-col gap-2.5 rounded-lg border px-[18px] py-4">
          {formLink ? (
            <Button asChild className="justify-center">
              <Link href={formLink}>
                <ExternalLink /> Open the form
              </Link>
            </Button>
          ) : (
            <Button disabled className="justify-center">
              Open the form
            </Button>
          )}
          <Button asChild variant="outline" className="justify-center">
            <a href={`/api/imports/${row.id}/review.csv`}>
              <Download /> Download this list (CSV)
            </a>
          </Button>
          {canUndoImport && canUndo(row.created_at, row.status, now) && (
            <>
              <Button
                variant="ghost"
                className="text-destructive justify-center"
                disabled={pending}
                onClick={undo}
              >
                <Undo2 /> Undo this import
              </Button>
              <p className="text-muted-foreground text-[12.5px]">
                Undo deletes the new form
                {row.include_responses
                  ? ` and its ${(counts.responses ?? 0).toLocaleString("en")} responses`
                  : ""}
                . You can undo until{" "}
                <LocalTime iso={undoUntil(row.created_at).toISOString()} variant="date" />
                .
              </p>
            </>
          )}
          {row.status === "undone" && (
            <p className="text-muted-foreground text-[12.5px]">
              This import was undone; its form and responses were deleted.
            </p>
          )}
        </div>

        {info.access === "api" && (
          <div className="bg-card border-input flex flex-col gap-2 rounded-lg border px-[18px] py-4">
            <b>Your {info.name} token</b>
            <p className="text-muted-foreground text-[12.5px]">
              {syncing ? (
                <>Kept encrypted while new responses are brought in. </>
              ) : row.token_deleted_at ? (
                <>
                  Deleted at <LocalTime iso={row.token_deleted_at} />. We didn&apos;t keep
                  a copy.{" "}
                </>
              ) : working ? (
                <>Kept encrypted until this import finishes (at most 6 hours). </>
              ) : (
                <>Not stored. </>
              )}
              {info.revoke}
            </p>
          </div>
        )}

        {row.sync_until && (
          <div className="bg-card border-input flex flex-col gap-2 rounded-lg border px-[18px] py-4 text-[13.5px]">
            <b>New responses</b>
            {syncing ? (
              <p>
                Bringing in new responses until{" "}
                <LocalTime iso={row.sync_until} variant="date" />
                {row.last_synced_at && (
                  <>
                    {" "}
                    · Last check <LocalTime iso={row.last_synced_at} variant="relative" />
                  </>
                )}
                {(counts.synced ?? 0) > 0 && (
                  <> · {(counts.synced ?? 0).toLocaleString("en")} so far</>
                )}
                {canEdit && (
                  <>
                    {" "}
                    ·{" "}
                    <button
                      className="fc-focus text-primary font-semibold hover:underline"
                      disabled={pending}
                      onClick={stopSync}
                    >
                      Stop now
                    </button>
                  </>
                )}
              </p>
            ) : (
              <p className="text-muted-foreground">
                Stopped on <LocalTime iso={row.sync_until} variant="date" />.
              </p>
            )}
          </div>
        )}

        {row.include_responses && (
          <p className="rounded-md bg-[var(--chip-pending-bg)] px-3 py-2 text-[13px]">
            Imported responses didn&apos;t trigger your integrations, notifications or
            reward games, and don&apos;t count toward your monthly responses.
          </p>
        )}
        {formLink && row.status === "done" && (
          <p className="rounded-md bg-[var(--chip-changes-bg)] px-3 py-2 text-[13px]">
            The form is unpublished.
            {look.length > 0
              ? ` Check the ${look.length} item${look.length === 1 ? "" : "s"} ${"on the left"}, then publish.`
              : " Check it, then publish."}
          </p>
        )}

        {batch.length > 1 && (
          <div className="bg-card border-input flex flex-col gap-1.5 rounded-lg border px-[18px] py-4">
            <b className="text-[13.5px]">In this import</b>
            {batch.map((b) => (
              <Link
                key={b.id}
                href={`/imports/${b.id}`}
                className={cn(
                  "fc-focus flex items-center gap-2 rounded px-1 py-0.5 text-[13px] hover:underline",
                  b.id === row.id && "font-bold",
                )}
              >
                <span className="min-w-0 grow truncate">
                  {b.source_name || b.source_form_id}
                </span>
                <StatusChip tone={(STATUS[b.status] ?? STATUS.queued).tone} size="sm">
                  {(STATUS[b.status] ?? STATUS.queued).label}
                </StatusChip>
              </Link>
            ))}
          </div>
        )}
      </aside>
    </div>
  );
}

function Total({ cap, big, line }: { cap: string; big: string; line: string }) {
  return (
    <div className="border-input bg-card flex flex-col gap-1.5 rounded-[14px] border px-4 py-3.5">
      <span className="text-muted-foreground text-[11.5px] font-bold tracking-[0.1em] uppercase">
        {cap}
      </span>
      <b className="text-[26px] leading-none tabular-nums">{big}</b>
      <span className="text-muted-foreground text-[12.5px]">{line}</span>
    </div>
  );
}
