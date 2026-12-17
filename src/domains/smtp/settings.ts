import { z } from "zod";

/**
 * Custom SMTP (P3 spec 39): the rules shared by the settings page and the
 * server — what can be saved, how a server's reply reads, how an email is
 * named in the log. No I/O here.
 */

export const SMTP_PORTS = [587, 465, 2525] as const;
export type SmtpPort = (typeof SMTP_PORTS)[number];
export const DEFAULT_HOURLY_LIMIT = 200;
export const CONNECT_TIMEOUT_MS = 10_000;
export const SEND_TIMEOUT_MS = 30_000;
/** Retries after a temporary failure: 1, 5 and 15 minutes. */
export const RETRY_MINUTES = [1, 5, 15] as const;
/** Temporary failures in a row that make the server Failing. */
export const FAILURES_TO_FAIL = 3;
/** While failing, the server is tried again this often. */
export const RETRY_SERVER_MS = 15 * 60_000;
/** An email held by the hourly limit this long uses the fallback rule. */
export const MAX_WAIT_MS = 2 * 3_600_000;
/** At most one failure alert per workspace in this time. */
export const ALERT_EVERY_MS = 6 * 3_600_000;
export const TESTS_PER_HOUR = 10;

/** STARTTLS on 587 and 2525, TLS from the start on 465. */
export function securityFor(port: number): "STARTTLS" | "TLS" {
  return port === 465 ? "TLS" : "STARTTLS";
}

const HOST =
  /^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

/** Why a host can't be used, or null. */
export function hostProblem(raw: string): string | null {
  const host = raw.trim().replace(/\.$/, "");
  if (!host) return "Enter your mail server's host, like smtp.zoho.in.";
  if (
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    host.includes(":") ||
    host.startsWith("[")
  ) {
    return "Use the server's host name, not an IP address.";
  }
  if (!HOST.test(host)) return "That isn't a host name, like smtp.zoho.in.";
  if (/(^|\.)(localhost|local|internal)$/i.test(host)) {
    return "This host points to a private address, which we can't connect to.";
  }
  return null;
}

const email = z.string().trim().toLowerCase().max(254).email();

export const SmtpInput = z
  .object({
    host: z.string().trim().toLowerCase().max(253),
    port: z.coerce.number().int(),
    username: z.string().trim().min(1, "Enter the username.").max(200),
    /** A new password; null keeps the saved one. Never sent back. */
    password: z.string().max(500).nullable(),
    fromName: z.string().trim().max(60).nullable(),
    fromAddress: email,
    replyTo: z.union([email, z.literal(""), z.null()]),
    dkimSelector: z
      .union([
        z
          .string()
          .trim()
          .regex(/^[A-Za-z0-9._-]{1,63}$/),
        z.literal(""),
        z.null(),
      ])
      .optional(),
    hourlyLimit: z.coerce.number().int().min(10).max(5000),
    fallback: z.enum(["haikuform", "hold"]),
  })
  .superRefine((v, ctx) => {
    const problem = hostProblem(v.host);
    if (problem) ctx.addIssue({ code: "custom", path: ["host"], message: problem });
    if (v.port === 25) {
      ctx.addIssue({
        code: "custom",
        path: ["port"],
        message: "Port 25 is blocked by most cloud hosts. Use 587.",
      });
    } else if (!(SMTP_PORTS as readonly number[]).includes(v.port)) {
      ctx.addIssue({
        code: "custom",
        path: ["port"],
        message: "Use port 587, 465 or 2525.",
      });
    }
  });
export type SmtpInput = z.infer<typeof SmtpInput>;

/** The first message of a failed parse, for the page. */
export function inputProblem(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Check the settings.";
  const field = String(issue.path[0] ?? "");
  if (issue.code === "custom") return issue.message;
  return (
    {
      fromAddress: "Enter the From address, like support@lotusfibre.in.",
      replyTo: "Enter a reply-to address, or leave it empty.",
      hourlyLimit: "The sending limit is 10 to 5,000 an hour.",
      dkimSelector: "A DKIM selector is letters, numbers, dots and dashes.",
      username: "Enter the username, up to 200 characters.",
      password: "The password is up to 500 characters.",
      fromName: "The From name is up to 60 characters.",
    }[field] ?? issue.message
  );
}

/** "meera.iyer@outlook.com" → "meera.i…@outlook.com": the log never shows
 * a whole address. */
export function maskAddress(address: string): string {
  const [local, domain] = address.split("@");
  if (!domain) return "…";
  return local.length <= 7 ? `${local}@${domain}` : `${local.slice(0, 7)}…@${domain}`;
}

/** How an email reads in the log. */
export function emailLabel(
  kind:
    "confirmation" | "notification" | "approval" | "portal_code" | "recovery" | "other",
  to: string[],
): string {
  const who = to[0] ? maskAddress(to[0]) : "";
  const text = {
    confirmation: `Confirmation to ${who}`,
    notification: "New response alert",
    approval: `Approval email to ${who}`,
    portal_code: `Portal sign-in code to ${who}`,
    recovery: `Recovery email to ${who}`,
    other: `Email to ${who}`,
  }[kind];
  return text.slice(0, 160);
}

/** A server's reply, one line, at most 300 characters, never a password. */
export function cleanReply(reply: unknown, secret?: string | null): string | null {
  if (typeof reply !== "string" || !reply.trim()) return null;
  let text = reply
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (secret) text = text.split(secret).join("•••");
  return text.slice(0, 300);
}

/** What a send's failure means for the queue. */
export type FailureKind = "temp" | "perm" | "server";

export type SmtpErrorLike = {
  code?: string;
  responseCode?: number;
  response?: string;
  command?: string;
  message?: string;
  cause?: unknown;
};

