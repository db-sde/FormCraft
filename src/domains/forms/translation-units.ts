import type { FormSchemaV1, TranslationV1 } from "./schema/v1";
import { questionTextFields } from "./translation-paths";

/**
 * Every line of a form a respondent reads, as one list (P2 spec 10): the
 * translator sends these to the model, the review table lists them, and
 * statuses are worked out per line. A key is stable — built from ids,
 * never positions — so it survives reordering:
 *
 *   meta.title · q.{id}.label · q.{id}.opt.{optionId} · q.{id}.row.{id}
 *   q.{id}.f.{path} · e.{id}.title · email.subject …
 *
 * Confirmation email lines (email.*) aren't in the form's schema; their
 * translations live in form_translations only.
 */
export type TranslationUnit = {
  key: string;
  /** "Form", "Question 3", "Welcome screen", "Ending 1", "Confirmation email". */
  group: string;
  /** "Title", "Choice", "Button"… */
  label: string;
  /** The main-language text. */
  text: string;
  /** The longest a translation should be. Buttons: 24, or the original's
   * own length if longer; longer ones are flagged "Needs a look". */
  max: number;
  /** The longest the form can hold at all; longer isn't used. */
  hard: number;
  kind: "short" | "long" | "button";
};

export type ConfirmationEmailText = {
  subject: string;
  body: string;
  ctaLabel?: string | null;
};

export const BUTTON_MAX = 24;

const LEAF_LABELS: Record<string, string> = {
  otherLabel: "Other",
  otherPlaceholder: "Other placeholder",
  requiredMessage: "Error message",
  text: "Text",
  switchLabel: "Switch",
  leftLabel: "Left label",
  rightLabel: "Right label",
  consentText: "Consent",
  startLabel: "Start label",
  endLabel: "End label",
  entryLabel: "Entry name",
  addLabel: "Add button",
  content: "Notice",
  acknowledgeLabel: "Agreement",
  optInLabel: "Opt-in",
  message: "Error message",
  label: "Label",
  placeholder: "Placeholder",
  title: "Title",
  alt: "Image description",
  buttonLabel: "Button",
};

const LONG_LEAVES = new Set(["content", "text", "consentText", "message"]);

/** The form's own limit for each kind of text (schema/v1.ts). */
const LEAF_MAX: Record<string, number> = {
  otherLabel: 100,
  otherPlaceholder: 200,
  requiredMessage: 120,
  text: 500,
  switchLabel: 80,
  leftLabel: 100,
  rightLabel: 100,
  consentText: 300,
  startLabel: 60,
  endLabel: 60,
  entryLabel: 60,
  addLabel: 60,
  content: 20000,
  acknowledgeLabel: 300,
  optInLabel: 300,
  message: 120,
  label: 200,
  placeholder: 200,
  title: 200,
  alt: 300,
  buttonLabel: 60,
};

function buttonMax(text: string): number {
  return Math.max(BUTTON_MAX, text.length);
}

