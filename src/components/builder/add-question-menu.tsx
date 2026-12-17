"use client";

import { useMediaQuery } from "@/lib/use-media-query";
import { useRef, useState } from "react";
import { Library, Plus, Search } from "lucide-react";
import {
  ADD_GROUPS,
  ADD_KIND_COUNT,
  ADD_KIND_META,
  TypeTile,
  isNewKind,
  type AddKind,
} from "./question-meta";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
import { cn } from "cn";

const RECENT_KEY = "hk-recent-question-types";

/** The phone sheet's first tiles (phone fixes P1-4). */
const MOST_USED: AddKind[] = ["short_text", "single_select", "email", "phone"];
const CHOICES: AddKind[] = ["dropdown", "rating", "nps", "date"];
const RECENT_MAX = 4;

/** Types this browser added lately, newest first (builder fixes §6). */
function readRecent(): AddKind[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(list)
      ? list.filter((t): t is AddKind => typeof t === "string" && t in ADD_KIND_META)
      : [];
  } catch {
    return [];
  }
}

export function rememberRecent(type: AddKind) {
  try {
    const next = [type, ...readRecent().filter((t) => t !== type)].slice(0, RECENT_MAX);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Private mode or storage full: nothing to remember.
  }
}

/**
 * "Add question" and its two-column menu of types by group (Part 4).
 * Opens with the search field focused, so a type is a few keystrokes
 * and Enter away ("em" ↵ → Email); the arrow keys step through the list.
 */
/**
 * The second tap of a double tap, on the spot of the first, within a
 * moment: ignored (capture phase, before React), once. Any other tap goes
 * through.
 */
function swallowSecondTap(origin: { x: number; y: number }, ms: number) {
  const stop = (event: MouseEvent) => {
    if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 24) return;
    event.stopPropagation();
    event.preventDefault();
    done();
  };
  const done = () => window.removeEventListener("click", stop, true);
  window.addEventListener("click", stop, true);
  window.setTimeout(done, ms);
}

