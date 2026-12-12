"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Award,
  CalendarCheck,
  Gift,
  Heart,
  Mail,
  Mountain,
  PartyPopper,
  Rocket,
  Smile,
  Sparkles,
  Star,
  Sun,
  Tent,
  ThumbsUp,
  Ticket,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import {
  CONFETTI_MS,
  confettiColors,
  type Celebration,
  type EndingIcon,
} from "@/domains/forms/celebration";
import { useReducedMotion } from "./question-media";

export const ENDING_ICON_COMPONENTS: Record<EndingIcon, LucideIcon> = {
  party: PartyPopper,
  heart: Heart,
  star: Star,
  trophy: Trophy,
  gift: Gift,
  rocket: Rocket,
  thumbs_up: ThumbsUp,
  smile: Smile,
  sparkles: Sparkles,
  mail: Mail,
  calendar: CalendarCheck,
  ticket: Ticket,
  mountain: Mountain,
  tent: Tent,
  sun: Sun,
  award: Award,
};

const BADGE =
  "grid size-14 place-items-center rounded-full border border-(--st-line) bg-(--st-sel) text-(--st-primary-ink)";

/**
 * The top of an ending (P1 spec 17): a tick that draws in over 600 ms,
 * an icon, nothing, or confetti for about 2 seconds that settles into
 * the tick. With reduced motion, a still tick and no confetti. `still`
 * (the builder's canvas) never animates.
 */
export function EndingCelebration({
  celebration,
  color,
  still = false,
}: {
  celebration: Celebration;
  /** The theme's button colour; confetti uses it and two tints. */
  color: string;
  still?: boolean;
}) {
  if (celebration.kind === "none") return null;
  if (celebration.kind === "icon" && celebration.icon) {
    const Icon = ENDING_ICON_COMPONENTS[celebration.icon];
    return (
      <span aria-hidden className={BADGE} data-celebration="icon">
        <Icon className="size-7" strokeWidth={2.25} />
      </span>
    );
  }
  return (
    <>
      {celebration.kind === "confetti" && still && <StillConfetti color={color} />}
      <span aria-hidden className={BADGE} data-celebration={celebration.kind}>
        <svg viewBox="0 0 24 24" className="size-7" fill="none">
          <path
            d="M5 12.5l4.5 4.5L19 7.5"
            stroke="currentColor"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={still ? undefined : "fc-tick-path"}
            style={
              still
                ? undefined
                : { animationDelay: celebration.kind === "confetti" ? "400ms" : "0ms" }
            }
          />
        </svg>
      </span>
      {celebration.kind === "confetti" && !still && <Confetti color={color} />}
    </>
  );
}

/** The burst itself: a canvas over the page that never takes a tap,
 * loaded only now, and gone once it has fallen. */
function Confetti({ color }: { color: string }) {
  const reduced = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (reduced || !canvas) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void import("./confetti").then(({ burst }) => {
      if (!cancelled) stop = burst(canvas, confettiColors(color), CONFETTI_MS);
    });
    const timer = setTimeout(() => setDone(true), CONFETTI_MS + 100);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      stop?.();
    };
  }, [reduced, color]);
  if (reduced || done || typeof document === "undefined") return null;
  // On the page itself, under the ending's content (which sits a layer
  // up), so pieces fall behind the text and the button, never over them.
  return createPortal(
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="confetti"
      className="pointer-events-none fixed inset-0 z-0 size-full"
    />,
    document.body,
  );
}

/** Fixed spots around the tick, so the builder's canvas shows that this
 * ending has confetti without anything moving. */
const SPOTS: [number, number, number][] = [
  [-150, -30, 20],
  [-118, 18, -35],
  [-96, -58, 60],
  [-70, 40, 10],
  [-52, -84, -20],
  [64, -76, 45],
  [88, 30, -10],
  [112, -40, 70],
  [140, 10, -50],
  [160, -70, 25],
  [-170, 46, 0],
  [36, -96, -65],
];

function StillConfetti({ color }: { color: string }) {
  const colors = confettiColors(color);
  return (
    <span aria-hidden className="pointer-events-none relative block h-0 w-0">
      {SPOTS.map(([x, y, r], i) => (
        <span
          key={i}
          className={
            i % 3 === 2
              ? "absolute size-1.5 rounded-full"
              : "absolute h-1.5 w-2.5 rounded-[1px]"
          }
          style={{
            left: x,
            top: y + 28,
            transform: `rotate(${r}deg)`,
            background: colors[i % colors.length],
          }}
        />
      ))}
    </span>
  );
}
