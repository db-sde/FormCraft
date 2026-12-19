"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * Forms deleted from the list whose delete the sidebar's counts don't
 * show yet (QA NF26-28): waiting out their 5-second Undo, or sent and
 * waiting for the refreshed page. The sidebar takes them off "Forms"
 * and adds them to "Trash" until the server's numbers change.
 */
const waiting = new Set<string>();
const sent = new Set<string>();
/** Archived (-1) or restored (+1) and not in the server's count yet (bug
 * list HF-80: the Forms count changed only after a refresh). */
const moved = new Map<string, -1 | 1>();
const listeners = new Set<() => void>();
let size = 0;
let movedBy = 0;

function changed() {
  size = waiting.size + sent.size;
  movedBy = [...moved.values()].reduce<number>((sum, d) => sum + d, 0);
  listeners.forEach((l) => l());
}

export const pendingFormCount = {
  /** Hidden from the list, Undo still possible. */
  hide(id: string) {
    waiting.add(id);
    changed();
  },
  /** Undone, or the server refused: counted as before. */
  show(id: string) {
    if (waiting.delete(id) || sent.delete(id)) changed();
  },
  /** The delete is going to the server now; the next counts from the
   * server include it. Marked before the request, so a refresh that
   * arrives with the response can't be missed. */
  sending(id: string) {
    waiting.delete(id);
    sent.add(id);
    changed();
  },
  /** Archiving (out of the list) or restoring (back in it), about to be
   * sent: marked first, like `sending`, so a refreshed count arriving
   * with the reply can't be missed. */
  archiving(id: string, archived: boolean) {
    moved.set(id, archived ? -1 : 1);
    changed();
  },
  /** The archive or restore didn't happen. */
  notArchived(id: string) {
    if (moved.delete(id)) changed();
  },
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** How many deletes the counts from the server don't include yet.
 * `serverCount` is the server's form count: when it changes, the deletes
 * already sent are in it. */
export function usePendingFormDeletes(serverCount: number): number {
  useEffect(() => {
    if (sent.size > 0 || moved.size > 0) {
      sent.clear();
      moved.clear();
      changed();
    }
  }, [serverCount]);
  return useSyncExternalStore(
    subscribe,
    () => size,
    () => 0,
  );
}

/** Forms archived or restored that the server's count doesn't show yet:
 * negative when more left the list than came back. Read with
 * `usePendingFormDeletes`, which clears it when the count changes. */
export function usePendingArchives(): number {
  return useSyncExternalStore(
    subscribe,
    () => movedBy,
    () => 0,
  );
}
