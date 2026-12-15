import { appInfo } from "../catalog";
import { providerCall, type ActionResult, type Connection } from "../framework";
import { AppError, type ApiCtx } from "./shared";

/**
 * Helpers for apps the owner connects with their own key (P2 spec 1):
 * Freshsales, LeadSquared, Close, Supabase, Coda, Segment and Mixpanel.
 * Haikuform isn't registered with any of them; the owner pastes a key,
 * which is checked with one read call (where the app has one) and kept
 * encrypted with the connection.
 *
 * A connection keeps its secrets in `tokens.extra` (encrypted) and the
 * rest (an address, a region) in `settings`.
 */

/** What connecting needs from an app: tidy and check the pasted values,
 * then try them. */
export type KeyConnector = {
  prepare(
    values: Record<string, string>,
  ):
    | { ok: true; settings: Record<string, string>; secrets: Record<string, string> }
    | { ok: false; message: string };
  /** One read call with the key. "format"-checked apps just label it. */
  test(
    ctx: ApiCtx,
  ): Promise<{ ok: true; account: string } | { ok: false; reason: string }>;
};

/** A key or setting of a connection. */
export function keyValue(connection: Connection, key: string): string {
  const secret = connection.tokens.extra?.[key];
  if (typeof secret === "string") return secret;
  const plain = connection.settings[key];
  return typeof plain === "string" ? plain : "";
}

/** HTTP Basic with the key as the user name and no password. */
export function basicAuth(user: string): string {
  return `Basic ${Buffer.from(`${user}:`).toString("base64")}`;
}

/**
 * An app's URL. Tests point CONNECTOR_API_BASE at a stand-in server,
 * which gets the real host as the first path segment
 * (`https://api.close.com/api/v1/me/` → `<base>/api.close.com/api/v1/me/`).
 */
export function apiUrl(url: string): string {
  const base = process.env.CONNECTOR_API_BASE;
  if (!base) return url;
  const u = new URL(url);
  return `${base.replace(/\/$/, "")}/${u.host}${u.pathname}${u.search}`;
}

/** A host typed with or without https:// and a path: just the host. */
export function bareHost(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/\.$/, "");
}

/** What a refused key reads as: "Brevo didn't accept the API key". */
export function refusedKey(provider: string, what = "API key"): string {
  return `${appInfo(provider)?.label ?? "The app"} didn't accept the ${what}.`;
}

/**
 * A call made while connecting or configuring, with the app's own auth
 * headers: the data, or an AppError worded for the owner.
 */
export async function keyCall<T = unknown>(
  ctx: ApiCtx,
  url: string,
  init: RequestInit & { headers: Record<string, string> },
  what = "API key",
): Promise<T> {
  const res = await providerCall(ctx.fetch, apiUrl(url), init);
  if (!res.ok) {
    const result = res.result as Extract<ActionResult, { ok: false }>;
    if (result.code === 401 || result.code === 403)
      throw new AppError(refusedKey(ctx.connection.provider, what));
    if (result.code === 404)
      throw new AppError(
        `${appInfo(ctx.connection.provider)?.label ?? "The app"} couldn't find that. Check the address.`,
      );
    const info = appInfo(ctx.connection.provider);
    // "Check the address" only where the owner typed one (a domain, a host).
    const typedAddress = info?.keyAuth?.fields.some((f) => !f.secret && !f.options);
    throw new AppError(
      result.error.startsWith("Network")
        ? `Couldn't reach ${info?.label ?? "the app"}. ${typedAddress ? "Check the address." : "Try again in a minute."}`
        : `The app said: ${result.error}`,
    );
  }
  return res.data as T;
}

/** A connection that isn't saved yet: what testing a pasted key runs on. */
export function draftConnection(
  provider: string,
  workspaceId: string,
  settings: Record<string, string>,
  secrets: Record<string, string>,
): Connection {
  return {
    id: "",
    workspaceId,
    userId: null,
    provider,
    label: null,
    settings,
    status: "ok",
    tokens: { accessToken: Object.values(secrets)[0] ?? "", extra: secrets },
  };
}

/** Values must be there and short; secrets keep their case, others trim. */
export function required(
  values: Record<string, string>,
  keys: string[],
): { ok: true } | { ok: false; message: string } {
  for (const k of keys) {
    const v = (values[k] ?? "").trim();
    if (!v) return { ok: false, message: "Fill in every box." };
    if (v.length > 500) return { ok: false, message: "That's longer than a key can be." };
  }
  return { ok: true };
}
