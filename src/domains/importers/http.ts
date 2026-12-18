import { DAILY_CAP_WAIT_MS, MAX_RETRIES, dailyLimitMessage, retryAfterMs } from "./rules";
import { TOOLS, type ImportTool } from "./tools";

/**
 * Calls to another tool's API with the owner's token (P3 spec 60). On a
 * 429 it waits as Retry-After says (or 30 s) and tries again, up to 5
 * times; a daily cap stops the import so it can pick up later. A wait
 * that would run past the step's deadline isn't slept: it throws
 * `ImportYield`, and the step saves where it was and goes again after
 * the wait. The token goes in a header only: never in a URL, a log line
 * or an error.
 */

export type Credentials = {
  token: string;
  /** Wufoo's account subdomain. */
  subdomain?: string;
  /** Jotform and SurveyMonkey EU accounts. */
  region?: "us" | "eu";
};

/** Why an import stopped; `message` is for the owner. */
export class ImportStop extends Error {
  constructor(
    readonly reason: "auth" | "daily_limit" | "not_found" | "failed" | "encrypted",
    message: string,
  ) {
    super(message);
    this.name = "ImportStop";
  }
}

/** A wait (a 429's Retry-After) longer than the step has left: the
 * step stops for now and is picked up again once `until` has passed. */
export class ImportYield extends Error {
  constructor(readonly until: number) {
    super("import_yield");
    this.name = "ImportYield";
  }
}

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export type Http = {
  get<T = unknown>(path: string, query?: Record<string, string | number>): Promise<T>;
};

export function apiBase(tool: ImportTool, credentials: Credentials): string {
  switch (tool) {
    case "typeform":
      return "https://api.typeform.com";
    case "jotform":
      return credentials.region === "eu"
        ? "https://eu-api.jotform.com"
        : "https://api.jotform.com";
    case "surveymonkey":
      return credentials.region === "eu"
        ? "https://api.eu.surveymonkey.com/v3"
        : "https://api.surveymonkey.com/v3";
    case "tally":
      return "https://api.tally.so";
    case "wufoo": {
      const sub = (credentials.subdomain ?? "").trim().toLowerCase();
      if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(sub)) {
        throw new ImportStop("auth", "Enter your Wufoo subdomain, like yourname.");
      }
      return `https://${sub}.wufoo.com/api/v3`;
    }
    case "formstack":
      return "https://www.formstack.com/api/v2";
    default:
      throw new ImportStop("failed", "This tool is imported from a public link.");
  }
}

function authHeaders(tool: ImportTool, token: string): Record<string, string> {
  switch (tool) {
    case "jotform":
      return { APIKEY: token };
    case "wufoo":
      return {
        Authorization: `Basic ${Buffer.from(`${token}:footastic`).toString("base64")}`,
      };
    default:
      return { Authorization: `Bearer ${token}` };
  }
}

const sleepFor = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Whether a 429 (or Jotform's own limit answer) is a daily cap. */
function isDailyCap(tool: ImportTool, res: Response, waitMs: number, body: string) {
  if (tool === "jotform") return true; // Jotform's limits are per day.
  if (res.headers.get("x-ratelimit-app-global-day-remaining") === "0") return true;
  if (waitMs > DAILY_CAP_WAIT_MS) return true;
  return /daily|per day|day limit/i.test(body);
}

export function createHttp(
  tool: ImportTool,
  credentials: Credentials,
  options: {
    fetcher?: Fetcher;
    sleep?: (ms: number) => Promise<void>;
    /** Don't sleep past this time (ms since epoch). */
    deadline?: number;
  } = {},
): Http {
  const base = apiBase(tool, credentials);
  const fetcher: Fetcher = options.fetcher ?? ((url, init) => fetch(url, init));
  const sleep = options.sleep ?? sleepFor;
  const name = TOOLS[tool].name;
  const token = credentials.token.trim();
  if (!token || token.length > 2000 || /\s/.test(token)) {
    throw new ImportStop(
      "auth",
      `Paste your ${name} ${TOOLS[tool].credentialLabel.toLowerCase()}.`,
    );
  }
  return {
    async get<T>(path: string, query: Record<string, string | number> = {}) {
      const url = new URL(base + path);
      for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v));
      for (let attempt = 0; ; attempt++) {
        let res: Response;
        try {
          res = await fetcher(url.toString(), {
            headers: { accept: "application/json", ...authHeaders(tool, token) },
            signal: AbortSignal.timeout(30_000),
            redirect: "error",
          });
        } catch {
          throw new ImportStop(
            "failed",
            `${name} couldn't be reached. Try again in a few minutes.`,
          );
        }
        const text = await res.text();
        if (
          res.status === 429 ||
          (tool === "jotform" && /"responseCode"\s*:\s*429/.test(text))
        ) {
          const wait = retryAfterMs(res.headers.get("retry-after"));
          if (isDailyCap(tool, res, wait, text) || attempt >= MAX_RETRIES) {
            throw new ImportStop("daily_limit", dailyLimitMessage(tool));
          }
          if (options.deadline !== undefined && Date.now() + wait > options.deadline) {
            throw new ImportYield(Date.now() + wait);
          }
          await sleep(wait);
          continue;
        }
        if (res.status === 401 || res.status === 403) {
          throw new ImportStop(
            "auth",
            `${name} didn't accept this ${TOOLS[tool].credentialLabel.toLowerCase()}. ${TOOLS[tool].scopes ? `${TOOLS[tool].scopes}. ` : ""}Check it and paste it again.`,
          );
        }
        if (res.status === 404) {
          throw new ImportStop("not_found", `${name} couldn't find that form any more.`);
        }
        if (!res.ok) {
          const pause = 2_000 * (attempt + 1);
          if (
            res.status >= 500 &&
            attempt < 2 &&
            (options.deadline === undefined || Date.now() + pause <= options.deadline)
          ) {
            await sleep(pause);
            continue;
          }
          throw new ImportStop(
            "failed",
            `${name} answered with an error (${res.status}). Try again later.`,
          );
        }
        try {
          return JSON.parse(text) as T;
        } catch {
          throw new ImportStop(
            "failed",
            `${name} sent something we couldn't read. Try again later.`,
          );
        }
      }
    },
  };
}
