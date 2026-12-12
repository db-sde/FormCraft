"use client";

import { useSyncExternalStore } from "react";
import { toast } from "@/lib/toast";
import { deleteResponseAction } from "@/app/(form)/forms/[id]/(sections)/responses/actions";

/**
 * Delete with Undo (phone fixes P1-7). Deleting a response removes its
 * files for good, so nothing is sent to the server until the 5-second
 * Undo has passed; meanwhile the response is hidden from the inbox. If
 * the page is put away or closed first, the delete goes out right then.
 */
const UNDO_MS = 5000;

type Pending = { formId: string; commit: (leaving?: boolean) => void };
const pending = new Map<string, Pending>();
/** Deleted for good: kept hidden until the list's fresh copy arrives. */
const deleted = new Set<string>();
const listeners = new Set<() => void>();
let snapshot: ReadonlySet<string> = new Set();

function changed() {
  snapshot = new Set([...pending.keys(), ...deleted]);
  for (const l of listeners) l();
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

const EMPTY: ReadonlySet<string> = new Set();

/** The responses waiting out their Undo, or just deleted, to leave out
 * of a list. */
export function usePendingDeletes(): ReadonlySet<string> {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => EMPTY,
  );
}

function flushAll() {
  for (const p of Array.from(pending.values())) p.commit(true);
}

/** The delete as a request that survives the page unloading: a server
 * action's is dropped on reload or close (QA FC24-01). */
async function sendDelete(formId: string, responseId: string): Promise<{ ok: boolean }> {
  const res = await fetch(`/api/forms/${formId}/responses/delete`, {
    method: "POST",
    keepalive: true,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ids: [responseId] }),
  });
  return { ok: res.ok };
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushAll);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushAll();
  });
}

/**
 * Hides the response now and deletes it once the Undo toast has gone.
 * `onDeleted` runs after the server confirms (refresh the list there).
 */
export function deleteWithUndo({
  formId,
  responseId,
  noun = "Response",
  onDeleted,
}: {
  formId: string;
  responseId: string;
  noun?: "Response" | "Lead";
  onDeleted: () => void;
}) {
  if (pending.has(responseId)) return;
  let settled = false;
  const shown: { toastId?: string | number } = {};
  const commit = (leaving = false) => {
    if (settled) return;
    settled = true;
    if (shown.toastId !== undefined) toast.dismiss(shown.toastId);
    void (
      leaving ? sendDelete(formId, responseId) : deleteResponseAction(formId, responseId)
    )
      .then((result) => {
        pending.delete(responseId);
        if (result.ok) deleted.add(responseId);
        changed();
        if (result.ok) onDeleted();
        else
          toast.error(`Couldn't delete that ${noun.toLowerCase()}.`, {
            description: "Nothing was removed. Try again.",
          });
      })
      .catch(() => {
        pending.delete(responseId);
        changed();
        toast.error(`Couldn't delete that ${noun.toLowerCase()}.`, {
          description: "Nothing was removed. Check your connection and try again.",
        });
      });
  };
  const undo = () => {
    if (settled) return;
    settled = true;
    pending.delete(responseId);
    changed();
  };
  pending.set(responseId, { formId, commit });
  changed();
  shown.toastId = toast(`${noun} moved to Trash.`, {
    duration: UNDO_MS,
    action: { label: "Undo", onClick: undo },
    onAutoClose: () => commit(),
    onDismiss: () => commit(),
  });
}
