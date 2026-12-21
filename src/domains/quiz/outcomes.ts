import type {
  FormSchemaV1,
  OutcomeV1,
  OutcomesV1,
  QuestionV1,
} from "@/domains/forms/schema/v1";
import { seededShuffle } from "@/domains/logic/random";

/**
 * Outcome quizzes (P3 spec 56): "Which one are you?" Answers add points
 * to one or more outcomes; the highest total wins, a tie-break settles
 * ties, and the winner's ending opens. Pure, so the logic engine (in the
 * browser and on the server), the builder's "Test the scoring" and the
 * "Recalculate outcomes" job all score the same way. The server's result
 * is the one saved.
 */

export const MAX_OUTCOMES = 12;
export const MIN_OUTCOMES = 2;
export const MAX_POINTS_QUESTIONS = 150;
export const POINTS_MIN = -5;
export const POINTS_MAX = 10;
export const OUTCOME_WEIGHTS = [1, 2, 3] as const;
/** Days the outcomes are kept after switching back to right/wrong. */
export const OUTCOMES_KEPT_DAYS = 30;

export const OUTCOME_QUIZ_LOCKED = "Outcome quizzes are on Starter and up.";
export const NO_CLEAR_OUTCOME = "No clear outcome";

/** Question types whose answers can give points. */
export const POINTS_TYPES = new Set<QuestionV1["type"]>([
  "single_select",
  "multi_select",
  "dropdown",
  "yes_no",
  "rating",
  "opinion_scale",
]);

/** The form's outcome scoring, when it's on. */
export function outcomesOf(
  schema: Pick<FormSchemaV1, "outcomes">,
): (OutcomesV1 & { list: OutcomeV1[] }) | null {
  const outcomes = schema.outcomes;
  return outcomes?.on && outcomes.list.length > 0 ? outcomes : null;
}

/** The outcome whose ending this is, while outcome scoring is on. */
export function outcomeOfEnding(
  schema: Pick<FormSchemaV1, "outcomes">,
  endingId: string,
): OutcomeV1 | null {
  return outcomesOf(schema)?.list.find((o) => o.endingId === endingId) ?? null;
}

/**
 * An ending's title as the builder lists it: an outcome's ending says
 * which outcome it is ("You're Outcome A"), so two outcome endings never
 * read the same "You're [outcome]" (round-two retest).
 */
export function endingTitleFor(
  schema: Pick<FormSchemaV1, "outcomes">,
  ending: { id: string; title: string },
): string {
  const outcome = outcomeOfEnding(schema, ending.id);
  if (!outcome) return ending.title;
  return ending.title.replace(
    /\{\{\s*outcome\s*\}\}/g,
    outcome.label.trim() || "this outcome",
  );
}

/** Outcomes that take part in scoring (hidden ones only keep old responses). */
export function activeOutcomes(outcomes: Pick<OutcomesV1, "list">): OutcomeV1[] {
  return outcomes.list.filter((o) => !o.hidden);
}

/** The answers a question can give points for: its options, yes and no,
 * or each value of a rating or scale. */
export function pointAnswers(question: QuestionV1): { value: string; label: string }[] {
  switch (question.type) {
    case "single_select":
    case "multi_select":
    case "dropdown":
      return question.settings.options.map((o) => ({ value: o.id, label: o.label }));
    case "yes_no":
      return [
        { value: "yes", label: question.settings.yesLabel || "Yes" },
        { value: "no", label: question.settings.noLabel || "No" },
      ];
    case "rating":
      return Array.from({ length: question.settings.scale }, (_, i) => ({
        value: String(i + 1),
        label: `${i + 1}`,
      }));
    case "opinion_scale": {
      const { min, max } = question.settings;
      return Array.from({ length: max - min + 1 }, (_, i) => ({
        value: String(min + i),
        label: `${min + i}`,
      }));
    }
    default:
      return [];
  }
}

/** The answer's keys into `outcomePoints`. "Other" answers give nothing. */
export function answerKeys(question: QuestionV1, answer: unknown): string[] {
  if (answer === undefined || answer === null) return [];
  switch (question.type) {
    case "single_select":
    case "dropdown":
    case "multi_select":
      return (Array.isArray(answer) ? answer : [answer]).filter(
        (v): v is string => typeof v === "string",
      );
    case "yes_no":
      return typeof answer === "boolean" ? [answer ? "yes" : "no"] : [];
    case "rating":
    case "opinion_scale":
      return typeof answer === "number" && Number.isInteger(answer)
        ? [String(answer)]
        : [];
    default:
      return [];
  }
}

/** A question's weight on an outcome quiz: 1, 2 or 3. */
export function outcomeWeight(question: Pick<QuestionV1, "weight">): number {
  const w = question.weight ?? 1;
  return w === 2 || w === 3 ? w : 1;
}

