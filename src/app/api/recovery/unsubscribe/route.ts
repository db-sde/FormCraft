import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { optOut, readOptOutToken } from "@/domains/recovery/server";

/**
 * Opting out of recovery emails (P3 spec 62): the one-click POST a mail
 * app makes from List-Unsubscribe (RFC 8058) stops them for this form;
 * the buttons on /u/f/{token} stop them for this form or for every form
 * of the workspace (`scope=all`).
 */
export async function POST(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("t");
  const id = readOptOutToken(token);
  if (!id) return NextResponse.json({ error: "invalid link" }, { status: 404 });
  const body = (await request.text().catch(() => "")).slice(0, 200);
  const all = body.includes("scope=all");
  const done = await optOut(createAdminClient(), id, all ? "workspace" : "form");
  if (!done) return NextResponse.json({ error: "invalid link" }, { status: 404 });
  if (body.includes("List-Unsubscribe=One-Click")) {
    return NextResponse.json({ ok: true });
  }
  const url = request.nextUrl.clone();
  url.pathname = `/u/f/${token}`;
  url.search = "";
  return NextResponse.redirect(url, 303);
}
