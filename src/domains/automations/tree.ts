/**
 * Walking an automation's steps (P3 spec 27). Steps are a list; an
 * If / else step holds two more lists (`yes` and `no`), nested up to 3
 * levels. A run remembers the id of the step it's on; these functions
 * find the step and the one after it. Pure: no database, no network.
 */

export type TreeStep = {
  id: string;
  kind: string;
  branches?: { yes: TreeStep[]; no: TreeStep[] };
};

/** Every step, depth first, with the list it sits in and its parents. */
export function flatten<T extends TreeStep>(
  steps: T[],
  parents: { step: T; branch: "yes" | "no" }[] = [],
): { step: T; parents: { step: T; branch: "yes" | "no" }[] }[] {
  const out: { step: T; parents: { step: T; branch: "yes" | "no" }[] }[] = [];
  for (const step of steps) {
    out.push({ step, parents });
    if (step.branches) {
      for (const branch of ["yes", "no"] as const) {
        out.push(
          ...flatten(step.branches[branch] as T[], [...parents, { step, branch }]),
        );
      }
    }
  }
  return out;
}

export function findStep<T extends TreeStep>(steps: T[], id: string): T | null {
  return flatten(steps).find((e) => e.step.id === id)?.step ?? null;
}

/** The list a step sits in. */
function listOf<T extends TreeStep>(steps: T[], id: string): T[] | null {
  if (steps.some((s) => s.id === id)) return steps;
  for (const s of steps) {
    if (!s.branches) continue;
    for (const branch of ["yes", "no"] as const) {
      const found = listOf(s.branches[branch] as T[], id);
      if (found) return found;
    }
  }
  return null;
}

/** The If / else step whose branch holds the list with `id`. */
function parentOf<T extends TreeStep>(steps: T[], id: string): T | null {
  const entry = flatten(steps).find((e) => e.step.id === id);
  return entry?.parents.at(-1)?.step ?? null;
}

/**
 * The step after `id`. For an If / else, `branch` says which way it
 * went: the first step of that branch, or (an empty branch) the step
 * after the If / else. At the end of a branch, the step after its If /
 * else. Null at the end of the automation.
 */
export function nextStep<T extends TreeStep>(
  steps: T[],
  id: string | null,
  branch?: "yes" | "no",
): T | null {
  if (id === null) return steps[0] ?? null;
  const current = findStep(steps, id);
  if (!current) return null;
  if (current.branches && branch) {
    const first = (current.branches[branch] as T[])[0];
    if (first) return first;
  }
  let at: string = id;
  for (;;) {
    const list = listOf(steps, at);
    if (!list) return null;
    const i = list.findIndex((s) => s.id === at);
    if (i >= 0 && i + 1 < list.length) return list[i + 1];
    const parent = parentOf(steps, at);
    if (!parent) return null;
    at = parent.id;
  }
}

/** Steps that come before `id` on any path to it (for the tag picker). */
export function stepsAbove<T extends TreeStep>(steps: T[], id: string): T[] {
  const above: T[] = [];
  const walk = (list: T[]): boolean => {
    for (const s of list) {
      if (s.id === id) return true;
      above.push(s);
      if (s.branches) {
        const mark = above.length;
        for (const branch of ["yes", "no"] as const) {
          if (walk(s.branches[branch] as T[])) return true;
          above.length = mark;
        }
      }
    }
    return false;
  };
  return walk(steps) ? above : [];
}

/** How deep the If / else steps go (1 for an If / else with no nesting). */
export function nesting(steps: TreeStep[]): number {
  let deepest = 0;
  for (const s of steps) {
    if (!s.branches) continue;
    deepest = Math.max(
      deepest,
      1 + Math.max(nesting(s.branches.yes), nesting(s.branches.no)),
    );
  }
  return deepest;
}

/** How many steps in all (an If / else counts as one, plus its branches). */
export function countSteps(steps: TreeStep[]): number {
  return flatten(steps).length;
}

/** The steps' numbers as the builder shows them: 1, 2, 3 … depth first. */
export function numbering(steps: TreeStep[]): Map<string, number> {
  const map = new Map<string, number>();
  let n = 0;
  for (const { step } of flatten(steps)) {
    if (step.kind === "if_else") continue;
    n += 1;
    map.set(step.id, n);
  }
  return map;
}

/**
 * Gives every step the id its place shows: `step1`, `step2` … for
 * steps, `if1`, `if2` … for If / else, so `{{step4.document_link}}`
 * always means the step numbered 4. Run after any insert, move or
 * delete; tags and references to old ids are rewritten to match.
 */
export function renumber<T extends TreeStep>(steps: T[]): T[] {
  return renumberMap(steps).steps;
}

/** renumber, with each old id's new one. */
export function renumberMap<T extends TreeStep>(
  steps: T[],
): { steps: T[]; ids: Map<string, string> } {
  const ids = new Map<string, string>();
  let n = 0;
  let m = 0;
  for (const { step } of flatten(steps)) {
    if (step.kind === "if_else") {
      m += 1;
      ids.set(step.id, `if${m}`);
    } else {
      n += 1;
      ids.set(step.id, `step${n}`);
    }
  }
  // One pass, each match looked up in the old → new map, so step2 →
  // step3 and step3 → step4 never clash. A `stepId` value is a
  // reference too (an If / else on a step's outcome), and so is each
  // id in an email's `attach`.
  const rewrite = (value: unknown, key = ""): unknown => {
    if (typeof value === "string") {
      if ((key === "stepId" || key === "attach") && ids.has(value)) return ids.get(value);
      return value.replace(/\{\{\s*(step\d+|if\d+)\./g, (whole, id: string) =>
        ids.has(id) ? whole.replace(id, ids.get(id)!) : whole,
      );
    }
    if (Array.isArray(value)) return value.map((v) => rewrite(v, key));
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value).map(([k, v]) => [k, k === "branches" ? v : rewrite(v, k)]),
      );
    }
    return value;
  };
  const walk = (list: T[]): T[] =>
    list.map((s) => {
      const { branches, ...rest } = s;
      const next = rewrite(rest) as T;
      next.id = ids.get(s.id)!;
      if (branches) {
        next.branches = { yes: walk(branches.yes as T[]), no: walk(branches.no as T[]) };
      }
      return next;
    });
  return { steps: walk(steps), ids };
}
