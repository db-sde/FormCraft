"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Eye, History, Pencil, RotateCcw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { confirmDialog, promptDialog } from "@/components/ui/confirm";
import {
  deleteVersionAction,
  listHistoryAction,
  nameVersionAction,
  readVersionAction,
  restoreVersionAction,
} from "@/app/(form)/forms/[id]/coedit-actions";
import {
  compareWithDraft,
  dayLabel,
  diffCounts,
  snapshotLabel,
  versionTime,
  type DiffRow,
} from "@/domains/coedit/rules";
import type { SnapshotItem } from "@/domains/coedit/server";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { cn } from "cn";

function DiffLine({ row }: { row: DiffRow }) {
  const chip =
    row.status === "added"
      ? { text: "Added", cls: "bg-[var(--chip-live-bg)] text-[var(--chip-live-fg)]" }
      : row.status === "changed"
        ? {
            text: "Changed",
            cls: "bg-[var(--chip-changes-bg)] text-[var(--chip-changes-fg)]",
          }
        : row.status === "removed"
          ? { text: "Removed", cls: "bg-destructive/10 text-destructive" }
          : null;
  const name =
    row.kind === "ending"
      ? `Ending · ${row.title}`
      : row.type === "welcome_screen"
        ? "Welcome"
        : `${row.number ? `${row.number} · ` : ""}${row.title}`;
  return (
    <li
      data-testid="coedit-diff-row"
      data-status={row.status}
      className={cn(
        "border-border bg-card flex items-center gap-2.5 rounded-[10px] border px-3 py-2.5 text-[14px]",
        row.status === "added" && "border-[var(--chip-live-dot)]/40",
        row.status === "changed" && "border-[var(--chip-changes-dot)]/40",
      )}
    >
      <span className="min-w-0 flex-1 truncate">
        {row.status === "removed" ? <s>{name}</s> : name}{" "}
        {row.note && (
          <span className="text-muted-foreground text-[12.5px]">{row.note}</span>
        )}
        {row.status === "removed" && (
          <span className="text-muted-foreground text-[12.5px]">
            not in the draft · responses to it stay in your table
          </span>
        )}
      </span>
      {chip ? (
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-[12px] font-bold",
            chip.cls,
          )}
        >
          {chip.text}
        </span>
      ) : (
        <span className="text-muted-foreground shrink-0 text-[12.5px]">No change</span>
      )}
    </li>
  );
}

/**
 * Version history (P3 spec 50, screen coedit-02): versions by day with
 * who changed them; one opens read-only, compared with the current draft
 * (Added, Changed, Removed). Restore copies it into the draft without
 * publishing; any version can be named.
 */
