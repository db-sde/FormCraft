import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiError, withApiKey, methodNotAllowed } from "../../shared";
import { audit } from "@/domains/audit";

/** Unsubscribes (the Zap / scenario was turned off). Only subscriptions
 * on the key's own workspace's forms. */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return withApiKey(request, "hooks:write", async (caller, admin) => {
    // Checked after the key, so a malformed id can't skip it (QA FC16-A01).
    if (!z.string().uuid().safeParse(id).success)
      return apiError("not_found", "Not found.", 404);
    const { data: hook } = await admin
      .from("webhook_endpoints")
      .select("id, kind, forms!inner(workspace_id)")
      .eq("id", id)
      .in("kind", ["zapier", "make"])
      .maybeSingle();
    if (
      !hook ||
      (hook.forms as { workspace_id: string }).workspace_id !== caller.workspaceId
    ) {
      return apiError("not_found", "Not found.", 404);
    }
    await admin.from("webhook_endpoints").delete().eq("id", id);
    await audit(admin, {
      workspaceId: caller.workspaceId,
      actorId: null,
      action: "api.hook_deleted",
      target: { type: "webhook", id },
      metadata: { apiKeyId: caller.keyId },
    });
    return new NextResponse(null, { status: 204 });
  });
}

// Other methods: 405 with Allow and the rate-limit headers (QA FC15-04).
const notAllowed = methodNotAllowed(["DELETE"]);
export const GET = notAllowed;
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
