import { nanoid } from "nanoid";
import type {
  EndingV1,
  FormSchemaV1,
  OutcomeV1,
  OutcomesV1,
  QuestionV1,
} from "@/domains/forms/schema/v1";
import {
  activeOutcomes,
  keyFromLabel,
  MAX_OUTCOMES,
  OUTCOMES_KEPT_DAYS,
  POINTS_MAX,
  POINTS_MIN,
  pointAnswers,
  POINTS_TYPES,
  prunedPoints,
} from "./outcomes";
import { canDeleteEnding, removeEnding } from "@/domains/forms/builder";
import { removeEndingReferences } from "@/domains/forms/references";

/**
 * Editing an outcome quiz in the builder (P3 spec 56): pure changes to
 * the draft schema, so the builder and the tests share them.
 */

/** Each new outcome opens its own ending, which names it. */
export const OUTCOME_ENDING_TITLE = "You're {{outcome}}";
export const OUTCOME_ENDING_TEXT = "{{outcome.description}}";

const STARTERS: { label: string; emoji: string }[] = [
  { label: "Outcome A", emoji: "🧭" },
  { label: "Outcome B", emoji: "🌴" },
];

function outcomeEnding(): EndingV1 {
  return {
    id: `end_${nanoid(10)}`,
    title: OUTCOME_ENDING_TITLE,
    description: OUTCOME_ENDING_TEXT,
    isDefault: false,
  };
}

/** The outcome with an ending of its own, added to the end of the list. */
export function addOutcome(
  schema: FormSchemaV1,
  label = `Outcome ${(schema.outcomes?.list.length ?? 0) + 1}`,
  emoji?: string,
): FormSchemaV1 {
  const outcomes = schema.outcomes ?? { on: true, list: [], tie: "deciding" as const };
  if (outcomes.list.length >= MAX_OUTCOMES) return schema;
  const ending = outcomeEnding();
  const outcome: OutcomeV1 = {
    id: `out_${nanoid(10)}`,
    key: keyFromLabel(label, new Set(outcomes.list.map((o) => o.key))),
    label,
    ...(emoji ? { emoji } : {}),
    endingId: ending.id,
  };
  return {
    ...schema,
    endings: [...schema.endings, ending],
    outcomes: { ...outcomes, list: [...outcomes.list, outcome] },
  };
}

/** "How this quiz scores". Switching to Outcomes brings back the ones
 * kept from the last 30 days, or starts with two; switching back keeps
 * them (left out of scoring) for 30 days. */
export function setOutcomesOn(
  schema: FormSchemaV1,
  on: boolean,
  now: Date = new Date(),
): FormSchemaV1 {
  const current = schema.outcomes;
  if (!on) {
    if (!current?.on) return schema;
    // The endings it made go too, unless edited (HF-117); switching back
    // makes them again.
    let next: FormSchemaV1 = schema;
    for (const o of current.list) {
      const e = next.endings.find((x) => x.id === o.endingId);
      if (!untouchedOutcomeEnding(e) || !canDeleteEnding(next.endings, e!.id)) continue;
      next = removeEndingReferences(next, e!.id);
      next = { ...next, endings: removeEnding(next.endings, e!.id) };
    }
    return {
      ...next,
      outcomes: { ...current, on: false, offSince: now.toISOString() },
    };
  }
  if (
    current &&
    !current.on &&
    !keptOutcomesExpired(current, now) &&
    current.list.length
  ) {
    const { offSince: _offSince, ...rest } = current;
    void _offSince;
    const missing = current.list.filter(
      (o) => o.endingId && !schema.endings.some((e) => e.id === o.endingId),
    );
    return {
      ...schema,
      endings: [
        ...schema.endings,
        ...missing.map((o) => ({ ...outcomeEnding(), id: o.endingId! })),
      ],
      outcomes: { ...rest, on: true },
    };
  }
  let next: FormSchemaV1 = {
    ...schema,
    outcomes: { on: true, list: [], tie: "deciding", showScores: false },
  };
  for (const s of STARTERS) next = addOutcome(next, s.label, s.emoji);
  return next;
}

/** Outcomes switched off more than 30 days ago are dropped. */
export function keptOutcomesExpired(
  outcomes: OutcomesV1,
  now: Date = new Date(),
): boolean {
  if (outcomes.on || !outcomes.offSince) return false;
  const since = Date.parse(outcomes.offSince);
  return (
    Number.isFinite(since) && now.getTime() - since > OUTCOMES_KEPT_DAYS * 86_400_000
  );
}