export function givesPoints(question: QuestionV1): boolean {
  return (
    POINTS_TYPES.has(question.type) &&
    Object.values(question.outcomePoints ?? {}).some((byOutcome) =>
      Object.values(byOutcome).some((p) => p !== 0),
    )
  );
}

/** The points one answer to one question gives, by outcome id. */
export function questionPoints(
  question: QuestionV1,
  answer: unknown,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!POINTS_TYPES.has(question.type) || !question.outcomePoints) return out;
  const weight = outcomeWeight(question);
  for (const key of answerKeys(question, answer)) {
    for (const [outcomeId, points] of Object.entries(question.outcomePoints[key] ?? {})) {
      out[outcomeId] = (out[outcomeId] ?? 0) + points * weight;
    }
  }
  return out;
}

/** Running totals as questions are left (only the questions actually
 * shown and answered count). */
export type OutcomeTally = {
  totals: Record<string, number>;
  /** Points from the deciding question, for its tie-break. */
  deciding: Record<string, number>;
};

export function emptyTally(): OutcomeTally {
  return { totals: {}, deciding: {} };
}

export function addToTally(
  tally: OutcomeTally,
  outcomes: Pick<OutcomesV1, "decidingQuestionId">,
  question: QuestionV1,
  answer: unknown,
): void {
  const points = questionPoints(question, answer);
  for (const [id, p] of Object.entries(points)) {
    tally.totals[id] = (tally.totals[id] ?? 0) + p;
    if (question.id === outcomes.decidingQuestionId) {
      tally.deciding[id] = (tally.deciding[id] ?? 0) + p;
    }
  }
}

export type OutcomeResult = {
  /** The winner; null under the "No clear outcome" minimum. */
  outcomeId: string | null;
  key: string | null;
  label: string;
  /** Points by outcome key, every active outcome (0 when none). */
  points: Record<string, number>;
  /** Two or more outcomes had the top total. */
  tie: boolean;
  /** "Show all tied outcomes": the other tied outcomes' ids. */
  alsoIds: string[];
  /** The ending it opens, if it has one. */
  endingId: string | null;
  /** How the winner was picked, for "Test the scoring". */
  how: "highest" | "deciding" | "first" | "random" | "all" | "minimum";
};

/** The outcome for a set of totals. `seed` is the response's: "Pick one
 * at random" always gives the same response the same outcome. */
export function decideOutcome(
  outcomes: OutcomesV1,
  tally: OutcomeTally,
  seed: string,
): OutcomeResult | null {
  const active = activeOutcomes(outcomes);
  if (active.length === 0) return null;
  const totalOf = (o: OutcomeV1) => tally.totals[o.id] ?? 0;
  const points = Object.fromEntries(active.map((o) => [o.key, totalOf(o)]));
  const top = Math.max(...active.map(totalOf));
  const tied = active.filter((o) => totalOf(o) === top);
  const result = (
    winner: OutcomeV1,
    how: OutcomeResult["how"],
    alsoIds: string[] = [],
  ): OutcomeResult => ({
    outcomeId: winner.id,
    key: winner.key,
    label: winner.label,
    points,
    tie: tied.length > 1,
    alsoIds,
    endingId: winner.endingId ?? null,
    how,
  });

  if (outcomes.minimum && top < outcomes.minimum.total) {
    return {
      outcomeId: null,
      key: null,
      label: NO_CLEAR_OUTCOME,
      points,
      tie: tied.length > 1,
      alsoIds: [],
      endingId: outcomes.minimum.endingId,
      how: "minimum",
    };
  }
  if (tied.length === 1) return result(tied[0], "highest");
  switch (outcomes.tie) {
    case "first":
      return result(tied[0], "first");
    case "all":
      return result(
        tied[0],
        "all",
        tied.slice(1).map((o) => o.id),
      );
    case "random":
      return result(seededShuffle(tied, `${seed}:outcome`)[0], "random");
    case "deciding":
    default: {
      if (outcomes.decidingQuestionId) {
        const best = Math.max(...tied.map((o) => tally.deciding[o.id] ?? 0));
        const byDeciding = tied.filter((o) => (tally.deciding[o.id] ?? 0) === best);
        if (byDeciding.length < tied.length) return result(byDeciding[0], "deciding");
      }
      return result(tied[0], "first");
    }
  }
}

/** Scores a full set of answers, counting only `visited` questions (the
 * ones on the respondent's path). Used outside the engine: the builder's
 * "Test the scoring" and recalculating saved responses. */
