import { NON_ANSWERABLE_TYPES } from "./schema/question-types";

/**
 * The numbers people see next to questions, in the builder, the
 * responses table, the summary and the form itself: only screens that
 * take an answer are numbered. The welcome screen, statements and page
 * breaks have none and don't use one up (bug list HF-59).
 */
export function questionNumbers(
  questions: readonly { id: string; type: string }[],
): Map<string, number> {
  const numbers = new Map<string, number>();
  let counter = 0;
  for (const q of questions) {
    if (!NON_ANSWERABLE_TYPES.has(q.type)) {
      numbers.set(q.id, ++counter);
    }
  }
  return numbers;
}
