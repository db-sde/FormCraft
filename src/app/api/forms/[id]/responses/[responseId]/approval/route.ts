import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canAdmin } from "@/domains/workspaces/team";
import { recordAudit } from "@/domains/audit/record";
import {
  approveForEveryone,
  cancelApproval,
  decide,
  pendingFor,
} from "@/domains/approvals/engine";
import { DECISIONS } from "@/domains/approvals/flow";

const Body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("decide"),
    decision: z.enum(DECISIONS),
    comment: z.string().max(2000).default(""),
    share: z.boolean().default(true),
  }),
  z.object({
    action: z.enum(["approve_all", "cancel"]),
    reason: z.string().trim().min(5, "Give a reason of at least 5 characters").max(2000),
  }),
]);

const fail = (message: string, status = 400) =>
  NextResponse.json({ ok: false, message }, { status });

/**
 * A member's decision on the response page (P3 spec 26): their own
 * pending step, or an admin's "Approve for everyone" / "Cancel
 * approval", which need a reason and are audited.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; responseId: string }> },
) {
  const { id: formId, responseId } = await params;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid request.");
  const { supabase, user, workspace } = await getCurrentWorkspace();
  // The caller's own client: the response must be one they can see.
  const { data: response } = await supabase
    .from("responses")
    .select("id, form_id, forms!inner(workspace_id)")
    .eq("id", responseId)
    .eq("form_id", formId)
    .eq("forms.workspace_id", workspace.id)
    .maybeSingle();
  if (!response) return fail("Response not found.", 404);
  const admin = createAdminClient();
  const body = parsed.data;

  if (body.action === "decide") {
    const row = await pendingFor(admin, responseId, {
      userId: user.id,
      email: user.email ?? "",
    });
    if (!row) return fail("This response doesn't need your decision now.", 409);
    const result = await decide(admin, {
      decisionId: row.id,
      decision: body.decision,
      comment: body.comment,
      shareComment: body.decision !== "approved" && body.share,
      actorId: user.id,
    });
    if (!result.ok) return fail(result.message, result.status);
    await recordAudit({
      workspaceId: workspace.id,
      actorId: user.id,
      action: "approval.decided",
      target: { type: "response", id: responseId },
      metadata: { decision: body.decision, step: row.step_position, round: row.round },
    });
    return NextResponse.json({ ok: true, status: result.responseStatus });
  }

  if (!canAdmin(workspace.role)) {
    await recordAudit({
      workspaceId: workspace.id,
      actorId: user.id,
      action:
        body.action === "approve_all"
          ? "approval.override_approved"
          : "approval.override_cancelled",
      target: { type: "response", id: responseId },
      outcome: "denied",
    });
    return fail("Only owners and admins can do this.", 403);
  }
  const done =
    body.action === "approve_all"
      ? await approveForEveryone(admin, responseId, {
          actorId: user.id,
          reason: body.reason,
        })
      : await cancelApproval(admin, responseId, {
          actorId: user.id,
          reason: body.reason,
          override: true,
        });
  if (!done) return fail("This response isn't waiting for approval.", 409);
  await recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action:
      body.action === "approve_all"
        ? "approval.override_approved"
        : "approval.override_cancelled",
    target: { type: "response", id: responseId },
    reason: body.reason,
  });
  return NextResponse.json({ ok: true });
}
