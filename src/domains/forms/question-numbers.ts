/**
 * The numbers people see next to questions, in the builder, the
 * responses table and the summary: the welcome screen and page breaks
 * have none; everything else (statements too) counts in form order.
 */
export function questionNumbers(
  questions: readonly { id: string; type: string }[],
): Map<string, number> {
  const numbers = new Map<string, number>();
  let counter = 0;
  for (const q of questions) {
    if (q.type !== "welcome_screen" && q.type !== "page_break") {
      numbers.set(q.id, ++counter);
    }
  }
  return numbers;
}
