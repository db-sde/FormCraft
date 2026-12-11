"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * Whose product the app is showing (white-label phase C). Haikuform's,
 * except on an agency's own sign-in address, where it's the agency's
 * name, logo, mark, help link and support email. The root layout sets
 * it from the request's host (src/lib/white-label/current-app-host.ts).
 */
export type ProductBrand = {
  name: string;
  whiteLabel: boolean;
  logoUrl?: string;
  markUrl?: string;
  /** Help links go here; hidden when unset on an agency's host. */
  helpUrl?: string;
  supportEmail?: string;
  termsUrl?: string;
  privacyUrl?: string;
  /** The agency's name, for "Managed by". */
  agencyName?: string;
  primary?: string;
};

export const HAIKUFORM_BRAND: ProductBrand = { name: "Haikuform", whiteLabel: false };

const Context = createContext<ProductBrand>(HAIKUFORM_BRAND);

export function ProductBrandProvider({
  value,
  children,
}: {
  /** Unset: Haikuform's. */
  value?: ProductBrand;
  children: ReactNode;
}) {
  return <Context.Provider value={value ?? HAIKUFORM_BRAND}>{children}</Context.Provider>;
}

export function useProductBrand(): ProductBrand {
  return useContext(Context);
}
