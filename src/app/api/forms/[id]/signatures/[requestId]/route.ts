import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canEdit } from "@/domains/workspaces";
import { recordAudit } from "@/domains/audit/record";
import {
  changeSignerEmail,
  resendSignerEmail,
  resendWithNewDate,
  voidRequest,
} from "@/domains/signatures/engine";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("void"), reason: z.string().max(500) }),
  z.object({
    action: z.literal("change_email"),
    signerId: z.string().uuid(),
    email: z.string().max(254),
  }),
  z.object({ action: z.literal("resend"), days: z.number().int().min(1).max(90) }),
  z.object({ action: z.literal("resend_email"), signerId: z.string().uuid() }),
]);

const fail = (message: string, status = 400) =>
  NextResponse.json({ ok: false, message }, { status });

/**
 * The owner's actions on a signing request (P3 spec 28): cancel it (with
 * a reason), change an unsigned signer's email, send a waiting signer
 * the email again, or send an expired one again with a new date.
 * Editors; each one is audited.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; requestId: string }> },
) {
  const { id: formId, requestId } = await params;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Invalid request.");
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role))
    return fail("Only editors can change signing requests.", 403);
  const { data: row } = await supabase
    .from("signature_requests")
    .select("id")
    .eq("id", requestId)
    .eq("form_id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!row) return fail("That request is gone.", 404);
  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .maybeSingle();
  const who = profile?.full_name?.trim() || user.email || "A member";
  const body = parsed.data;
  const result =
    body.action === "void"
      ? await voidRequest(admin, requestId, body.reason, who)
      : body.action === "change_email"
        ? await changeSignerEmail(admin, {
            requestId,
            signerId: body.signerId,
            email: body.email,
            who,
          })
        : body.action === "resend_email"
          ? await resendSignerEmail(admin, {
              requestId,
              signerId: body.signerId,
              who,
            })
          : await resendWithNewDate(admin, { requestId, days: body.days, who });
  if (!result.ok) return fail(result.message, result.status);
  await recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action:
      body.action === "void"
        ? "signature.voided"
        : body.action === "change_email"
          ? "signature.email_changed"
          : body.action === "resend_email"
            ? "signature.email_resent"
            : "signature.resent",
    target: { type: "signature_request", id: requestId },
    ...(body.action === "void" ? { reason: body.reason } : {}),
  });
  return NextResponse.json({ ok: true });
}
