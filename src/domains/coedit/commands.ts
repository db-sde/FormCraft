import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { withNormalizedRows } from "@/domains/forms/rows";
import { syncCarriedOptions } from "@/domains/forms/options";

/**
 * Co-editing commands (P3 spec 50). The builder still edits a whole
 * schema in memory; what it sends is the difference from the last draft
 * it had from the server, split into parts. Each part has a lock:
 *
 *   q:{id}          a question (the welcome screen is one too)
 *   ending:{id}     an ending
 *   design          the theme
 *   settings:{key}  any other top-level part (meta, logic rules,
 *                   translations, ...), one lock per key
 *
 * Adding, moving and deleting questions and endings are "structure"
 * commands: they take no lock and always merge, applied in the order the
 * server gets them. The server applies a batch onto the stored draft, so
 * Ana moving Question 7 and Ravi editing Question 4 both land.
 */

export type PartKind = "q" | "ending";

export type Command =
  | { target: string; op: "set"; value: unknown }
  | { target: string; op: "unset" }
  | {
      target: "structure";
      op: "add";
      kind: PartKind;
      id: string;
      after: string | null;
      value: unknown;
    }
  | { target: "structure"; op: "delete"; kind: PartKind; id: string }
  | { target: "structure"; op: "move"; kind: PartKind; id: string; after: string | null };

/** The schema keys that aren't settings sections. */
const OWN_KEYS = new Set(["schemaVersion", "questions", "endings", "theme"]);

export const questionTarget = (id: string) => `q:${id}`;
export const endingTarget = (id: string) => `ending:${id}`;
export const DESIGN_TARGET = "design";
export const settingsTarget = (key: string) => `settings:${key}`;

/** Whether `a` and `b` hold the same JSON (key order ignored). */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
    return a === b;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((x, i) => sameJson(x, bb[i]));
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const ak = Object.keys(ao).filter((k) => ao[k] !== undefined);
  const bk = Object.keys(bo).filter((k) => bo[k] !== undefined);
  if (ak.length !== bk.length) return false;
  return ak.every(
    (k) => Object.prototype.hasOwnProperty.call(bo, k) && sameJson(ao[k], bo[k]),
  );
}

/** Ids of `next` (in order) that keep their relative order from `base`:
 * the longest common subsequence. Anything else in both lists moved. */
function stayingIds(base: string[], next: string[]): Set<string> {
  const n = base.length;
  const m = next.length;
  const table: number[][] = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(0),
  );
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i][j] =
        base[i] === next[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const keep = new Set<string>();
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (base[i] === next[j]) {
      keep.add(base[i]);
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) i += 1;
    else j += 1;
  }
  return keep;
}

function withoutOrder(item: object): object {
  return "order" in item ? { ...item, order: 0 } : item;
}

function listCommands(
  kind: PartKind,
  base: { id: string }[],
  next: { id: string }[],
): { structure: Command[]; sets: Command[] } {
  const target = kind === "q" ? questionTarget : endingTarget;
  const baseById = new Map(base.map((x) => [x.id, x]));
  const nextIds = next.map((x) => x.id);
  const nextSet = new Set(nextIds);
  const structure: Command[] = [];
  const sets: Command[] = [];
  for (const item of base) {
    if (!nextSet.has(item.id)) {
      structure.push({ target: "structure", op: "delete", kind, id: item.id });
    }
  }
  const common = base.map((x) => x.id).filter((id) => nextSet.has(id));
  const staying = stayingIds(
    common,
    nextIds.filter((id) => baseById.has(id)),
  );
  next.forEach((item, index) => {
    const after = index === 0 ? null : nextIds[index - 1];
    const before = baseById.get(item.id);
    if (!before) {
      structure.push({
        target: "structure",
        op: "add",
        kind,
        id: item.id,
        after,
        value: item,
      });
      return;
    }
    if (!staying.has(item.id)) {
      structure.push({ target: "structure", op: "move", kind, id: item.id, after });
    }
    // A question's `order` is its place, which moves already say.
    if (!sameJson(withoutOrder(before), withoutOrder(item))) {
      sets.push({ target: target(item.id), op: "set", value: item });
    }
  });
  return { structure, sets };
}

/** The commands that turn `base` into `next`: deletes, adds and moves
 * first (in the new order), then the parts that changed. */
export function diffCommands(base: FormSchemaV1, next: FormSchemaV1): Command[] {
  const questions = listCommands("q", base.questions, next.questions);
  const endings = listCommands("ending", base.endings, next.endings);
  const out: Command[] = [
    ...questions.structure,
    ...endings.structure,
    ...questions.sets,
    ...endings.sets,
  ];
  if (!sameJson(base.theme, next.theme)) {
    out.push({ target: DESIGN_TARGET, op: "set", value: next.theme });
  }
  const b = base as unknown as Record<string, unknown>;
  const n = next as unknown as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(b), ...Object.keys(n)])].filter(
    (k) => !OWN_KEYS.has(k),
  );
  for (const key of keys.sort()) {
    if (sameJson(b[key], n[key])) continue;
    out.push(
      n[key] === undefined
        ? { target: settingsTarget(key), op: "unset" }
        : { target: settingsTarget(key), op: "set", value: n[key] },
    );
  }
  return out;
}

