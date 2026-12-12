import { parseFormSchema } from "./schema";
import type { FormSchemaV1 } from "./schema/v1";

/**
 * Roughly how many changes the draft has over the live version, for the
 * builder's "2 changes to publish" (P1 spec 10): each question or ending
 * added, removed or edited counts once (hiding one is an edit), and
 * anything else that differs (logic, design, settings) once in all.
 */
export function draftChangeCount(published: unknown, draft: FormSchemaV1): number {
  let live: FormSchemaV1;
  let next: FormSchemaV1;
  try {
    live = parseFormSchema(published);
    next = parseFormSchema(draft);
  } catch {
    return 0;
  }
  const byId = <T extends { id: string }>(items: T[]) =>
    new Map(items.map((i) => [i.id, JSON.stringify(i)]));
  const differ = (a: Map<string, string>, b: Map<string, string>) => {
    let n = 0;
    for (const [id, text] of b) if (a.get(id) !== text) n += 1;
    for (const id of a.keys()) if (!b.has(id)) n += 1;
    return n;
  };
  // Order is part of a question, but moving one shifts the others':
  // compare without it, then count a reorder once.
  const unordered = (s: FormSchemaV1) =>
    byId(s.questions.map((q) => ({ ...q, order: 0 })));
  let count =
    differ(unordered(live), unordered(next)) +
    differ(byId(live.endings), byId(next.endings));
  const order = (s: FormSchemaV1) =>
    [...s.questions]
      .sort((a, b) => a.order - b.order)
      .map((q) => q.id)
      .join();
  if (order(live) !== order(next) && count === 0) count += 1;
  const rest = (s: FormSchemaV1) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { questions, endings, ...others } = s;
    return JSON.stringify(others);
  };
  if (rest(live) !== rest(next)) count += 1;
  return count;
}