export function translationUnits(
  schema: FormSchemaV1,
  email?: ConfirmationEmailText | null,
): TranslationUnit[] {
  const units: TranslationUnit[] = [];
  const push = (
    unit: Omit<TranslationUnit, "kind" | "max" | "hard"> & Partial<TranslationUnit>,
  ) => {
    if (!unit.text.trim()) return;
    const max = unit.max ?? 500;
    units.push({ kind: "short", ...unit, max, hard: unit.hard ?? max });
  };
  push({
    key: "meta.title",
    group: "Form",
    label: "Title",
    text: schema.meta.title,
    max: 200,
  });
  push({
    key: "meta.description",
    group: "Form",
    label: "Description",
    text: schema.meta.description ?? "",
    max: 2000,
    kind: "long",
  });
  let n = 0;
  for (const q of [...schema.questions].sort((a, b) => a.order - b.order)) {
    if (q.type === "page_break") continue;
    const group = q.type === "welcome_screen" ? "Welcome screen" : `Question ${++n}`;
    const base = `q.${q.id}`;
    push({
      key: `${base}.label`,
      group,
      label: "Title",
      text: q.label,
      max: 1000,
      kind: "long",
    });
    push({
      key: `${base}.description`,
      group,
      label: "Description",
      text: q.description ?? "",
      max: 2000,
      kind: "long",
    });
    const settings = q.settings as {
      options?: { id: string; label: string }[];
      rows?: { id: string; label: string }[];
      columns?: { id: string; label: string }[];
      placeholder?: string;
      buttonLabel?: string;
      yesLabel?: string;
      noLabel?: string;
    };
    if (settings.placeholder)
      push({
        key: `${base}.placeholder`,
        group,
        label: "Placeholder",
        text: settings.placeholder,
        max: 200,
      });
    for (const field of ["buttonLabel", "yesLabel", "noLabel"] as const) {
      const text = settings[field];
      if (!text) continue;
      push({
        key: `${base}.${field}`,
        group,
        label: field === "buttonLabel" ? "Button" : field === "yesLabel" ? "Yes" : "No",
        text,
        max: buttonMax(text),
        hard: field === "buttonLabel" ? 100 : 50,
        kind: "button",
      });
    }
    for (const o of Array.isArray(settings.options) ? settings.options : [])
      push({
        key: `${base}.opt.${o.id}`,
        group,
        label: "Choice",
        text: o.label,
        max: 500,
      });
    for (const r of Array.isArray(settings.rows) ? settings.rows : [])
      push({ key: `${base}.row.${r.id}`, group, label: "Row", text: r.label, max: 300 });
    for (const c of Array.isArray(settings.columns) ? settings.columns : [])
      push({
        key: `${base}.col.${c.id}`,
        group,
        label: "Column",
        text: c.label,
        max: 300,
      });
    for (const field of questionTextFields(q)) {
      const button = field.leaf === "buttonLabel" || field.leaf === "addLabel";
      const hard = Math.max(LEAF_MAX[field.leaf] ?? 500, field.text.length);
      push({
        key: `${base}.f.${field.path}`,
        group,
        label: LEAF_LABELS[field.leaf] ?? "Text",
        text: field.text,
        max: button ? Math.min(buttonMax(field.text), hard) : hard,
        hard,
        kind: button ? "button" : LONG_LEAVES.has(field.leaf) ? "long" : "short",
      });
    }
  }
  schema.endings.forEach((e, i) => {
    const group = schema.endings.length > 1 ? `Ending ${i + 1}` : "Ending";
    push({ key: `e.${e.id}.title`, group, label: "Title", text: e.title, max: 200 });
    push({
      key: `e.${e.id}.description`,
      group,
      label: "Description",
      text: e.description ?? "",
      max: 2000,
      kind: "long",
    });
    if (e.buttonLabel)
      push({
        key: `e.${e.id}.buttonLabel`,
        group,
        label: "Button",
        text: e.buttonLabel,
        max: buttonMax(e.buttonLabel),
        hard: 100,
        kind: "button",
      });
  });
  // Outcome quizzes (P3 spec 56): each outcome's name and description.
  if (schema.outcomes?.on)
    for (const o of schema.outcomes.list) {
      const group = `Outcome: ${o.label}`;
      push({ key: `o.${o.id}.label`, group, label: "Name", text: o.label, max: 60 });
      if (o.description)
        push({
          key: `o.${o.id}.description`,
          group,
          label: "Description",
          text: o.description,
          max: 300,
          kind: "long",
        });
    }
  if (email) {
    const group = "Confirmation email";
    push({
      key: "email.subject",
      group,
      label: "Subject",
      text: email.subject,
      max: 150,
    });
    push({
      key: "email.body",
      group,
      label: "Message",
      text: email.body,
      max: 4000,
      kind: "long",
    });
    if (email.ctaLabel)
      push({
        key: "email.cta",
        group,
        label: "Button",
        text: email.ctaLabel,
        max: buttonMax(email.ctaLabel),
        hard: 60,
        kind: "button",
      });
  }
  return units;
}

