/** The product name a white-label starts with: "Acme Forms" from
 * "Acme", and from "Priya's Workspace" too, never "Priya's Workspace
 * Forms" (bug list HF-21). At most 40 characters. */
export function defaultProductName(agencyName: string): string {
  const base =
    agencyName
      .trim()
      .replace(/['’]s workspace$/i, "")
      .replace(/\s+workspace$/i, "")
      .trim() || "Our";
  return `${base} Forms`.slice(0, 40);
}
