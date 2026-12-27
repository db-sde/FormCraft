"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { useStoredValue } from "@/lib/hooks/use-stored-value";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  ChevronDown,
  LayoutGrid,
  List,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useMediaQuery } from "@/lib/use-media-query";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Switch } from "@/components/ui/switch";
import { NewFormButton } from "./new-form-dialog";
import { flushPendingDeletes, leavingDeletes } from "./pending-form-delete";
import { pendingFormCount } from "./pending-form-count";
import type { FormListItem, PublishState } from "@/domains/forms";
import {
  archiveFormsAction,
  createFolderAction,
  deleteFormsAction,
  moveFormsToFolderAction,
} from "@/app/(dashboard)/actions";
import { toast } from "@/lib/toast";
import { ScrollStrip } from "@/components/shared/scroll-strip";
import { cn } from "cn";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { confirmDialog, promptDialog } from "@/components/ui/confirm";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import { LocalTime } from "@/components/local-time";
import { FormPreviewArt } from "@/components/forms/form-preview-art";
import {
  CanEditContext,
  CanMoveContext,
  FoldersContext,
  FormActionsMenu,
  ListEditsContext,
} from "./form-actions-menu";
import { FolderBar, type FolderFilter } from "./folder-bar";

type Filter = "all" | "live" | "draft" | "closed";
type Sort = "edited" | "created" | "name" | "responses";
type View = "grid" | "list";

const SORTS: [Sort, string][] = [
  ["edited", "Last edited"],
  ["created", "Date created"],
  ["name", "Name (A–Z)"],
  ["responses", "Most responses"],
];

const STATUS: Record<PublishState, { tone: ChipTone; label: string }> = {
  live: { tone: "live", label: "Live" },
  draft: { tone: "draft", label: "Draft" },
  unpublished: { tone: "pending", label: "Unpublished" },
  archived: { tone: "pending", label: "Archived" },
};

/** A live form that has closed or filled up says so instead of "Live";
 * one that opens later says "Scheduled" (P1 spec 5). */
function statusOf(form: FormListItem) {
  if (form.publishState === "live" && form.closed === "scheduled") {
    return { tone: "progress" as ChipTone, label: "Scheduled" };
  }
  if (form.publishState === "live" && form.closed) {
    return {
      tone: "pending" as ChipTone,
      label: form.closed === "full" ? "Full" : "Closed",
    };
  }
  return STATUS[form.publishState];
}

const VIEW_KEY = "fc-forms-view";

/** Bulk selection (developer spec item 4: bulk archive). */
const SelectionContext = createContext<{
  selecting: boolean;
  selected: Set<string>;
  toggle: (id: string) => void;
}>({ selecting: false, selected: new Set(), toggle: () => {} });

function SelectBox({ form, className }: { form: FormListItem; className?: string }) {
  const { selecting, selected, toggle } = useContext(SelectionContext);
  if (!selecting) return null;
  return (
    <input
      type="checkbox"
      aria-label={`Select ${form.title}`}
      checked={selected.has(form.id)}
      onChange={() => toggle(form.id)}
      className={cn("relative z-20 size-[18px] accent-[var(--ink)]", className)}
    />
  );
}

function meta(form: FormListItem) {
  return (
    <>
      {form.responseCount > 0 ? (
        // Straight to the responses: above the card's own link (which
        // opens the builder), so it's one click from the dashboard.
        <Link
          href={`/forms/${form.id}/responses`}
          className="fc-focus text-foreground relative z-10 rounded-xs font-semibold underline decoration-[var(--border)] underline-offset-[3px] after:absolute after:-inset-x-1 after:-inset-y-3 after:content-[''] hover:decoration-current"
        >
          {form.responseCount.toLocaleString()} response
          {form.responseCount === 1 ? "" : "s"}
        </Link>
      ) : (
        "No responses yet"
      )}{" "}
      · Edited <LocalTime iso={form.updatedAt} variant="relative" />
    </>
  );
}

/** Coral dot and words: this form's notification emails stopped going. */
function EmailWarning({ form }: { form: FormListItem }) {
  if (!form.emailWarning) return null;
  return (
    <Link
      href={`/forms/${form.id}/integrations?section=email`}
      className="fc-focus text-foreground relative z-10 inline-flex items-center gap-1.5 rounded-xs text-xs font-semibold hover:underline"
    >
      <span aria-hidden className="bg-destructive size-2 shrink-0 rounded-full" />
      Emails not sending
    </Link>
  );
}

