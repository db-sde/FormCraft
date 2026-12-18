"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  badgeToast,
  newBadges,
  scoreGame,
  type GameScore,
  type PointsConfig,
} from "@/domains/gamification/points";
import { inkOn } from "@/domains/gamification/prizes";

/**
 * Points and badges while answering (P3 spec 58): a counter at the top
 * of the form ("120 pts") and a small toast at the bottom for 2.5
 * seconds when a badge is earned ("Halfway there · 🏅"). Only for show:
 * the server works the points out again at submit.
 */

type Progress = {
  answers: Record<string, unknown>;
  history: readonly string[];
  done: boolean;
};

export type GameProgressStore = {
  subscribe: (listener: () => void) => () => void;
  get: () => Progress;
  set: (next: Partial<Progress>) => void;
};

export function createGameProgressStore(): GameProgressStore {
  let value: Progress = { answers: {}, history: [], done: false };
  const listeners = new Set<() => void>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get: () => value,
    set(next) {
      value = { ...value, ...next };
      listeners.forEach((l) => l());
    },
  };
}

export function PointsOverlay({
  config,
  schema,
  store,
  primary,
}: {
  config: PointsConfig;
  schema: Pick<FormSchemaV1, "questions">;
  store: GameProgressStore;
  primary: string;
}) {
  const progress = useSyncExternalStore(store.subscribe, store.get, store.get);
  // Every answerable question counts towards the share: the browser
  // doesn't know the path ahead (the server uses the real one).
  const score = useMemo(
    () => scoreGame(schema, config, progress.answers, { finished: false }),
    [schema, config, progress.answers],
  );
  const [toast, setToast] = useState<{ key: number; text: string } | null>(null);

  // A badge earned since the last change shows as a toast.
  useEffect(() => {
    let previous: GameScore = scoreGame(schema, config, store.get().answers, {
      finished: false,
    });
    let key = 0;
    return store.subscribe(() => {
      const next = scoreGame(schema, config, store.get().answers, { finished: false });
      const earned = newBadges(previous, next);
      previous = next;
      const badge = config.badges.find((b) => b.id === earned[earned.length - 1]);
      if (badge) setToast({ key: ++key, text: badgeToast(badge) });
    });
  }, [schema, config, store]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(timer);
  }, [toast]);

  if (progress.done) return null;
  return (
    <>
      {config.on && (
        <div
          data-testid="points-counter"
          aria-label={`${score.points} points`}
          className="pointer-events-none fixed top-3 left-1/2 z-40 -translate-x-1/2 rounded-full px-3.5 py-1 text-[13px] font-bold tabular-nums shadow-sm motion-safe:transition-all"
          style={{ background: primary, color: inkOn(primary) }}
        >
          {score.points} pts
        </div>
      )}
      <div aria-live="polite" className="sr-only">
        {toast ? `Badge earned: ${toast.text}` : ""}
      </div>
      {toast && (
        <div
          key={toast.key}
          data-testid="badge-toast"
          aria-hidden
          className="fc-step-in pointer-events-none fixed bottom-5 left-1/2 z-40 -translate-x-1/2 rounded-full bg-[#17181C] px-4 py-2 text-[14px] font-semibold text-white shadow-lg"
        >
          {toast.text}
        </div>
      )}
    </>
  );
}
