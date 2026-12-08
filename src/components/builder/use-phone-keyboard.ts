"use client";

import { useEffect, useState } from "react";

/** The keyboard takes at least this much of the screen when it's open. */
const KEYBOARD_MIN_PX = 150;

function editable(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly;
  if (el instanceof HTMLInputElement) {
    return (
      !el.readOnly &&
      ![
        "checkbox",
        "radio",
        "button",
        "submit",
        "reset",
        "range",
        "color",
        "file",
      ].includes(el.type)
    );
  }
  return false;
}

/**
 * Whether the on-screen keyboard is open in the phone builder (phone
 * typing fix, 8 Dec 2026), and the height of what's left above it as
 * `--vvh` on <html>. iOS doesn't shrink `100dvh` for the keyboard, so the
 * builder sizes itself to `var(--vvh)` instead; while the keyboard is up
 * the tab bar hides and Add question stops being sticky, so the card
 * being typed in stays in sight.
 *
 * Open means what's visible is at least 150px shorter than the tallest
 * it has been at this width: iOS shrinks only the visual viewport, some
 * Android browsers shrink the whole window, and both show up here. Focus
 * alone isn't enough: Android lets the keyboard close while the field
 * keeps focus, and the tab bar would stay hidden.
 */
export function usePhoneKeyboard(enabled: boolean): boolean {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (!enabled) {
      root.style.removeProperty("--vvh");
      return;
    }
    const viewport = window.visualViewport;
    // The tallest the page has been at the current width: a rotation or a
    // resized window starts again.
    let width = window.innerWidth;
    let tallest = 0;
    const update = () => {
      const height = viewport?.height ?? window.innerHeight;
      root.style.setProperty("--vvh", `${Math.round(height)}px`);
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        tallest = 0;
      }
      tallest = Math.max(tallest, window.innerHeight, height);
      setOpen(tallest - height > KEYBOARD_MIN_PX);
    };
    update();
    viewport?.addEventListener("resize", update);
    window.addEventListener("resize", update);
    return () => {
      viewport?.removeEventListener("resize", update);
      window.removeEventListener("resize", update);
      root.style.removeProperty("--vvh");
    };
  }, [enabled]);

  return enabled && open;
}

/**
 * Brings a field that just took focus into the middle of what's visible,
 * once the keyboard has finished opening (or after 300ms if the viewport
 * never reports a resize). The browser's own scroll stops as soon as the
 * field is anywhere on screen, even under a sticky bar.
 */
export function revealFocusedField(target: EventTarget | null) {
  if (!(target instanceof HTMLElement) || !editable(target)) return;
  // Both may run: the first resize can come while the keyboard is still
  // sliding up, and a second scroll to the same place is harmless.
  const go = () => {
    if (document.activeElement !== target) return;
    target.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  window.visualViewport?.addEventListener("resize", go, { once: true });
  setTimeout(go, 300);
}
