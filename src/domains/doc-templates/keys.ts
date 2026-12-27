import { readableTitle } from "@/domains/logic/recall-pattern";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";

/**
 * Tag keys (P3 spec 29): `{{answer.full_name}}` names a question by a key
 * made from its title. Keys are saved on the form (forms.document_tag_keys,
 * question id → key) the first time a template is saved, so a title
 * changed later keeps its key; a question added later gets one from its
 * title until a template is saved again. Owners can rename a key.
 */

export const KEY_PATTERN = /^[a-z][a-z0-9_]{0,39}$/;

export type SavedKeys = Record<string, string>;

/** "Full name" → full_name; "What's your e-mail?" → what_s_your_e_mail. */
export function keyFromTitle(title: string): string {
  const ascii = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40)
    .replace(/_+$/g, "");
  if (!ascii) return "question";
  return /^[a-z]/.test(ascii) ? ascii : `q_${ascii}`.slice(0, 40);
}

/** Questions that take an answer, in form order. */
export function answerQuestions(schema: FormSchemaV1): QuestionV1[] {
  return [...schema.questions]
    .filter((q) => !NON_ANSWERABLE_TYPES.has(q.type) && !q.type.startsWith("jump_to_"))
    .sort((a, b) => a.order - b.order);
}

/**
 * Every answer question's key: its saved one, else one from its title,
 * made unique (full_name, full_name_2…). Saved keys are kept as they
 * are, even when they no longer match the title.
 */
export function tagKeys(
  schema: FormSchemaV1,
  saved: SavedKeys = {},
): Map<string, string> {
  const keys = new Map<string, string>();
  const taken = new Set<string>();
  const questions = answerQuestions(schema);
  for (const q of questions) {
    const key = saved[q.id];
    if (key && KEY_PATTERN.test(key) && !taken.has(key)) {
      keys.set(q.id, key);
      taken.add(key);
    }
  }
  for (const q of questions) {
    if (keys.has(q.id)) continue;
    const base = keyFromTitle(q.label);
    let key = base;
    for (let n = 2; taken.has(key); n++) key = `${base.slice(0, 36)}_${n}`;
    keys.set(q.id, key);
    taken.add(key);
  }
  return keys;
}

/** The keys to save: every current question's, saved or new. */
export function freezeKeys(schema: FormSchemaV1, saved: SavedKeys = {}): SavedKeys {
  const out: SavedKeys = { ...saved };
  for (const [id, key] of tagKeys(schema, saved)) out[id] = key;
  return out;
}

export type TagEntry = { tag: string; label: string; group: TagGroup };
export type TagGroup =
  "Answers" | "Response" | "Hidden fields" | "Scores and calculations" | "Signing";

export const BUILT_IN_TAGS: TagEntry[] = [
  { tag: "response.number", label: "Number", group: "Response" },
  { tag: "response.date", label: "Date", group: "Response" },
  { tag: "form.title", label: "Form title", group: "Response" },
  { tag: "workspace.name", label: "Workspace name", group: "Response" },
];

/** Signing fields for spec 28: boxes where signatures go later. */
export const SIGNING_TAGS: TagEntry[] = [
  { tag: "sign.signer1", label: "Signer 1 signs", group: "Signing" },
  { tag: "sign.signer2", label: "Signer 2 signs", group: "Signing" },
  { tag: "initials.signer1", label: "Signer 1 initials", group: "Signing" },
  { tag: "date_signed.signer1", label: "Date signer 1 signed", group: "Signing" },
];

/** Every tag a template on this form can use, for the tags panel. */
export function tagCatalog(schema: FormSchemaV1, saved: SavedKeys = {}): TagEntry[] {
  const keys = tagKeys(schema, saved);
  const answers: TagEntry[] = answerQuestions(schema).map((q) => ({
    tag: `answer.${keys.get(q.id)}`,
    label: readableTitle(q.label, schema.questions, "Untitled question"),
    group: "Answers",
  }));
  const hidden: TagEntry[] = (schema.hiddenFields ?? []).map((h) => ({
    tag: `hidden.${h.name}`,
    label: h.name,
    group: "Hidden fields",
  }));
  const seen = new Set<string>();
  const calc: TagEntry[] = [];
  for (const c of schema.calculations ?? []) {
    if (seen.has(c.name)) continue;
    seen.add(c.name);
    calc.push({ tag: `calc.${c.name}`, label: c.name, group: "Scores and calculations" });
  }
  for (const v of schema.variables ?? []) {
    if (seen.has(v.name)) continue;
    seen.add(v.name);
    calc.push({
      tag: `calc.${v.name}`,
      label: v.description?.trim() || v.name,
      group: "Scores and calculations",
    });
  }
  return [...answers, ...BUILT_IN_TAGS, ...hidden, ...calc];
}

/** The value tags a template may use (signing tags are always allowed). */
export function knownTags(schema: FormSchemaV1, saved: SavedKeys = {}): string[] {
  return tagCatalog(schema, saved).map((t) => t.tag);
}

/**
 * Puts one value path for another inside a template's tags (plain, in a
 * format, or after #if/#unless/#each): renaming a key, or the editor's
 * "Use answer.phone" fix.
 */
export function replaceTagPath(text: string, from: string, to: string): string {
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const inTag = new RegExp(
    `(\\{\\{[^}]*?)(?<![A-Za-z0-9_.])${escaped}(?![A-Za-z0-9_.])`,
    "g",
  );
  let out = text;
  // A tag can't use one path twice, but repeat until nothing changes.
  for (let i = 0; i < 5; i++) {
    const next = out.replace(inTag, `$1${to}`);
    if (next === out) break;
    out = next;
  }
  return out;
}

/** Renames a key in a template's text: `answer.old` becomes `answer.new`. */
export function renameInTemplate(text: string, from: string, to: string): string {
  return replaceTagPath(text, `answer.${from}`, `answer.${to}`);
}
