"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * The form side panel's keyboard and focus (bug list FM-6, QA-2). When it
 * opens it takes focus and, below the two-column width where it sits
 * under the list, scrolls into view, so opening a row visibly does
 * something. Escape closes it (unless a dialog is open on top), and when
 * it closes focus goes back to the row that opened it.
 */
export function PanelKeys({ formId, closeHref }: { formId: string; closeHref: string }) {
  const router = useRouter();

  useEffect(() => {
    const panel = document.getElementById("form-panel");
    const title = document.getElementById("form-panel-title");
    if (panel && window.matchMedia("(max-width: 1279px)").matches)
      panel.scrollIntoView({ block: "start" });
    title?.focus({ preventScroll: true });
    return () => {
      // Closed (or swapped for another form): back to this form's row.
      requestAnimationFrame(() => {
        if (document.getElementById("form-panel-title") === document.activeElement)
          return;
        const row = document.querySelector<HTMLElement>(
          `[data-form-row="${CSS.escape(formId)}"]`,
        );
        const active = document.activeElement;
        if (row && (!active || active === document.body)) row.focus();
      });
    };
  }, [formId]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      // A dialog over the panel closes first.
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      e.preventDefault();
      router.push(closeHref, { scroll: false });
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeHref, router]);

  return null;
}
