/** The product name a white-label starts with: the workspace's name as
 * typed (retest HF-21: adding " Forms" gave "… Workspace Forms's brand").
 * At most 40 characters. */
export function defaultProductName(agencyName: string): string {
  return (agencyName.trim() || "Our forms").slice(0, 40).trim();
}
