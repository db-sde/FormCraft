import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readSignedRecipient } from "@/domains/surveys/tokens";
import { unsubscribe } from "@/domains/surveys/events";

/**
 * Unsubscribing from survey emails (P3 spec 40): the one-click POST a
 * mail app makes from List-Unsubscribe (RFC 8058, body
 * "List-Unsubscribe=One-Click"), and the button on /u/{token}. Either
 * way the contact gets no more surveys from the workspace.
 */
export async function POST(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("t");
  const id = readSignedRecipient("unsubscribe", token);
  if (!id) return NextResponse.json({ error: "invalid link" }, { status: 404 });
  const body = (await request.text().catch(() => "")).slice(0, 200);
  const done = await unsubscribe(createAdminClient(), id);
  if (!done) return NextResponse.json({ error: "invalid link" }, { status: 404 });
  if (body.includes("List-Unsubscribe=One-Click")) {
    return NextResponse.json({ ok: true });
  }
  const url = request.nextUrl.clone();
  url.pathname = `/u/${token}`;
  url.search = "?done=1";
  return NextResponse.redirect(url, 303);
}
