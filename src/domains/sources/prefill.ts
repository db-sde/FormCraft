import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import {
  PERSONAL_PREFILL_TYPES,
  prefillValue,
  supportsPrefill,
} from "@/domains/forms/prefill";
import { signingKey } from "@/lib/crypto/keys";

/**
 * Prefill from a sheet (P2 spec 11), the pure part: the settings, signed
 * links, the lock token and turning a row's text into answers.
 *
 * Signed links. `?pf=` holds the key and a signature, so only someone
 * with the form's link secret (the owner, their email tool or an
 * integration) can make one:
 *
 *   pf = base64url(key) + "." + base64url(HMAC-SHA256(secret, formId + ":" + key))
 *
 * with the key trimmed and UTF-8 encoded. Only a signed key can fill
 * personal answers; a plain `?email=` or hidden field fills the rest.
 */

const Column = z.string().trim().min(1).max(100);
const stableId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

export const PrefillKey = z.object({
  /** signed: `?pf=`; param: `?{name}=`; hidden: the form's hidden field. */
  from: z.enum(["signed", "param", "hidden"]),
  name: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  column: Column,
});
export type PrefillKey = z.infer<typeof PrefillKey>;

export const PrefillField = z.object({
  column: Column,
  questionId: stableId,
  locked: z.boolean().default(false),
});
export type PrefillField = z.infer<typeof PrefillField>;

export const MAX_PREFILL_FIELDS = 20;
export const PREFILL_TIMEOUT_MS = 3000;
export const SIGNED_PARAM = "pf";

/** Answers that identify or reach a person: only a signed key fills them,
 * so changing the email in a link can't show someone else's details. */
const PERSONAL_LABEL =
  /\b(name|e-?mail|phone|mobile|whats ?app|address|street|pin ?code|postcode|zip|birth|dob|aadhaar|passport|pan)\b/i;

export function isPersonalQuestion(q: Pick<QuestionV1, "type" | "label">): boolean {
  return (
    PERSONAL_PREFILL_TYPES.has(q.type) ||
    q.type === "address" ||
    PERSONAL_LABEL.test(q.label)
  );
}

/** Questions a row can fill: single values (as a link can). */
export function prefillable(q: QuestionV1): boolean {
  return supportsPrefill(q);
}

// ---- Signed links -----------------------------------------------------------

export const linkSecretContext = (formId: string) => `prefill-link:${formId}`;

export function newLinkSecret(): string {
  return randomBytes(32).toString("base64url");
}

function signature(secret: string, formId: string, key: string) {
  return createHmac("sha256", secret).update(`${formId}:${key}`).digest("base64url");
}

export function signPrefillKey(secret: string, formId: string, key: string): string {
  const k = key.trim();
  return `${Buffer.from(k, "utf8").toString("base64url")}.${signature(secret, formId, k)}`;
}

/** The key in a signed `pf`, or null when it isn't signed by this form. */
export function readSignedKey(secret: string, formId: string, pf: string): string | null {
  const dot = pf.lastIndexOf(".");
  if (dot <= 0 || pf.length > 1200) return null;
  let key: string;
  try {
    key = Buffer.from(pf.slice(0, dot), "base64url").toString("utf8").trim();
  } catch {
    return null;
  }
  if (!key) return null;
  const given = Buffer.from(pf.slice(dot + 1));
  const expected = Buffer.from(signature(secret, formId, key));
  return given.length === expected.length && timingSafeEqual(given, expected)
    ? key
    : null;
}

/** The form's link with a signed key. */
export function signedLink(formUrl: string, secret: string, formId: string, key: string) {
  const url = new URL(formUrl);
  url.searchParams.set(SIGNED_PARAM, signPrefillKey(secret, formId, key));
  return url.toString();
}

/** A CSV cell: quoted, and never read as a formula by a spreadsheet. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

// ---- Locked answers ---------------------------------------------------------

/**
 * Proof of what the lookup filled in locked questions, for this form, for
 * a day. The browser sends it back when the response is submitted, and
 * the server puts these values back over whatever the request says.
 */
export function lockToken(
  formId: string,
  locked: Record<string, unknown>,
  now = Date.now(),
  secret?: string,
): string {
  const body = Buffer.from(
    JSON.stringify({ f: formId, a: locked, e: now + 24 * 60 * 60_000 }),
  ).toString("base64url");
  const sig = createHmac("sha256", signingKey("prefill-lock", secret))
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

export function readLockToken(
  token: unknown,
  formId: string,
  now = Date.now(),
  secret?: string,
): Record<string, unknown> | null {
  if (typeof token !== "string" || token.length > 20_000) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(
    createHmac("sha256", signingKey("prefill-lock", secret))
      .update(body)
      .digest("base64url"),
  );
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
      f?: string;
      a?: Record<string, unknown>;
      e?: number;
    };
    if (data.f !== formId || typeof data.e !== "number" || data.e < now) return null;
    return data.a && typeof data.a === "object" ? data.a : null;
  } catch {
    return null;
  }
}

/** The submitted answers with locked ones put back to what the lookup
 * found. Without a valid token nothing changes (and nothing was locked). */
export function enforceLocked<T extends Record<string, unknown>>(
  answers: T,
  token: unknown,
  formId: string,
  now = Date.now(),
): T {
  const locked = readLockToken(token, formId, now);
  if (!locked) return answers;
  return { ...answers, ...locked };
}

// ---- A row's text as answers ------------------------------------------------

const pad = (n: number) => String(n).padStart(2, "0");

/** A date cell as YYYY-MM-DD: ISO, "2 Jan 2027", or day/month/year (as
 * written in India). */
export function sheetDate(text: string): string | null {
  const t = text.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  if (m) {
    const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return `${y}-${pad(mo)}-${pad(d)}`;
  }
  if (!/[A-Za-z]/.test(t)) return null;
  const parsed = new Date(`${t} 12:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
}

/** One cell as the question's answer, or undefined when it doesn't fit
 * (a date column into a date question, and so on). */
export function cellAnswer(question: QuestionV1, cell: string): unknown {
  if (!cell.trim()) return undefined;
  let text = cell;
  if (question.type === "date") {
    const date = sheetDate(cell);
    if (!date) return undefined;
    text = date;
  } else if (["number", "rating", "opinion_scale", "slider"].includes(question.type)) {
    // "12,00,000" and "₹ 1,200".
    text = cell.replace(/[,\s₹$€£]/g, "");
  }
  return prefillValue(question, text);
}

/** The row's mapped cells as answers, and which of them are locked. */
export function rowAnswers(
  questions: QuestionV1[],
  fields: PrefillField[],
  row: Record<string, string>,
  options: { signed: boolean },
): { answers: Record<string, unknown>; locked: Record<string, unknown> } {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const answers: Record<string, unknown> = {};
  const locked: Record<string, unknown> = {};
  for (const f of fields) {
    const q = byId.get(f.questionId);
    if (!q || !prefillable(q)) continue;
    if (!options.signed && isPersonalQuestion(q)) continue;
    const cell = row[f.column];
    if (cell === undefined) continue;
    const value = cellAnswer(q, cell);
    if (value === undefined) continue;
    answers[q.id] = value;
    if (f.locked) locked[q.id] = value;
  }
  return { answers, locked };
}
