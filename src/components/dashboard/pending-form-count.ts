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
const listeners = new Set<() => void>();
let size = 0;

function changed() {
  size = waiting.size + sent.size;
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
    if (sent.size > 0) {
      sent.clear();
      changed();
    }
  }, [serverCount]);
  return useSyncExternalStore(
    subscribe,
    () => size,
    () => 0,
  );
}