function FormCard({
  form,
  onDuplicating,
}: {
  form: FormListItem;
  onDuplicating?: (pending: boolean, copyId?: string) => void;
}) {
  const status = statusOf(form);
  return (
    <div className="group border-ink bg-card shadow-card hover:shadow-lift relative rounded-lg border transition-[transform,box-shadow] duration-[80ms]">
      <FormPreviewArt
        preview={form.preview}
        className="border-ink h-[136px] rounded-t-[8.5px] border-b"
      />
      <SelectBox form={form} className="absolute! top-3 left-3.5" />
      <StatusChip
        tone={status.tone}
        size="sm"
        className="absolute top-3 right-3.5 text-[11px] tracking-[0.06em]"
      >
        {status.label}
      </StatusChip>
      <div className="flex items-start gap-2.5 p-[18px]">
        <div className="min-w-0 flex-1">
          {/* The whole card opens the builder via this link's ::after;
              the ⋯ menu sits above it. */}
          <Link
            href={`/forms/${form.id}`}
            className="font-heading focus-visible:after:shadow-focus line-clamp-2 text-[17px] leading-[1.3] font-bold tracking-[-0.01em] break-words outline-none after:absolute after:inset-0 after:rounded-lg after:content-['']"
          >
            {form.title}
          </Link>
          <p className="text-muted-foreground mt-1.5 truncate text-[13px]">
            {meta(form)}
          </p>
          <EmailWarning form={form} />
        </div>
        <FormActionsMenu form={form} onDuplicating={onDuplicating} />
      </div>
    </div>
  );
}

function DuplicatingCard({ title }: { title: string }) {
  return (
    <div className="border-ink bg-card shadow-card rounded-lg border opacity-60">
      <div className="border-ink bg-muted h-[136px] rounded-t-[8.5px] border-b" />
      <div className="p-[18px]">
        <div className="font-heading truncate text-[17px] font-bold">{title} (copy)</div>
        <p className="text-muted-foreground mt-1.5 flex items-center gap-1.5 text-[13px]">
          <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
          Duplicating…
        </p>
      </div>
    </div>
  );
}

function FormListRow({ form }: { form: FormListItem }) {
  const status = statusOf(form);
  return (
    <div className="border-border hover:bg-accent relative grid grid-cols-[56px_minmax(0,1fr)_110px_130px_130px_44px] items-center gap-[18px] border-b px-4 py-3 text-sm last:border-b-0">
      <SelectBox form={form} className="absolute! top-1/2 left-1 -translate-y-1/2" />
      <FormPreviewArt
        preview={form.preview}
        compact
        className="border-ink h-10 w-14 rounded-sm border"
      />
      <Link
        href={`/forms/${form.id}`}
        className="font-heading focus-visible:after:shadow-focus truncate text-base font-bold outline-none after:absolute after:inset-0 after:content-['']"
      >
        {form.title}
      </Link>
      <div className="flex flex-col items-start gap-1">
        <StatusChip tone={status.tone} size="sm">
          {status.label}
        </StatusChip>
        <EmailWarning form={form} />
      </div>
      <span>
        {form.responseCount.toLocaleString()} response
        {form.responseCount === 1 ? "" : "s"}
      </span>
      <span className="text-muted-foreground">
        <LocalTime iso={form.updatedAt} variant="relative" />
      </span>
      <FormActionsMenu form={form} />
    </div>
  );
}

/** A form on a phone (phone fixes P1-1): its name and state, then how
 * many responses (with the new ones), and when it was last edited. */
function PhoneCard({ form }: { form: FormListItem }) {
  const status = statusOf(form);
  return (
    <div className="border-border bg-card relative flex flex-col gap-1.5 rounded-[14px] border py-3 pr-1.5 pl-4">
      <div className="flex items-center gap-2">
        <SelectBox form={form} />
        <Link
          href={`/forms/${form.id}`}
          className="fc-focus line-clamp-2 min-w-0 flex-1 text-[16px] leading-[1.3] font-bold break-words outline-none after:absolute after:inset-0 after:rounded-[14px] after:content-['']"
        >
          {form.title}
        </Link>
        <StatusChip tone={status.tone} size="sm" className="shrink-0">
          {status.label}
        </StatusChip>
        <FormActionsMenu form={form} vertical />
      </div>
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-2.5 gap-y-1 pr-2.5 text-[13px]">
        {form.responseCount > 0 ? (
          <Link
            href={`/forms/${form.id}/responses`}
            className="fc-focus text-foreground relative z-10 rounded-xs font-medium after:absolute after:-inset-x-1 after:-inset-y-3 after:content-['']"
          >
            {form.responseCount.toLocaleString()} response
            {form.responseCount === 1 ? "" : "s"}
          </Link>
        ) : form.publishState === "live" ? (
          <span>No responses yet</span>
        ) : (
          <span>Not published yet</span>
        )}
        {form.newCount > 0 && (
          <Link
            href={`/forms/${form.id}/responses?show=new`}
            className="fc-focus relative z-10 rounded-full bg-[var(--chip-changes-bg)] px-2 py-0.5 text-[12px] font-bold text-[var(--chip-changes-fg)]"
          >
            {form.newCount.toLocaleString()} new
          </Link>
        )}
        <span>
          Edited <LocalTime iso={form.updatedAt} variant="relative" />
        </span>
      </div>
      <EmailWarning form={form} />
    </div>
  );
}

/** A form that's closed (not one still to open) is Closed, never Live, on
 * the phone's chips and the desktop's tabs alike (round-three retest). */
