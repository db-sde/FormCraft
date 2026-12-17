import "server-only";
import { resolveTxt } from "node:dns/promises";
import {
  dmarcAdvice,
  spfAdvice,
  spfLookupTerms,
  type DnsCheck,
  type DnsChecks,
} from "./settings";

/**
 * SPF, DKIM and DMARC for the From address's domain (P3 spec 39), with
 * Node's own resolver and no outside service. Advice only: never blocks a
 * save. "Can't tell" when DNS doesn't answer.
 */

export type TxtResolver = (name: string) => Promise<string[][]>;

const NOT_FOUND = new Set(["ENOTFOUND", "ENODATA", "ENONAME", "NXDOMAIN"]);

async function txt(name: string, resolver: TxtResolver): Promise<string[] | "unknown"> {
  try {
    return (await resolver(name)).map((parts) => parts.join(""));
  } catch (error) {
    const code = (error as { code?: string }).code ?? "";
    return NOT_FOUND.has(code) ? [] : "unknown";
  }
}

/** Lookups an SPF record costs, following includes (at most 10 deep, 30 records). */
async function spfLookups(record: string, resolver: TxtResolver): Promise<number> {
  let total = 0;
  let fetched = 0;
  const queue: { record: string; depth: number }[] = [{ record, depth: 0 }];
  while (queue.length) {
    const next = queue.shift()!;
    const { includes, count } = spfLookupTerms(next.record);
    total += count;
    if (total > 10 || next.depth >= 10) break;
    for (const domain of includes) {
      if (fetched >= 30) break;
      fetched += 1;
      const records = await txt(domain, resolver);
      const spf =
        records === "unknown" ? undefined : records.find((r) => /^v=spf1\b/i.test(r));
      if (spf) queue.push({ record: spf, depth: next.depth + 1 });
    }
  }
  return total;
}

export async function checkDns(
  domain: string,
  selector: string | null,
  resolver: TxtResolver = resolveTxt,
): Promise<DnsChecks> {
  const root = await txt(domain, resolver);
  let spf: DnsCheck;
  if (root === "unknown") {
    spf = { state: "unknown", value: null, advice: null };
  } else {
    const record = root.find((r) => /^v=spf1\b/i.test(r)) ?? null;
    const lookups = record ? await spfLookups(record, resolver) : 0;
    spf = {
      state: record ? "found" : "missing",
      value: record?.slice(0, 300) ?? null,
      advice: spfAdvice(domain, Boolean(record), lookups),
    };
  }

  let dkim: DnsCheck;
  if (!selector) {
    dkim = {
      state: "unknown",
      value: null,
      advice: "Tell us your DKIM selector to check it.",
    };
  } else {
    const name = `${selector}._domainkey.${domain}`;
    const records = await txt(name, resolver);
    dkim =
      records === "unknown"
        ? { state: "unknown", value: name, advice: null }
        : records.some((r) => /v=DKIM1|k=rsa|k=ed25519|p=/i.test(r))
          ? { state: "found", value: name, advice: null }
          : {
              state: "missing",
              value: name,
              advice: `No DKIM key at ${name}. Check the selector with your mail provider.`,
            };
  }

  const dmarcRecords = await txt(`_dmarc.${domain}`, resolver);
  const dmarc: DnsCheck =
    dmarcRecords === "unknown"
      ? { state: "unknown", value: null, advice: null }
      : (() => {
          const record = dmarcRecords.find((r) => /^v=DMARC1\b/i.test(r)) ?? null;
          return record
            ? { state: "found" as const, value: record.slice(0, 300), advice: null }
            : { state: "missing" as const, value: null, advice: dmarcAdvice(domain) };
        })();

  return { domain, spf, dkim, dmarc };
}
