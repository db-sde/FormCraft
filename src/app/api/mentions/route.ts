import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { needsSecondFactor } from "@/domains/identity/mfa";
import { listMyMentions } from "@/domains/coedit/server";

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * The mentions bell's list (P3 spec 50), read with a plain GET. Not a
 * server action: every page polls it, and a server action would queue
 * ahead of the person's own clicks and refresh the page when it ends.
 */
export async function GET() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || (await needsSecondFactor(supabase))) {
    return json({ message: "Sign in again." }, 401);
  }
  const ctx = await getCurrentWorkspace();
  const mentions = await listMyMentions(
    ctx.supabase,
    createAdminClient(),
    ctx.workspace.id,
    ctx.user.id,
  );
  return json({ mentions });
}
