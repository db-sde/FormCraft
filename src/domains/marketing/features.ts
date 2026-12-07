/** The anchor of a feature on the home page (phone fixes P2-12): each of
 * the Product menu's eight items goes to its own line, not the top of the
 * section. "Logic and branching" → "feature-logic-and-branching". */
export function featureAnchor(name: string): string {
  return `feature-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}`;
}
