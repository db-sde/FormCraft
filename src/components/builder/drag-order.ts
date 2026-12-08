/**
 * Reordering by drag in the builder's question lists (drag highlight,
 * 8 Dec 2026): while a question is dragged the list is drawn in the
 * order it would have if dropped now, so the dragged question sits where
 * it will land, in a dashed slot, instead of a thin bar under another row.
 */

/** Original indices in the order they'd have with `from` moved to `to`. */
export function previewOrder(length: number, from: number | null, to: number | null) {
  const order = Array.from({ length }, (_, i) => i);
  if (from === null || to === null || from === to) return order;
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved);
  return order;
}

/**
 * Whether a pointer at `y` over the row drawn at position `at` should move
 * the dragged question (now at `current`) there. Only past the row's
 * middle: a taller row swapped up would otherwise still be under the
 * finger and swap straight back.
 */
export function passesMiddle(
  y: number,
  rect: { top: number; height: number },
  current: number,
  at: number,
): boolean {
  const middle = rect.top + rect.height / 2;
  return at > current ? y >= middle : at < current ? y <= middle : false;
}

/** The dragged card: a full brand border, a warm fill and a lift. */
export const DRAGGED_CARD =
  "bg-[#FFFAF8] shadow-[inset_0_0_0_2px_var(--primary),0_10px_24px_rgba(201,58,35,0.22)]";
/** Where it will land: a dashed slot the size of the card. */
export const DROP_SLOT =
  "rounded-[16px] outline-2 -outline-offset-2 outline-dashed outline-[#E8AA9E] bg-[#FBECE8]";
