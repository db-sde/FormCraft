import { lookup as dnsLookup } from "node:dns/promises";
import nodemailer from "nodemailer";
import { classifyAddress } from "@/domains/webhooks/url-safety";
import type { OutgoingEmail } from "@/domains/notifications/mailer";
import {
  CONNECT_TIMEOUT_MS,
  SEND_TIMEOUT_MS,
  cleanReply,
  explainSmtpError,
  hostProblem,
  type FailureKind,
  type SmtpErrorLike,
} from "./settings";

/**
 * Talking to a workspace's own mail server (P3 spec 39). The host is
 * resolved before every connection and private, loopback, link-local and
 * cloud-metadata addresses are refused; the connection then goes to the
 * address we checked, with the host name kept for the certificate check,
 * so a DNS answer that changes in between can't point us inward. TLS is
 * always required and certificates are always checked.
 */

export type ServerConfig = {
  host: string;
  port: number;
  username: string;
  fromName: string | null;
  fromAddress: string;
  replyTo: string | null;
};

export type Lookup = (host: string) => Promise<{ address: string; family: number }[]>;

export type ConnectDeps = {
  lookup?: Lookup;
  /** Extra TLS options (tests trust their own certificate authority). */
  tls?: { ca?: string | Buffer };
  /** Loopback is allowed in tests only, never in a running app. */
  allowLoopback?: boolean;
  /** Tests listen on a free port; the app only uses 587, 465 and 2525. */
  testPort?: number;
};

const PRIVATE = "This host points to a private address, which we can't connect to.";

/** The address to connect to, or why not. */
export async function resolveServer(
  host: string,
  deps: ConnectDeps = {},
): Promise<{ ok: true; address: string } | { ok: false; message: string }> {
  const problem = hostProblem(host);
  if (problem) return { ok: false, message: problem };
  let addresses: { address: string }[];
  try {
    addresses = await (deps.lookup ?? ((h) => dnsLookup(h, { all: true })))(host);
  } catch {
    return { ok: false, message: `Couldn't find ${host}. Check the host name.` };
  }
  if (addresses.length === 0) {
    return { ok: false, message: `Couldn't find ${host}. Check the host name.` };
  }
  const loopbackOk = deps.allowLoopback === true && process.env.NODE_ENV === "test";
  for (const { address } of addresses) {
    const verdict = classifyAddress(address);
    if (verdict === null || verdict === "reserved")
      return { ok: false, message: PRIVATE };
    if (verdict === "loopback" && !loopbackOk) return { ok: false, message: PRIVATE };
  }
  return { ok: true, address: addresses[0].address };
}

export type Transport = {
  send(email: OutgoingEmail, from: string, replyTo: string | null): Promise<SendOutcome>;
  close(): void;
};

export type SendOutcome =
  | { ok: true; reply: string | null }
  | { ok: false; kind: FailureKind; message: string; reply: string | null };

/** A pooled connection for one workspace: one at a time, up to 50 emails. */
export function openTransport(
  config: ServerConfig,
  password: string,
  address: string,
  deps: ConnectDeps = {},
): Transport {
  const transporter = nodemailer.createTransport({
    pool: true,
    maxConnections: 1,
    maxMessages: 50,
    host: address,
    port: deps.testPort && process.env.NODE_ENV === "test" ? deps.testPort : config.port,
    secure: config.port === 465,
    requireTLS: config.port !== 465,
    servername: config.host,
    auth: { user: config.username, pass: password },
    connectionTimeout: CONNECT_TIMEOUT_MS,
    greetingTimeout: CONNECT_TIMEOUT_MS,
    socketTimeout: SEND_TIMEOUT_MS,
    tls: {
      servername: config.host,
      rejectUnauthorized: true,
      minVersion: "TLSv1.2",
      ...(deps.tls?.ca ? { ca: deps.tls.ca } : {}),
    },
    disableFileAccess: true,
    disableUrlAccess: true,
    logger: false,
    debug: false,
  });
  return {
    async send(email, from, replyTo) {
      try {
        const info = await Promise.race([
          transporter.sendMail({
            from,
            to: email.to,
            subject: email.subject,
            html: email.html,
            text: email.text,
            ...(replyTo ? { replyTo } : {}),
            attachments: email.attachments?.map((a) => ({
              filename: a.filename,
              content: Buffer.from(a.content),
            })),
            disableFileAccess: true,
            disableUrlAccess: true,
          }),
          new Promise<never>((_, reject) =>
            setTimeout(
              () => reject(Object.assign(new Error("Timed out"), { code: "ETIMEDOUT" })),
              CONNECT_TIMEOUT_MS + SEND_TIMEOUT_MS,
            ).unref?.(),
          ),
        ]);
        return {
          ok: true,
          reply: cleanReply((info as { response?: string }).response, password),
        };
      } catch (error) {
        const e = error as SmtpErrorLike;
        const explained = explainSmtpError(e, config);
        return {
          ok: false,
          kind: explained.kind,
          message: explained.message,
          reply: cleanReply(explained.reply, password),
        };
      }
    },
    close() {
      transporter.close();
    },
  };
}

/** "Lotus Fibre <support@lotusfibre.in>" */
export function smtpFrom(name: string | null | undefined, address: string): string {
  const clean = (name ?? "").replace(/[<>"@,;\r\n]/g, "").trim();
  return clean ? `${clean} <${address}>` : address;
}
