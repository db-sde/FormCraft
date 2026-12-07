/**
 * "Click" with a mouse, "Tap" on a touch screen (phone fixes P3). Both
 * words are in the page and CSS shows the one that fits the pointer, so
 * it works in server components and never flashes the wrong word.
 */
export function TapWord({ capital = false }: { capital?: boolean }) {
  return (
    <>
      <span className="pointer-coarse:hidden">{capital ? "Click" : "click"}</span>
      <span className="hidden pointer-coarse:inline">{capital ? "Tap" : "tap"}</span>
    </>
  );
}

/** Keyboard-only hints ("press Enter", shortcut keys): not on touch. */
export const KEYBOARD_ONLY = "pointer-coarse:hidden";
