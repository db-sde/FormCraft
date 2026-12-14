/**
 * "Did you mean priya@gmail.com?" (P2 spec 5). Runs in the browser with
 * no network call: the address's domain is compared with the most common
 * email domains (Damerau-Levenshtein distance 1, or 2 for longer ones),
 * after fixing top-level domains that don't exist (".con" → ".com").
 * A suggestion never blocks; the server's mail-server lookup hides it
 * for a domain that turns out to receive email.
 */

/** The most common email domains, most used first (ties go to the
 * earlier one), with India's own. Every domain here is never "fixed". */
export const COMMON_EMAIL_DOMAINS = [
  "gmail.com",
  "yahoo.com",
  "hotmail.com",
  "outlook.com",
  "icloud.com",
  "rediffmail.com",
  "yahoo.co.in",
  "yahoo.in",
  "outlook.in",
  "live.com",
  "live.in",
  "aol.com",
  "msn.com",
  "me.com",
  "mac.com",
  "googlemail.com",
  "hotmail.co.uk",
  "yahoo.co.uk",
  "live.co.uk",
  "protonmail.com",
  "proton.me",
  "zoho.com",
  "zohomail.in",
  "ymail.com",
  "rocketmail.com",
  "mail.com",
  "gmx.com",
  "gmx.de",
  "web.de",
  "yandex.com",
  "yandex.ru",
  "mail.ru",
  "comcast.net",
  "verizon.net",
  "att.net",
  "sbcglobal.net",
  "bellsouth.net",
  "cox.net",
  "charter.net",
  "earthlink.net",
  "btinternet.com",
  "sky.com",
  "virginmedia.com",
  "orange.fr",
  "free.fr",
  "laposte.net",
  "wanadoo.fr",
  "sfr.fr",
  "t-online.de",
  "libero.it",
  "virgilio.it",
  "qq.com",
  "163.com",
  "126.com",
  "naver.com",
  "shaw.ca",
  "rogers.com",
  "bigpond.com",
  "optusnet.com.au",
  "fastmail.com",
  "hey.com",
  "tutanota.com",
] as const;

const KNOWN = new Set<string>(COMMON_EMAIL_DOMAINS);

/** Endings that don't exist, and the one that was meant. */
const TLD_FIXES: [RegExp, string][] = [
  [/\.co,in$/, ".co.in"],
  [/\.co\.inn$/, ".co.in"],
  [/,com$/, ".com"],
  [/\.(con|cpm|vom|xom|cim|cmo|ocm|comm|coom|copm|cpom)$/, ".com"],
  [/\.(nte|nett|ner|ent)$/, ".net"],
  [/\.(ogr|orgg|rog)$/, ".org"],
];

/** Optimal-string-alignment distance: edits, with swapped neighbours
 * counting once ("gmial" → "gmail" is 1). Stops early past `max`. */
export function editDistance(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows: number[][] = [];
  for (let i = 0; i <= a.length; i++) {
    rows.push(new Array<number>(b.length + 1).fill(0));
    rows[i][0] = i;
  }
  for (let j = 0; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let best = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d = Math.min(d, rows[i - 2][j - 2] + 1);
      }
      rows[i][j] = d;
      best = Math.min(best, d);
    }
    if (best > max) return max + 1;
  }
  return rows[a.length][b.length];
}

/** The corrected address, or null when there's nothing to suggest. */
export function suggestEmail(address: string): string | null {
  const trimmed = address.trim();
  const at = trimmed.lastIndexOf("@");
  if (at < 1 || at === trimmed.length - 1) return null;
  const local = trimmed.slice(0, at);
  const typed = trimmed.slice(at + 1).toLowerCase();
  if (KNOWN.has(typed)) return null;

  let domain = typed;
  for (const [pattern, fix] of TLD_FIXES) domain = domain.replace(pattern, fix);
  if (!domain.includes(".") && KNOWN.has(`${domain}.com`)) domain = `${domain}.com`;

  if (!KNOWN.has(domain)) {
    // Long domains get a second edit; short ones are too close together.
    const allowed = domain.length >= 10 ? 2 : 1;
    let best: string | null = null;
    let bestDistance = allowed + 1;
    for (const candidate of COMMON_EMAIL_DOMAINS) {
      const d = editDistance(domain, candidate, allowed);
      if (d > 0 && d < bestDistance) {
        best = candidate;
        bestDistance = d;
      }
    }
    if (!best) return domain === typed ? null : `${local}@${domain}`;
    domain = best;
  }
  return domain === typed ? null : `${local}@${domain}`;
}
