import type { QuestionV1 } from "@/domains/forms/schema/v1";

/**
 * Who answered, for the responses inbox on a phone (phone fixes P1-7):
 * the name from a contact block or the first question asking for a name,
 * else the first email given. Null when they gave neither ("No name
 * given").
 */
export type Respondent = {
  name: string;
  /** Up to two letters for the avatar (one for an email), or null. */
  initials: string | null;
  /** The question the name came from, left out of the preview line. */
  questionId: string;
};

/** "Your name", "Full name", "What's your name?"; not "Company name". */
const NAME_LABEL = /\bname\b/i;
const NOT_A_PERSON =
  /\b(company|business|organi[sz]ation|team|brand|pet|event|project|school|product|store|shop|venue|user ?name)\b/i;

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function contactField(value: unknown, field: "name" | "email"): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return text((value as Record<string, unknown>)[field]);
}

export function initialsOf(name: string): string | null {
  const words = name
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter(Boolean);
  if (words.length === 0) return null;
  const letters =
    words.length === 1
      ? Array.from(words[0]).slice(0, 2).join("")
      : Array.from(words[0])[0] + Array.from(words[words.length - 1])[0];
  return letters.toUpperCase();
}

export function respondentOf(
  questions: readonly QuestionV1[],
  answers: ReadonlyMap<string, unknown> | undefined,
): Respondent | null {
  if (!answers) return null;
  const ordered = questions.slice().sort((a, b) => a.order - b.order);
  for (const q of ordered) {
    const value = answers.get(q.id);
    if (q.type === "contact_info") {
      const name = contactField(value, "name");
      if (name) return { name, initials: initialsOf(name), questionId: q.id };
    } else if (
      q.type === "short_text" &&
      NAME_LABEL.test(q.label) &&
      !NOT_A_PERSON.test(q.label)
    ) {
      const name = text(value);
      if (name) return { name, initials: initialsOf(name), questionId: q.id };
    }
  }
  for (const q of ordered) {
    const value = answers.get(q.id);
    const email =
      q.type === "email"
        ? text(value)
        : q.type === "contact_info"
          ? contactField(value, "email")
          : null;
    if (email) return { name: email, initials: initialsOf(email[0]), questionId: q.id };
  }
  return null;
}
