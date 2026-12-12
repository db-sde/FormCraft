"use client";

import { createContext, useContext, useState, useTransition } from "react";
import { cn } from "cn";
import { Images } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { mediaLibraryAction } from "@/app/(dashboard)/brand-kit/actions";
import type { BrandFile, SharedFile } from "@/domains/brand-kit/shared";

/**
 * The picture library (P1 spec 12, kit-m1): in an agency's workspaces
 * every upload field can also pick a picture uploaded before, or one the
 * agency shares. Other workspaces don't have it, so the provider is only
 * switched on there and the fields stay as they were.
 */
const MediaLibraryContext = createContext(false);

export function MediaLibraryProvider({
  available,
  children,
}: {
  available: boolean;
  children: React.ReactNode;
}) {
  return (
    <MediaLibraryContext.Provider value={available}>
      {children}
    </MediaLibraryContext.Provider>
  );
}

export function useMediaLibrary(): boolean {
  return useContext(MediaLibraryContext);
}

type Library = { own: BrandFile[]; shared: SharedFile[]; agencyName: string | null };

/** "Choose from library": opens the picker and hands back the address. */
export function ChooseFromLibrary({
  noun,
  onPick,
}: {
  /** "a logo", "an image". */
  noun: string;
  onPick: (url: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [library, setLibrary] = useState<Library | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, start] = useTransition();

  function openPicker() {
    setOpen(true);
    setFailed(false);
    start(async () => {
      const result = await mediaLibraryAction().catch(() => ({ ok: false as const }));
      if (result.ok) setLibrary(result);
      else setFailed(true);
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={openPicker}
        className="fc-focus text-muted-foreground hover:text-foreground flex items-center gap-1.5 self-start text-[12.5px] font-semibold underline-offset-2 hover:underline"
      >
        <Images className="size-3.5" /> Choose from library
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[620px]">
          {open && (
            <Picker
              noun={noun}
              library={library}
              loading={loading}
              failed={failed}
              onPick={(url) => {
                onPick(url);
                setOpen(false);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Picker({
  noun,
  library,
  loading,
  failed,
  onPick,
}: {
  noun: string;
  library: Library | null;
  loading: boolean;
  failed: boolean;
  onPick: (url: string) => void;
}) {
  const sharedCount = library?.shared.length ?? 0;
  const [tab, setTab] = useState<"own" | "shared" | null>(null);
  // Shared first when the agency shares something (that's what clients
  // come here for), unless they've picked a tab.
  const current = tab ?? (sharedCount > 0 ? "shared" : "own");
  const [chosen, setChosen] = useState<string | null>(null);
  const files: (BrandFile & { agencyName?: string })[] =
    current === "shared" ? (library?.shared ?? []) : (library?.own ?? []);
  const thing = noun.replace(/^an? /, "");

  return (
    <>
      <DialogHeader>
        <DialogTitle>Choose {noun}</DialogTitle>
        <DialogDescription className="sr-only">
          Pick a picture from this workspace&apos;s library or one shared with it.
        </DialogDescription>
      </DialogHeader>
      {library && library.agencyName && (
        <div role="tablist" aria-label="Library" className="flex gap-1">
          {(
            [
              ["own", `This workspace · ${library.own.length}`],
              ["shared", `Shared by ${library.agencyName} · ${sharedCount}`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={current === id}
              onClick={() => {
                setTab(id);
                setChosen(null);
              }}
              className={cn(
                "fc-focus h-8 rounded-[6px] border px-3 text-[12.5px] font-semibold",
                current === id
                  ? "border-foreground bg-foreground text-background"
                  : "border-input",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {failed ? (
        <p role="alert" className="text-destructive text-sm">
          The library didn&apos;t load. Close this and try again.
        </p>
      ) : loading || !library ? (
        <p className="text-muted-foreground text-sm">Loading pictures…</p>
      ) : files.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {current === "shared"
            ? "Nothing is shared with this workspace yet."
            : "Pictures you upload here show up in this library."}
        </p>
      ) : (
        <div
          role="radiogroup"
          aria-label="Pictures"
          className="grid max-h-[52vh] grid-cols-2 gap-3 overflow-y-auto p-0.5 sm:grid-cols-3"
        >
          {files.map((file) => (
            <button
              key={file.id}
              type="button"
              role="radio"
              aria-checked={chosen === file.url}
              onClick={() => setChosen(file.url)}
              onDoubleClick={() => onPick(file.url)}
              className={cn(
                "fc-focus flex flex-col overflow-hidden rounded-[10px] border text-left",
                chosen === file.url
                  ? "border-foreground ring-foreground ring-1"
                  : "border-border",
              )}
            >
              <span className="bg-muted relative grid h-[88px] place-items-center">
                {/* eslint-disable-next-line @next/next/no-img-element -- workspace storage URL */}
                <img
                  src={file.url}
                  alt=""
                  className="max-h-[72px] max-w-[85%] object-contain"
                />
                {file.agencyName && (
                  <span className="bg-foreground text-background absolute top-1.5 left-1.5 rounded-full px-2 py-px text-[10.5px] font-bold">
                    Shared
                  </span>
                )}
              </span>
              <span className="flex flex-col gap-0.5 px-2.5 py-2">
                <b className="truncate text-[13px]">{file.name}</b>
                <span className="text-muted-foreground text-[11.5px]">
                  {file.mimeType
                    .replace("image/", "")
                    .replace("jpeg", "jpg")
                    .toUpperCase()}
                  {file.width && file.height ? ` · ${file.width} × ${file.height}` : ""}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
      {current === "shared" && library?.agencyName && sharedCount > 0 && (
        <p className="text-muted-foreground text-[12.5px]">
          Shared items come from {library.agencyName}. You can use them, not change them.
        </p>
      )}
      <DialogFooter>
        <Button disabled={!chosen} onClick={() => chosen && onPick(chosen)}>
          Use this {thing}
        </Button>
      </DialogFooter>
    </>
  );
}
