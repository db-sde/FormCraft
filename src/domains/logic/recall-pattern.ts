/**
 * Recall placeholders ({{answer:q1}}, {{calc:total}}, {{score}}, and on
 * outcome quizzes {{outcome}}, {{outcome.description}} and
 * {{outcome.points.explorer}}; with a reward game {{reward.prize}},
 * {{reward.code}} and {{game.points}}), with no
 * imports so the response formatters can use them too. A pipe may carry
 * its own fallback after a bar (P1 spec 14): `{{answer:q5|your
 * chosen area}}`, shown when there's no answer. Group 1 is the name,
 * group 2 the fallback (undefined when there's none).
 */
export const RECALL_PATTERN =
  /\{\{\s*(answer:[A-Za-z0-9_-]+|calc:[a-z][a-z0-9_]*|outcome\.(?:description|points\.[a-z0-9_]{1,40})|reward\.(?:prize|code)|game\.points|[a-z][a-z0-9_]*)\s*(?:\|([^{}|]{0,60}))?\}\}/g;

/** Longest fallback a pipe can carry. */
export const PIPE_FALLBACK_MAX = 60;

/** A pipe's token with a new fallback (empty removes it). */
export function withFallback(token: string, fallback: string): string {
  const name = token.replace(/^\{\{\s*/, "").replace(/\s*(\|[^}]*)?\}\}$/, "");
  const clean = fallback.replace(/[{}|]/g, "").slice(0, PIPE_FALLBACK_MAX).trim();
  return clean ? `{{${name}|${clean}}}` : `{{${name}}}`;
}

export function hasRecall(text: string | undefined): boolean {
  return !!text && /\{\{/.test(text);
}

/**
 * A title with its recall placeholders as the questions they recall, for
 * the creator's lists and summaries: "Thanks, {{answer:q1}}." reads
 * "Thanks, [What's your name?]." (QA FC24-17). Respondents see the
 * answer itself (renderRecall).
 */
export function readableRecall(
  text: string,
  questions: readonly { id: string; label: string }[],
): string {
  if (!hasRecall(text)) return text;
  const labels = new Map(questions.map((q) => [q.id, q.label.trim()]));
  const clip = (s: string) => (s.length > 28 ? `${s.slice(0, 27).trimEnd()}…` : s);
  return text.replace(RECALL_PATTERN, (_whole, token: string) => {
    if (token.startsWith("answer:")) {
      const label = labels.get(token.slice("answer:".length));
      return `[${label ? clip(readableRecall(label, [])) : "an answer"}]`;
    }
    if (token.startsWith("calc:")) return `[${token.slice("calc:".length)}]`;
    return `[${token}]`;
  });
}

/**
 * A question's or ending's title for the creator's pickers and lists:
 * its pipes as the questions they recall, or a stand-in when it has no
 * words (round-three retest N-1). For showing only, never for saving.
 */
export function readableTitle(
  title: string,
  questions: readonly { id: string; label: string }[],
  empty = "Untitled",
): string {
  return readableRecall(title.trim(), questions) || empty;
}

/**
 * Text with its pipes taken out, for places that can't know the
 * respondent's answers (the browser tab's title): a pipe's fallback
 * stays, the rest goes. "Hi {{name|there}}" reads "Hi there" (bug list
 * HF-56).
 */
export function withoutRecall(text: string): string {
  if (!hasRecall(text)) return text;
  return text
    .replace(RECALL_PATTERN, (_whole, _token: string, fallback?: string) =>
      (fallback ?? "").trim(),
    )
    .replace(/\s+([,.!?;:])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}