function matchesFilter(form: FormListItem, filter: Filter): boolean {
  if (filter === "all") return true;
  const shut = !!form.closed && form.closed !== "scheduled";
  if (filter === "closed") return form.publishState === "live" && shut;
  if (filter === "live") return form.publishState === "live" && !shut;
  return form.publishState !== "live";
}

/** This month's responses against the plan (P1-1); a neutral bar. */
function UsageCard({
  usage,
}: {
  usage: { planName: string; used: number; limit: number | null };
}) {
  const percent = usage.limit
    ? Math.min(100, Math.round((usage.used / usage.limit) * 100))
    : 0;
  return (
    <Link
      href="/settings?tab=plan"
      className="fc-focus border-border bg-card flex flex-col gap-2 rounded-[14px] border px-4 py-3.5"
    >
      <span className="flex items-baseline justify-between gap-3 text-[14px]">
        <span className="font-bold">{usage.planName} plan this month</span>
        <span className="text-muted-foreground tabular-nums">
          {usage.limit === null
            ? `${usage.used.toLocaleString()} responses`
            : `${usage.used.toLocaleString()} of ${usage.limit.toLocaleString()} responses`}
        </span>
      </span>
      {usage.limit !== null && (
        <span
          role="meter"
          aria-label="Responses this month"
          aria-valuemin={0}
          aria-valuemax={usage.limit}
          aria-valuenow={usage.used}
          className="bg-muted h-2 overflow-hidden rounded-full"
        >
          <span className="bg-indigo block h-full" style={{ width: `${percent}%` }} />
        </span>
      )}
    </Link>
  );
}

/**
 * The forms dashboard (Part 3 §5.1): search, All / Live / Draft / Closed
 * filter, sort, and a grid of themed form cards or a compact list.
 */
