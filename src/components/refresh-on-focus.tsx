"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/** How long a focus waits for the click that may have caused it. */
export const FOCUS_REFRESH_DELAY_MS = 400;

/**
 * Re-reads the page from the server when the tab comes back into view,
 * so a list changed elsewhere (another tab, the API, a respondent) is
 * current without a reload (QA FC17-B16, B17). Client state, open menus
 * and typed text are kept: router.refresh only swaps the server parts.
 * At most once every `minIntervalMs`.
 *
 * Clicking a link in a window that wasn't focused focuses it first: a
 * refresh then would replace the link's navigation, so the first click
 * on a Responses tab did nothing (round-two retest N-6). The refresh
 * waits a moment and is dropped when that click opens a link.
 */
export function RefreshOnFocus({ minIntervalMs = 5000 }: { minIntervalMs?: number }) {
  const router = useRouter();
  const last = useRef(0);
  useEffect(() => {
    let waiting: ReturnType<typeof setTimeout> | null = null;
    const cancel = () => {
      if (waiting) clearTimeout(waiting);
      waiting = null;
    };
    function refresh() {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - last.current < minIntervalMs) return;
      last.current = now;
      cancel();
      waiting = setTimeout(() => {
        waiting = null;
        router.refresh();
      }, FOCUS_REFRESH_DELAY_MS);
    }
    function onClick(e: MouseEvent) {
      // A link on its way loads the page fresh anyway.
      if (waiting && (e.target as Element | null)?.closest?.("a[href]")) cancel();
    }
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("click", onClick, true);
    return () => {
      cancel();
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("click", onClick, true);
    };
  }, [router, minIntervalMs]);
  return null;
}
