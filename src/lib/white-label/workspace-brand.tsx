import "server-only";
import { cache } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { effectiveWhiteLabel, hoverOf } from "@/domains/white-label";
import {
  ProductBrandProvider,
  type ProductBrand,
} from "@/components/app-shell/product-brand";
import { currentProductBrand } from "./current-app-host";
import { customDomainOf } from "@/domains/domains/custom-domains";
import { LiveLinkBaseProvider } from "@/components/forms/live-link-actions";

/**
 * The brand the signed-in app shows for the current workspace (bug list
 * HF-21). On an agency's own sign-in address the host decides, as
 * before; anywhere else, a workspace with white-label in force shows the
 * agency's product to its team too, as the settings page promises:
 * name, logo, mark, colour and page titles. Null is Haikuform's.
 */
export const workspaceProductBrand = cache(async (): Promise<ProductBrand | null> => {
  const host = await currentProductBrand();
  if (host) return host;
  const { workspace } = await getCurrentWorkspace();
  const wl = await effectiveWhiteLabel(createAdminClient(), workspace.id).catch(
    () => null,
  );
  if (!wl) return null;
  return {
    name: wl.productName,
    whiteLabel: true,
    logoUrl: wl.logoUrl,
    markUrl: wl.markUrl,
    helpUrl: wl.helpUrl,
    supportEmail: wl.supportEmail,
    termsUrl: wl.legal?.termsUrl,
    privacyUrl: wl.legal?.privacyUrl,
    primary: wl.colours.primary,
  };
});

/** Page titles "… · Acme Forms" and the agency's icon. */
export async function workspaceBrandMetadata(): Promise<Metadata> {
  const brand = await workspaceProductBrand();
  if (!brand) return {};
  const icon = brand.markUrl;
  return {
    title: { default: brand.name, template: `%s · ${brand.name}` },
    ...(icon ? { icons: { icon, shortcut: icon, apple: icon } } : {}),
  };
}

/** Where respondents get this workspace's forms: its verified custom
 * domain while white-label is in force (bug list HF-21), else null for
 * Haikuform's address. */
export const workspaceLiveBase = cache(async (): Promise<string | null> => {
  const { supabase, workspace } = await getCurrentWorkspace();
  const admin = createAdminClient();
  const wl = await effectiveWhiteLabel(admin, workspace.id).catch(() => null);
  if (!wl) return null;
  const host = await customDomainOf(supabase, workspace.id).catch(() => null);
  return host ? `https://${host}` : null;
});

/** Wraps a signed-in section in the workspace's brand, when it has one,
 * and its live-link address. */
export async function WorkspaceBrand({ children }: { children: React.ReactNode }) {
  const [brand, base] = await Promise.all([workspaceProductBrand(), workspaceLiveBase()]);
  const linked = base ? (
    <LiveLinkBaseProvider base={base}>{children}</LiveLinkBaseProvider>
  ) : (
    children
  );
  if (!brand) return <>{linked}</>;
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const primary = brand.primary;
  return (
    <ProductBrandProvider value={brand}>
      {primary && /^#[0-9a-fA-F]{6}$/.test(primary) && (
        <style
          nonce={nonce}
        >{`:root,.dark{--primary:${primary};--primary-foreground:#ffffff;--primary-hover:${hoverOf(primary)}}`}</style>
      )}
      {linked}
    </ProductBrandProvider>
  );
}
