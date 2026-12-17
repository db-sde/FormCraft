/**
 * The tag language of document templates (P3 spec 29), shared by HTML
 * templates and Word files:
 *
 *   {{answer.full_name}}                     a value
 *   {{date answer.start_date "D MMM YYYY"}}  a value through a format
 *   {{money answer.fee "INR"}}  {{upper answer.name}}  {{lower …}}
 *   {{#if answer.x}}…{{/if}}  {{#unless answer.x}}…{{/unless}}
 *   {{#each answer.courses}}{{this}}{{/each}}
 *   {{sign.signer1}}  {{initials.signer2}}  {{date_signed.signer1}}
 *
 * Pure: no server or browser code, so the editor checks a template the
 * same way the server does before saving it.
 */

export const HELPERS = ["date", "money", "upper", "lower"] as const;
export type Helper = (typeof HELPERS)[number];

export const SIGN_ROLES = ["sign", "initials", "date_signed"] as const;
export type SignRole = (typeof SIGN_ROLES)[number];

export const BLOCKS = ["if", "unless", "each"] as const;
export type Block = (typeof BLOCKS)[number];

export type Expr = { path: string; helper?: Helper; arg?: string };

export type Token =
  | { kind: "text"; text: string }
  | { kind: "value"; expr: Expr; raw: string; line: number }
  | { kind: "open"; block: Block; path: string; raw: string; line: number }
  | { kind: "close"; block: Block; raw: string; line: number }
  | { kind: "this"; raw: string; line: number }
  | { kind: "sign"; role: SignRole; signer: string; raw: string; line: number }
  | { kind: "bad"; raw: string; line: number; message: string };

const TAG = /\{\{([\s\S]*?)\}\}/g;
const PATH = /^[a-z_]+\.[A-Za-z0-9_]+$/;
const SIGNER = /^signer[1-9]$/;

/** Word's "smart quotes" become plain ones. */
function plainQuotes(text: string): string {
  return text.replace(/[“”„″]/g, '"');
}

function lineAt(text: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

/** One tag's inside (between the braces), parsed. */
export function parseTag(inner: string, line = 1): Exclude<Token, { kind: "text" }> {
  const raw = `{{${inner}}}`;
  const body = plainQuotes(inner).trim().replace(/\s+/g, " ");
  if (body === "this") return { kind: "this", raw, line };
  const open = /^#(if|unless|each) (.+)$/.exec(body);
  if (open) {
    const path = open[2].trim();
    if (!PATH.test(path)) {
      return {
        kind: "bad",
        raw,
        line,
        message: `${raw} on line ${line} needs a tag after #${open[1]}.`,
      };
    }
    return { kind: "open", block: open[1] as Block, path, raw, line };
  }
  const close = /^\/(if|unless|each)$/.exec(body);
  if (close) return { kind: "close", block: close[1] as Block, raw, line };
  if (/^[#/]/.test(body)) {
    return {
      kind: "bad",
      raw,
      line,
      message: `${raw} on line ${line} isn't a block. Use #if, #unless or #each, and close it with /if, /unless or /each.`,
    };
  }
  const sign = /^(sign|initials|date_signed)\.([A-Za-z0-9_]+)$/.exec(body);
  if (sign) {
    if (!SIGNER.test(sign[2])) {
      return {
        kind: "bad",
        raw,
        line,
        message: `${raw} on line ${line}: signers are signer1 to signer9.`,
      };
    }
    return { kind: "sign", role: sign[1] as SignRole, signer: sign[2], raw, line };
  }
  const helper = /^([a-z_]+) ([a-z_]+\.[A-Za-z0-9_]+)(?: "([^"]*)")?$/.exec(body);
  if (helper) {
    if (!(HELPERS as readonly string[]).includes(helper[1])) {
      return {
        kind: "bad",
        raw,
        line,
        message: `${raw} on line ${line}: there's no format called “${helper[1]}”. Use date, money, upper or lower.`,
      };
    }
    const name = helper[1] as Helper;
    if (name === "money" && helper[3] !== undefined && !/^[A-Z]{3}$/.test(helper[3])) {
      return {
        kind: "bad",
        raw,
        line,
        message: `${raw} on line ${line}: give a currency code such as "INR" or "USD".`,
      };
    }
    return {
      kind: "value",
      expr: { path: helper[2], helper: name, arg: helper[3] },
      raw,
      line,
    };
  }
  if (PATH.test(body)) return { kind: "value", expr: { path: body }, raw, line };
  return {
    kind: "bad",
    raw,
    line,
    message: `${raw} on line ${line} isn't a tag Haikuform knows.`,
  };
}

/** A template's text as text and tags, with each tag's line number. */
export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let last = 0;
  for (const match of text.matchAll(TAG)) {
    const at = match.index ?? 0;
    if (at > last) tokens.push({ kind: "text", text: text.slice(last, at) });
    tokens.push(parseTag(match[1], lineAt(text, at)));
    last = at + match[0].length;
  }
  if (last < text.length) tokens.push({ kind: "text", text: text.slice(last) });
  return tokens;
}

