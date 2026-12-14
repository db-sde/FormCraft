/**
 * Text the model must never change (P2 spec 10): answer piping such as
 * {{name}}, links, email addresses and prices. Each is swapped for a token
 * like ⟦0⟧ before the text is sent and swapped back after. A token that
 * goes missing (or one that was never sent) means the line can't be
 * trusted: it's marked "Needs a look" and the original stays.
 */
const PROTECTED =
  /\{\{[^{}\n]{1,200}\}\}|https?:\/\/[^\s<>"')\]]+|mailto:[^\s<>"')\]]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|[₹$€£]\s?\d[\d,]*(?:\.\d+)?/g;

export type Masked = { text: string; tokens: string[] };

export function mask(text: string): Masked {
  const tokens: string[] = [];
  const masked = text.replace(PROTECTED, (match) => {
    tokens.push(match);
    return `⟦${tokens.length - 1}⟧`;
  });
  return { text: masked, tokens };
}

/** The translation with the tokens put back, or null when one is missing
 * or unknown. */
export function unmask(translated: string, tokens: string[]): string | null {
  const seen = new Set<number>();
  let bad = false;
  const text = translated.replace(/⟦(\d+)⟧/g, (_, n: string) => {
    const index = Number(n);
    if (index >= tokens.length) {
      bad = true;
      return "";
    }
    seen.add(index);
    return tokens[index];
  });
  if (bad || seen.size !== tokens.length) return null;
  return text;
}
