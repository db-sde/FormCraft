"use client";

import { toast } from "@/lib/toast";
import { deleteFormAction } from "@/app/(dashboard)/actions";

/**
 * Delete a form with Undo (phone fixes P3), after its confirm dialog.
 * Deleting unpublishes the form, so nothing goes to the server until the
 * 5-second Undo has passed; meanwhile the form is hidden from the list.
 * If the page is put away or closed first, the delete goes out right
 * then, like a response's (pending-delete.ts).
 */
const UNDO_MS = 5000;

const waiting = new Map<string, () => void>();

function flushAll() {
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
    onFailed();
    toast.error("Couldn't delete.", { description, duration: 8000 });
  };
  const commit = () => {
    if (settled) return;
    settled = true;
    waiting.delete(formId);
    if (shown.toastId !== undefined) toast.dismiss(shown.toastId);
    void deleteFormAction(formId)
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
    onUndo();
  };
  waiting.set(formId, commit);
  shown.toastId = toast("Form deleted.", {
    description: `“${title}” is gone.`,
    duration: UNDO_MS,
    action: { label: "Undo", onClick: undo },
    onAutoClose: commit,
    onDismiss: commit,
  });
}
