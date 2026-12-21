import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import type { AnswerMap } from "@/domains/logic";
import { renderRecall } from "@/domains/logic/recall";
import { translateSchema } from "@/domains/forms/i18n";
import { checkboxText } from "@/domains/forms/toggles";
import { signingKey } from "@/lib/crypto/keys";
import { isConsentQuestion } from "./checks";
import { zonedStamp } from "@/lib/time/format";

type Client = SupabaseClient<Database>;

/**
 * Consent certificates (P2 spec 5): a record, made when the response is
 * sent, of exactly what the respondent saw and agreed to. Sealed in the
 * same transaction as the response (complete_response_atomic), never
 * changed afterwards (a trigger refuses updates), and checkable by anyone
 * holding the JSON at /consent/verify.
 *
 * contentHash is the SHA-256 of the body's canonical JSON (keys sorted,
 * no spaces); signature is an HMAC of contentHash with a key derived from
 * APP_SECRET, so a body we didn't seal can't be passed off as ours.
 */

export type CertificateConsent = {
  questionId: string;
  /** The exact title, description and box text shown, after recall. */
  text: string;
  language: string;
  checked: boolean;
  /** When the box was ticked, by the respondent's clock, as reported. */
  checkedAt?: string;
};

export type CertificateBody = {
  id: string;
  responseId: string;
  formId: string;
  /** The published version the person saw. */
  formVersion: number;
  /** Server time, UTC. */
  createdAt: string;
  consents: CertificateConsent[];
  /** Where the form was: for an embed, the page around it. */
  pageUrl: string;
  /** Kept in full; shown masked. */
  ipAddress: string;
  userAgent: string;
};

export type SealedCertificate = {
  id: string;
  workspace_id: string;
  body: CertificateBody;
  content_hash: string;
  signature: string;
};

/** What the downloaded JSON holds: the body, its hash and signature. */
export type CertificateFile = CertificateBody & {
  contentHash: string;
  signature: string;
};

const ID_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** "HKC-7Q2M-91XA-4D8E": 60 random bits, in Crockford's base 32. */
export function certificateId(): string {
  const bytes = randomBytes(12);
  const chars = [...bytes].map((b) => ID_ALPHABET[b % 32]);
  return `HKC-${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars
    .slice(8, 12)
    .join("")}`;
}

export const CERTIFICATE_ID = /^HKC(-[0-9A-HJKMNP-TV-Z]{4}){3}$/;

/** JSON with keys sorted at every level and no spaces: the same body
 * always gives the same bytes. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

export function contentHashOf(body: CertificateBody): string {
  return createHash("sha256").update(canonicalJson(body)).digest("hex");
}

export function signatureOf(contentHash: string, secret?: string): string {
  return createHmac("sha256", signingKey("consent-certificate", secret))
    .update(contentHash)
    .digest("hex");
}

function equalHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/** "49.36.112.18" → "49.36.112.•••"; IPv6 keeps its first four groups. */
export function maskIp(ip: string): string {
  if (!ip) return "";
  if (ip.includes(".") && !ip.includes(":")) {
    const parts = ip.split(".");
    return [...parts.slice(0, 3), "•••"].join(".");
  }
  const groups = ip.split(":");
  return [...groups.slice(0, 4), "•••"].join(":");
}

/** A page address with no query or fragment (they can carry answers). */
export function cleanPageUrl(raw: string | null | undefined): string {
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return `${url.origin}${url.pathname}`.slice(0, 500);
  } catch {
    return "";
  }
}

function consentText(question: QuestionV1): string[] {
  const pieces = [question.label, question.description];
  if (question.type === "checkbox") pieces.push(checkboxText(question));
  if (question.type === "yes_no") pieces.push(question.settings.switchLabel);
  if (question.type === "consent") {
    pieces.push(question.settings.content, question.settings.acknowledgeLabel);
    pieces.push(question.settings.optInLabel);
  }
  return uniquePieces(pieces.filter((p): p is string => !!p && p.trim() !== ""));
}

/** Each piece once: a box label that repeats the question's title was
 * shown, and sealed, twice (bug list HF-44). */
