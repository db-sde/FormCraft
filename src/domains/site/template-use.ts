/**
 * "Use this template" from the marketing website (README batch 6):
 * /templates/<slug>/use?src=hero|endcard|sticky|cta.
 */

/** Where on the template's page the click came from; analytics only. */
export const WEBSITE_SOURCES = ["hero", "endcard", "sticky", "cta"] as const;
export type WebsiteSource = (typeof WEBSITE_SOURCES)[number];

export function websiteSource(value: string | null): WebsiteSource | null {
  return (WEBSITE_SOURCES as readonly string[]).includes(value ?? "")
    ? (value as WebsiteSource)
    : null;
}

/**
 * Whether a request that makes something was started on this site
 * (Sec-Fetch-Site): a click here, a typed address or a bookmark. A link
 * on another site, or a redirect chain that passed through one, isn't.
 * Browsers too old to send the header are let through.
 */
export function madeHere(secFetchSite: string | null): boolean {
  return (
    secFetchSite === null || secFetchSite === "same-origin" || secFetchSite === "none"
  );
}