export function scoreOutcomes(
  schema: Pick<FormSchemaV1, "outcomes" | "questions">,
  answers: Record<string, unknown>,
  visited: Iterable<string>,
  seed: string,
): OutcomeResult | null {
  const outcomes = outcomesOf(schema);
  if (!outcomes) return null;
  const byId = new Map(schema.questions.map((q) => [q.id, q]));
  const tally = emptyTally();
  for (const id of visited) {
    const question = byId.get(id);
    if (question) addToTally(tally, outcomes, question, answers[id]);
  }
  return decideOutcome(outcomes, tally, seed);
}

/** The highest total each outcome can reach, by outcome id: each
 * question's best answer for it (every positive option, on a
 * multiple-choice question). */
export function highestPossible(
  schema: Pick<FormSchemaV1, "outcomes" | "questions">,
): Record<string, number> {
  const out: Record<string, number> = {};
  const list = schema.outcomes?.list ?? [];
  for (const outcome of list) out[outcome.id] = 0;
  for (const question of schema.questions) {
    if (!POINTS_TYPES.has(question.type) || !question.outcomePoints) continue;
    const weight = outcomeWeight(question);
    const values = pointAnswers(question).map(
      (a) => question.outcomePoints?.[a.value] ?? {},
    );
    for (const outcome of list) {
      const each = values.map((v) => v[outcome.id] ?? 0);
      const best =
        question.type === "multi_select"
          ? each.filter((p) => p > 0).reduce((a, b) => a + b, 0)
          : Math.max(0, ...each);
      out[outcome.id] += best * weight;
    }
  }
  return out;
}

/** "Planner can only reach 4 points. Respondents will rarely get it."
 * for an outcome whose highest total is under half the biggest. */
export function rareOutcomeWarnings(
  schema: Pick<FormSchemaV1, "outcomes" | "questions">,
): { outcomeId: string; message: string }[] {
  const outcomes = schema.outcomes;
  if (!outcomes) return [];
  const highest = highestPossible(schema);
  const active = activeOutcomes(outcomes);
  const biggest = Math.max(0, ...active.map((o) => highest[o.id] ?? 0));
  if (biggest === 0) return [];
  return active
    .filter((o) => (highest[o.id] ?? 0) < biggest / 2)
    .map((o) => ({
      outcomeId: o.id,
      message: `${shortName(o.label)} can only reach ${highest[o.id] ?? 0} ${
        highest[o.id] === 1 ? "point" : "points"
      }. Respondents will rarely get it.`,
    }));
}

/** "The Explorer" → "Explorer", for short mentions. */
export function shortName(label: string): string {
  return label.replace(/^the\s+/i, "").trim() || label;
}

/** A key from a name: "The Explorer" → "explorer". */
export function keyFromLabel(
  label: string,
  taken: ReadonlySet<string> = new Set(),
): string {
  const base =
    shortName(label)
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 36) || "outcome";
  let key = base === "none" ? "none_1" : base;
  for (let n = 2; taken.has(key); n += 1) key = `${base}_${n}`;
  return key;
}

/**
 * What decides outcomes, as text: outcomes, their points, weights and
 * tie-break settings. Saved with each response's outcome, so analytics
 * can say how many responses were scored with older points.
 */
export function scoringFingerprint(
  schema: Pick<FormSchemaV1, "outcomes" | "questions">,
): string {
  const outcomes = outcomesOf(schema);
  if (!outcomes) return "";
  const parts = {
    list: outcomes.list.map((o) => [o.id, o.key, !!o.hidden]),
    tie: outcomes.tie,
    deciding: outcomes.decidingQuestionId ?? null,
    minimum: outcomes.minimum?.total ?? null,
    points: schema.questions
      .filter((q) => POINTS_TYPES.has(q.type) && q.outcomePoints)
      .map((q) => [q.id, outcomeWeight(q), sortedPoints(q.outcomePoints!)]),
  };
  return fnv(JSON.stringify(parts));
}

function sortedPoints(points: Record<string, Record<string, number>>) {
  return Object.keys(points)
    .sort()
    .map((answer) => [
      answer,
      Object.entries(points[answer])
        .filter(([, p]) => p !== 0)
        .sort(([a], [b]) => a.localeCompare(b)),
    ]);
}

/** 64-bit FNV-1a, as 16 hex characters. */
function fnv(text: string): string {
  let h = BigInt("0xcbf29ce484222325");
  const prime = BigInt("0x100000001b3");
  const mask = BigInt("0xffffffffffffffff");
  for (let i = 0; i < text.length; i += 1) {
    h ^= BigInt(text.charCodeAt(i));
    h = (h * prime) & mask;
  }
  return h.toString(16).padStart(16, "0");
}

/** "Show how you scored": each outcome's share of the respondent's
 * total, in list order of size. Negative totals count as 0. */
