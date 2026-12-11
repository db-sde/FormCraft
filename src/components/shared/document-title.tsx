"use client";

import { useEffect } from "react";

/** Sets the tab title from the browser. For pages whose metadata Next.js
 * doesn't apply after an in-app navigation, like a not-found page shown
 * from a layout (QA FC17-20). */
export function DocumentTitle({ title, branded }: { title: string; branded?: boolean }) {
  useEffect(() => {
    // The name is added here, not passed in: every page carries the root
    // not-found page's props, and a white-label form's page must not
    // name Haikuform (P1 spec 3).
    document.title = branded ? `${title} · Haikuform` : title;
  }, [title, branded]);
  return null;
}