export function HistoryOverlay({
  formId,
  draftVersionId,
  sessionId,
  current,
  readOnly,
  onRestored,
  onClose,
}: {
  formId: string;
  draftVersionId: string;
  sessionId: string;
  /** The draft as this builder has it now. */
  current: FormSchemaV1;
  readOnly: boolean;
  onRestored: (schema: FormSchemaV1, revision: number, when: string) => void;
  onClose: () => void;
}) {
  const [now] = useState(() => Date.now());
  const [versions, setVersions] = useState<SnapshotItem[] | null>(null);
  const [kept, setKept] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewed, setViewed] = useState<FormSchemaV1 | null>(null);
  const [pending, startTransition] = useTransition();
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    void listHistoryAction(formId).then((r) => {
      if (!alive) return;
      if (!r.ok) {
        toast.error(r.message);
        setVersions([]);
        return;
      }
      setVersions(r.versions);
      setKept(r.kept);
    });
    return () => {
      alive = false;
    };
  }, [formId, reload]);

  useEffect(() => {
    if (!selectedId) return;
    let alive = true;
    void readVersionAction(formId, selectedId).then((r) => {
      if (alive) setViewed(r.ok ? r.schema : null);
    });
    return () => {
      alive = false;
    };
  }, [formId, selectedId]);

  const selected = versions?.find((v) => v.id === selectedId) ?? null;
  const rows = useMemo(
    () => (viewed && selectedId ? compareWithDraft(viewed, current) : []),
    [viewed, current, selectedId],
  );
  const counts = diffCounts(rows);
  const byDay = useMemo(() => {
    const groups: { day: string; items: SnapshotItem[] }[] = [];
    for (const v of versions ?? []) {
      const day = dayLabel(v.createdAt, now);
      const last = groups[groups.length - 1];
      if (last?.day === day) last.items.push(v);
      else groups.push({ day, items: [v] });
    }
    return groups;
  }, [versions, now]);

  function restore() {
    if (!selected) return;
    startTransition(async () => {
      const r = await restoreVersionAction(formId, {
        snapshotId: selected.id,
        draftVersionId,
        sessionId,
      });
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      onRestored(r.schema, r.revision, versionTime(selected.createdAt, now));
      setSelectedId(null);
      setViewed(null);
      setReload((n) => n + 1);
    });
  }
  function rename() {
    if (!selected) return;
    void promptDialog({
      title: "Name this version",
      description: "Named versions are kept until you delete them.",
      label: "Name",
      value: selected.name ?? "",
      maxLength: 80,
    }).then((name) => {
      if (name === null) return;
      startTransition(async () => {
        const r = await nameVersionAction(formId, selected.id, name);
        if (!r.ok) toast.error(r.message);
        setReload((n) => n + 1);
      });
    });
  }
  function remove() {
    if (!selected) return;
    void confirmDialog({
      title: "Delete this version?",
      description:
        "It leaves the history for good. The draft and the live form don't change.",
      destructive: true,
    }).then((ok) => {
      if (!ok) return;
      startTransition(async () => {
        const r = await deleteVersionAction(formId, selected.id);
        if (!r.ok) toast.error(r.message);
        setSelectedId(null);
        setViewed(null);
        setReload((n) => n + 1);
      });
    });
  }

  return (
    <div
      role="dialog"
      aria-label="Version history"
      data-testid="coedit-history"
      className="bg-board absolute inset-0 z-40 grid grid-cols-[minmax(0,1fr)_320px] max-lg:grid-cols-1"
    >
      <main className="min-h-0 overflow-auto p-6 max-lg:hidden">
        {selected && viewed ? (
          <div className="mx-auto flex max-w-[720px] flex-col gap-3">
            {/* ink-2, not ink: that's the pale hairline (round-four retest). */}
            <div className="bg-ink-2 flex flex-wrap items-center gap-2.5 rounded-[12px] px-3.5 py-2.5 text-[13.5px] text-white dark:bg-black">
              <Eye className="size-4" />
              <span className="grow">
                Viewing {versionTime(selected.createdAt, now)}
                {snapshotLabel(selected) ? ` · ${snapshotLabel(selected)}` : ""} ·
                read-only
              </span>
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[12px] font-bold">
                {counts.added} added
              </span>
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[12px] font-bold">
                {counts.changed} changed
              </span>
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[12px] font-bold">
                {counts.removed} removed
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="text-muted-foreground text-[12px] font-bold">
                Compared with the current draft
              </span>
              <span className="grow" />
              <span className="text-muted-foreground text-[12.5px]">
                Questions keep their ids, so responses stay matched
              </span>
            </div>
            <ul className="flex flex-col gap-2">
              {rows.map((row) => (
                <DiffLine key={`${row.kind}:${row.id}:${row.status}`} row={row} />
              ))}
            </ul>
          </div>
        ) : (
          <div className="text-muted-foreground grid h-full place-items-center text-[14px]">
            Pick a version to see it here, compared with the current draft.
          </div>
        )}
      </main>
      <aside className="border-ink bg-card flex min-h-0 flex-col gap-3 overflow-y-auto border-l p-[18px]">
        <div className="flex items-center gap-2">
          <History className="size-4" />
          <b className="text-[15px]">Version history</b>
          <span className="grow" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close version history"
            className="fc-focus hover:bg-hover-wash grid size-8 place-items-center rounded-full"
          >
            <X className="size-4" />
          </button>
        </div>
        {versions === null ? (
          <p className="text-muted-foreground text-[13px]">Loading versions…</p>
        ) : versions.length === 0 ? (
          <p className="text-muted-foreground text-[13px]">
            No versions yet. One is kept every time you publish, every 10 minutes while
            anyone edits, and before a restore.
          </p>
        ) : (
          byDay.map((group) => (
            <div key={group.day} className="flex flex-col gap-1">
              <span className="text-muted-foreground text-[12px] font-bold">
                {group.day}
              </span>
              {group.items.map((v) => {
                const label = snapshotLabel(v);
                return (
                  <button
                    key={v.id}
                    type="button"
                    data-testid="coedit-version"
                    aria-pressed={v.id === selectedId}
                    onClick={() => setSelectedId(v.id)}
                    className={cn(
                      "fc-focus flex items-start gap-2.5 rounded-[10px] p-2.5 text-left",
                      v.id === selectedId
                        ? "bg-silk dark:bg-white/10"
                        : "hover:bg-hover-wash",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-1.5 size-2.5 shrink-0 rounded-full",
                        v.kind === "publish"
                          ? "bg-[var(--chip-live-dot)]"
                          : "bg-muted-foreground/40",
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-bold">
                        {versionTime(v.createdAt, now)}
                      </span>
                      {/* No author kept (an old version): "Unknown" (HF-125). */}
                      <span className="text-muted-foreground block text-[12.5px]">
                        {v.editors.length > 0 ? v.editors.join(", ") : "Unknown"}
                      </span>
                      {label && (
                        <span className="text-muted-foreground block text-[12px] font-semibold">
                          {label}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          ))
        )}
        <div className="border-border my-1 border-t" />
        <Button
          disabled={!selected || pending || readOnly}
          onClick={restore}
          data-testid="coedit-restore"
        >
          <RotateCcw /> Restore this version
        </Button>
        <Button
          variant="outline"
          disabled={!selected || pending || readOnly}
          onClick={rename}
        >
          <Pencil /> Name this version
        </Button>
        {selected && !readOnly && (
          <Button variant="ghost" disabled={pending} onClick={remove}>
            <Trash2 /> Delete this version
          </Button>
        )}
        <p className="text-muted-foreground text-[12.5px]">
          Restoring copies this version into the draft. It doesn&apos;t publish. Your
          current draft is saved first, so you can undo it.
        </p>
        {kept && <p className="text-muted-foreground text-[12.5px]">{kept}</p>}
      </aside>
    </div>
  );
}
