"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  FileText,
  Folder,
  Info,
  ListChecks,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { cn } from "cn";
import type { RestoreResult } from "@/domains/trash";
import { trashSummary, type TrashItem, type TrashKind } from "@/domains/trash/shared";
import {
  deleteTrashItemForeverAction,
  emptyTrashAction,
  restoreTrashItemAction,
} from "@/app/(dashboard)/trash/actions";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/app-shell/page-header";
import { BottomSheet } from "@/components/ui/bottom-sheet";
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
import { browserZone, formatDateTime } from "@/lib/time/format";

/** The red of "delete forever" (spec 11). */
const RED = "#B42318";

const KIND_LABEL: Record<TrashKind, string> = {
  form: "Form",
  folder: "Folder",
  responses: "Responses",
};

const KIND_ICON: Record<TrashKind, typeof FileText> = {
  form: FileText,
  folder: Folder,
  responses: ListChecks,
};

type Filter = "all" | TrashKind;

const n = (count: number) => count.toLocaleString("en-IN");
const plural = (count: number, noun: string) =>
  `${n(count)} ${noun}${count === 1 ? "" : "s"}`;

/** " · +1 unfinished": counted apart, as on the forms list (HF-45). */
const unfinished = (item: TrashItem) =>
  item.unfinishedCount > 0 ? ` · +${n(item.unfinishedCount)} unfinished` : "";

/** "Form · 1,204 responses", "Folder · 3 forms", "Responses · 14". */
function what(item: TrashItem): string {
  if (item.kind === "form")
    return `Form · ${plural(item.responseCount, "response")}${unfinished(item)}`;
  if (item.kind === "folder") return `Folder · ${plural(item.formCount, "form")}`;
  return `${item.responseCount === 1 ? "Response" : "Responses"} · ${n(item.responseCount)}`;
}

/** The name as a row shows it: responses say which form they're from. */
function title(item: TrashItem): string {
  return item.kind === "responses"
    ? `${plural(item.responseCount, "response")} from ${item.name}`
    : item.name;
}

function daysLeftText(days: number): string {
  if (days <= 0) return "Deleted today";
  return `${plural(days, "day")} left`;
}

function deletedOn(iso: string): string {
  const zone = browserZone();
  const date = new Date(iso);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) {
    return `today, ${formatDateTime(date, { ...zone, style: "time" })}`;
  }
  return formatDateTime(date, { ...zone, style: "dayMonth" });
}

/** What "Delete forever" removes, in words. */
function foreverText(item: TrashItem): string {
  if (item.kind === "form")
    return `Delete forever removes the form, its ${plural(item.responseCount + item.unfinishedCount, "response")} and its files. This can't be undone.`;
  if (item.kind === "folder")
    return `Delete forever removes the folder, its ${plural(item.formCount, "form")}, their ${plural(item.responseCount + item.unfinishedCount, "response")} and files. This can't be undone.`;
  return `Delete forever removes ${item.responseCount === 1 ? "this response" : `these ${n(item.responseCount)} responses`} and their files. This can't be undone.`;
}

function restoreLabel(item: TrashItem) {
  return item.kind === "form" ? "Restore as a draft" : "Restore";
}

/** Trash's table (desktop) and list with a sheet (phone), screens
 * trash-01 and trash-m1. */
