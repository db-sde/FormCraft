import { z } from "zod";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";
import { hiddenQuestionIds } from "@/domains/forms/hidden-ids";
import { hasAnswer } from "@/domains/logic/validate-answer";

/**
 * Points and badges while answering (P3 spec 58). Points have no money
 * value and can't be spent. The browser shows a running count; the
 * server works them out again from the saved answers at submit and
 * keeps that number (responses.game_points and badges).
 */

export const BADGE_MILESTONES = [
  "first_answer",
  "quarter",
  "half",
  "three_quarters",
  "all_optional",
  "finished",
] as const;
export type BadgeMilestone = (typeof BADGE_MILESTONES)[number];

export const MILESTONE_LABEL: Record<BadgeMilestone, string> = {
  first_answer: "First answer",
  quarter: "25% of the form",
  half: "50% of the form",
  three_quarters: "75% of the form",
  all_optional: "Every optional question",
  finished: "Finished",
};

export const MAX_BADGES = 6;

export const BadgeV1 = z.object({
  id: z.string().regex(/^[a-z0-9_-]{1,40}$/),
  name: z.string().trim().min(1, "Give the badge a name.").max(30),
  /** One emoji (a few code points for flags and skin tones). */
  emoji: z.string().trim().min(1).max(16),
  milestone: z.enum(BADGE_MILESTONES),
  on: z.boolean(),
});
export type BadgeV1 = z.infer<typeof BadgeV1>;

export const PointsConfig = z.object({
  /** Points while answering: a counter at the top of the form. */
  on: z.boolean().default(false),
  perAnswer: z.number().int().min(1).max(100).default(10),
  /** Extra for an optional question answered (on top of perAnswer). */
  optionalBonus: z.number().int().min(0).max(100).default(5),
  finish: z.number().int().min(0).max(500).default(20),
  badges: z
    .array(BadgeV1)
    .max(MAX_BADGES, `Up to ${MAX_BADGES} badges.`)
    .refine((list) => new Set(list.map((b) => b.id)).size === list.length, {
      message: "Two badges share an id.",
    })
    .default([]),
});
export type PointsConfig = z.infer<typeof PointsConfig>;

/** The 4 suggested badges, all off (spec 58). */
export const SUGGESTED_BADGES: BadgeV1[] = [
  { id: "first", name: "First sip", emoji: "🌱", milestone: "first_answer", on: false },
  { id: "half", name: "Halfway there", emoji: "🏅", milestone: "half", on: false },
  {
    id: "thorough",
    name: "Thorough",
    emoji: "🔍",
    milestone: "all_optional",
    on: false,
  },
  { id: "done", name: "Done", emoji: "🏁", milestone: "finished", on: false },
];

export const DEFAULT_POINTS: PointsConfig = {
  on: false,
  perAnswer: 10,
  optionalBonus: 5,
  finish: 20,
  badges: SUGGESTED_BADGES,
};

/** A stored config, or the defaults when there's none or it's broken. */
export function readPointsConfig(raw: unknown): PointsConfig {
  if (!raw || typeof raw !== "object" || Object.keys(raw).length === 0) {
    return DEFAULT_POINTS;
  }
  const parsed = PointsConfig.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_POINTS;
}

/** Whether anything shows to respondents: the counter or a badge. */
export function pointsActive(config: PointsConfig | null | undefined): boolean {
  return !!config && (config.on || config.badges.some((b) => b.on));
}

/** Questions that take an answer and that respondents can see. */
export function answerableQuestions(
  schema: Pick<FormSchemaV1, "questions">,
): QuestionV1[] {
  const hidden = hiddenQuestionIds(schema);
  return [...schema.questions]
    .filter((q) => !NON_ANSWERABLE_TYPES.has(q.type) && !hidden.has(q.id))
    .sort((a, b) => a.order - b.order);
}

export type GameScore = {
  points: number;
  /** Badge ids earned, in the order they were set up. */
  badges: string[];
};

/**
 * Points and badges for a set of answers.
 *
 * - Each answered question gives `perAnswer`; an optional one also gives
 *   `optionalBonus`. Finishing gives `finish`.
 * - `path` is the questions the respondent was shown (the server's walk
 *   at submit; the browser's history while answering). Without it, every
 *   answerable question counts.
 * - Percentage badges (25/50/75%) follow how far through the path they
 *   are: answered questions out of the path's. Finishing reaches 100%.
 * - "Every optional question" needs at least one optional question on
 *   the path, all of them answered.
 * - No timing badges: they push people to rush (spec 58).
 */
export function scoreGame(
  schema: Pick<FormSchemaV1, "questions">,
  config: PointsConfig,
  answers: Record<string, unknown>,
  options: { finished: boolean; path?: readonly string[] },
): GameScore {
  const all = answerableQuestions(schema);
  const onPath = options.path ? new Set(options.path) : null;
  const questions = onPath ? all.filter((q) => onPath.has(q.id)) : all;
  let points = 0;
  let answered = 0;
  let optional = 0;
  let optionalAnswered = 0;
  for (const q of questions) {
    const required = !!(q as { required?: boolean }).required;
    if (!required) optional += 1;
    if (!hasAnswer(q, answers[q.id])) continue;
    answered += 1;
    points += config.perAnswer;
    if (!required) {
      optionalAnswered += 1;
      points += config.optionalBonus;
    }
  }
  if (options.finished) points += config.finish;
  const share = options.finished ? 1 : questions.length ? answered / questions.length : 0;
  const reached: Record<BadgeMilestone, boolean> = {
    first_answer: answered > 0,
    quarter: share >= 0.25,
    half: share >= 0.5,
    three_quarters: share >= 0.75,
    all_optional: optional > 0 && optionalAnswered === optional,
    finished: options.finished,
  };
  return {
    points: config.on ? points : 0,
    badges: config.badges.filter((b) => b.on && reached[b.milestone]).map((b) => b.id),
  };
}

/** Badges newly earned between two scores, for the toast. */
export function newBadges(before: GameScore, after: GameScore): string[] {
  const had = new Set(before.badges);
  return after.badges.filter((id) => !had.has(id));
}

/** "Halfway there · 🏅" */
export function badgeToast(badge: Pick<BadgeV1, "name" | "emoji">): string {
  return `${badge.name} · ${badge.emoji}`;
}

/** Badge names for the responses table and exports: "🏅 Halfway there". */
export function badgeNames(
  config: PointsConfig,
  ids: readonly string[] | null,
): string[] {
  if (!ids?.length) return [];
  return ids.map((id) => {
    const badge = config.badges.find((b) => b.id === id);
    return badge ? `${badge.emoji} ${badge.name}` : id;
  });
}

/** What the ending shows: "You earned 180 points" and the badges won. */
export type EndingGame = {
  /** Null when the points counter is off (badges only). */
  points: number | null;
  badges: { id: string; name: string; emoji: string }[];
};

export function endingGame(config: PointsConfig, score: GameScore): EndingGame {
  return {
    points: config.on ? score.points : null,
    badges: score.badges
      .map((id) => config.badges.find((b) => b.id === id))
      .filter((b): b is BadgeV1 => !!b)
      .map((b) => ({ id: b.id, name: b.name, emoji: b.emoji })),
  };
}
