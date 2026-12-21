/** The product name a white-label starts with: the workspace's name as
 * typed (retest HF-21: adding " Forms" gave "… Workspace Forms's brand").
 * At most 40 characters. */
export function defaultProductName(agencyName: string): string {
  return (agencyName.trim() || "Our forms").slice(0, 40).trim();
}

/** A signed-in page's title, "Forms · Acme": the workspace part is left
 * out when the product name already holds it, since the layout adds the
 * product name (round-two retest HF-21: "Forms · Acme · Acme Forms"). */
export function titleWithWorkspace(
  title: string,
  workspaceName: string,
  productName: string | null | undefined,
): string {
  const ws = workspaceName.trim().toLowerCase();
  if (!ws) return title;
  if (productName && productName.toLowerCase().includes(ws)) return title;
  return `${title} · ${workspaceName.trim()}`;
}