/** A line's translation as the draft holds it ("" when there's none).
 * Email lines aren't in the draft. */
export function draftTranslation(t: TranslationV1 | undefined, key: string): string {
  if (!t) return "";
  const parts = key.split(".");
  if (parts[0] === "meta") {
    const field = parts[1] as "title" | "description";
    return t.meta?.[field] ?? "";
  }
  if (parts[0] === "e") {
    const field = parts[2] as "title" | "description" | "buttonLabel";
    return t.endings?.[parts[1]]?.[field] ?? "";
  }
  if (parts[0] === "o") {
    const field = parts[2] as "label" | "description";
    return t.outcomes?.[parts[1]]?.[field] ?? "";
  }
  if (parts[0] !== "q") return "";
  const tq = t.questions?.[parts[1]];
  if (!tq) return "";
  const rest = parts.slice(2);
  if (rest[0] === "opt") return tq.options?.[rest[1]] ?? "";
  if (rest[0] === "row") return tq.rows?.[rest[1]] ?? "";
  if (rest[0] === "col") return tq.columns?.[rest[1]] ?? "";
  if (rest[0] === "f") return tq.fields?.[rest.slice(1).join(".")] ?? "";
  const field = rest[0] as
    "label" | "description" | "placeholder" | "buttonLabel" | "yesLabel" | "noLabel";
  return tq[field] ?? "";
}

/** The draft's translation with one line set ("" removes it). */
export function withDraftTranslation(
  t: TranslationV1 | undefined,
  key: string,
  value: string,
): TranslationV1 {
  const next: TranslationV1 = structuredClone(t ?? {});
  const v = value.trim() ? value : undefined;
  const parts = key.split(".");
  if (parts[0] === "meta") {
    next.meta = { ...next.meta, [parts[1]]: v };
    return next;
  }
  if (parts[0] === "e") {
    next.endings = {
      ...next.endings,
      [parts[1]]: { ...next.endings?.[parts[1]], [parts[2]]: v },
    };
    return next;
  }
  if (parts[0] === "o") {
    next.outcomes = {
      ...next.outcomes,
      [parts[1]]: { ...next.outcomes?.[parts[1]], [parts[2]]: v },
    };
    return next;
  }
  if (parts[0] !== "q") return next;
  const id = parts[1];
  const rest = parts.slice(2);
  const q = { ...next.questions?.[id] };
  const setIn = (bag: "options" | "rows" | "columns" | "fields", field: string) => {
    const record = { ...q[bag] } as Record<string, string>;
    if (v) record[field] = v;
    else delete record[field];
    q[bag] = record;
  };
  if (rest[0] === "opt") setIn("options", rest[1]);
  else if (rest[0] === "row") setIn("rows", rest[1]);
  else if (rest[0] === "col") setIn("columns", rest[1]);
  else if (rest[0] === "f") setIn("fields", rest.slice(1).join("."));
  else (q as Record<string, string | undefined>)[rest[0]] = v;
  next.questions = { ...next.questions, [id]: q };
  return next;
}

export function isEmailKey(key: string): boolean {
  return key.startsWith("email.");
}

// --- statuses ---------------------------------------------------------------

/** What form_translations says about a line. */
export type TranslationRow = {
  lang: string;
  key: string;
  text: string;
  source_text: string;
  origin: "human" | "machine";
  locked: boolean;
  needs_look: boolean;
  look_reason?: string | null;
};

export type LineStatus = "missing" | "machine" | "edited" | "stale" | "look";

/** The translation shown for a line: the draft's, or for email lines the
 * stored one. */
export function currentTranslation(
  schema: FormSchemaV1,
  lang: string,
  key: string,
  row: TranslationRow | undefined,
): string {
  if (isEmailKey(key)) return row?.text ?? "";
  return draftTranslation(schema.translations?.[lang as never], key);
}

