/**
 * Recall placeholders ({{answer:q1}}, {{calc:total}}, {{score}}), with no
 * imports so the response formatters can use them too.
 */
export const RECALL_PATTERN =
  /\{\{\s*(answer:[A-Za-z0-9_-]+|calc:[a-z][a-z0-9_]*|[a-z][a-z0-9_]*)\s*\}\}/g;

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