/** Edit distance, for "Did you mean …?". */
export function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      prev = keep;
    }
  }
  return row[b.length];
}

/** The known tag closest to an unknown one, when it's close enough. */
export function suggestTag(path: string, known: readonly string[]): string | null {
  const [space, key = ""] = path.split(".");
  let best: string | null = null;
  let bestScore = Infinity;
  for (const candidate of known) {
    const [cSpace, cKey = ""] = candidate.split(".");
    // Same namespace first; a prefix match ("phone" in "phone_no") is close.
    let score = distance(path, candidate);
    if (cSpace !== space) score += 2;
    if (key && cKey && (key.startsWith(cKey) || cKey.startsWith(key))) score -= 2;
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  const limit = Math.max(3, Math.ceil(path.length / 3));
  return best !== null && bestScore <= limit ? best : null;
}

export type Problem = {
  line: number;
  message: string;
  tag?: string;
  suggestion?: string;
  /** The unknown value path itself (`answer.phone_no`), for the fix. */
  path?: string;
};

export type Check = {
  problems: Problem[];
  /** Every value path used (for tags_used and "no longer on the form"). */
  used: string[];
};

/**
 * Checks a template's tags against the tags this form has. A problem
 * blocks saving: an unknown tag (with the nearest known one), a format
 * that doesn't exist, a block left open or closed twice, `{{this}}`
 * outside `{{#each}}`.
 */
export function checkTemplate(text: string, known: readonly string[]): Check {
  return checkTokens(tokenize(text), known);
}

export function checkTokens(tokens: Token[], known: readonly string[]): Check {
  const knownSet = new Set(known);
  const problems: Problem[] = [];
  const used = new Set<string>();
  const stack: { block: Block; line: number; raw: string }[] = [];
  const unknown = (path: string, raw: string, line: number) => {
    const suggestion = suggestTag(path, known);
    problems.push({
      line,
      tag: raw,
      path,
      suggestion: suggestion ?? undefined,
      message: `Unknown tag ${raw} on line ${line}.${suggestion ? ` Did you mean {{${suggestion}}}?` : ""}`,
    });
  };
  for (const token of tokens) {
    switch (token.kind) {
      case "text":
        break;
      case "bad":
        problems.push({ line: token.line, message: token.message, tag: token.raw });
        break;
      case "value":
        used.add(token.expr.path);
        if (!knownSet.has(token.expr.path))
          unknown(token.expr.path, `{{${token.expr.path}}}`, token.line);
        break;
      case "open":
        used.add(token.path);
        if (!knownSet.has(token.path))
          unknown(token.path, `{{${token.path}}}`, token.line);
        stack.push({ block: token.block, line: token.line, raw: token.raw });
        break;
      case "close": {
        const top = stack.pop();
        if (!top) {
          problems.push({
            line: token.line,
            tag: token.raw,
            message: `${token.raw} on line ${token.line} closes nothing.`,
          });
        } else if (top.block !== token.block) {
          problems.push({
            line: token.line,
            tag: token.raw,
            message: `${token.raw} on line ${token.line} closes ${top.raw} from line ${top.line}. Close it with {{/${top.block}}}.`,
          });
        }
        break;
      }
      case "this":
        if (!stack.some((s) => s.block === "each")) {
          problems.push({
            line: token.line,
            tag: token.raw,
            message: `{{this}} on line ${token.line} only works inside {{#each}}.`,
          });
        }
        break;
      case "sign":
        break;
    }
  }
  for (const open of stack) {
    problems.push({
      line: open.line,
      tag: open.raw,
      message: `${open.raw} on line ${open.line} is never closed. Add {{/${open.block}}}.`,
    });
  }
  return { problems, used: [...used].sort() };
}

// ---------------------------------------------------------------------------
// Values

/** What a tag stands for in one response. */
export type TagValue = {
  /** As printed by a plain tag. Empty prints nothing. */
  text: string;
  /** For #if: false for an empty answer, "No", or an unticked box. */
  truthy: boolean;
  /** For #each: a multi-select's choices, a list's rows. */
  items?: string[];
  /** For {{money}}: the amount, in whole units. */
  amount?: number;
  /** For {{date}}: `YYYY-MM-DD` or an ISO date-time. */
  date?: string;
  /** Pictures to print (file uploads, signatures), HTML templates only. */
  images?: { src: string; alt: string }[];
};

export type Scope = Record<string, TagValue>;

export const EMPTY_VALUE: TagValue = { text: "", truthy: false };

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/**
 * A date in a pattern: D DD M MM MMM MMMM YY YYYY ddd dddd. Dates
 * without a time are read as that calendar day (no time zone shift).
 */
export function formatDate(value: string, pattern = "D MMM YYYY"): string {
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!day) return value;
  const y = Number(day[1]);
  const m = Number(day[2]);
  const d = Number(day[3]);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const parts: Record<string, string> = {
    YYYY: String(y),
    YY: String(y).slice(-2),
    MMMM: MONTHS[m - 1] ?? "",
    MMM: (MONTHS[m - 1] ?? "").slice(0, 3),
    MM: String(m).padStart(2, "0"),
    M: String(m),
    dddd: DAYS[weekday],
    ddd: DAYS[weekday].slice(0, 3),
    DD: String(d).padStart(2, "0"),
    D: String(d),
  };
  return pattern.replace(/YYYY|YY|MMMM|MMM|MM|M|dddd|ddd|DD|D/g, (token) => parts[token]);
}

