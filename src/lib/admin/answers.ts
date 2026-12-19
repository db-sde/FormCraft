/**
 * An answer as the staff response view shows it (bug list RS-7): choice
 * answers as their option labels, never raw option ids, through the same
 * reader the customer's own response table uses. A question the reader
 * can't make sense of still shows its options' labels, or plain text.
 */
import { previewAnswerValue } from "@/domains/responses/format";
import type { QuestionV1 } from "@/domains/forms/schema/v1";

type Loose = {
  id: string;
  type?: string;
  settings?: { options?: unknown };
  options?: unknown;
};

/** Option id → label, from wherever the question keeps its options. */
function optionLabels(q: Loose): Map<string, string> {
  const list = Array.isArray(q.settings?.options)
    ? q.settings.options
    : Array.isArray(q.options)
      ? q.options
      : [];
  const map = new Map<string, string>();
  for (const o of list as { id?: unknown; label?: unknown }[])
    if (o && typeof o.id === "string" && typeof o.label === "string")
      map.set(o.id, o.label);
  return map;
}

/** Plain text, with any option ids turned into their labels. */
function plain(q: Loose, value: unknown): string {
  if (value === null || value === undefined) return "";
  const labels = optionLabels(q);
  const one = (v: unknown): string =>
    typeof v === "string"
      ? (labels.get(v) ?? v)
      : typeof v === "number" || typeof v === "boolean"
        ? String(v)
        : JSON.stringify(v);
  if (Array.isArray(value)) return value.map(one).join(", ");
  return one(value);
}

export function staffAnswerText(question: Loose, value: unknown): string {
  if (value === null || value === undefined) return "";
  try {
    const text = previewAnswerValue(question as unknown as QuestionV1, value);
    // Used unless it still shows an option id (a question type the
    // reader doesn't know returns the value as it is).
    const ids = [...optionLabels(question).keys()];
    if (text && !ids.some((id) => text.includes(id))) return text.replace(/\n/g, ", ");
  } catch {
    // An older or unusual question shape: fall back below.
  }
  return plain(question, value);
}
