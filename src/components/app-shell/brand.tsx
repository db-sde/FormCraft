"use client";

import Link from "next/link";
import { cn } from "cn";
import { useProductBrand } from "./product-brand";

/**
 * The Haikuform seal: a vermilion square holding three lines in a 5, 7, 5
 * rhythm (brand/README.md). The brand vermilion #E2452C is used here and
 * in the favicon only; it never carries small text.
 */
export function LogoMark({
  size = 22,
  className,
}: {
  size?: number;
  className?: string;
  /** Kept for older callers; the seal reads on light and dark grounds. */
  inverted?: boolean;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={cn("inline-block shrink-0", className)}
    >
      <rect x="2" y="2" width="60" height="60" rx="14" fill="#E2452C" />
      <rect x="14" y="17.5" width="25.71" height="6.5" rx="3.25" fill="#FFFFFF" />
      <rect x="14" y="28.75" width="36" height="6.5" rx="3.25" fill="#FFFFFF" />
      <rect x="14" y="40" width="25.71" height="6.5" rx="3.25" fill="#FFFFFF" />
    </svg>
  );
}

/** The horizontal logo (seal and outlined wordmark), with the white
 * version in dark mode. Height sets the size; it never goes under the
 * brand's 100px minimum width. */
export function Logo({
  height = 26,
  className,
}: {
  height?: number;
  className?: string;
}) {
  const brand = useProductBrand();
  if (brand.whiteLabel) return <AgencyLogo height={height} className={className} />;
  const width = Math.round((height * 579.2) / 110);
  return (
    <span className={cn("inline-flex shrink-0", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a static SVG, no resizing to do */}
      <img
        src="/brand/haikuform-lockup-horizontal.svg"
        alt="Haikuform"
        width={width}
        height={height}
        // Lazy, so React doesn't preload both versions when only one shows
        // (the browser warned about the unused one, QA FC24-P09); it's at
        // the top of the page, so it still loads at once.
        loading="lazy"
        className="dark:hidden"
      />
      {/* eslint-disable-next-line @next/next/no-img-element -- a static SVG */}
      <img
        src="/brand/haikuform-lockup-horizontal-white.svg"
        alt="Haikuform"
        width={width}
        height={height}
        loading="lazy"
        className="hidden dark:block"
      />
    </span>
  );
}

/** The agency's logo, else its mark and name (white-label phase C). */
function AgencyLogo({ height, className }: { height: number; className?: string }) {
  const brand = useProductBrand();
  if (brand.logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- the agency's own upload
      <img
        src={brand.logoUrl}
        alt={brand.name}
        height={height}
        style={{ height, width: "auto" }}
        className={cn("max-w-full min-w-0 object-contain object-left", className)}
      />
    );
  }
  return (
    // A long name ends in "…" rather than running under the bell or
    // making the sidebar scroll sideways (round-two retest).
    <span
      className={cn("inline-flex min-w-0 items-center gap-2 font-bold", className)}
      style={{ fontSize: Math.round(height * 0.62) }}
      title={brand.name}
    >
      <ProductMark size={height} />
      <span className="min-w-0 truncate">{brand.name}</span>
    </span>
  );
}

/** The product's square mark: Haikuform's seal, or on an agency's host its
 * mark (else its initial on its colour). Not for the "Made with
 * Haikuform" badge, which is always Haikuform's. */
export function ProductMark({
  size = 22,
  className,
}: {
  size?: number;
  className?: string;
}) {
  const brand = useProductBrand();
  if (!brand.whiteLabel) return <LogoMark size={size} className={className} />;
  if (brand.markUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- the agency's own upload
      <img
        src={brand.markUrl}
        alt=""
        width={size}
        height={size}
        className={cn("inline-block shrink-0 rounded-[22%]", className)}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-[22%] font-bold text-white",
        className,
      )}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.5),
        background: brand.primary ?? "#17181c",
      }}
    >
      {brand.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** The logo as a link (home by default). */
export function Brand({
  href = "/",
  className,
  size = "default",
}: {
  href?: string;
  className?: string;
  size?: "sm" | "default" | "lg";
}) {
  const height = size === "lg" ? 30 : size === "sm" ? 22 : 26;
  return (
    <Link
      href={href}
      className={cn(
        // The logo is 22-30px tall; the tap area reaches 44px without moving
        // anything (QA FC24-P04).
        "fc-focus relative flex min-w-0 items-center rounded-xs leading-none after:absolute after:inset-x-0 after:-inset-y-[11px] after:content-['']",
        className,
      )}
    >
      <Logo height={height} />
    </Link>
  );
}

/** Full-page loading state: a spinner beside the seal. */
export function PageSpinner({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="grid min-h-[50vh] place-items-center">
      <span className="relative grid size-12 place-items-center">
        <ProductMark size={36} />
        <span className="border-primary absolute inset-0 animate-spin rounded-full border-2 border-t-transparent opacity-60" />
      </span>
      <span className="sr-only">{label}</span>
    </div>
  );
}
