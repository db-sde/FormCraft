import { NEUTRAL_EMBED_SDK_SOURCE } from "@/domains/forms/embed-sdk";

/** The embed script with no brand in it, for white-label forms on their
 * own domain (P1 spec 3): `https://{customDomain}/embed.js`. */
export function GET() {
  return new Response(NEUTRAL_EMBED_SDK_SOURCE, {
    headers: {
      "content-type": "application/javascript; charset=utf-8",
      "cache-control": "public, max-age=3600",
      "cross-origin-resource-policy": "cross-origin",
      "access-control-allow-origin": "*",
    },
  });
}
