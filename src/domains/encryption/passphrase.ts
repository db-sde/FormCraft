import { PASSPHRASE_MAX, PASSPHRASE_MIN } from "./limits";

/** Encrypted forms (P3 spec 38): passphrase rules, for the browser and tests. */

export function passphraseProblem(
  passphrase: string,
  options: { confirm?: string; notAccountPassword?: boolean } = {},
): string | null {
  if (passphrase.length < PASSPHRASE_MIN)
    return `Use at least ${PASSPHRASE_MIN} characters.`;
  if (passphrase.length > PASSPHRASE_MAX)
    return `Use at most ${PASSPHRASE_MAX} characters.`;
  if (options.confirm !== undefined && options.confirm !== passphrase)
    return "The two passphrases don't match.";
  if (options.notAccountPassword === false)
    return 'Tick "This is not my Haikuform password".';
  return null;
}

/** 0 (weak) to 4 (strong), for the meter: length, kinds of characters
 * and words. Four or more ordinary words count as strong. */
export function passphraseStrength(passphrase: string): {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
} {
  const words = passphrase
    .trim()
    .split(/[\s\-_.]+/)
    .filter((w) => w.length >= 3);
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9\s]/].filter((r) =>
    r.test(passphrase),
  ).length;
  const repeated = /(.)\1{3,}/.test(passphrase);
  let score = 0;
  if (passphrase.length >= PASSPHRASE_MIN) score++;
  if (passphrase.length >= 16) score++;
  if (kinds >= 3 || words.length >= 3) score++;
  if (words.length >= 4 || (passphrase.length >= 20 && kinds >= 2)) score++;
  if (repeated) score = Math.max(0, score - 2);
  const s = Math.min(4, score) as 0 | 1 | 2 | 3 | 4;
  return { score: s, label: ["Too short", "Weak", "Fair", "Good", "Strong"][s] };
}