export function AddQuestionMenu({
  onAdd,
  canAddWelcome,
  canAddPageBreak = true,
  canAddChains = true,
  library,
  onSwitchToClassic,
  compact = false,
}: {
  /** A small toolbar button (the flow map's) instead of the list's
   * full-width one. */
  compact?: boolean;
  /** One question at a time has no pages: offered as "Switch to Classic
   * and add" (builder fixes §6), after a confirm. */
  onSwitchToClassic?: () => void;
  /** Page breaks only divide the classic layout; one question at a time
   * they'd do nothing, so they aren't offered there (QA FC4-27). */
  canAddPageBreak?: boolean;
  /** Dependent dropdowns (P3 spec 57) need a form's lists: not in blocks. */
  canAddChains?: boolean;
  /** The workspace's shared question blocks (F-09), loaded on open. */
  library?: {
    load: () => Promise<{ id: string; name: string; currentVersion: number }[]>;
    onPick: (blockId: string) => void;
  };
  onAdd: (type: AddKind) => void;
  /** Offer "Welcome screen" (added at the top) when the form has none. */
  canAddWelcome: boolean;
}) {
  const [open, setOpen] = useState(false);
  const narrow = useMediaQuery("(max-width: 1023px)");
  // On a touch screen, focusing the search box raises the on-screen
  // keyboard; the first tap on a type then only put it away, the menu
  // jumped as the screen resized, and the tap landed outside it, closing
  // the menu with nothing added (QA FC11-05). There the list is tapped,
  // not typed into, so nothing is focused until they tap the search box.
  const touch = useMediaQuery("(pointer: coarse)");
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<AddKind[]>([]);
  const [confirmClassic, setConfirmClassic] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [blocks, setBlocks] = useState<
    { id: string; name: string; currentVersion: number }[] | null
  >(null);
  // Set when a type was picked: focus then belongs to the new question's
  // text, not back on this button.
  const pickedRef = useRef(false);

  const needle = query.trim().toLowerCase();
  /** How well a type matches the search: its name first, then what it
   * says about itself. Null = no match. */
  const rank = (type: AddKind, groupName: string): number | null => {
    if (!needle) return 0;
    const meta = ADD_KIND_META[type];
    const label = meta.label.toLowerCase();
    if (label.startsWith(needle)) return 0;
    if (label.split(/[^a-z0-9]+/).some((word) => word.startsWith(needle))) return 1;
    if (label.includes(needle)) return 2;
    return `${meta.description} ${groupName}`.toLowerCase().includes(needle) ? 3 : null;
  };
  const groups = ADD_GROUPS.map((group) => ({
    name: group.name,
    types: group.types.filter(
      (type) =>
        (type !== "welcome_screen" || canAddWelcome) &&
        (type !== "dependent_dropdowns" || canAddChains) &&
        rank(type, group.name) !== null,
    ),
  })).filter((group) => group.types.length > 0);
  // What Enter adds: the best match (ties go to the one listed first).
  const first = groups
    .flatMap((group) =>
      group.types.map((type) => ({ type, score: rank(type, group.name)! })),
    )
    .sort((a, b) => a.score - b.score)[0]?.type;

  function openWith(next: boolean) {
    setOpen(next);
    if (!next) return;
    setQuery("");
    setShowAll(false);
    setRecent(
      readRecent().filter(
        (t) =>
          (t !== "welcome_screen" || canAddWelcome) &&
          (t !== "dependent_dropdowns" || canAddChains),
      ),
    );
    pickedRef.current = false;
    void library?.load().then(setBlocks, () => setBlocks([]));
  }

  function pick(type: AddKind) {
    // One add per opening: a double tap's second tap lands on the same
    // tile while the menu is still closing (QA FC11-05, run 12).
    if (pickedRef.current) return;
    if (type === "page_break" && !canAddPageBreak) return;
    pickedRef.current = true;
    rememberRecent(type);
    onAdd(type);
    setOpen(false);
    // On a phone the sheet is gone by the second tap of a double tap,
    // which would land on whatever is under it (the tab bar).
    // (React runs this inside the tap's own click event.)
    const tap = typeof window !== "undefined" ? window.event : undefined;
    if (narrow && tap instanceof MouseEvent && tap.type === "click") {
      swallowSecondTap({ x: tap.clientX, y: tap.clientY }, 500);
    }
  }

  /** Every type by group: the popover's list, and the sheet's "See all"
   * and search results. */
  const allTypes = (columns: string) =>
    groups.length === 0 ? (
      <p className="text-muted-foreground px-2 py-3 text-sm">
        No question type matches “{query.trim()}”.
      </p>
    ) : (
      <div className={columns}>
        {groups.map((group) => (
          <div key={group.name} className="mb-1.5 flex flex-col gap-0.5">
            <span className="text-muted-foreground px-2 py-1 text-[11px] font-bold tracking-[0.1em] uppercase">
              {group.name}
            </span>
            {group.types.map((type) => {
              const meta = ADD_KIND_META[type];
              // Pages exist only in the classic layout: listed, so it
              // can be found (QA FC15-30), but explained, not added.
              const unavailable = type === "page_break" && !canAddPageBreak;
              if (unavailable && onSwitchToClassic) {
                return (
                  <div
                    key={type}
                    className="border-input flex items-start gap-2.5 rounded-sm border border-dashed px-2 py-[7px]"
                  >
                    <TypeTile type={type} size={30} />
                    <span className="flex flex-col items-start gap-1 leading-tight">
                      <span className="flex items-center gap-1.5">
                        <b className="text-[13.5px]">{meta.label}</b>
                        <span className="border-input text-muted-foreground rounded-full border px-1.5 py-px text-[10.5px] font-bold">
                          Classic layout
                        </span>
                      </span>
                      <span className="text-muted-foreground text-xs">
                        Splits the form into pages. This form shows one question at a
                        time, so adding one switches it to Classic.
                      </span>
                      <button
                        type="button"
                        data-type="page_break"
                        onClick={() => setConfirmClassic(true)}
                        className="fc-focus text-primary rounded-xs text-xs font-bold hover:underline"
                      >
                        Switch to Classic and add
                      </button>
                    </span>
                  </div>
                );
              }
              return (
                <button
                  key={type}
                  type="button"
                  data-type={unavailable ? undefined : type}
                  disabled={unavailable}
                  onClick={() => pick(type)}
                  className="fc-focus hover:bg-accent flex items-center gap-2.5 rounded-sm px-2 py-[7px] text-left disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent"
                >
                  <TypeTile type={type} size={30} />
                  <span className="flex flex-col leading-tight">
                    <span className="flex items-center gap-1.5">
                      <b className="text-[13.5px]">{meta.label}</b>
                      {isNewKind(type) && (
                        // P1 spec 16: "New" for 30 days.
                        <span className="bg-primary/12 text-primary rounded-full px-1.5 py-px text-[10.5px] font-bold">
                          New
                        </span>
                      )}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {unavailable
                        ? "Classic layout only. Switch the layout in Design to add pages."
                        : meta.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    );
  const libraryList = library && blocks && blocks.length > 0 && (
    <div className="border-border flex flex-col gap-0.5 border-t pt-2">
      <span className="text-muted-foreground px-2 py-1 text-[11px] font-bold tracking-[0.1em] uppercase">
        From your library
      </span>
      {blocks
        .filter((b) => !needle || b.name.toLowerCase().includes(needle))
        .map((block) => (
          <button
            key={block.id}
            type="button"
            data-type="block"
            onClick={() => {
              if (pickedRef.current) return;
              pickedRef.current = true;
              library.onPick(block.id);
              setOpen(false);
            }}
            className="fc-focus hover:bg-accent flex items-center gap-2.5 rounded-sm px-2 py-[7px] text-left"
          >
            <Library className="size-4 shrink-0" />
            <span className="flex flex-col leading-tight">
              <b className="text-[13.5px]">{block.name}</b>
              <span className="text-muted-foreground text-xs">
                Shared block · version {block.currentVersion}
              </span>
            </span>
          </button>
        ))}
    </div>
  );

  const trigger = (
    <button
      type="button"
      data-add-question
      onClick={narrow ? () => openWith(true) : undefined}
      className={cn(
        compact
          ? "fc-focus hover:bg-hover-wash flex h-8 items-center gap-1.5 rounded-[7px] px-2.5 text-[13.5px] font-semibold"
          : [
              "fc-focus border-ink hover:bg-hover-wash mt-1.5 flex h-10 w-full items-center justify-center gap-2 rounded-sm border border-dashed text-sm font-bold",
              // Phones: the full-width button at the end of the list (P1-3).
              "max-lg:border-primary max-lg:text-primary max-lg:mt-0 max-lg:h-[52px] max-lg:rounded-[14px] max-lg:border-2 max-lg:text-base",
            ],
        open && "bg-accent hover:bg-accent",
      )}
    >
      <Plus className="size-4" /> Add question
    </button>
  );

  const confirmDialog = (
    <AlertDialog open={confirmClassic} onOpenChange={setConfirmClassic}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Switch to the Classic layout?</AlertDialogTitle>
          <AlertDialogDescription>
            Classic shows several questions per page. One question at a time turns off for
            this form. You can switch back any time in Design.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              setConfirmClassic(false);
              setOpen(false);
              rememberRecent("page_break");
              onSwitchToClassic?.();
            }}
          >
            Switch and add page break
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  // Phones (phone fixes P1-4): a bottom sheet with the common types as
  // big tiles, nothing focused on open (the keyboard comes up only when
  // the search box is tapped), and every type one tap further.
  if (narrow) {
    const tile = (type: AddKind) => (
      <button
        key={type}
        type="button"
        data-type={type}
        onClick={() => pick(type)}
        className="fc-focus border-border hover:bg-accent flex h-14 min-w-0 items-center gap-2.5 rounded-[12px] border px-3 text-left text-[15px] font-medium"
      >
        <TypeTile type={type} size={30} bordered={false} />
        <span className="line-clamp-2 min-w-0 leading-tight">
          {ADD_KIND_META[type].label}
        </span>
      </button>
    );
    const heading = (text: string) => (
      <p className="text-muted-foreground mt-1 text-[13px] font-bold">{text}</p>
    );
    return (
      <>
        {trigger}
        <BottomSheet
          open={open}
          onOpenChange={(next) => (next ? openWith(true) : setOpen(false))}
          title="Add a question"
          className="h-[min(680px,calc(100dvh-24px))]"
          onCloseAutoFocus={(e) => {
            if (pickedRef.current) e.preventDefault();
          }}
        >
          <label className="bg-background focus-within:shadow-focus flex h-11 shrink-0 items-center gap-2 rounded-[12px] px-3.5">
            <Search className="text-muted-foreground size-[18px] shrink-0" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${ADD_KIND_COUNT} types`}
              aria-label="Search question types"
              className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-base outline-none"
            />
          </label>
          {needle || showAll ? (
            <>
              {allTypes("flex flex-col gap-1")}
              {libraryList}
            </>
          ) : (
            <>
              {heading("Most used")}
              <div className="grid grid-cols-2 gap-2">
                {MOST_USED.filter((t) => t !== "welcome_screen" || canAddWelcome).map(
                  tile,
                )}
              </div>
              {heading("Choices and ratings")}
              <div className="grid grid-cols-2 gap-2">{CHOICES.map(tile)}</div>
              {heading("Layout")}
              <button
                type="button"
                data-type="page_break"
                onClick={() =>
                  canAddPageBreak
                    ? pick("page_break")
                    : onSwitchToClassic && setConfirmClassic(true)
                }
                disabled={!canAddPageBreak && !onSwitchToClassic}
                className="fc-focus border-border hover:bg-accent flex items-center gap-3 rounded-[12px] border px-3 py-2.5 text-left disabled:opacity-60"
              >
                <TypeTile type="page_break" size={30} bordered={false} />
                <span className="flex flex-col gap-0.5">
                  <span className="text-[15px] font-medium">Page break</span>
                  <span
                    className={cn(
                      "text-[13px]",
                      canAddPageBreak ? "text-muted-foreground" : "text-warning",
                    )}
                  >
                    {canAddPageBreak
                      ? "Starts a new page"
                      : "Switches this form to the classic page-by-page layout"}
                  </span>
                </span>
              </button>
              {libraryList}
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="fc-focus bg-background hover:bg-hover-wash mt-auto flex h-12 shrink-0 items-center justify-center rounded-[12px] text-[15px] font-bold"
              >
                See all question types
              </button>
            </>
          )}
        </BottomSheet>
        {confirmDialog}
      </>
    );
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => (next ? openWith(true) : setOpen(false))}
    >
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        // Beside the list on a desktop; below the button on a phone, where
        // there's no room beside it (F-52).
        side={narrow ? "bottom" : "right"}
        align="start"
        sideOffset={narrow ? 6 : 18}
        collisionPadding={8}
        className="shadow-lift flex max-h-[var(--radix-popover-content-available-height)] w-[560px] max-w-[calc(100vw-16px)] flex-col gap-2 overflow-y-auto rounded-lg p-3.5"
        onOpenAutoFocus={(e) => {
          if (touch) e.preventDefault();
        }}
        onCloseAutoFocus={(e) => {
          if (pickedRef.current) e.preventDefault();
        }}
        onKeyDown={(e) => {
          // Arrow keys step through the types, like the menu this replaced.
          if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
          const items = Array.from(
            e.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-type]"),
          );
          if (items.length === 0) return;
          const at = items.indexOf(document.activeElement as HTMLButtonElement);
          const next =
            e.key === "Home"
              ? 0
              : e.key === "End"
                ? items.length - 1
                : at === -1
                  ? e.key === "ArrowDown"
                    ? 0
                    : items.length - 1
                  : (at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
          e.preventDefault();
          items[next]?.focus();
        }}
      >
        <label className="border-input focus-within:border-ink flex h-9 items-center gap-2 rounded-sm border px-2.5">
          <Search className="text-muted-foreground size-4 shrink-0" aria-hidden />
          <input
            autoFocus={!touch}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && first) {
                e.preventDefault();
                pick(first);
              }
            }}
            placeholder={`Search ${ADD_KIND_COUNT} types`}
            aria-label="Search question types"
            className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
          {needle && first && (
            <span className="text-muted-foreground shrink-0 text-xs pointer-coarse:hidden">
              ↵ {ADD_KIND_META[first].label}
            </span>
          )}
        </label>
        {!needle && recent.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 px-1">
            <span className="text-muted-foreground mr-1 text-[11px] font-bold tracking-[0.1em] uppercase">
              Recently used
            </span>
            {recent
              .filter((t) => t !== "page_break" || canAddPageBreak)
              .map((type) => (
                <button
                  key={type}
                  type="button"
                  data-type={type}
                  onClick={() => pick(type)}
                  className="fc-focus border-input hover:bg-accent flex h-8 items-center gap-1.5 rounded-full border pr-3 pl-1 text-[13px] font-semibold"
                >
                  <TypeTile type={type} size={22} />
                  {ADD_KIND_META[type].label}
                </button>
              ))}
          </div>
        )}
        {allTypes("grid grid-cols-2 gap-x-3.5 gap-y-1 max-sm:grid-cols-1")}
        {libraryList}
        <div
          aria-hidden
          className="text-muted-foreground border-border flex flex-wrap justify-end gap-3 border-t pt-2 text-[11.5px] pointer-coarse:hidden"
        >
          <span>
            <Kbd>↑</Kbd> <Kbd>↓</Kbd> Move
          </span>
          <span>
            <Kbd>↵</Kbd> Add
          </span>
          <span>
            <Kbd>Esc</Kbd> Close
          </span>
        </div>
      </PopoverContent>
      {confirmDialog}
    </Popover>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="border-input bg-background rounded-[4px] border px-1 font-sans text-[11px]">
      {children}
    </kbd>
  );
}
