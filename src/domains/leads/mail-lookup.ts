import "server-only";
import { Resolver } from "node:dns/promises";

/**
 * Can a domain receive email? Its MX records, else (RFC 5321 §5.1) an A or
 * AAAA record. A "null MX" (RFC 7505: one record pointing at ".") means
 * it never takes mail. `null` when the lookup failed or took longer than
 * `timeoutMs`: the caller then accepts the address, since a real person
 * must never be turned away because our DNS was slow.
 */
export type MailLookup = (domain: string) => Promise<boolean | null>;

export const LOOKUP_TIMEOUT_MS = 1500;

const NO_RECORDS = new Set(["ENODATA", "ENOTFOUND", "NXDOMAIN"]);

function errorCode(error: unknown): string {
  return (error as { code?: string } | null)?.code ?? "";
}

/** The resolver the server uses: the system's, or EMAIL_DNS_SERVERS
 * ("127.0.0.1:4609,…") when set (a stand-in in tests). */
export function dnsMailLookup(timeoutMs = LOOKUP_TIMEOUT_MS): MailLookup {
  return async (domain) => {
    const resolver = new Resolver({ timeout: timeoutMs, tries: 1 });
    const servers = process.env.EMAIL_DNS_SERVERS?.split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (servers?.length) resolver.setServers(servers);

    const lookup = (async (): Promise<boolean | null> => {
      try {
        const mx = await resolver.resolveMx(domain);
        if (mx.length === 0) throw Object.assign(new Error("no mx"), { code: "ENODATA" });
        const nullMx = mx.every((r) => r.exchange === "" || r.exchange === ".");
        return !nullMx;
      } catch (error) {
        if (errorCode(error) === "ENOTFOUND") return false;
        if (!NO_RECORDS.has(errorCode(error))) return null;
      }
      // No MX: the domain's own address takes mail, if it has one.
      for (const kind of ["resolve4", "resolve6"] as const) {
        try {
          if ((await resolver[kind](domain)).length > 0) return true;
        } catch (error) {
          if (!NO_RECORDS.has(errorCode(error))) return null;
        }
      }
      return false;
    })();

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    try {
      return await Promise.race([lookup, timeout]);
    } finally {
      clearTimeout(timer);
      resolver.cancel();
    }
  };
}
