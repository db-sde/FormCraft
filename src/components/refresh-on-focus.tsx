"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Re-reads the page from the server when the tab comes back into view,
 * so a list changed elsewhere (another tab, the API, a respondent) is
 * current without a reload (QA FC17-B16, B17). Client state, open menus
 * and typed text are kept: router.refresh only swaps the server parts.
 * At most once every `minIntervalMs`.
 */
export function RefreshOnFocus({ minIntervalMs = 5000 }: { minIntervalMs?: number }) {
  const router = useRouter();
  const last = useRef(0);
  useEffect(() => {
    function refresh() {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - last.current < minIntervalMs) return;
      last.current = now;
      router.refresh();
    }
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [router, minIntervalMs]);
  return null;
}
