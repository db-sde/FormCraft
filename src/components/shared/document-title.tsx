"use client";

import { useEffect } from "react";
import { useProductBrand } from "@/components/app-shell/product-brand";

/** Sets the tab title from the browser. For pages whose metadata Next.js
 * doesn't apply after an in-app navigation, like a not-found page shown
 * from a layout (QA FC17-20). */
export function DocumentTitle({ title, branded }: { title: string; branded?: boolean }) {
  // The product's name: an agency's on its own sign-in address.
  const product = useProductBrand().name;
  useEffect(() => {
    // The name is added here, not passed in: every page carries the root
    // not-found page's props, and a white-label form's page must not
    // name Haikuform (P1 spec 3).
    document.title = branded ? `${title} · ${product}` : title;
  }, [title, branded, product]);
  return null;
}