/** "5 forms", "2 live forms", "1 draft", "1 closed form". */
function shownLabel(count: number, filter: Filter) {
  const noun =
    filter === "draft"
      ? "draft"
      : filter === "live"
        ? "live form"
        : filter === "closed"
          ? "closed form"
          : "form";
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

const noSubscription = () => () => undefined;

export function FormsBrowser({
  forms: listed,
  workspaceName,
  canEdit = true,
  folders = [],
  currentUserId,
  archivedView = false,
  folderLock = null,
  usage,
  aiLocked = false,
  canMoveForms = false,
}: {
  /** Move to workspace… (P1 spec 12). */
  canMoveForms?: boolean;
  /** This month's responses against the plan, for the phone (P1-1). */
  usage?: { planName: string; used: number; limit: number | null };
  /** AI drafting isn't on the plan (the new-form sheet says so). */
  aiLocked?: boolean;
  /** Folders aren't on the plan: why, shown instead of "New folder". */
  folderLock?: string | null;
  /** The Archived view: bulk actions restore instead of archive. */
  archivedView?: boolean;
  forms: FormListItem[];
  workspaceName: string;
  folders?: { id: string; name: string }[];
  /** For "Created by me". */
  currentUserId?: string;
  /** Viewers see the forms without the editing actions. */
  canEdit?: boolean;
}) {
  // Archived, deleted and renamed forms change here at once; the
  // refreshed list then agrees (QA FC15-28).
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [titles, setTitles] = useState<ReadonlyMap<string, string>>(new Map());
  const listEdits = useMemo(
    () => ({
      hide: (id: string) => setGone((prev) => new Set(prev).add(id)),
      show: (id: string) =>
        setGone((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        }),
      rename: (id: string, title: string) =>
        setTitles((prev) => new Map(prev).set(id, title)),
    }),
    [],
  );
  // A delete sent as the last page went may not have landed when this
  // list was drawn: keep it hidden, and ask again once it has.
  // (Read after hydration: the server's list can't know.)
  const leaving = useSyncExternalStore(
    noSubscription,
    () => leavingDeletes().join(","),
    () => "",
  );
  const refreshRouter = useRouter();
  const stillListed =
    leaving !== "" && leaving.split(",").some((id) => listed.some((f) => f.id === id));
  useEffect(() => {
    if (!stillListed) return;
    const later = setTimeout(() => refreshRouter.refresh(), 1500);
    return () => clearTimeout(later);
  }, [stillListed, refreshRouter]);
  // Leaving the list for another page here (Trash, say): deletes waiting
  // out their Undo go now, and that page refreshes once they land.
  useEffect(() => () => flushPendingDeletes(), []);
  const forms = useMemo(() => {
    const hidden = new Set(leaving ? leaving.split(",") : []);
    return listed
      .filter((f) => !gone.has(f.id) && !hidden.has(f.id))
      .map((f) => (titles.has(f.id) ? { ...f, title: titles.get(f.id)! } : f));
  }, [listed, gone, titles, leaving]);
  const params = useSearchParams();
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("edited");
  const [storedView, storeView] = useStoredValue(VIEW_KEY, "grid");
  const view: View = storedView === "list" ? "list" : "grid";
  // The form being copied, and the copy's id once it exists: the
  // placeholder stays until the refreshed list has the copy, so it never
  // vanishes with nothing in its place (QA FC11-14).
  const [duplicating, setDuplicating] = useState<{
    sourceId: string;
    copyId?: string;
  } | null>(null);
  const [folder, setFolder] = useState<FolderFilter>("all");
  const narrow = useMediaQuery("(max-width: 767px)");
  const phoneSearchRef = useRef<HTMLInputElement>(null);
  const [phoneFilter, setPhoneFilter] = useState<Filter>("all");
  const [phoneSheet, setPhoneSheet] = useState(false);
  const [mine, setMine] = useState(false);
  const router = useRouter();
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkPending, startBulk] = useTransition();
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  function stopSelecting() {
    setSelecting(false);
    setSelected(new Set());
  }
  async function bulkArchive() {
    const n = selected.size;
    if (
      !archivedView &&
      !(await confirmDialog({
        title: `Archive ${n} form${n === 1 ? "" : "s"}?`,
        description:
          "Their public links and embeds stop working straight away. Responses and files are kept, and you can restore them later.",
        confirmLabel: "Archive",
        cancelLabel: "Keep them",
        destructive: true,
      }))
    )
      return;
    startBulk(async () => {
      const ids = [...selected];
      for (const id of ids) pendingFormCount.archiving(id, !archivedView);
      const result = await archiveFormsAction(ids, !archivedView);
      if (!result.ok) {
        for (const id of ids) pendingFormCount.notArchived(id);
        toast.error(result.message);
        return;
      }
      // Nothing changed means no new count is coming to clear the marks.
      for (const id of result.changed === 0 ? ids : result.withBookings)
        pendingFormCount.notArchived(id);
      const verb = archivedView ? "Restored" : "Archived";
      toast.success(`${verb} ${result.changed} form${result.changed === 1 ? "" : "s"}.`, {
        description: result.withBookings.length
          ? `${result.withBookings.length} with upcoming bookings ${result.withBookings.length === 1 ? "was" : "were"} left as ${result.withBookings.length === 1 ? "it was" : "they were"}: archive ${result.withBookings.length === 1 ? "it" : "each"} from its menu to decide about the bookings.`
          : undefined,
      });
      // Forms left alone (upcoming bookings) stay in the list.
      for (const id of selected)
        if (!result.withBookings.includes(id)) listEdits.hide(id);
      stopSelecting();
      router.refresh();
    });
  }

  /** Bulk delete (bug list HF-78): to Trash for 30 days, like one form's. */
  async function bulkDelete() {
    const n = selected.size;
    if (
      !(await confirmDialog({
        title: `Delete ${n} form${n === 1 ? "" : "s"}?`,
        description:
          "They go to Trash for 30 days with their responses, and their links stop working. You can restore them from Trash.",
        confirmLabel: "Delete",
        cancelLabel: "Keep them",
        destructive: true,
      }))
    )
      return;
    startBulk(async () => {
      const ids = [...selected];
      // The sidebar's Forms and Trash counts move at once, like one
      // form's delete (retest HF-80).
      for (const id of ids) pendingFormCount.sending(id);
      const result = await deleteFormsAction(ids);
      if (!result.ok || result.changed === 0) {
        for (const id of ids) pendingFormCount.show(id);
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
      }
      toast.success(
        `Moved ${result.changed} form${result.changed === 1 ? "" : "s"} to Trash.`,
        result.changed < ids.length
          ? { description: `${ids.length - result.changed} couldn't be deleted.` }
          : undefined,
      );
      for (const id of ids) listEdits.hide(id);
      stopSelecting();
      router.refresh();
    });
  }

  /** Bulk move into a folder made for them. */
  async function bulkMoveToNew() {
    const name = await promptDialog({
      title: "New folder",
      confirmLabel: "Create and move",
      maxLength: 60,
    });
    if (!name?.trim()) return;
    const made = await createFolderAction(name.trim());
    if (!made.ok || !made.folder) {
      toast.error(made.ok ? "Couldn't create it." : made.message);
      return;
    }
    const folder = made.folder;
    startBulk(async () => {
      const ids = [...selected];
      const result = await moveFormsToFolderAction(ids, folder.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(
        `Moved ${result.changed} form${result.changed === 1 ? "" : "s"} to ${folder.name}.`,
      );
      stopSelecting();
      router.refresh();
    });
  }

  /** Bulk move to a folder, or out of folders (bug list HF-78). */
  function bulkMove(folderId: string | null) {
    startBulk(async () => {
      const ids = [...selected];
      const result = await moveFormsToFolderAction(ids, folderId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      const where = folderId
        ? `to ${folders.find((f) => f.id === folderId)?.name ?? "the folder"}`
        : "out of their folders";
      toast.success(
        `Moved ${result.changed} form${result.changed === 1 ? "" : "s"} ${where}.`,
      );
      stopSelecting();
      router.refresh();
    });
  }

  // ⌘K / Ctrl+K focuses search; the phone top bar links here with ?focus=search.
  useEffect(() => {
    if (params.get("focus") === "search")
      (narrow ? phoneSearchRef : searchRef).current?.focus();
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [params, narrow]);

  function changeView(next: View) {
    storeView(next);
  }

  const q = query.trim().toLowerCase();
  // Folder and "created by me" narrow first; search and status within that.
  const inScope = useMemo(
    () =>
      forms.filter(
        (f) =>
          (!mine || f.createdBy === currentUserId) &&
          (folder === "all"
            ? true
            : folder === "none"
              ? !f.folderId
              : f.folderId === folder),
      ),
    [forms, folder, mine, currentUserId],
  );
  const folderCounts = useMemo(() => {
    const counts: Record<string, number> = { all: forms.length, none: 0 };
    for (const f of forms) {
      const key = f.folderId ?? "none";
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return counts;
  }, [forms]);
  const searched = useMemo(
    () => (q ? inScope.filter((f) => f.title.toLowerCase().includes(q)) : inScope),
    [inScope, q],
  );
  const counts = {
    all: searched.length,
    live: searched.filter((f) => matchesFilter(f, "live")).length,
    draft: searched.filter((f) => matchesFilter(f, "draft")).length,
    closed: searched.filter((f) => matchesFilter(f, "closed")).length,
  };
  const visible = useMemo(() => {
    const filtered = searched.filter((f) => matchesFilter(f, filter));
    const by: Record<Sort, (a: FormListItem, b: FormListItem) => number> = {
      edited: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
      created: (a, b) => b.createdAt.localeCompare(a.createdAt),
      name: (a, b) => a.title.localeCompare(b.title),
      responses: (a, b) => b.responseCount - a.responseCount,
    };
    return [...filtered].sort(by[sort]);
  }, [searched, filter, sort]);
  const phoneVisible = useMemo(() => {
    const by: Record<Sort, (a: FormListItem, b: FormListItem) => number> = {
      edited: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
      created: (a, b) => b.createdAt.localeCompare(a.createdAt),
      name: (a, b) => a.title.localeCompare(b.title),
      responses: (a, b) => b.responseCount - a.responseCount,
    };
    return searched.filter((f) => matchesFilter(f, phoneFilter)).sort(by[sort]);
  }, [searched, phoneFilter, sort]);
  const newTotal = forms.reduce((sum, f) => sum + f.newCount, 0);

  // The copy exists but the refreshed list hasn't brought it yet: ask
  // again a few times rather than wait for a reload (QA FC11-14, run 24).
  const copyId = duplicating?.copyId;
  const copyListed = !!copyId && forms.some((f) => f.id === copyId);
  useEffect(() => {
    if (!copyId || copyListed) return;
    const timers = [2000, 5000, 9000].map((ms) => setTimeout(() => router.refresh(), ms));
    return () => timers.forEach(clearTimeout);
  }, [copyId, copyListed, router]);

  // Not in the Archived list: a copy is a new draft, listed on Forms (the
  // toast says so), so a stand-in here would wait for it in vain (QA
  // FC19-01).
  const duplicatingForm =
    !archivedView && duplicating && !forms.some((f) => f.id === duplicating.copyId)
      ? forms.find((f) => f.id === duplicating.sourceId)
      : undefined;

  return (
    <ListEditsContext.Provider value={listEdits}>
      <CanEditContext.Provider value={canEdit}>
        <SelectionContext.Provider value={{ selecting, selected, toggle }}>
          <FoldersContext.Provider value={folders}>
            <CanMoveContext.Provider value={canMoveForms}>
              {/* Phone (P1-1): search, then one row of chips, then the forms. */}
              <div className="mb-3 flex flex-col gap-3 md:hidden">
                <label className="border-input bg-card focus-within:border-ink flex h-12 items-center gap-2.5 rounded-[12px] border px-3.5">
                  <Search className="text-muted-foreground size-5 shrink-0" />
                  <input
                    ref={phoneSearchRef}
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search forms"
                    aria-label="Search forms"
                    className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-base outline-none [&::-webkit-search-cancel-button]:hidden"
                  />
                  {query && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => setQuery("")}
                      className="fc-focus text-muted-foreground -mr-2 grid size-11 place-items-center rounded-full"
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </label>
                <ScrollStrip className="-mx-4 flex [scrollbar-width:none] items-center gap-2 overflow-x-auto px-4">
                  <div role="tablist" aria-label="Show forms" className="flex gap-2">
                    {(
                      [
                        ["all", "All"],
                        ["live", "Live"],
                        ["draft", "Drafts"],
                        ["closed", "Closed"],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={phoneFilter === key}
                        onClick={() => setPhoneFilter(key)}
                        className={cn(
                          "fc-focus flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[14px]",
                          phoneFilter === key
                            ? "bg-secondary text-secondary-foreground font-medium"
                            : "border-input bg-card border",
                        )}
                      >
                        {label}
                        <span className="tabular-nums">{counts[key]}</span>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    aria-label="Folders and sort"
                    onClick={() => setPhoneSheet(true)}
                    className={cn(
                      "fc-focus border-input bg-card grid size-11 shrink-0 place-items-center rounded-full border",
                      (folder !== "all" || mine || sort !== "edited") &&
                        "border-ink shadow-[inset_0_0_0_1px_var(--ink)]",
                    )}
                  >
                    <SlidersHorizontal className="size-5" />
                  </button>
                </ScrollStrip>
              </div>
              <BottomSheet
                open={phoneSheet}
                onOpenChange={setPhoneSheet}
                title="Folders and sort"
                footer={
                  <button
                    type="button"
                    onClick={() => setPhoneSheet(false)}
                    className="fc-focus bg-secondary text-secondary-foreground flex h-12 w-full items-center justify-center rounded-full text-[15px] font-bold"
                  >
                    Show {phoneVisible.length} form{phoneVisible.length === 1 ? "" : "s"}
                  </button>
                }
              >
                <fieldset className="flex flex-col gap-1">
                  <legend className="text-muted-foreground mb-1 text-[13px] font-bold">
                    Sort by
                  </legend>
                  {SORTS.map(([key, label]) => (
                    <label
                      key={key}
                      className="flex min-h-11 items-center justify-between gap-3 text-[15px]"
                    >
                      {label}
                      <input
                        type="radio"
                        name="phone-sort"
                        checked={sort === key}
                        onChange={() => setSort(key)}
                        className="accent-primary size-5"
                      />
                    </label>
                  ))}
                </fieldset>
                {folders.length > 0 && (
                  <fieldset className="border-border flex flex-col gap-1 border-t pt-3">
                    <legend className="text-muted-foreground mb-1 text-[13px] font-bold">
                      Folder
                    </legend>
                    {(
                      [
                        ["all", "All folders"],
                        ["none", "Not in a folder"],
                        ...folders.map((f) => [f.id, f.name] as const),
                      ] as const
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className="flex min-h-11 items-center justify-between gap-3 text-[15px]"
                      >
                        <span className="min-w-0 truncate">
                          {label}{" "}
                          <span className="text-muted-foreground tabular-nums">
                            {folderCounts[key] ?? 0}
                          </span>
                        </span>
                        <input
                          type="radio"
                          name="phone-folder"
                          checked={folder === key}
                          onChange={() => setFolder(key)}
                          className="accent-primary size-5"
                        />
                      </label>
                    ))}
                  </fieldset>
                )}
                {currentUserId && (
                  <label className="border-border flex min-h-11 items-center justify-between gap-3 border-t pt-3 text-[15px]">
                    Only forms I created
                    <Switch checked={mine} onCheckedChange={setMine} />
                  </label>
                )}
              </BottomSheet>

              <div className="mb-[22px] flex flex-col gap-4 max-md:hidden lg:flex-row lg:items-end lg:justify-between lg:gap-6">
                <div>
                  <div className="text-muted-foreground text-[13px] sm:text-[15px]">
                    {/* What's listed, under the filters and search (QA FC17-B03). */}
                    <span className="sm:hidden">
                      {shownLabel(visible.length, filter)}
                    </span>
                    <span className="hidden sm:inline">
                      {shownLabel(visible.length, filter)}{" "}
                      {/* The folder being looked at, not the workspace
                        (QA FC24-18). */}
                      {folder === "all"
                        ? `in ${workspaceName}`
                        : folder === "none"
                          ? "not in a folder"
                          : `in ${folders.find((f) => f.id === folder)?.name ?? "this folder"}`}
                    </span>
                  </div>
                  {/* One h1 a page (bug list HF-80): the Archived page has
                      its own, so this list's title is a smaller h2 there. */}
                  {archivedView ? (
                    <h2 className="font-heading mt-1 text-[24px] leading-none font-bold">
                      Forms
                    </h2>
                  ) : (
                    <h1 className="font-heading mt-1 text-[38px] leading-none font-bold tracking-[-0.015em] sm:mt-2 sm:text-[56px] sm:tracking-[-0.015em]">
                      Forms
                    </h1>
                  )}
                </div>
                <div className="hidden items-center gap-3 sm:flex">
                  <label className="group border-border bg-card text-muted-foreground focus-within:border-ink focus-within:bg-field focus-within:text-foreground flex h-11 w-[260px] items-center gap-2 rounded-sm border px-3 text-sm focus-within:shadow-[0_0_0_2px_var(--background),0_0_0_4px_var(--ring)]">
                    <Search className="size-4 shrink-0" />
                    <input
                      ref={searchRef}
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setQuery("");
                      }}
                      placeholder="Search forms"
                      aria-label="Search forms"
                      className="text-foreground placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent outline-none [&::-webkit-search-cancel-button]:hidden"
                    />
                    {query ? (
                      <button
                        type="button"
                        aria-label="Clear search"
                        onClick={() => setQuery("")}
                        className="text-muted-foreground hover:text-foreground rounded-xs"
                      >
                        <X className="size-3.5" />
                      </button>
                    ) : (
                      <kbd className="border-border rounded-[5px] border px-1.5 py-[3px] font-sans text-[11px] leading-none font-semibold pointer-coarse:hidden">
                        ⌘K
                      </kbd>
                    )}
                  </label>
                  <Button
                    asChild
                    variant="outline"
                    className="h-11 px-[18px] font-semibold"
                  >
                    <Link href="/templates">Browse templates</Link>
                  </Button>
                </div>
              </div>

              <div className="max-md:hidden">
                <FolderBar
                  folders={folders}
                  counts={folderCounts}
                  value={folder}
                  onChange={setFolder}
                  canEdit={canEdit}
                  lockedReason={folderLock}
                />
              </div>
              <div className="mb-[22px] flex flex-wrap items-center gap-3 max-md:hidden">
                <div
                  role="tablist"
                  aria-label="Filter forms"
                  className="border-border bg-card flex gap-0.5 rounded-full border p-[3px] text-[13.5px] font-semibold"
                >
                  {(["all", "live", "draft", "closed"] as Filter[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={filter === key}
                      onClick={() => setFilter(key)}
                      className={cn(
                        "fc-focus rounded-full px-3.5 py-2 sm:py-1.5",
                        filter === key
                          ? "bg-secondary text-secondary-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {key === "all"
                        ? "All"
                        : key === "live"
                          ? "Live"
                          : key === "draft"
                            ? "Draft"
                            : "Closed"}{" "}
                      {counts[key]}
                    </button>
                  ))}
                </div>
                {currentUserId && (
                  <label className="text-muted-foreground flex items-center gap-1.5 text-[13.5px] font-semibold">
                    <input
                      type="checkbox"
                      checked={mine}
                      onChange={(e) => setMine(e.target.checked)}
                      className="size-3.5 accent-[var(--ink)]"
                    />
                    Created by me
                  </label>
                )}
                {q && (
                  <span className="text-muted-foreground text-[13.5px]">
                    {visible.length} result{visible.length === 1 ? "" : "s"} for “
                    {query.trim()}”
                  </span>
                )}
                <div className="flex-1" />
                {canEdit &&
                  (selecting ? (
                    <div
                      role="toolbar"
                      aria-label="Selected forms"
                      className="flex items-center gap-2 text-[13.5px]"
                    >
                      <span className="font-semibold">{selected.size} selected</span>
                      <button
                        type="button"
                        className="fc-focus text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
                        onClick={() => setSelected(new Set(visible.map((f) => f.id)))}
                      >
                        Select all
                      </button>
                      {/* Always offered, a new folder included (retest
                          HF-78: it only showed once a folder existed). */}
                      {!archivedView && !folderLock && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={selected.size === 0 || bulkPending}
                            >
                              Move to folder
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {folders.map((f) => (
                              <DropdownMenuItem
                                key={f.id}
                                onSelect={() => bulkMove(f.id)}
                              >
                                {f.name}
                              </DropdownMenuItem>
                            ))}
                            {folders.length > 0 && (
                              <DropdownMenuItem onSelect={() => bulkMove(null)}>
                                Not in a folder
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem onSelect={() => void bulkMoveToNew()}>
                              New folder…
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                      {!archivedView && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-destructive"
                          disabled={selected.size === 0 || bulkPending}
                          onClick={bulkDelete}
                        >
                          Delete
                        </Button>
                      )}
                      <Button
                        size="sm"
                        disabled={selected.size === 0 || bulkPending}
                        data-loading={bulkPending || undefined}
                        onClick={bulkArchive}
                      >
                        {bulkPending && <ButtonSpinner />}
                        {bulkPending
                          ? archivedView
                            ? "Restoring…"
                            : "Archiving…"
                          : archivedView
                            ? "Restore"
                            : "Archive"}
                      </Button>
                      <Button size="sm" variant="outline" onClick={stopSelecting}>
                        Done
                      </Button>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setSelecting(true)}
                    >
                      Select
                    </Button>
                  ))}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="fc-focus text-muted-foreground aria-expanded:border-ink aria-expanded:bg-card hidden h-8 items-center gap-1.5 rounded-sm border border-transparent px-2.5 text-[13.5px] sm:flex"
                    >
                      Sort by{" "}
                      <b className="text-foreground">
                        {SORTS.find(([k]) => k === sort)?.[1]}
                      </b>
                      <ChevronDown className="size-3.5 in-aria-expanded:rotate-180" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-[200px]">
                    {SORTS.map(([key, label]) => (
                      <DropdownMenuItem
                        key={key}
                        onSelect={() => setSort(key)}
                        className={cn("justify-between", sort === key && "bg-accent")}
                      >
                        {label}
                        {sort === key && <Check className="size-3.5" />}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <div className="border-border hidden overflow-hidden rounded-sm border sm:flex">
                  {(
                    [
                      ["grid", LayoutGrid, "Grid view"],
                      ["list", List, "List view"],
                    ] as const
                  ).map(([key, Icon, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-label={label}
                      aria-pressed={view === key}
                      onClick={() => changeView(key)}
                      className={cn(
                        "fc-focus grid h-8 w-9 place-items-center",
                        view === key
                          ? "bg-secondary text-secondary-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Icon className="size-4" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Phones: the forms as cards, then this month's usage. The page
                leaves room under it for the New form button. */}
              {/* Room under the last card for the floating New form button
                (QA FC24-P05). */}
              <div
                className={cn(
                  "flex flex-col gap-2.5 md:hidden",
                  canEdit && !archivedView ? "pb-24" : "pb-4",
                )}
              >
                {!archivedView && (
                  <div className="flex items-baseline justify-between gap-3 text-[13px]">
                    <p className="text-muted-foreground font-bold">
                      {SORTS.find(([k]) => k === sort)?.[1] === "Last edited"
                        ? "Recently edited"
                        : SORTS.find(([k]) => k === sort)?.[1]}
                    </p>
                    {newTotal > 0 && (
                      <Link
                        href="/inbox"
                        className="fc-focus rounded-xs font-bold text-[var(--chip-changes-fg)]"
                      >
                        {newTotal.toLocaleString()} new response
                        {newTotal === 1 ? "" : "s"}
                      </Link>
                    )}
                  </div>
                )}
                {phoneVisible.length === 0 ? (
                  <div className="border-input text-muted-foreground flex flex-col items-start gap-1.5 rounded-[14px] border border-dashed p-4 text-[15px]">
                    {q ? (
                      <>
                        <span>No forms match ‘{query.trim()}’.</span>
                        <button
                          type="button"
                          onClick={() => setQuery("")}
                          className="fc-focus text-foreground min-h-11 font-bold underline"
                        >
                          Clear search
                        </button>
                      </>
                    ) : (
                      <span>No forms here yet.</span>
                    )}
                  </div>
                ) : (
                  phoneVisible.map((form) => <PhoneCard key={form.id} form={form} />)
                )}
                {usage && !archivedView && <UsageCard usage={usage} />}
              </div>

              {visible.length === 0 ? (
                <div className="border-input text-muted-foreground flex flex-col items-start gap-1.5 rounded-lg border border-dashed p-4 text-sm max-md:hidden">
                  {q ? (
                    <>
                      <span>No forms match ‘{query.trim()}’.</span>
                      <button
                        type="button"
                        onClick={() => setQuery("")}
                        className="text-foreground decoration-primary font-bold underline decoration-2 underline-offset-4"
                      >
                        Clear search
                      </button>
                    </>
                  ) : folder !== "all" && inScope.length === 0 ? (
                    <span>
                      {folder === "none"
                        ? "Every form is in a folder."
                        : "This folder is empty. Move a form here from its ⋯ menu, Move to folder."}
                    </span>
                  ) : (
                    <span>
                      {filter === "all"
                        ? "No forms yet."
                        : filter === "closed"
                          ? "No closed forms here."
                          : `No ${filter} forms here yet.`}
                    </span>
                  )}
                </div>
              ) : (
                <>
                  <div className="hidden md:block">
                    {view === "grid" ? (
                      <div className="wide:grid-cols-4 grid grid-cols-2 gap-[22px] lg:grid-cols-3">
                        {visible.map((form) => (
                          <FormCard
                            key={form.id}
                            form={form}
                            onDuplicating={(pending, copyId) => {
                              if (pending) setDuplicating({ sourceId: form.id });
                              else if (!copyId) setDuplicating(null);
                              else {
                                setDuplicating({ sourceId: form.id, copyId });
                                // In case the refresh never comes back.
                                setTimeout(() => setDuplicating(null), 15_000);
                              }
                            }}
                          />
                        ))}
                        {duplicatingForm && (
                          <DuplicatingCard title={duplicatingForm.title} />
                        )}
                      </div>
                    ) : (
                      <div className="border-ink bg-card overflow-hidden rounded-lg border">
                        <div className="border-ink bg-background text-muted-foreground grid grid-cols-[56px_minmax(0,1fr)_110px_130px_130px_44px] gap-[18px] border-b px-4 py-2.5 text-[11.5px] font-bold tracking-[0.08em] uppercase">
                          <span />
                          <span>Form</span>
                          <span>Status</span>
                          <span>Responses</span>
                          <span>Edited</span>
                          <span />
                        </div>
                        {visible.map((form) => (
                          <FormListRow key={form.id} form={form} />
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Phones: New form floats above the tab bar (P1-1). */}
              {canEdit && !archivedView && (
                <div className="fixed right-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-20 md:hidden">
                  <NewFormButton floating aiLocked={aiLocked} />
                </div>
              )}
            </CanMoveContext.Provider>
          </FoldersContext.Provider>
        </SelectionContext.Provider>
      </CanEditContext.Provider>
    </ListEditsContext.Provider>
  );
}
