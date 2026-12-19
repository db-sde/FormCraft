import { Resend } from "resend";

/**
 * One way to send an email, for the Phase 3 senders (documents, rule
 * emails, digests). Tests pass their own `send`; without an API key
 * nothing is sent and the caller records why.
 */

export type OutgoingEmail = {
  to: string[];
  subject: string;
  html: string;
  text: string;
  attachments?: { filename: string; content: Uint8Array }[];
  /** The same key never sends twice (a retried job, a duplicate run). */
  idempotencyKey?: string;
  /** A workspace's sender name (email branding); the address stays ours. */
  fromName?: string;
  /** Where replies go (custom email templates). */
  replyTo?: string;
  /** A whole From header, set for white-labelled workspaces (P1 spec 3,
   * phase B): the agency's own domain once verified. Wins over fromName. */
  from?: string;
  /**
   * Whose email this is, for a workspace's own mail server (P3 spec 39):
   * `routedSender` queues it for that server when it's on. `alwaysDeliver`
   * sends it through Haikuform when the server fails, even when the owner
   * holds failed emails (portal sign-in codes).
   */
  smtp?: { workspaceId: string; label: string; alwaysDeliver?: boolean };
  /** Extra headers (survey sends' List-Unsubscribe, P3 spec 40). */
  headers?: Record<string, string>;
};

/** The From header: the configured sender, or "<name> via Haikuform" at
 * the same address when a workspace brands its emails. */
export function fromHeader(fromName?: string): string {
  const address = ownFromAddress();
  const name = fromName?.replace(/[<>"@,;\r\n]/g, "").trim();
  // Always Haikuform's own name, whatever EMAIL_FROM's says (bug list
  // HF-87: an old setting sent as "FormCraft"); only its address is used.
  if (!name) return `Haikuform <${address}>`;
  return `${name} via Haikuform <${address}>`;
}

/** The address part of Haikuform's own sender (EMAIL_FROM). */
export function ownFromAddress(): string {
  const base = process.env.EMAIL_FROM ?? "Haikuform <notifications@haikuform.local>";
  return /<([^>]+)>/.exec(base)?.[1] ?? base;
}

/** "Acme Forms <forms@mail.acme.agency>": a white-labelled sender, with no
 * "via Haikuform". The name is cleaned the way fromHeader cleans it. */
export function whiteLabelFrom(name: string, address: string): string {
  const clean = name.replace(/[<>"@,;\r\n]/g, "").trim();
  return clean ? `${clean} <${address}>` : address;
}

export type Send = (
  email: OutgoingEmail,
) => Promise<{ ok: true; id?: string } | { ok: false; error?: string }>;

/** Resend, when configured; null otherwise. */
export function defaultSender(): Send | null {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  return async (email) => {
    try {
      const { data, error } = await new Resend(key).emails.send(
        {
          from: email.from ?? fromHeader(email.fromName),
          to: email.to,
          subject: email.subject,
          html: email.html,
          text: email.text,
          ...(email.replyTo ? { replyTo: email.replyTo } : {}),
          ...(email.headers ? { headers: email.headers } : {}),
          attachments: email.attachments?.map((a) => ({
            filename: a.filename,
            content: Buffer.from(a.content),
          })),
        },
        email.idempotencyKey ? { idempotencyKey: email.idempotencyKey } : undefined,
      );
      return error
        ? { ok: false, error: error.message.slice(0, 300) }
        : { ok: true, id: data?.id };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message.slice(0, 300) : undefined,
      };
    }
  };
}

/** What a batch send says about each email, in order. A retryable
 * failure (429 or 5xx) may go again later; any other doesn't. */
export type BatchResult =
  { ok: true; ids: string[] } | { ok: false; retry: boolean; error: string };
export type SendBatch = (
  emails: OutgoingEmail[],
  idempotencyKey?: string,
) => Promise<BatchResult>;

/** Resend's batch endpoint (up to 100 emails, no attachments), when
 * configured; null otherwise. */
export function defaultBatchSender(): SendBatch | null {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  return async (emails, idempotencyKey) => {
    try {
      const { data, error } = await new Resend(key).batch.send(
        emails.map((email) => ({
          from: email.from ?? fromHeader(email.fromName),
          to: email.to,
          subject: email.subject,
          html: email.html,
          text: email.text,
          ...(email.replyTo ? { replyTo: email.replyTo } : {}),
          ...(email.headers ? { headers: email.headers } : {}),
        })),
        idempotencyKey ? { idempotencyKey } : undefined,
      );
      if (error) {
        const status = error.statusCode ?? 500;
        return {
          ok: false,
          retry: status === 429 || status >= 500,
          error: error.message.slice(0, 300),
        };
      }
      const ids = (data?.data ?? []).map((d) => d.id);
      return ids.length === emails.length
        ? { ok: true, ids }
        : { ok: false, retry: false, error: "The provider didn't take every email." };
    } catch (error) {
      return {
        ok: false,
        retry: true,
        error:
          error instanceof Error
            ? error.message.slice(0, 300)
            : "Couldn't reach the provider.",
      };
    }
  };
}

export const EMAIL_ADDRESS = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

/** A single, well-formed address, or null — never a list someone typed
 * into an answer to reach other people. */
export function cleanAddress(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim();
  return email.length <= 254 && EMAIL_ADDRESS.test(email) ? email.toLowerCase() : null;
}

/** A subject line: one line, no control characters, at most 200 chars. */
export function cleanSubject(text: string): string {
  return text
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}
