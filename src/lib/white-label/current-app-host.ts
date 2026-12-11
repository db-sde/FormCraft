import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { agencyOfAppHostHeader, APP_HOST_HEADER } from "@/lib/http/app-host";
import { createAdminClient } from "@/lib/supabase/admin";
import { appHostBrand, type AppHostBrand } from "@/domains/white-label/app-host";
import type { ProductBrand } from "@/components/app-shell/product-brand";

/**
 * This request's agency app host (white-label phase C): the proxy marks
 * requests on a verified host with the agency's id; this loads the brand
 * once per request. `onAppHost` is true even when the brand is gone
 * (white-label turned off within the proxy's one-minute cache), so the
 * page can show "not in use" rather than Haikuform's brand.
 */
export const currentAppHost = cache(
  async (): Promise<{ onAppHost: boolean; brand: AppHostBrand | null }> => {
    // The proxy checked it (src/lib/http/app-host.ts).
    const agencyId = agencyOfAppHostHeader((await headers()).get(APP_HOST_HEADER));
    if (!agencyId) {
      return { onAppHost: false, brand: null };
    }
    const brand = await appHostBrand(createAdminClient(), agencyId).catch(() => null);
    return { onAppHost: true, brand };
  },
);

/** The agency's product brand for client components, or null for
 * Haikuform's (the provider's default: nothing about Haikuform is sent in
 * the page, which matters on a white-label form's own domain). */
export async function currentProductBrand(): Promise<ProductBrand | null> {
  const { brand } = await currentAppHost();
  if (!brand) return null;
  const wl = brand.whiteLabel;
  return {
    name: wl.productName,
    whiteLabel: true,
    logoUrl: wl.logoUrl,
    markUrl: wl.markUrl,
    helpUrl: wl.helpUrl,
    supportEmail: wl.supportEmail,
    termsUrl: wl.legal?.termsUrl,
    privacyUrl: wl.legal?.privacyUrl,
    agencyName: brand.agencyName,
    primary: wl.colours.primary,
  };
}
