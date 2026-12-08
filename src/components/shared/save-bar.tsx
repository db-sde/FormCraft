"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ButtonSpinner } from "@/components/ui/button";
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

/**
 * One save bar for a settings page (other screens §5): nothing saves on
 * its own; any change shows this, Save changes saves it all, Discard
 * puts it back. A labelled region placed right after the fields, so
 * it's the next thing the keyboard reaches.
 */
export function SaveBar({
  changes,
  saving,
  canSave = true,
  onSave,
  onDiscard,
}: {
  /** What's changed, in words ("Close on a date"). */
  changes: string[];
  saving: boolean;
  canSave?: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  if (changes.length === 0) return null;
  return <ShownSaveBar {...{ changes, saving, canSave, onSave, onDiscard }} />;
}

let barsShown = 0;

function ShownSaveBar({
  changes,
  saving,
  canSave,
  onSave,
  onDiscard,
}: {
  changes: string[];
  saving: boolean;
  canSave: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  // Toasts move up while the bar shows, so they never cover Save changes
  // (QA FC24-20; the rule is in globals.css).
  useEffect(() => {
    barsShown += 1;
    document.documentElement.dataset.saveBar = "";
    return () => {
      barsShown -= 1;
      if (barsShown === 0) delete document.documentElement.dataset.saveBar;
    };
  }, []);
  return (
    <div
      role="region"
      aria-label="Unsaved changes"
      className="border-sumi bg-sumi text-background shadow-card sticky bottom-4 z-20 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-2.5"
    >
      <span className="min-w-0 flex-1 text-[13.5px]">
        <b>
          {changes.length === 1
            ? "1 unsaved change"
            : `${changes.length} unsaved changes`}
        </b>
        <span className="opacity-75"> · {changes.join(", ")}</span>
      </span>
      <Button
        variant="ghost"
        size="sm"
        className="text-background hover:text-background hover:bg-white/10"
        disabled={saving}
        onClick={onDiscard}
      >
        Discard
      </Button>
      <Button size="sm" disabled={saving || !canSave} onClick={onSave}>
        {saving && <ButtonSpinner />}
        Save changes
      </Button>
    </div>
  );
}

/**
 * Asks before leaving with unsaved changes: closing or reloading the tab
 * (the browser's own prompt) and following a link inside the app (our
 * dialog). Returns the dialog to render.
 */
export function useLeaveGuard(dirty: boolean) {
  const router = useRouter();
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    // Capture phase, before Next's own link handling sees the click.
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement)) return;
      if (link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      setPendingHref(url.pathname + url.search + url.hash);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  return (
    <AlertDialog
      open={pendingHref !== null}
      onOpenChange={(open) => !open && setPendingHref(null)}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
          <AlertDialogDescription>
            Your changes on this page haven&apos;t been saved and will be lost.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Stay</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              const href = pendingHref;
              setPendingHref(null);
              if (href) router.push(href);
            }}
          >
            Leave
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