function uniquePieces(pieces: string[]): string[] {
  const seen = new Set<string>();
  return pieces.filter((p) => {
    const key = p.trim().replace(/\s+/g, " ").toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function isChecked(question: QuestionV1, value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (question.type === "yes_no") return value === true;
  if (question.type === "consent") {
    return !!(value as { acknowledged?: unknown }).acknowledged;
  }
  if (typeof value === "object") return (value as { value?: unknown }).value === true;
  return value === true;
}

/** The consent questions on the path taken, as the respondent saw them.
 * Empty when there are none. */
export function certificateConsents(
  schema: FormSchemaV1,
  pathIds: ReadonlySet<string>,
  answers: AnswerMap,
  context: {
    language: string | null;
    hidden: Record<string, string>;
    variables: Record<string, unknown>;
    ticks?: Record<string, string>;
    now: Date;
  },
): CertificateConsent[] {
  const language = context.language || schema.languages?.default || "en";
  const shown = context.language ? translateSchema(schema, context.language) : schema;
  const source = {
    schema: shown,
    answers,
    variables: context.variables as never,
    hidden: context.hidden,
  };
  return shown.questions
    .filter((q) => pathIds.has(q.id) && isConsentQuestion(q))
    .map((q) => {
      const checked = isChecked(q, answers[q.id]);
      const tick = context.ticks?.[q.id];
      const at = tick ? Date.parse(tick) : NaN;
      // A tick time from the browser, if it's a real time that isn't
      // more than a minute ahead of ours.
      const checkedAt =
        checked && Number.isFinite(at) && at <= context.now.getTime() + 60_000
          ? new Date(at).toISOString()
          : undefined;
      return {
        questionId: q.id,
        text: consentText(q)
          .map((piece) => renderRecall(piece, source))
          .join("\n\n"),
        language,
        checked,
        ...(checkedAt ? { checkedAt } : {}),
      };
    });
}

export function sealCertificate(
  body: Omit<CertificateBody, "id"> & { id?: string },
  workspaceId: string,
): SealedCertificate {
  const full: CertificateBody = { ...body, id: body.id ?? certificateId() };
  const contentHash = contentHashOf(full);
  return {
    id: full.id,
    workspace_id: workspaceId,
    body: full,
    content_hash: contentHash,
    signature: signatureOf(contentHash),
  };
}

export function certificateFile(row: {
  body: Json;
  content_hash: string;
  signature: string;
}): CertificateFile {
  return {
    ...(row.body as unknown as CertificateBody),
    contentHash: row.content_hash,
    signature: row.signature,
  };
}

/** The downloadable JSON: canonical, so the same certificate always
 * downloads as the same bytes. */
export function certificateJson(row: {
  body: Json;
  content_hash: string;
  signature: string;
}): string {
  return canonicalJson(certificateFile(row));
}

export type VerifyOutcome = "match" | "mismatch" | "unreadable" | "unknown";

/**
 * Whether a downloaded certificate is the one we sealed: its body hashes
 * to what we stored for that id, and our signature over that hash holds.
 * Says nothing else about the response.
 */
export async function verifyCertificate(
  admin: Client,
  id: string,
  fileText: string,
): Promise<VerifyOutcome> {
  if (!CERTIFICATE_ID.test(id)) return "unknown";
  const { data: row } = await admin
    .from("consent_certificates")
    .select("content_hash, signature")
    .eq("id", id)
    .maybeSingle();
  if (!row) return "unknown";
  let parsed: unknown;
  try {
    parsed = JSON.parse(fileText);
  } catch {
    return "unreadable";
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "unreadable";
  const {
    contentHash: claimedHash,
    signature: claimedSignature,
    ...body
  } = parsed as Record<string, unknown>;
  if ((body as { id?: unknown }).id !== id) return "mismatch";
  const hash = createHash("sha256").update(canonicalJson(body)).digest("hex");
  const sealedByUs = equalHex(signatureOf(row.content_hash), row.signature);
  const same =
    equalHex(hash, row.content_hash) &&
    claimedHash === row.content_hash &&
    claimedSignature === row.signature;
  return sealedByUs && same ? "match" : "mismatch";
}

/** "Chrome 131 on Android 15", roughly, from a user agent. */
export function browserLabel(userAgent: string): string {
  const ua = userAgent || "";
  const browser =
    /Edg\/(\d+)/.exec(ua)?.[1] !== undefined
      ? `Edge ${/Edg\/(\d+)/.exec(ua)![1]}`
      : /(?:Chrome|CriOS)\/(\d+)/.exec(ua)
        ? `Chrome ${/(?:Chrome|CriOS)\/(\d+)/.exec(ua)![1]}`
        : /(?:Firefox|FxiOS)\/(\d+)/.exec(ua)
          ? `Firefox ${/(?:Firefox|FxiOS)\/(\d+)/.exec(ua)![1]}`
          : /Version\/(\d+)[\d.]* .*Safari/.exec(ua)
            ? `Safari ${/Version\/(\d+)/.exec(ua)![1]}`
            : null;
  const system = /Android (\d+)/.exec(ua)
    ? `Android ${/Android (\d+)/.exec(ua)![1]}`
    : /(?:iPhone|iPad).* OS (\d+)/.exec(ua)
      ? `iOS ${/ OS (\d+)/.exec(ua)![1]}`
      : /Windows NT/.test(ua)
        ? "Windows"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : null;
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system ?? (ua.slice(0, 80) || "Unknown");
}

/** The certificate as rows of label and value, for the page and the PDF. */
/**
 * A notice's text without its formatting marks, for a PDF (retest
 * HF-58): "## Heading" is "Heading", "**bold**" is "bold", "- item" is
 * "• item", "[text](url)" is "text (url)".
 */
export function noticePlainText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) =>
      line
        .replace(/^\s*#{1,3} +/, "")
        .replace(/^\s*[-*] +/, "• ")
        .replace(/\*\*(.+?)\*\*/g, "$1")
        .replace(/__(.+?)__/g, "$1")
        .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1$2")
        .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, "$1 ($2)"),
    )
    .join("\n");
}

export function certificateRows(
  body: CertificateBody,
  options: {
    formTitle: string;
    timeZone?: string;
    /** Decides 12- or 24-hour time. */
    locale?: string;
    /** The version as Version history numbers it (publish order), for
     * certificates sealed with the raw number (retest HF-44). */
    version?: number | null;
    /** For a PDF: the notice without its formatting marks. */
    plainText?: boolean;
  },
): { label: string; value: string }[] {
  // The app's one style in the viewer's zone (round-two retest HF-38),
  // "21 Dec 2026, 6:31 AM GMT+5:30": a certificate keeps the zone's name,
  // since it records exactly when.
  const when = (iso: string) =>
    zonedStamp(iso, { timeZone: options.timeZone ?? "UTC", locale: options.locale });
  const rows: { label: string; value: string }[] = [];
  body.consents.forEach((c, i) => {
    const n = body.consents.length > 1 ? ` ${i + 1}` : "";
    // Certificates sealed before the repeat was fixed show it once too;
    // the sealed file itself never changes.
    rows.push({
      label: `Consent${n}`,
      value: (() => {
        const text = uniquePieces(c.text.split("\n\n")).join("\n\n");
        return options.plainText ? noticePlainText(text) : text;
      })(),
    });
    rows.push({
      label: `Box${n}`,
      value: c.checked ? "Ticked by the respondent" : "Not ticked",
    });
    if (c.checkedAt) rows.push({ label: `Ticked at${n}`, value: when(c.checkedAt) });
  });
  rows.push({ label: "Sent at", value: when(body.createdAt) });
  rows.push({
    label: "Form",
    // The version the respondent saw, which may be older than the
    // form's latest (bug list HF-44).
    value: `${options.formTitle} · version ${options.version ?? body.formVersion}, the one they filled in`,
  });
  if (body.pageUrl) rows.push({ label: "Page", value: body.pageUrl });
  rows.push({ label: "IP address", value: maskIp(body.ipAddress) || "Not known" });
  rows.push({ label: "Browser", value: browserLabel(body.userAgent) });
  rows.push({ label: "Language", value: body.consents[0]?.language ?? "en" });
  return rows;
}