const CERT_CODES = new Set([
  "CERT_HAS_EXPIRED",
  "CERT_NOT_YET_VALID",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "CERT_UNTRUSTED",
  "CERT_REVOKED",
]);

function certCode(error: SmtpErrorLike): string | null {
  let current: unknown = error;
  for (let i = 0; i < 4 && current && typeof current === "object"; i++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && CERT_CODES.has(code)) return code;
    current = (current as { cause?: unknown }).cause;
  }
  const text = `${error.message ?? ""}`;
  for (const code of CERT_CODES) if (text.includes(code)) return code;
  if (/certificate|self[- ]signed|altnames/i.test(text)) return "CERT_UNTRUSTED";
  return null;
}

/**
 * A failure in words, with what it means: the server's own reply goes
 * underneath on the page. `expiredOn` is the certificate's end date when
 * known.
 */
export function explainSmtpError(
  error: SmtpErrorLike,
  ctx: { host: string; port: number; fromAddress: string; expiredOn?: string | null },
): { kind: FailureKind; message: string; reply: string | null } {
  const reply = cleanReply(error.response ?? error.message ?? null);
  const code = error.responseCode;
  const cert = certCode(error);
  if (cert) {
    return {
      kind: "server",
      message:
        cert === "CERT_HAS_EXPIRED" && ctx.expiredOn
          ? `The certificate for ${ctx.host} isn't valid (expired ${ctx.expiredOn}).`
          : cert === "CERT_HAS_EXPIRED"
            ? `The certificate for ${ctx.host} isn't valid (it has expired).`
            : `The certificate for ${ctx.host} isn't valid.`,
      reply: cleanReply(error.message ?? null),
    };
  }
  const text = `${error.response ?? ""} ${error.message ?? ""}`;
  if (/SmtpClientAuthentication is disabled|5\.7\.139/i.test(text)) {
    return {
      kind: "server",
      message:
        "Microsoft 365 has SMTP sign-in turned off for this mailbox. An admin can turn on 'Authenticated SMTP' for it.",
      reply,
    };
  }
  if (error.code === "EAUTH" || code === 535 || code === 534 || code === 530) {
    return {
      kind: "server",
      message: `${ctx.host} refused the username or password (${code ?? 535}). For Google Workspace and Zoho with two-step sign-in, use an app password.`,
      reply,
    };
  }
  if (error.command === "MAIL FROM" && code && code >= 500) {
    return {
      kind: "server",
      message: `${ctx.host} won't let this username send as ${ctx.fromAddress} (${code}). Use the address the account owns.`,
      reply,
    };
  }
  if (
    error.code === "ETIMEDOUT" ||
    error.code === "ECONNECTION" ||
    error.code === "ECONNREFUSED" ||
    error.code === "EDNS" ||
    error.code === "ESOCKET" ||
    error.code === "EGREETING"
  ) {
    return {
      kind: "temp",
      message: `Couldn't reach ${ctx.host} on port ${ctx.port} within 10 seconds. Check the host and port.`,
      reply,
    };
  }
  if (error.code === "ETLS" || /STARTTLS|TLS/i.test(error.code ?? "")) {
    return {
      kind: "server",
      message: `${ctx.host} didn't offer an encrypted connection on port ${ctx.port}. Use 587 or 465.`,
      reply,
    };
  }
  if (code && code >= 400 && code < 500) {
    return {
      kind: "temp",
      message: `${ctx.host} asked us to try later (${code}).`,
      reply,
    };
  }
  if (code && code >= 500) {
    return {
      kind: "perm",
      message: `${ctx.host} refused this email (${code}).`,
      reply,
    };
  }
  return {
    kind: "temp",
    message: `Couldn't send through ${ctx.host}. ${reply ?? "No reply."}`.slice(0, 300),
    reply,
  };
}

/** The domain part of an address. */
export function domainOf(address: string): string {
  return address.split("@")[1]?.toLowerCase() ?? "";
}

export type DnsState = "found" | "missing" | "unknown";
export type DnsCheck = {
  state: DnsState;
  /** The record found, or where we looked. */
  value: string | null;
  advice: string | null;
};
export type DnsChecks = {
  domain: string;
  spf: DnsCheck;
  dkim: DnsCheck;
  dmarc: DnsCheck;
};

/** Terms of an SPF record that each cost a DNS lookup (RFC 7208 §4.6.4). */
export function spfLookupTerms(record: string): { includes: string[]; count: number } {
  const includes: string[] = [];
  let count = 0;
  for (const term of record.trim().split(/\s+/).slice(1)) {
    const t = term.replace(/^[+~?-]/, "").toLowerCase();
    if (t.startsWith("include:")) {
      count += 1;
      includes.push(t.slice(8));
    } else if (t.startsWith("redirect=")) {
      count += 1;
      includes.push(t.slice(9));
    } else if (
      t === "a" ||
      t.startsWith("a:") ||
      t.startsWith("a/") ||
      t === "mx" ||
      t.startsWith("mx:") ||
      t.startsWith("mx/") ||
      t === "ptr" ||
      t.startsWith("ptr:") ||
      t.startsWith("exists:")
    ) {
      count += 1;
    }
  }
  return { includes, count };
}

export function spfAdvice(
  domain: string,
  found: boolean,
  lookups: number,
): string | null {
  if (!found) {
    return "Add your mail provider's SPF include, for example include:zoho.in. Ask your provider for the exact value.";
  }
  return lookups > 10 ? "Your SPF record has too many lookups and may fail." : null;
}

export function dmarcAdvice(domain: string): string {
  return `Add a DMARC record. Start with v=DMARC1; p=none; rua=mailto:dmarc@${domain}`;
}