export function updateOutcome(
  schema: FormSchemaV1,
  id: string,
  patch: Partial<Omit<OutcomeV1, "id">>,
): FormSchemaV1 {
  const outcomes = schema.outcomes;
  if (!outcomes) return schema;
  return {
    ...schema,
    outcomes: {
      ...outcomes,
      list: outcomes.list.map((o) => (o.id === id ? { ...o, ...patch } : o)),
    },
  };
}

/** Up or down one place: the order is the "listed first" tie-break. */
export function moveOutcome(schema: FormSchemaV1, id: string, by: -1 | 1): FormSchemaV1 {
  const outcomes = schema.outcomes;
  if (!outcomes) return schema;
  const from = outcomes.list.findIndex((o) => o.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= outcomes.list.length) return schema;
  const list = [...outcomes.list];
  [list[from], list[to]] = [list[to], list[from]];
  return { ...schema, outcomes: { ...outcomes, list } };
}

/** An ending made for outcomes and not edited since. */
function untouchedOutcomeEnding(ending: EndingV1 | undefined): boolean {
  return (
    !!ending &&
    !ending.isDefault &&
    ending.title === OUTCOME_ENDING_TITLE &&
    (ending.description ?? "") === OUTCOME_ENDING_TEXT
  );
}

/** "You're {{outcome}}" with the outcome written in, for an ending kept
 * after its outcome is gone (HF-117): never "You're" with nothing. */
function writtenIn(text: string, outcome: OutcomeV1): string {
  return text
    .replaceAll("{{outcome}}", outcome.label)
    .replaceAll("{{outcome.description}}", outcome.description ?? "")
    .replace(/\{\{outcome\.points\.[^}]+\}\}/g, "")
    .trim();
}

/**
 * Deletes an outcome and its points. Its ending (HF-117) is deleted
 * ("delete", unless another outcome uses it) or kept with the outcome's
 * name written in ("keep"). Callers check it has no responses.
 */
export function removeOutcome(
  schema: FormSchemaV1,
  id: string,
  ending: "delete" | "keep" = "keep",
): FormSchemaV1 {
  const outcomes = schema.outcomes;
  if (!outcomes) return schema;
  const gone = outcomes.list.find((o) => o.id === id);
  const list = outcomes.list.filter((o) => o.id !== id);
  const ids = new Set(list.map((o) => o.id));
  const endingId = gone?.endingId;
  const shared = !!endingId && list.some((o) => o.endingId === endingId);
  if (gone && endingId && !shared) {
    if (ending === "delete" && canDeleteEnding(schema.endings, endingId)) {
      schema = removeEndingReferences(schema, endingId);
      schema = { ...schema, endings: removeEnding(schema.endings, endingId) };
    } else {
      schema = {
        ...schema,
        endings: schema.endings.map((e) =>
          e.id === endingId
            ? {
                ...e,
                title: writtenIn(e.title, gone),
                ...(e.description !== undefined
                  ? { description: writtenIn(e.description, gone) }
                  : {}),
              }
            : e,
        ),
      };
    }
  }
  return {
    ...schema,
    questions: schema.questions.map((q) =>
      q.outcomePoints ? ({ ...q, outcomePoints: prunedPoints(q, ids) } as QuestionV1) : q,
    ),
    outcomes: { ...outcomes, list },
  };
}

/** Points kept to whole numbers from −5 to 10; 0 (or empty) is no entry. */
export function clampPoints(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(POINTS_MAX, Math.max(POINTS_MIN, Math.round(value)));
}

/** One cell of the points grid. */
export function setPoints(
  question: QuestionV1,
  answer: string,
  outcomeId: string,
  points: number,
): QuestionV1 {
  const value = clampPoints(points);
  const byAnswer = { ...question.outcomePoints };
  const row = { ...byAnswer[answer] };
  if (value === 0) delete row[outcomeId];
  else row[outcomeId] = value;
  if (Object.keys(row).length) byAnswer[answer] = row;
  else delete byAnswer[answer];
  return {
    ...question,
    outcomePoints: Object.keys(byAnswer).length ? byAnswer : undefined,
  } as QuestionV1;
}

/** "Give each option to one outcome": answer 1 → outcome 1, answer 2 →
 * outcome 2…, 1 point each, round again past the last outcome. Replaces
 * the question's points. */
export function oneOutcomeEach(
  question: QuestionV1,
  outcomes: Pick<OutcomesV1, "list">,
): QuestionV1 {
  const active = activeOutcomes(outcomes);
  if (!active.length || !POINTS_TYPES.has(question.type)) return question;
  const outcomePoints: NonNullable<QuestionV1["outcomePoints"]> = {};
  pointAnswers(question).forEach((answer, i) => {
    outcomePoints[answer.value] = { [active[i % active.length].id]: 1 };
  });
  return { ...question, outcomePoints } as QuestionV1;
}
