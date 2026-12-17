import type { DependentV1, FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { dependentOf, PLACES_LEVELS } from "./model";

/**
 * Dependent dropdowns (P3 spec 57) in the builder, the pure part:
 * adding a chain (one dropdown per level, already linked) and the
 * "level N" tags in the question list.
 */

export type ChainSource =
  | { source: "places"; levels: 2 | 3 }
  | { source: "list"; listId: string; levels: string[] };

/** One dropdown per level, each depending on the one before. `make`
 * gives a new dropdown question (the builder's own factory). */
export function chainQuestions(
  chain: ChainSource,
  make: (order: number) => QuestionV1,
  order: number,
): QuestionV1[] {
  const names =
    chain.source === "places"
      ? PLACES_LEVELS.slice(0, chain.levels).map((n) =>
          n === "State or region" ? "State" : n,
        )
      : chain.levels;
  const out: QuestionV1[] = [];
  names.forEach((name, i) => {
    const base = make(order + i);
    if (base.type !== "dropdown") throw new Error("A dropdown is needed.");
    const dependent: DependentV1 = {
      source: chain.source,
      ...(chain.source === "list" ? { listId: chain.listId } : {}),
      level: i + 1,
      ...(i > 0 ? { parentQuestionId: out[i - 1].id } : {}),
      ...(chain.source === "places" && i === 0 ? { places: { cities: 15000 } } : {}),
    };
    out.push({
      ...base,
      label: name,
      settings: { ...base.settings, options: [], placeholder: undefined, dependent },
    } as QuestionV1);
  });
  return out;
}

/** "level 2" for each dependent question. */
export function levelTags(schema: Pick<FormSchemaV1, "questions">): Map<string, string> {
  const tags = new Map<string, string>();
  for (const q of schema.questions) {
    const dep = dependentOf(q);
    if (dep) tags.set(q.id, `level ${dep.level}`);
  }
  return tags;
}

/** The earlier questions a level can depend on: dependent dropdowns of
 * the same list (or Places) one level up. */
export function parentCandidates(
  schema: Pick<FormSchemaV1, "questions">,
  question: QuestionV1,
  dep: DependentV1,
): QuestionV1[] {
  const at = schema.questions.findIndex((q) => q.id === question.id);
  return schema.questions.slice(0, Math.max(0, at)).filter((q) => {
    const d = dependentOf(q);
    return (
      !!d &&
      d.source === dep.source &&
      d.listId === dep.listId &&
      d.level === dep.level - 1
    );
  });
}

/** Turning a list or Places on for an ordinary dropdown (or off again). */
export function withDependent(
  question: Extract<QuestionV1, { type: "dropdown" }>,
  dependent: DependentV1 | null,
): QuestionV1 {
  const { dependent: _old, ...settings } = question.settings;
  void _old;
  if (!dependent) {
    return {
      ...question,
      settings: {
        ...settings,
        options: settings.options.length
          ? settings.options
          : [
              { id: `o_${question.id}_1`, label: "Option 1" },
              { id: `o_${question.id}_2`, label: "Option 2" },
            ],
      },
    };
  }
  return { ...question, settings: { ...settings, dependent } };
}
