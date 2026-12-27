"use client";

import { useSyncExternalStore } from "react";

/**
 * Something one part of a page has just changed, for another part the
 * server drew from the old value. `router.refresh()` alone often doesn't
 * bring the new one on production (DECISIONS.md, 8 Dec, QA run 24), so
 * the change is shown at once and the refresh follows. Null: nothing
 * changed here, show what the server sent.
 */
export type LiveValue<T> = {
  get: () => T | null;
  set: (next: T | null) => void;
  subscribe: (listener: () => void) => () => void;
};

export function liveValue<T>(): LiveValue<T> {
  let value: T | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function useLiveValue<T>(live: LiveValue<T>): T | null {
  return useSyncExternalStore(live.subscribe, live.get, () => null);
}
