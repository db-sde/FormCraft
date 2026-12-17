import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readSignedRecipient } from "@/domains/surveys/tokens";
import { markOpened } from "@/domains/surveys/events";

// A transparent 1×1 GIF.
const PIXEL = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64",
);

/** A survey email's open pixel (P3 spec 40): marks it Opened, which is
 * approximate (some mail apps and filters open every email). */
export async function GET(request: NextRequest) {
  const id = readSignedRecipient("open", request.nextUrl.searchParams.get("t"));
  if (id) await markOpened(createAdminClient(), id).catch(() => undefined);
  return new NextResponse(new Uint8Array(PIXEL), {
    headers: {
      "Content-Type": "image/gif",
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
