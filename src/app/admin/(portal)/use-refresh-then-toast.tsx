"use client";

import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

type Done = { message: string; n: number } | null;
type SetDone = (update: (d: Done) => Done) => void;

/**
 * Holds the confirmation to show once a refreshed page is on screen. It
 * lives in the portal layout, which stays mounted when a refresh removes
 * the form that asked (a closed request's Close form, for one).
 */
const RefreshToastContext = createContext<SetDone | null>(null);

export function RefreshToastProvider({ children }: { children: React.ReactNode }) {
  const [done, setDone] = useState<Done>(null);
  useEffect(() => {
    if (done) toast.success(done.message);
  }, [done]);
  return (
    <RefreshToastContext.Provider value={setDone}>
      {children}
    </RefreshToastContext.Provider>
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
  const setDone = useContext(RefreshToastContext);
  return useCallback(
    (message: string) => {
      if (!setDone) {
        toast.success(message);
        router.refresh();
        return;
      }
      startTransition(() => {
        router.refresh();
        setDone((d) => ({ message, n: (d?.n ?? 0) + 1 }));
      });
    },
    [router, setDone],
  );
}