export function lineStatus(
  unit: TranslationUnit,
  value: string,
  row: TranslationRow | undefined,
): LineStatus {
  const fresh = row && row.source_text === unit.text;
  if (fresh && row.needs_look) return "look";
  if (!value.trim()) return "missing";
  // Typed before AI translation existed, with nothing on record: yours.
  if (!row) return "edited";
  if (!fresh) return "stale";
  if (row.origin === "human" || row.locked || row.text !== value) return "edited";
  return "machine";
}

export type LanguageCounts = {
  total: number;
  missing: number;
  stale: number;
  look: number;
  edited: number;
  machine: number;
};

export function languageCounts(
  schema: FormSchemaV1,
  units: TranslationUnit[],
  lang: string,
  rows: Map<string, TranslationRow>,
): LanguageCounts {
  const counts: LanguageCounts = {
    total: units.length,
    missing: 0,
    stale: 0,
    look: 0,
    edited: 0,
    machine: 0,
  };
  for (const unit of units) {
    const row = rows.get(`${lang}:${unit.key}`);
    counts[lineStatus(unit, currentTranslation(schema, lang, unit.key, row), row)] += 1;
  }
  return counts;
}

// --- what a run would do ------------------------------------------------------

export type FillMode = "gaps" | "all";

/** The lines a run fills: "gaps" = missing, stale and needs-a-look;
 * "all" = everything but lines edited by hand. Locked lines never. */
export function linesToFill(
  schema: FormSchemaV1,
  units: TranslationUnit[],
  lang: string,
  rows: Map<string, TranslationRow>,
  mode: FillMode,
): TranslationUnit[] {
  return units.filter((unit) => {
    const row = rows.get(`${lang}:${unit.key}`);
    if (row?.locked) return false;
    const status = lineStatus(unit, currentTranslation(schema, lang, unit.key, row), row);
    if (status === "edited") return false;
    return mode === "all" || status !== "machine";
  });
}

/** 1 credit per 1,000 characters of source text, rounded up, per language. */
export function creditsFor(characters: number): number {
  return characters > 0 ? Math.ceil(characters / 1000) : 0;
}

export function charactersOf(units: { text: string }[]): number {
  return units.reduce((sum, u) => sum + u.text.length, 0);
}

export function rowKey(lang: string, key: string): string {
  return `${lang}:${key}`;
}

/** Machine lines the draft doesn't have yet (a run that finished while
 * the builder was closed): the draft takes them. Never over a line typed
 * by hand, and never a translation of older text. */
export function pendingMachineLines(
  schema: FormSchemaV1,
  units: TranslationUnit[],
  rows: TranslationRow[],
): { lang: string; key: string; text: string }[] {
  const byKey = new Map(units.map((u) => [u.key, u]));
  const out: { lang: string; key: string; text: string }[] = [];
  for (const row of rows) {
    if (isEmailKey(row.key) || row.origin !== "machine" || row.locked || !row.text)
      continue;
    const unit = byKey.get(row.key);
    if (!unit || unit.text !== row.source_text) continue;
    const draft = draftTranslation(schema.translations?.[row.lang as never], row.key);
    if (draft !== row.text) out.push({ lang: row.lang, key: row.key, text: row.text });
  }
  return out;
}

/** "1 Jan", for "Credits refill on 1 Jan". */
export function refillLabel(refillsOn: string): string {
  return new Date(`${refillsOn}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** Stale lines per language in the draft (email lines aside): the
 * publish step warns about them. */
export function staleCounts(
  schema: FormSchemaV1,
  rows: Map<string, TranslationRow>,
): Record<string, number> {
  const base = schema.languages?.default ?? "en";
  const units = translationUnits(schema);
  const out: Record<string, number> = {};
  for (const lang of schema.languages?.others ?? []) {
    if (lang === base) continue;
    const n = languageCounts(schema, units, lang, rows).stale;
    if (n > 0) out[lang] = n;
  }
  return out;
}
