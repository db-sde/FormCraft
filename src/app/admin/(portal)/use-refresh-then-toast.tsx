"use client";

import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

type Done = { message: string; n: number } | null;
type SetDone = (update: (d: Done) => Done) => void;
let nextN = 1;

/**
 * Holds the confirmation to show once a refreshed page is on screen. It
 * lives in the portal layout, which stays mounted when a refresh removes
 * the form that asked (a closed request's Close form, for one).
 */
const RefreshToastContext = createContext<{
  setDone: SetDone;
  shown: React.RefObject<Set<number>>;
} | null>(null);

export function RefreshToastProvider({ children }: { children: React.ReactNode }) {
  const [done, setDone] = useState<Done>(null);
  const shown = useRef(new Set<number>());
  const [value] = useState(() => ({ setDone, shown }));
  useEffect(() => {
    if (done && !shown.current.has(done.n)) {
      shown.current.add(done.n);
      toast.success(done.message);
    }
  }, [done]);
  return (
    <RefreshToastContext.Provider value={value}>{children}</RefreshToastContext.Provider>
  );
}

/**
 * After a staff action succeeds: refresh the page, and show the
 * confirmation only once the refreshed page is on screen. A toast shown
 * straight away sat over the old page for a round trip ("Request closed."
 * while the page still said Open, QA RT3-01).
 *
 * Call it after the action's `await`, inside or outside a transition: it
 * starts its own, so the message and the refreshed page commit together.
 */
export function useRefreshThenToast(): (message: string) => void {
  const router = useRouter();
  const context = useContext(RefreshToastContext);
  return useCallback(
    (message: string) => {
      if (!context) {
        toast.success(message);
        router.refresh();
        return;
      }
      const n = nextN++;
      startTransition(() => {
        router.refresh();
        context.setDone(() => ({ message, n }));
      });
      // If the refresh hasn't landed in 3 seconds, say so anyway and ask
      // again: the change was saved (QA AD24-01, run 24, where neither
      // the table nor the message came).
      setTimeout(() => {
        if (context.shown.current.has(n)) return;
        context.shown.current.add(n);
        toast.success(message);
        router.refresh();
      }, 3000);
    },
    [router, context],
  );
}
