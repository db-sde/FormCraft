"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import {
  ALL_FULL_MESSAGE,
  activeLimits,
  nothingToPick,
  optionState,
  placesFrom,
  type LimitCounts,
  type OptionState,
} from "@/domains/forms/option-limits";

/**
 * Limits per option on the form (P2 spec 12): "3 left" and "Full" on
 * choices. Counts come with the page and again when a respondent reaches
 * a limited question (at most every 5 seconds). Only a hint: the submit
 * takes the places, and a full option there sends them back here.
 */
export type LimitsState = {
  counts: LimitCounts | null;
  refresh: () => void;
  /** After a 409: these options have this many left now. */
  markFilled: (filled: { questionId: string; optionId: string; left: number }[]) => void;
};

const OptionLimitsContext = createContext<LimitsState | null>(null);

/** The form's answers, for "How many people?" (places this response
 * needs). Provided by the runtimes around their questions. */
export const LimitAnswersContext = createContext<Record<string, unknown>>({});

export function OptionLimitsProvider({
  formId,
  initialCounts,
  controlsRef,
  children,
}: {
  /** For the submit, which lives outside the provider. */
  controlsRef?: React.RefObject<LimitsState | null>;
  /** Null in the builder's preview: counts stay as given. */
  formId: string | null;
  initialCounts: LimitCounts | null;
  children: React.ReactNode;
}) {
  const [counts, setCounts] = useState<LimitCounts | null>(initialCounts);
  // Counts that came with the page are fresh: no need to ask right away.
  const [fetchedAt, setFetchedAt] = useState(() => (initialCounts ? Date.now() : 0));
  // The builder's canvas: counts follow the limits being edited.
  const [given, setGiven] = useState(initialCounts);
  if (!formId && given !== initialCounts) {
    setGiven(initialCounts);
    setCounts(initialCounts);
  }

  const refresh = useCallback(() => {
    if (!formId) return;
    const now = Date.now();
    if (now - fetchedAt < 5_000) return;
    setFetchedAt(now);
    fetch(`/api/responses/limits?formId=${encodeURIComponent(formId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { counts?: LimitCounts } | null) => {
        if (body?.counts) setCounts(body.counts);
      })
      .catch(() => null);
  }, [formId, fetchedAt]);

  const markFilled = useCallback<LimitsState["markFilled"]>((filled) => {
    setCounts((current) => {
      const next: LimitCounts = { ...(current ?? {}) };
      for (const f of filled) {
        next[f.questionId] = { ...(next[f.questionId] ?? {}), [f.optionId]: f.left };
      }
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ counts, refresh, markFilled }),
    [counts, refresh, markFilled],
  );
  useEffect(() => {
    if (controlsRef) controlsRef.current = value;
  }, [controlsRef, value]);
  return (
    <OptionLimitsContext.Provider value={value}>{children}</OptionLimitsContext.Provider>
  );
}

export function useOptionLimitsControls() {
  return useContext(OptionLimitsContext);
}

const FREE: OptionState = { full: false, hidden: false, leftLabel: null };

/**
 * How each option of this question shows. Reaching the question reads
 * the counts again.
 */
export function useOptionStates(question: QuestionV1): {
  stateOf: (optionId: string) => OptionState;
  /** Places this response takes per option (from "How many people?"). */
  needed: number;
} {
  const limits = useContext(OptionLimitsContext);
  const answers = useContext(LimitAnswersContext);
  const active = activeLimits(question);
  const needed = active ? placesFrom(active, answers) : 1;
  const refresh = limits?.refresh;
  const limited = active !== null;
  useEffect(() => {
    if (limited) refresh?.();
    // Once per question reached, not on every change of the counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question.id, limited]);
  const counts = limits?.counts ?? null;
  const stateOf = useCallback(
    (optionId: string) =>
      active ? optionState(question, optionId, counts, needed) : FREE,
    [active, question, counts, needed],
  );
  return { stateOf, needed };
}

/** "All places are taken." on a question with nothing left to pick
 * (bug list HF-89): every option full, or hidden because it is. */
export function AllPlacesTaken({ question }: { question: QuestionV1 }) {
  const limits = useContext(OptionLimitsContext);
  const answers = useContext(LimitAnswersContext);
  const active = activeLimits(question);
  if (!active || !limits?.counts) return null;
  if (!nothingToPick(question, limits.counts, placesFrom(active, answers))) return null;
  return (
    <p role="status" className="text-[15px] font-semibold text-(--st-text)">
      {ALL_FULL_MESSAGE}
      {(active.allFull === "open" || !question.required) && (
        <span className="block text-[14px] font-normal text-(--st-muted)">
          You can carry on without picking one.
        </span>
      )}
    </p>
  );
}
