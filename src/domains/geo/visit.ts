import { supabaseEnv } from "@/lib/supabase/env";

/**
 * A blocked visit (P3 spec 54), for the form's log: its country, what
 * was blocked and the kind of device. No IP address and no answers: a
 * visitor is a hash of their address and browser salted with the day,
 * used only so one person reloading adds one row an hour. Used by the
 * proxy and the respondent API, so plain fetch and Web Crypto only.
 */

export type BlockKind = "view" | "submit" | "phone";
export type Device = "phone" | "computer" | "other";

export function deviceOf(userAgent: string | null): Device {
  if (!userAgent) return "other";
  if (/Mobi|Android|iPhone|iPod|Windows Phone/i.test(userAgent)) return "phone";
  if (/iPad|Tablet/i.test(userAgent)) return "phone";
  if (/bot|crawl|spider|curl|wget|python|httpclient/i.test(userAgent)) return "other";
  return "computer";
}

let keyPromise: Promise<CryptoKey> | null = null;

/** A server-only secret: the service-role key where it's set (the same
 * on every instance), else a random one for this process. */
function hashKey(): Promise<CryptoKey> {
  keyPromise ??= crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(
      `haikuform country blocks\u0000${
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        crypto.getRandomValues(new Uint8Array(32)).join(",")
      }`,
    ),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return keyPromise;
}

/** The same visitor gives the same value all day, and a new one the
 * next: the day is part of what's hashed, and nothing is kept to undo it. */
export async function visitorHash(
  ip: string,
  userAgent: string | null,
  now = new Date(),
): Promise<string> {
  const day = now.toISOString().slice(0, 10);
  const sig = await crypto.subtle.sign(
    "HMAC",
    await hashKey(),
    new TextEncoder().encode(`${day}\u0000${ip}\u0000${userAgent ?? ""}`),
  );
  return [...new Uint8Array(sig)]
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Adds a row to the form's log (at most one per visitor, kind and hour:
 * the database ignores the rest). Never slows or fails what the visitor
 * sees: it gives up after 300 ms and swallows every error.
 */
export async function logCountryBlock(visit: {
  formId: string;
  country: string | null;
  kind: BlockKind;
  ip: string;
  userAgent: string | null;
}): Promise<void> {
  try {
    const key = supabaseEnv.serviceRoleKey;
    await fetch(`${supabaseEnv.url}/rest/v1/rpc/log_country_block`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_form_id: visit.formId,
        p_country: visit.country ?? "XX",
        p_kind: visit.kind,
        p_device: deviceOf(visit.userAgent),
        p_visitor_hash: await visitorHash(visit.ip, visit.userAgent),
      }),
      signal: AbortSignal.timeout(300),
    });
  } catch {
    // The log is a convenience: the block itself has already happened.
  }
}
