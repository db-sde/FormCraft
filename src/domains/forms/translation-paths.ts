/**
 * Text inside a question that isn't one of the translation's named fields
 * (P2 spec 10): slider and scale labels, "Other", custom error messages,
 * consent wording, content blocks, group fields. Each is addressed by a
 * path from the question ("settings.otherLabel", "settings.fields.f1.label",
 * "blocks.b2.text"), stepping into lists by item id, never by position.
 *
 * Only these leaf names are text a respondent reads; anything else (ids,
 * links, numbers, the creator's own notes such as versionLabel) is never
 * walked or written.
 */
export const TEXT_LEAVES = new Set([
  "otherLabel",
  "otherPlaceholder",
  "requiredMessage",
  "text",
  "switchLabel",
  "leftLabel",
  "rightLabel",
  "consentText",
  "startLabel",
  "endLabel",
  "entryLabel",
  "addLabel",
  "content",
  "acknowledgeLabel",
  "optInLabel",
  "message",
  "label",
  "placeholder",
  "title",
  "alt",
  "buttonLabel",
]);

/** Settings the translation already names (TranslationV1's own fields). */
const NAMED_SETTINGS = new Set([
  "options",
  "rows",
  "columns",
  "placeholder",
  "buttonLabel",
  "yesLabel",
  "noLabel",
]);

export const PATH_PATTERN = /^[A-Za-z0-9_.-]{1,150}$/;

type Found = { path: string; text: string; leaf: string };

function walk(value: unknown, prefix: string, out: Found[], depth: number): void {
  if (depth > 5 || !value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) {
      const id = (item as { id?: unknown } | null)?.id;
      if (typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id))
        walk(item, `${prefix}.${id}`, out, depth + 1);
    }
    return;
  }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const path = `${prefix}.${key}`;
    if (typeof child === "string") {
      if (TEXT_LEAVES.has(key) && child.trim())
        out.push({ path, text: child, leaf: key });
    } else {
      walk(child, path, out, depth + 1);
    }
  }
}

/** Every extra piece of text in a question, in a steady order. */
export function questionTextFields(question: {
  settings?: unknown;
  blocks?: unknown;
  buttonLabel?: unknown;
}): Found[] {
  const out: Found[] = [];
  if (typeof question.buttonLabel === "string" && question.buttonLabel.trim())
    out.push({ path: "buttonLabel", text: question.buttonLabel, leaf: "buttonLabel" });
  const settings = question.settings;
  if (settings && typeof settings === "object" && !Array.isArray(settings)) {
    for (const [key, child] of Object.entries(settings as Record<string, unknown>)) {
      if (NAMED_SETTINGS.has(key)) continue;
      const path = `settings.${key}`;
      if (typeof child === "string") {
        if (TEXT_LEAVES.has(key) && child.trim())
          out.push({ path, text: child, leaf: key });
      } else {
        walk(child, path, out, 1);
      }
    }
  }
  if (Array.isArray(question.blocks)) walk(question.blocks, "blocks", out, 0);
  return out;
}

/** Writes `value` at `path` in a copy of `question`, only where text is
 * already (so a translation can never add or change anything else). */
export function withTextAt<T>(question: T, path: string, value: string): T {
  if (!PATH_PATTERN.test(path)) return question;
  const parts = path.split(".");
  const leaf = parts[parts.length - 1];
  if (!TEXT_LEAVES.has(leaf)) return question;
  if (parts[0] !== "settings" && parts[0] !== "blocks" && path !== "buttonLabel")
    return question;
  const copy = structuredClone(question) as unknown;
  let node: unknown = copy;
  for (const part of parts.slice(0, -1)) {
    if (Array.isArray(node)) {
      node = node.find((item) => (item as { id?: unknown } | null)?.id === part);
    } else if (node && typeof node === "object") {
      node = (node as Record<string, unknown>)[part];
    } else {
      return question;
    }
    if (!node || typeof node !== "object") return question;
  }
  if (Array.isArray(node)) return question;
  const target = node as Record<string, unknown>;
  if (typeof target[leaf] !== "string") return question;
  target[leaf] = value;
  return copy as T;
}
