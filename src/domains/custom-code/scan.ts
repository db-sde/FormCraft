/**
 * The abuse scan for custom code and HTML blocks (P2 spec 7): known bad
 * patterns in what an owner saved. It flags, never blocks: a match goes
 * to staff (custom_code_flags), who look and can turn the code off.
 *
 * Patterns:
 * - keylogger: listens to typing and sends data to a host the owner
 *   hasn't allowed;
 * - card_or_password: reads password or card fields and sends them on;
 * - miner: a known in-browser crypto miner;
 * - phishing: asks for a password, card number, CVV, OTP or PIN, or a
 *   form that posts to another site;
 * - obfuscated: code hidden from reading (eval of decoded text).
 */

export type ScanPattern =
  "keylogger" | "card_or_password" | "miner" | "phishing" | "obfuscated";

export type ScanHit = { pattern: ScanPattern; excerpt: string };

const TYPING =
  /addEventListener\(\s*["'`](?:key(?:down|up|press)|input|change)["'`]|\bon(?:key(?:down|up|press)|input)\s*=/i;
const SENDS =
  /\b(?:fetch|sendBeacon|XMLHttpRequest|WebSocket)\b|new\s+Image\s*\(|\.src\s*=\s*["'`]https?:/i;
const SENSITIVE_FIELDS =
  /(?:type\s*=\s*\\?["']?password|\[type=\\?["']?password|cc-number|card-?number|autocomplete\s*=\s*["']?cc-|\bcvv\b|\bcvc\b)/i;
const MINER =
  /\b(?:coinhive|coin-hive|cryptonight|cryptoloot|crypto-loot|coinimp|webminepool|jsecoin|minero\.cc|monerominer|deepminer)\b|new\s+CoinHive|\.miner\.start\s*\(/i;
const ASKS_SECRETS =
  /(?:enter|confirm|verify|update|re-?enter)\s+(?:your\s+)?(?:password|card\s*number|cvv|otp|upi\s*pin|atm\s*pin|pin\b|net\s*banking)/i;
const PASSWORD_INPUT = /<input[^>]*type\s*=\s*["']?password/i;
const OBFUSCATED =
  /\beval\s*\(\s*(?:atob|unescape|decodeURIComponent|String\.fromCharCode)\s*\(|\bnew\s+Function\s*\(\s*atob\s*\(|document\.write\s*\(\s*unescape\s*\(/i;
const FORM_ACTION = /<form[^>]*\baction\s*=\s*["']?(https?:\/\/[^"'\s>]+)/gi;
const URL = /https?:\/\/([a-z0-9.-]+\.[a-z]{2,63})/gi;

function excerpt(code: string, index: number): string {
  const start = Math.max(0, index - 60);
  return code
    .slice(start, start + 200)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

/** Whether a host is one of the allowed ones (or under one). */
function allowed(host: string, hosts: readonly string[]): boolean {
  const h = host.toLowerCase().replace(/^www\./, "");
  return hosts.some((a) => h === a || h.endsWith(`.${a}`));
}

/** Hosts the code names that aren't allowed. */
function unlistedHosts(code: string, hosts: readonly string[]): string[] {
  const found = new Set<string>();
  for (const match of code.matchAll(URL)) {
    if (!allowed(match[1], hosts)) found.add(match[1].toLowerCase());
  }
  return [...found];
}

/**
 * What a piece of saved code matches, each pattern once. `allowedHosts`
 * are the owner's allowed domains (HTML blocks have none: any host they
 * send typing to counts).
 */
export function scanCode(code: string, allowedHosts: readonly string[] = []): ScanHit[] {
  if (!code.trim()) return [];
  const hits: ScanHit[] = [];
  const add = (pattern: ScanPattern, index: number) => {
    if (!hits.some((h) => h.pattern === pattern))
      hits.push({ pattern, excerpt: excerpt(code, index) });
  };

  const typing = TYPING.exec(code);
  const sends = SENDS.test(code);
  if (typing && sends && unlistedHosts(code, allowedHosts).length > 0) {
    add("keylogger", typing.index);
  }
  const fields = SENSITIVE_FIELDS.exec(code);
  if (fields && sends) add("card_or_password", fields.index);

  const miner = MINER.exec(code);
  if (miner) add("miner", miner.index);

  const asks = ASKS_SECRETS.exec(code) ?? PASSWORD_INPUT.exec(code);
  if (asks) add("phishing", asks.index);
  for (const match of code.matchAll(FORM_ACTION)) {
    const host = /^https?:\/\/([^/:?#]+)/i.exec(match[1])?.[1] ?? "";
    if (host && !allowed(host, allowedHosts)) {
      add("phishing", match.index ?? 0);
      break;
    }
  }

  const hidden = OBFUSCATED.exec(code);
  if (hidden) add("obfuscated", hidden.index);
  return hits;
}

export const PATTERN_LABEL: Record<ScanPattern, string> = {
  keylogger: "Reads typing and sends it to an unlisted site",
  card_or_password: "Reads password or card fields and sends data",
  miner: "Crypto miner",
  phishing: "Asks for passwords, cards or PINs, or posts to another site",
  obfuscated: "Hidden (decoded and run)",
};
