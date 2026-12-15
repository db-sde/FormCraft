import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * Where a session goes once its workspace has ended it (P2 spec 13: the
 * workspace's session length passed, or an admin signed everyone out).
 * Signs this browser out, then on to the login page, which says why.
 * GET so a server component can redirect here; it only ever signs the
 * caller out of their own session.
 */
export async function GET(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut({ scope: "local" });
  const to = new URL("/login", request.url);
  to.searchParams.set("notice", "session_ended");
  return NextResponse.redirect(to, { status: 303 });
}
