import { nanoid } from "nanoid";
import type { Condition, RuleV1 } from "@/domains/forms/schema/logic-model";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { allRules } from "@/domains/forms/references";

/** Changes the flow map makes to the form. Rules land in `rules`, the
 * same list the list builder and the Logic panel edit. */

export type JumpTarget = { kind: "question" | "ending"; id: string };

/**
 * A new jump after `questionId` (drag to connect). `answer` is the answer
 * it's for, on a choice question; null means any answer ("Any other
 * answer" on a choice question). Rules run top to bottom and the first
 * match wins, so a rule for any answer goes after the others.
 */
export function addJump(
  schema: FormSchemaV1,
  questionId: string,
  target: JumpTarget,
  answer: { value: string | boolean } | null,
): { schema: FormSchemaV1; ruleId: string } {
  const question = schema.questions.find((q) => q.id === questionId);
  const when: Condition | undefined = answer
    ? {
        type: "compare",
        left: { type: "answer", questionId },
        op: question?.type === "multi_select" ? "contains" : "eq",
        right: { type: "literal", value: answer.value },
      }
    : undefined;
  const rule: RuleV1 = {
    id: `rule_${nanoid(8)}`,
    on: { event: "question_answered", questionId },
    ...(when ? { when } : {}),
    then: [
      target.kind === "question"
        ? { type: "jump_to_question", questionId: target.id }
        : { type: "jump_to_ending", endingId: target.id },
    ],
  };
  return {
    schema: { ...schema, logic: [], rules: [...allRules(schema), rule] },
    ruleId: rule.id,
  };
}

/** A node moved by hand: its position is kept; the question order isn't
 * touched. */
export function withPositions(
  schema: FormSchemaV1,
  moved: Record<string, { x: number; y: number }>,
): FormSchemaV1 {
  // Only nodes the form still has: a deleted question's spot goes.
  const live = new Set([
    ...schema.questions.map((q) => q.id),
    ...schema.endings.map((e) => e.id),
  ]);
  const positions: Record<string, { x: number; y: number }> = {};
  for (const [id, p] of Object.entries(schema.mapLayout?.positions ?? {})) {
    if (live.has(id)) positions[id] = p;
  }
  for (const [id, p] of Object.entries(moved)) {
    if (!live.has(id)) continue;
    positions[id] = { x: Math.round(p.x), y: Math.round(p.y) };
  }
  return { ...schema, mapLayout: { positions, updatedAt: new Date().toISOString() } };
}

/** "Tidy up": every node goes back to the automatic layout. */
export function withoutPositions(schema: FormSchemaV1): FormSchemaV1 {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { mapLayout, ...rest } = schema;
  return rest;
}
