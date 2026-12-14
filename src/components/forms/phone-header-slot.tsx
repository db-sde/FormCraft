"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

/**
 * A place in a form's phone header that a page can fill with its own
 * button (the By question filters' funnel, Formflow steps-m1; QA
 * NF26-25). The header is drawn by the layout, the button by the page.
 */
const SLOT_ID = "form-phone-header-slot";

export function PhoneHeaderSlot() {
  return <div id={SLOT_ID} className="contents" />;
}

function subscribe() {
  return () => undefined;
}

/** Draws its children in the phone header, when there is one. */
export function InPhoneHeader({ children }: { children: React.ReactNode }) {
  const slot = useSyncExternalStore(
    subscribe,
    () => document.getElementById(SLOT_ID),
    () => null,
  );
  return slot ? createPortal(children, slot) : null;
}