function place<T extends { id: string }>(list: T[], item: T, after: string | null): T[] {
  const rest = list.filter((x) => x.id !== item.id);
  if (after === null) return [item, ...rest];
  const at = rest.findIndex((x) => x.id === after);
  // The one it followed is gone (someone deleted it): it goes last.
  if (at === -1) return [...rest, item];
  return [...rest.slice(0, at + 1), item, ...rest.slice(at + 1)];
}

/**
 * Applies commands onto a schema. Lenient on purpose, since the schema
 * may have moved on since they were made: deleting what's gone, or
 * setting a part someone deleted, does nothing; adding what's there
 * replaces it. The result is normalised as the builder does (rows,
 * carried-forward choices) and still needs the usual validation.
 */
export function applyCommands(schema: FormSchemaV1, commands: Command[]): FormSchemaV1 {
  let questions = [...schema.questions];
  let endings = [...schema.endings];
  let theme = schema.theme;
  const rest: Record<string, unknown> = {
    ...(schema as unknown as Record<string, unknown>),
  };
  for (const c of commands) {
    if (
      c.target === "structure" &&
      (c.op === "add" || c.op === "delete" || c.op === "move")
    ) {
      const isQ = c.kind === "q";
      const list = (isQ ? questions : endings) as { id: string }[];
      let next = list;
      if (c.op === "delete") next = list.filter((x) => x.id !== c.id);
      else if (c.op === "add") {
        next = place(list, { ...(c.value as object), id: c.id }, c.after);
      } else {
        const item = list.find((x) => x.id === c.id);
        if (item) next = place(list, item, c.after);
      }
      if (isQ) questions = next as FormSchemaV1["questions"];
      else endings = next as FormSchemaV1["endings"];
      continue;
    }
    const [kind, ...idParts] = c.target.split(":");
    const id = idParts.join(":");
    if (kind === "q" && c.op === "set") {
      questions = questions.map((q) =>
        q.id === id
          ? ({ ...(c.value as object), id } as FormSchemaV1["questions"][number])
          : q,
      );
    } else if (kind === "ending" && c.op === "set") {
      endings = endings.map((e) =>
        e.id === id
          ? ({ ...(c.value as object), id } as FormSchemaV1["endings"][number])
          : e,
      );
    } else if (c.target === DESIGN_TARGET && c.op === "set") {
      theme = c.value as FormSchemaV1["theme"];
    } else if (kind === "settings" && id && !OWN_KEYS.has(id)) {
      if (c.op === "unset") delete rest[id];
      else if (c.op === "set") rest[id] = c.value;
    }
  }
  questions = questions.map((q, i) => (q.order === i ? q : { ...q, order: i }));
  const merged = { ...rest, questions, endings, theme } as unknown as FormSchemaV1;
  return withNormalizedRows(syncCarriedOptions(merged));
}

/** The draft `local` would be on top of a newer `server` draft: what this
 * browser changed since `base`, applied again. */
export function rebase(
  server: FormSchemaV1,
  base: FormSchemaV1,
  local: FormSchemaV1,
): FormSchemaV1 {
  if (local === base) return server;
  const pending = diffCommands(base, local);
  return pending.length === 0 ? server : applyCommands(server, pending);
}

/** The parts a batch changes and takes locks on (a new question or
 * ending included), and the questions and endings it deletes. */
export function commandTargets(commands: Command[]): {
  targets: string[];
  deleted: string[];
} {
  const targets = new Set<string>();
  const deleted = new Set<string>();
  for (const c of commands) {
    if (c.target !== "structure") targets.add(c.target);
    else if (c.op === "add")
      targets.add(c.kind === "q" ? questionTarget(c.id) : endingTarget(c.id));
    else if (c.op === "delete") {
      deleted.add(c.kind === "q" ? questionTarget(c.id) : endingTarget(c.id));
    }
  }
  return { targets: [...targets], deleted: [...deleted] };
}

/** Parts `next` changes from `current` that aren't structure: for the
 * builder's check against other people's locks. Moves don't count. */
export function editedParts(current: FormSchemaV1, next: FormSchemaV1): string[] {
  if (current === next) return [];
  const { targets, deleted } = commandTargets(diffCommands(current, next));
  return [...targets, ...deleted];
}

/** Drops the commands on given parts (a lock someone else holds): what's
 * left still goes. */
export function withoutTargets(commands: Command[], parts: Set<string>): Command[] {
  return commands.filter((c) => {
    if (!("kind" in c)) return !parts.has(c.target);
    if (c.op === "move") return true;
    return !parts.has(c.kind === "q" ? questionTarget(c.id) : endingTarget(c.id));
  });
}

/** The part a builder selection points at. */
export function selectionTarget(
  selection:
    | { kind: "question"; id: string | undefined }
    | { kind: "ending"; id: string }
    | { kind: "theme" }
    | { kind: string; id?: string },
): string | null {
  if (selection.kind === "question" && selection.id) return questionTarget(selection.id);
  if (selection.kind === "ending" && "id" in selection && selection.id) {
    return endingTarget(selection.id);
  }
  if (selection.kind === "theme") return DESIGN_TARGET;
  if (selection.kind === "logic") return settingsTarget("rules");
  if (selection.kind === "translations") return settingsTarget("translations");
  if (selection.kind === "calculations") return settingsTarget("calculations");
  if (selection.kind === "outcomes") return settingsTarget("outcomes");
  return null;
}
