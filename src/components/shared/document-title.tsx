"use client";

import { useEffect } from "react";

/** Sets the tab title from the browser. For pages whose metadata Next.js
 * doesn't apply after an in-app navigation, like a not-found page shown
 * from a layout (QA FC17-20). */
export function DocumentTitle({ title }: { title: string }) {
  useEffect(() => {
    document.title = title;
  }, [title]);
  return null;
}