export function TrashView({
  items,
  readOnly,
  description,
}: {
  items: TrashItem[];
  readOnly: boolean;
  description: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sheet, setSheet] = useState<TrashItem | null>(null);
  const [forever, setForever] = useState<TrashItem | null>(null);
  const [emptying, setEmptying] = useState(false);
  const [withForm, setWithForm] = useState<{ item: TrashItem; formName: string } | null>(
    null,
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const counts = useMemo(() => {
    const c: Record<Filter, number> = {
      all: items.length,
      form: 0,
      folder: 0,
      responses: 0,
    };
    for (const item of items) c[item.kind] += 1;
    return c;
  }, [items]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((i) => filter === "all" || i.kind === filter)
      .filter((i) => !q || i.name.toLowerCase().includes(q))
      .sort((a, b) => a.daysLeft - b.daysLeft || a.deletedAt.localeCompare(b.deletedAt));
  }, [items, filter, query]);

  function announceRestore(result: Extract<RestoreResult, { ok: true }>) {
    const formLink =
      result.formId && result.kind !== "folder"
        ? {
            label: "Open it",
            onClick: () =>
              router.push(
                result.kind === "responses"
                  ? `/forms/${result.formId}/responses`
                  : `/forms/${result.formId}`,
              ),
          }
        : undefined;
    const message =
      result.kind === "form"
        ? `${result.name} restored as a draft. Publish it to open it again.`
        : result.kind === "folder"
          ? `${result.name} restored with its forms, as drafts.`
          : `${plural(result.responseCount, "response")} restored to ${result.name}.`;
    const notes = [
      result.reconnect.length
        ? `Integrations are off until you reconnect them: ${result.reconnect.join(", ")}.`
        : null,
      // Limits per option (P2 spec 12): they took their places back.
      ...(result.overLimit ?? []).map(
        (o) => `${o.label} is over the limit by ${o.over}.`,
      ),
    ].filter(Boolean);
    toast(message, {
      duration: notes.length ? 12_000 : 6000,
      description: notes.length ? notes.join(" ") : undefined,
      action: formLink,
    });
  }

  function restore(item: TrashItem, alsoForm = false) {
    setBusy(item.id);
    startTransition(async () => {
      const result = await restoreTrashItemAction(item.id, alsoForm);
      setBusy(null);
      if (result.ok) {
        setSheet(null);
        setWithForm(null);
        announceRestore(result);
        router.refresh();
      } else if (result.code === "form_in_trash") {
        setSheet(null);
        setWithForm({ item, formName: result.formName });
      } else {
        toast.error(result.message);
      }
    });
  }

  function deleteForever(item: TrashItem) {
    setBusy(item.id);
    startTransition(async () => {
      const result = await deleteTrashItemForeverAction(item.id);
      setBusy(null);
      setForever(null);
      setSheet(null);
      if (result.ok) {
        toast(`${title(item)} deleted forever.`);
        router.refresh();
      } else {
        toast.error(result.message);
      }
    });
  }

  function empty() {
    setBusy("empty");
    startTransition(async () => {
      const result = await emptyTrashAction();
      setBusy(null);
      setEmptying(false);
      if (result.ok) {
        toast(`Trash emptied: ${plural(result.deleted, "item")} deleted forever.`);
      } else {
        toast.error(result.message);
      }
      router.refresh();
    });
  }

  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "form", label: "Forms" },
    { id: "folder", label: "Folders" },
    { id: "responses", label: "Responses" },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Trash"
        description={description}
        className="mb-2"
        actions={
          items.length > 0 && !readOnly ? (
            <Button
              variant="outline"
              className="font-semibold"
              style={{ borderColor: RED, color: RED }}
              onClick={() => setEmptying(true)}
            >
              <Trash2 /> Empty Trash
            </Button>
          ) : null
        }
      />

      {items.length === 0 ? (
        <div className="bg-card text-muted-foreground rounded-[14px] border px-6 py-12 text-center text-sm">
          Trash is empty. Deleted forms, folders and responses wait here for 30 days.
        </div>
      ) : (
        <div className="bg-card rounded-[14px] border">
          <div className="flex flex-wrap items-center gap-3 border-b p-3.5">
            <label className="relative w-full max-w-[300px]">
              <span className="sr-only">Search Trash</span>
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Trash"
                className="pl-9"
              />
            </label>
            <div
              role="group"
              aria-label="Show"
              className="bg-hover-wash flex flex-wrap gap-1 rounded-full p-1"
            >
              {filters
                .filter((f) => f.id === "all" || counts[f.id] > 0)
                .map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={filter === f.id}
                    onClick={() => setFilter(f.id)}
                    className={cn(
                      "fc-focus rounded-full px-3 py-1 text-[13px] font-semibold",
                      filter === f.id ? "bg-secondary text-secondary-foreground" : "",
                    )}
                  >
                    {f.label} · {counts[f.id]}
                  </button>
                ))}
            </div>
          </div>

          {/* Desktop: a table. */}
          <table className="w-full text-sm max-md:hidden" data-testid="trash-table">
            <thead>
              <tr className="text-muted-foreground border-b text-left text-[11px] font-semibold tracking-[0.06em] uppercase">
                <th className="px-3.5 py-2.5 font-semibold">Name</th>
                <th className="px-3.5 py-2.5 font-semibold">What</th>
                <th className="px-3.5 py-2.5 font-semibold">Deleted by</th>
                <th className="px-3.5 py-2.5 font-semibold">Deleted</th>
                <th className="px-3.5 py-2.5 font-semibold">Days left</th>
                <th className="px-3.5 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((item) => {
                const Icon = KIND_ICON[item.kind];
                return (
                  <tr key={item.id} className="border-b last:border-b-0">
                    <td className="px-3.5 py-3">
                      <span className="flex items-center gap-2.5 font-semibold">
                        <span className="bg-hover-wash grid size-7 shrink-0 place-items-center rounded-md">
                          <Icon className="size-4" aria-hidden />
                        </span>
                        {title(item)}
                      </span>
                    </td>
                    <td className="px-3.5 py-3">{what(item)}</td>
                    <td className="px-3.5 py-3">{item.deletedByName ?? "API key"}</td>
                    <td className="px-3.5 py-3" suppressHydrationWarning>
                      {deletedOn(item.deletedAt)}
                    </td>
                    <td
                      className="px-3.5 py-3 font-semibold"
                      style={item.daysLeft <= 3 ? { color: RED } : undefined}
                    >
                      {daysLeftText(item.daysLeft)}
                    </td>
                    <td className="px-3.5 py-3">
                      {!readOnly && (
                        <span className="flex items-center justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            className="font-semibold"
                            disabled={busy === item.id}
                            onClick={() => restore(item)}
                          >
                            {busy === item.id ? <ButtonSpinner /> : <RotateCcw />}
                            Restore
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="font-semibold"
                            style={{ color: RED }}
                            disabled={busy === item.id}
                            onClick={() => setForever(item)}
                          >
                            Delete forever
                          </Button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Phone: a list; a tap opens the sheet. */}
          <ul className="flex flex-col gap-2 p-3 md:hidden" data-testid="trash-list">
            {shown.map((item) => {
              const Icon = KIND_ICON[item.kind];
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className="fc-focus bg-card flex w-full items-center gap-3 rounded-[12px] border px-3 py-3 text-left"
                    onClick={() => setSheet(item)}
                  >
                    <span className="bg-hover-wash grid size-8 shrink-0 place-items-center rounded-md">
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{title(item)}</span>
                      <span className="text-muted-foreground block text-[13px]">
                        {KIND_LABEL[item.kind]} ·{" "}
                        <span style={item.daysLeft <= 3 ? { color: RED } : undefined}>
                          {daysLeftText(item.daysLeft)}
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {shown.length === 0 && (
            <p className="text-muted-foreground px-4 py-8 text-center text-sm">
              Nothing in Trash matches.
            </p>
          )}
        </div>
      )}

      <p className="flex items-start gap-2 rounded-[10px] bg-[#E8EEF6] px-3.5 py-2.5 text-[13px] text-[#1F3A5F]">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          A restored form comes back <b>unpublished</b> with its responses, so nobody can
          answer it until you publish again. Its link is held for it while it&apos;s in
          Trash, and its integrations come back turned off.
        </span>
      </p>

      <BottomSheet
        open={!!sheet}
        onOpenChange={(open) => !open && setSheet(null)}
        title={sheet ? title(sheet) : ""}
        description={
          sheet
            ? `Deleted${sheet.deletedByName ? ` by ${sheet.deletedByName}` : ""} on ${formatDateTime(sheet.deletedAt, { ...browserZone(), style: "dayMonth" })} · ${
                sheet.kind === "folder"
                  ? plural(sheet.formCount, "form")
                  : plural(sheet.responseCount, "response")
              } · ${daysLeftText(sheet.daysLeft)}`
            : undefined
        }
      >
        {sheet && (
          <div className="flex flex-col gap-2.5">
            {!readOnly && (
              <>
                <Button
                  size="lg"
                  className="w-full font-semibold"
                  disabled={busy === sheet.id}
                  onClick={() => restore(sheet)}
                >
                  {busy === sheet.id ? <ButtonSpinner /> : <RotateCcw />}
                  {restoreLabel(sheet)}
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="w-full font-semibold"
                  style={{ borderColor: RED, color: RED }}
                  disabled={busy === sheet.id}
                  onClick={() => setForever(sheet)}
                >
                  <Trash2 /> Delete forever
                </Button>
              </>
            )}
            <p className="text-muted-foreground text-[13px]">{foreverText(sheet)}</p>
          </div>
        )}
      </BottomSheet>

      <AlertDialog open={!!forever} onOpenChange={(open) => !open && setForever(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {forever ? title(forever) : ""} forever?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {forever ? foreverText(forever) : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="border-[#B42318] bg-[#B42318] text-white hover:bg-[#B42318]"
              disabled={!!busy}
              onClick={(e) => {
                e.preventDefault();
                if (forever) deleteForever(forever);
              }}
            >
              {busy && busy === forever?.id && <ButtonSpinner />}
              Delete forever
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={emptying} onOpenChange={setEmptying}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {trashSummary(items)} forever?</AlertDialogTitle>
            <AlertDialogDescription>
              This can&apos;t be undone. Files go with them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="border-[#B42318] bg-[#B42318] text-white hover:bg-[#B42318]"
              disabled={busy === "empty"}
              onClick={(e) => {
                e.preventDefault();
                empty();
              }}
            >
              {busy === "empty" && <ButtonSpinner />}
              Empty Trash
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!withForm} onOpenChange={(open) => !open && setWithForm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore {withForm?.formName} too?</AlertDialogTitle>
            <AlertDialogDescription>
              These responses belong to {withForm?.formName}, which is in Trash. Restoring
              them brings the form back as an unpublished draft, with its integrations
              turned off.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={!!busy}
              onClick={(e) => {
                e.preventDefault();
                if (withForm) restore(withForm.item, true);
              }}
            >
              {busy && <ButtonSpinner />}
              Restore form and responses
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