export function scoreBars(
  outcomes: Pick<OutcomesV1, "list">,
  points: Record<string, number>,
): { outcome: OutcomeV1; percent: number }[] {
  const active = activeOutcomes(outcomes);
  const positive = active.map((o) => Math.max(0, points[o.key] ?? 0));
  const sum = positive.reduce((a, b) => a + b, 0);
  return active
    .map((outcome, i) => ({
      outcome,
      percent: sum === 0 ? 0 : Math.round((positive[i] / sum) * 100),
    }))
    .sort((a, b) => b.percent - a.percent);
}

/** The outcome as the response, exports and payloads carry it. */
export type SavedOutcome = {
  key: string | null;
  label: string;
  points: Record<string, number>;
  tie: boolean;
};

export function savedOutcome(result: OutcomeResult): SavedOutcome {
  return { key: result.key, label: result.label, points: result.points, tie: result.tie };
}

/** The outcome as the respondent's ending gets it: "Show all tied
 * outcomes" also names the others ("You're also The Foodie"). */
export type EndingOutcome = SavedOutcome & { alsoKeys: string[] };

export function endingOutcome(
  schema: Pick<FormSchemaV1, "outcomes">,
  result: OutcomeResult,
): EndingOutcome {
  const keys = new Map((schema.outcomes?.list ?? []).map((o) => [o.id, o.key]));
  return {
    ...savedOutcome(result),
    alsoKeys: result.alsoIds.flatMap((id) => keys.get(id) ?? []),
  };
}

/** The responses page's Outcome filter: each outcome (hidden ones too:
 * old responses have them), and "No clear outcome" when it can happen. */
export function outcomeFilterChoices(
  schema: Pick<FormSchemaV1, "outcomes"> | null | undefined,
): { key: string; label: string }[] {
  const outcomes = schema?.outcomes;
  if (!outcomes?.on || outcomes.list.length === 0) return [];
  return [
    ...outcomes.list.map((o) => ({ key: o.key, label: o.label })),
    ...(outcomes.minimum ? [{ key: "none", label: NO_CLEAR_OUTCOME }] : []),
  ];
}

/** The outcome's label from its key, in a schema (hidden ones too). */
export function outcomeLabel(
  schema: Pick<FormSchemaV1, "outcomes">,
  key: string | null | undefined,
): string {
  if (!key) return NO_CLEAR_OUTCOME;
  return schema.outcomes?.list.find((o) => o.key === key)?.label ?? key;
}

/** Drops points for options and outcomes that no longer exist (option
 * deleted: its points go with it). */
export function prunedPoints(
  question: QuestionV1,
  outcomeIds: ReadonlySet<string>,
): QuestionV1["outcomePoints"] {
  if (!question.outcomePoints) return undefined;
  const answers = new Set(pointAnswers(question).map((a) => a.value));
  const out: NonNullable<QuestionV1["outcomePoints"]> = {};
  for (const [answer, byOutcome] of Object.entries(question.outcomePoints)) {
    if (!answers.has(answer)) continue;
    const kept = Object.fromEntries(
      Object.entries(byOutcome).filter(([id, p]) => outcomeIds.has(id) && p !== 0),
    );
    if (Object.keys(kept).length > 0) out[answer] = kept;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Analytics and shared reports (P3 spec 56): how many got each outcome. */
export type OutcomeChart = {
  /** Scored responses the chart counts. */
  total: number;
  bars: {
    key: string | null;
    label: string;
    emoji: string | null;
    count: number;
    percent: number;
  }[];
};

/** Every outcome (hidden ones only when someone has them), most first. */
export function summarizeOutcomeCounts(
  schema: Pick<FormSchemaV1, "outcomes">,
  rows: readonly { outcome_key: string | null; outcome_points: unknown }[],
): OutcomeChart | null {
  const outcomes = outcomesOf(schema);
  if (!outcomes) return null;
  const scored = rows.filter((r) => r.outcome_points != null);
  const counts = new Map<string | null, number>();
  for (const row of scored)
    counts.set(row.outcome_key, (counts.get(row.outcome_key) ?? 0) + 1);
  const percent = (n: number) =>
    scored.length ? Math.round((n / scored.length) * 100) : 0;
  const bars: OutcomeChart["bars"] = outcomes.list
    .filter((o) => !o.hidden || counts.has(o.key))
    .map((o) => ({
      key: o.key,
      label: o.label,
      emoji: o.emoji ?? null,
      count: counts.get(o.key) ?? 0,
      percent: percent(counts.get(o.key) ?? 0),
    }));
  // Keys an older version had, and "No clear outcome".
  const listed = new Set(outcomes.list.map((o) => o.key));
  for (const [key, count] of counts) {
    if (key !== null && listed.has(key)) continue;
    bars.push({
      key,
      label: key ?? NO_CLEAR_OUTCOME,
      emoji: null,
      count,
      percent: percent(count),
    });
  }
  return { total: scored.length, bars: bars.sort((a, b) => b.count - a.count) };
}
