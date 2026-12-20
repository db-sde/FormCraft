"use client";

import { toast } from "@/lib/toast";
import { deleteFormAction } from "@/app/(dashboard)/actions";
import { pendingFormCount } from "./pending-form-count";

/**
 * Delete a form with Undo (phone fixes P3), after its confirm dialog.
 * Deleting unpublishes the form, so nothing goes to the server until the
 * 5-second Undo has passed; meanwhile the form is hidden from the list.
 * If the page is put away, reloaded or closed first, the delete goes out
 * right then, like a response's (pending-delete.ts), on a `keepalive`
 * request that outlives the page (QA FC24-01).
 */
const UNDO_MS = 5000;
/** Deletes sent as the page went, so the next page can keep them hidden:
 * the reloaded list can be drawn before the delete has landed. */
const LEAVING_KEY = "hk-leaving-deletes";
const LEAVING_MS = 30_000;

function readLeaving(): Record<string, number> {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(LEAVING_KEY) ?? "{}");
    return raw && typeof raw === "object" ? (raw as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function rememberLeaving(formId: string) {
  try {
    const now = Date.now();
    const kept = Object.fromEntries(
      Object.entries(readLeaving()).filter(([, at]) => now - at < LEAVING_MS),
    );
    sessionStorage.setItem(LEAVING_KEY, JSON.stringify({ ...kept, [formId]: now }));
  } catch {
    // Storage unavailable: the list may show it until the next refresh.
  }
}

/** Forms whose delete went out as this tab's last page was left, in the
 * last 30 seconds: still hidden on this page (QA FC24-01). */
export function leavingDeletes(): string[] {
  const now = Date.now();
  return Object.entries(readLeaving())
    .filter(([, at]) => typeof at === "number" && now - at < LEAVING_MS)
    .map(([id]) => id);
}

const waiting = new Map<string, (leaving?: boolean) => void>();

function flushAll() {
  for (const commit of Array.from(waiting.values())) commit(true);
}

/** The delete as a request that survives the page unloading. */
async function sendDelete(formId: string): Promise<{ ok: boolean }> {
  const res = await fetch(`/api/forms/${formId}/delete`, {
    method: "POST",
    keepalive: true,
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  return { ok: res.ok };
}

/** Sends every delete still waiting out its Undo, now: the list is being
 * left inside the app (retest N-8: Trash opened within 5 seconds showed
 * it without the form, until a second visit). */
export function flushPendingDeletes() {
  for (const commit of Array.from(waiting.values())) commit();
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushAll);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushAll();
  });
}

export function deleteFormWithUndo({
  formId,
  title,
  onUndo,
  onDeleted,
  onFailed,
}: {
  formId: string;
  title: string;
  /** Show the form again: Undo was pressed. */
  onUndo: () => void;
  /** The server has deleted it (refresh the list here). */
  onDeleted: () => void;
  /** The server refused or couldn't be reached: show it again. */
  onFailed: () => void;
}) {
  if (waiting.has(formId)) return;
  let settled = false;
  const shown: { toastId?: string | number } = {};
  const failed = (description: string) => {
    pendingFormCount.show(formId);
    onFailed();
    toast.error("Couldn't delete.", { description, duration: 8000 });
  };
  const commit = (leaving = false) => {
    if (settled) return;
    settled = true;
    waiting.delete(formId);
    if (shown.toastId !== undefined) toast.dismiss(shown.toastId);
    if (leaving) rememberLeaving(formId);
    pendingFormCount.sending(formId);
    void (leaving ? sendDelete(formId) : deleteFormAction(formId))
      .then((result) => {
        if (result.ok) onDeleted();
        else failed("Nothing was removed. Try again.");
      })
      .catch(() => failed("Nothing was removed. Check your connection and try again."));
  };
  const undo = () => {
    if (settled) return;
    settled = true;
    waiting.delete(formId);
    pendingFormCount.show(formId);
    onUndo();
  };
  waiting.set(formId, commit);
  pendingFormCount.hide(formId);
  shown.toastId = toast("Form moved to Trash.", {
    description: `“${title}” is gone.`,
    duration: UNDO_MS,
    action: { label: "Undo", onClick: undo },
    onAutoClose: () => commit(),
    onDismiss: () => commit(),
  });
}
