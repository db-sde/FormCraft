import type { FormSchemaV1, OptionLimitsV1, QuestionV1 } from "./schema/v1";

/**
 * Limits per option (P2 spec 12): the rules the builder, the form and
 * the server share. The server takes places at submit (migration 126);
 * what the form shows ("3 left", "Full") is only a hint.
 */

export type LimitedQuestion = Extract<
  QuestionV1,
  { type: "single_select" | "multi_select" | "dropdown" }
>;

export const LIMITABLE_TYPES = new Set(["single_select", "multi_select", "dropdown"]);

/** "Left" shows at 10 or fewer by default. */
export const FEW_LEFT = 10;
export const DEFAULT_HOLD_MINUTES = 15;
export const ALL_FULL_MESSAGE = "All places are taken.";

/** Places left per option, by question: what /api/f/{id}/limits says. */
export type LimitCounts = Record<string, Record<string, number>>;

export function isLimitable(q: QuestionV1): q is LimitedQuestion {
  return LIMITABLE_TYPES.has(q.type);
}

/** The question's limits when they're on and set for at least one of
 * its own options (carried-forward options use the source's ids). */
export function activeLimits(q: QuestionV1): OptionLimitsV1 | null {
  if (!isLimitable(q)) return null;
  const limits = q.settings.limits;
  if (!limits?.enabled) return null;
  const ids = new Set(q.settings.options.map((o) => o.id));
  return Object.keys(limits.max ?? {}).some((id) => ids.has(id)) ? limits : null;
}

export function limitedQuestions(schema: Pick<FormSchemaV1, "questions">) {
  return schema.questions.filter(
    (q): q is LimitedQuestion => isLimitable(q) && activeLimits(q) !== null,
  );
}

/** Every limited option, for the server's option_limits rows. */
export function limitRows(schema: Pick<FormSchemaV1, "questions">) {
  return limitedQuestions(schema).flatMap((q) => {
    const limits = activeLimits(q)!;
    const ids = new Set(q.settings.options.map((o) => o.id));
    return Object.entries(limits.max ?? {})
      .filter(([id, max]) => ids.has(id) && Number.isInteger(max) && max >= 1)
      .map(([o, max]) => ({ q: q.id, o, max, count_from: limits.countFrom ?? null }));
  });
}

/** The places one response takes: the "How many people?" answer, else 1. */
export function placesFrom(
  limits: OptionLimitsV1,
  answers: Record<string, unknown>,
): number {
  const raw = limits.countFrom ? answers[limits.countFrom] : undefined;
  const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(1_000_000, Math.floor(n));
}

/** The option ids an answer picked ("Other" never has a limit). */
export function pickedIds(answer: unknown): string[] {
  if (typeof answer === "string") return answer ? [answer] : [];
  if (Array.isArray(answer))
    return answer.filter((v): v is string => typeof v === "string");
  return [];
}

/**
 * The places a submit asks for: each limited option picked on a question
 * on the path taken, once per option (multiple choice: each ticked one),
 * in a fixed order.
 */
export function placesWanted(
  schema: Pick<FormSchemaV1, "questions">,
  answers: Record<string, unknown>,
  reached: ReadonlySet<string>,
): { q: string; o: string; n: number }[] {
  const items: { q: string; o: string; n: number }[] = [];
  for (const q of limitedQuestions(schema)) {
    if (!reached.has(q.id)) continue;
    const limits = activeLimits(q)!;
    const n = placesFrom(limits, answers);
    for (const o of new Set(pickedIds(answers[q.id]))) {
      if (limits.max?.[o] !== undefined) items.push({ q: q.id, o, n });
    }
  }
  return items.sort((a, b) => (a.q === b.q ? cmp(a.o, b.o) : cmp(a.q, b.q)));
}

function cmp(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export type OptionState = {
  /** Can't be picked (no places left for this response). */
  full: boolean;
  /** Hidden from the list (full, and the owner hides full options). */
  hidden: boolean;
  /** "3 left", or null. */
  leftLabel: string | null;
};

const FREE: OptionState = { full: false, hidden: false, leftLabel: null };

/** How an option shows, from the counts and what this response needs. */
export function optionState(
  q: QuestionV1,
  optionId: string,
  counts: LimitCounts | null | undefined,
  needed = 1,
): OptionState {
  const limits = activeLimits(q);
  const left = counts?.[q.id]?.[optionId];
  if (!limits || left === undefined || limits.max?.[optionId] === undefined) return FREE;
  if (left < Math.max(1, needed)) {
    return { full: true, hidden: limits.whenFull === "hide", leftLabel: null };
  }
  const show = limits.showLeft ?? "few";
  const leftLabel =
    show === "always" || (show === "few" && left <= FEW_LEFT) ? `${left} left` : null;
  return { full: false, hidden: false, leftLabel };
}

/** Every limited option of the question is full and nothing else can be
 * picked (no unlimited option, no "Other"). */
export function everyOptionFull(
  q: QuestionV1,
  counts: LimitCounts | null | undefined,
): boolean {
  const limits = activeLimits(q);
  if (!limits || !counts?.[q.id] || !isLimitable(q)) return false;
  if ("allowOther" in q.settings && q.settings.allowOther) return false;
  return q.settings.options.every(
    (o) => limits.max?.[o.id] !== undefined && (counts[q.id][o.id] ?? 1) < 1,
  );
}

/** The form closes: a question set to close it has every option full. */
export function closedByLimits(
  schema: Pick<FormSchemaV1, "questions">,
  counts: LimitCounts | null | undefined,
): boolean {
  return limitedQuestions(schema).some(
    (q) =>
      (activeLimits(q)!.allFull ?? "close") === "close" && everyOptionFull(q, counts),
  );
}

/** What the respondent reads when an option filled while they answered. */
export function filledMessage(label: string, left: number, needed: number): string {
  const name = label.trim() || "That option";
  if (left > 0 && needed > left) {
    return `Only ${left} ${left === 1 ? "place" : "places"} left for ${name}. Please pick another, or fewer places.`;
  }
  return `${name} just filled up. Please pick another. Your other answers are kept.`;
}
