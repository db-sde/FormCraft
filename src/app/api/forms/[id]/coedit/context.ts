import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { needsSecondFactor } from "@/domains/identity/mfa";
import { getWorkspacePlan, type Entitlements } from "@/domains/billing";
import { sameOriginRequest } from "../same-origin";

export const SessionId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);

export type CoeditContext = {
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>;
  admin: ReturnType<typeof createAdminClient>;
  userId: string;
  formId: string;
  workspaceId: string;
  entitlements: Entitlements;
};

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * The co-editing routes' checks, in the repo's order: same-origin, a
 * session (with its second factor), the form seen through the member's
 * own client (RLS), then edit rights in its workspace (the database's
 * can_edit_workspace, which also checks SSO).
 */
export async function coeditContext(
  request: NextRequest,
  formId: string,
): Promise<CoeditContext | NextResponse> {
  if (!sameOriginRequest(request)) return json({ message: "Not allowed." }, 403);
  if (!z.string().uuid().safeParse(formId).success) {
    return json({ message: "Bad request." }, 400);
  }
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || (await needsSecondFactor(supabase))) {
    return json({ message: "Sign in again to keep editing." }, 401);
  }
  const { data: form } = await supabase
    .from("forms")
    .select("id, workspace_id")
    .eq("id", formId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) return json({ message: "Form not found." }, 404);
  const { data: canEdit } = await supabase.rpc("can_edit_workspace", {
    target_workspace_id: form.workspace_id,
  });
  if (!canEdit) return json({ message: "You can't edit this form." }, 403);
  const { entitlements } = await getWorkspacePlan(supabase, form.workspace_id);
  return {
    supabase,
    admin: createAdminClient(),
    userId: user.id,
    formId,
    workspaceId: form.workspace_id,
    entitlements,
  };
}

export { json };
