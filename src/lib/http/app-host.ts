/** Set only by src/proxy.ts, for a request on an agency's verified app
 * host (white-label phase C): "<agency id>.<signature>". Server code
 * brands the app and limits it to that agency's workspaces.
 *
 * Signed because Next.js renders a server action's redirect target with
 * an internal request to the server's own address, forwarding the
 * action's request headers: the proxy keeps a correctly signed copy on
 * that request (so the redirect renders in the agency's brand) and strips
 * any other. Browsers never see the header, and can't make one. */
export const APP_HOST_HEADER = "x-hk-app-agency";

/** Pages an app host never serves: Haikuform's own marketing, pricing,
 * legal, developer and gallery pages, and the handover to Haikuform.
 * Sign-up is allowed only for an invitation (the proxy checks). */
export function blockedOnAppHost(path: string): boolean {
  return /^\/(pricing|developers|security|legal|gallery|handover)(\/|$)/.test(path);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let keyPromise: Promise<CryptoKey> | null = null;

/** A server-only secret: the service-role key where it's set (the same on
 * every instance), else a random one for this process. */
function signingKey(): Promise<CryptoKey> {
  keyPromise ??= (() => {
    const secret =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      crypto.getRandomValues(new Uint8Array(32)).join(",");
    return crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(`haikuform app-host header\u0000${secret}`),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"],
    );
  })();
  return keyPromise;
}

function toHex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]{64}$/.test(hex)) return null;
  return Uint8Array.from(hex.match(/../g)!, (h) => parseInt(h, 16));
}

export async function signAppHostHeader(agencyId: string): Promise<string> {
  const sig = await crypto.subtle.sign(
    "HMAC",
    await signingKey(),
    new TextEncoder().encode(agencyId),
  );
  return `${agencyId}.${toHex(sig)}`;
}

/** The agency id in a header this server signed, else null. */
export async function verifyAppHostHeader(value: string | null): Promise<string | null> {
  if (!value) return null;
  const [agencyId, hex, extra] = value.split(".");
  const sig = hex ? fromHex(hex) : null;
  if (extra !== undefined || !agencyId || !UUID.test(agencyId) || !sig) return null;
  const ok = await crypto.subtle.verify(
    "HMAC",
    await signingKey(),
    sig as BufferSource,
    new TextEncoder().encode(agencyId),
  );
  return ok ? agencyId : null;
}

/** The agency id of a header the proxy set (it's already checked). */
export function agencyOfAppHostHeader(value: string | null): string | null {
  const agencyId = value?.split(".")[0];
  return agencyId && UUID.test(agencyId) ? agencyId : null;
}