/**
 * Money in a currency: Indian grouping for INR (₹1,25,000), no decimals
 * for whole amounts.
 */
export function formatAmount(amount: number, currency: string): string {
  const whole = Number.isInteger(amount);
  const locale = currency === "INR" ? "en-IN" : "en-US";
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

/** A value through its format, as plain text. */
export function applyExpr(expr: Expr, value: TagValue): string {
  if (!value.text && value.amount === undefined && !value.date) return "";
  switch (expr.helper) {
    case "date":
      return value.date ? formatDate(value.date, expr.arg || undefined) : value.text;
    case "money":
      return value.amount !== undefined && Number.isFinite(value.amount)
        ? formatAmount(value.amount, expr.arg || "INR")
        : value.text;
    case "upper":
      return value.text.toLocaleUpperCase();
    case "lower":
      return value.text.toLocaleLowerCase();
    default:
      return value.text;
  }
}

/** The label a signing placeholder shows until spec 28 signs it. */
export function signLabel(role: SignRole, signer: string): string {
  const n = signer.replace("signer", "");
  if (role === "initials") return `Initials · signer ${n}`;
  if (role === "date_signed") return `Date signed · signer ${n}`;
  return `Signature · signer ${n}`;
}

// ---------------------------------------------------------------------------
// HTML rendering

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

type Frame = { item?: string };

/**
 * Fills an HTML template. Every answer is escaped (it can never become
 * markup); line breaks in long answers become <br>. Unknown tags print
 * nothing (a question deleted after the template was saved), as does an
 * empty answer. Signing tags become labelled boxes.
 */
export function renderHtml(text: string, scope: Scope): string {
  return renderTemplate(text, scope, "html");
}

/** Fills a line of plain text (a file name, a header): no markup. */
export function renderText(text: string, scope: Scope): string {
  return renderTemplate(text, scope, "text");
}

function renderTemplate(text: string, scope: Scope, mode: "html" | "text"): string {
  const esc =
    mode === "html"
      ? (t: string) => escapeHtml(t).replace(/\n/g, "<br>")
      : (t: string) => t;
  const tokens = tokenize(text);
  let index = 0;
  const run = (frame: Frame, until: Block | null): string => {
    let out = "";
    while (index < tokens.length) {
      const token = tokens[index++];
      switch (token.kind) {
        case "text":
          out += token.text;
          break;
        case "bad":
          break;
        case "this":
          out += esc(frame.item ?? "");
          break;
        case "sign":
          if (mode === "text") {
            out += signLabel(token.role, token.signer);
            break;
          }
          out += `<span class="hk-sign hk-sign-${token.role}" data-signer="${token.signer}" data-role="${token.role}">${escapeHtml(signLabel(token.role, token.signer))}</span>`;
          break;
        case "value": {
          const value = scope[token.expr.path] ?? EMPTY_VALUE;
          if (mode === "html" && !token.expr.helper && value.images?.length) {
            out += value.images
              .map(
                (img) =>
                  `<img class="hk-answer-image" src="${escapeHtml(img.src)}" alt="${escapeHtml(img.alt)}">`,
              )
              .join("");
            break;
          }
          out += esc(applyExpr(token.expr, value));
          break;
        }
        case "open": {
          const value = scope[token.path] ?? EMPTY_VALUE;
          if (token.block === "each") {
            const items = value.items ?? (value.text ? [value.text] : []);
            const start = index;
            let body = "";
            if (items.length === 0) {
              run({ ...frame }, "each");
            } else {
              for (const item of items) {
                index = start;
                body += run({ item }, "each");
              }
            }
            out += body;
          } else {
            const show = token.block === "if" ? value.truthy : !value.truthy;
            const inner = run(frame, token.block);
            if (show) out += inner;
          }
          break;
        }
        case "close":
          if (until) return out;
          break;
      }
    }
    return out;
  };
  return run({}, null);
}
