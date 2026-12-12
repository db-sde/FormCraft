/**
 * How an ending celebrates (P1 spec 17): a short confetti burst that
 * settles into the tick, the tick drawing in, an icon, or nothing. The
 * tick is the default, as endings always showed one.
 */

/** The icons an ending can show (lucide names, drawn by the runtime). */
export const ENDING_ICONS = [
  "party",
  "heart",
  "star",
  "trophy",
  "gift",
  "rocket",
  "thumbs_up",
  "smile",
  "sparkles",
  "mail",
  "calendar",
  "ticket",
  "mountain",
  "tent",
  "sun",
  "award",
] as const;
export type EndingIcon = (typeof ENDING_ICONS)[number];

export const ENDING_ICON_NAMES: Record<EndingIcon, string> = {
  party: "Party popper",
  heart: "Heart",
  star: "Star",
  trophy: "Trophy",
  gift: "Gift",
  rocket: "Rocket",
  thumbs_up: "Thumbs up",
  smile: "Smile",
  sparkles: "Sparkles",
  mail: "Envelope",
  calendar: "Calendar",
  ticket: "Ticket",
  mountain: "Mountain",
  tent: "Tent",
  sun: "Sun",
  award: "Award",
};

export type CelebrationKind = "confetti" | "tick" | "icon" | "none";

export type Celebration = { kind: CelebrationKind; icon?: EndingIcon };

/** An ending's celebration: the tick unless it says otherwise. An icon
 * celebration with no icon picked yet shows the tick. */
export function celebrationOf(ending: { celebration?: Celebration }): Celebration {
  const c = ending.celebration;
  if (!c) return { kind: "tick" };
  if (c.kind === "icon" && !c.icon) return { kind: "tick" };
  return c;
}

/** About how long confetti falls before the tick settles. */
export const CONFETTI_MS = 2000;

/** The redirect after an ending's countdown happens by itself unless
 * the ending says not to (P1 spec 17). Endings made before it had no
 * switch and always redirected, so unset means yes. */
export function redirectsByItself(ending: { autoRedirect?: boolean }): boolean {
  return ending.autoRedirect !== false;
}

/** The theme's button colour and two lighter tints, for confetti. */
export function confettiColors(hex: string): string[] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return ["#0f172a", "#64748b", "#cbd5e1"];
  const n = parseInt(m[1], 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const tint = (share: number) =>
    `#${rgb
      .map((c) =>
        Math.round(c + (255 - c) * share)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
  return [`#${m[1].toLowerCase()}`, tint(0.35), tint(0.65)];
}
