import "server-only";
import { createHmac } from "node:crypto";

/** How long a channel token lasts: a removed member's builder loses the
 * channel when it runs out, since the next one is refused (the spec's
 * "within 30 seconds"). Builders get a new one every 10 seconds. */
export const CHANNEL_TOKEN_SECONDS = 30;

function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

/**
 * A token for one form's private Realtime channel (P3 spec 50). The
 * session cookie never reaches the browser, so the server mints this
 * instead, after checking the person edits in the form's workspace. Its
 * role is anon (it opens nothing else), the person and form are claims
 * of their own (the Realtime policy reads them, `sub` stays empty), and
 * it lasts 30 seconds. Null when SUPABASE_JWT_SECRET isn't set: the
 * builder then works without live presence.
 */
export function mintChannelToken(
  formId: string,
  userId: string,
  now = Date.now(),
  secret = process.env.SUPABASE_JWT_SECRET,
): { token: string; expiresAt: number } | null {
  if (!secret || secret.length < 32) return null;
  const iat = Math.floor(now / 1000);
  const exp = iat + CHANNEL_TOKEN_SECONDS;
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({
      iss: "haikuform-coedit",
      role: "anon",
      iat,
      exp,
      coedit_form: formId,
      coedit_user: userId,
    }),
  );
  const signature = createHmac("sha256", secret)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return { token: `${header}.${payload}.${signature}`, expiresAt: exp * 1000 };
}
