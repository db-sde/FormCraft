import type { Metadata } from "next";
import type { WhiteLabel } from "@/domains/white-label";

/** A transparent 1 × 1 icon: a white-label page without a mark shows no
 * icon rather than Haikuform's (P1 spec 3). */
export const BLANK_ICON =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

/**
 * Tags for a respondent page other than the form itself (payment, not
 * found). With white-label on, nothing is inherited from the app's own
 * tags: no "· Haikuform" in the title, no Haikuform icon or link-preview
 * image, and the agency's name as the site name.
 */
export function respondentMetadata(
  title: string,
  whiteLabel: WhiteLabel | null,
  extra: Metadata = {},
): Metadata {
  if (!whiteLabel) return { title, ...extra };
  const icon = whiteLabel.markUrl ?? BLANK_ICON;
  return {
    ...extra,
    title: { absolute: title },
    openGraph: { title, siteName: whiteLabel.productName },
    twitter: { card: "summary", title },
    icons: { icon, apple: icon },
  };
}
