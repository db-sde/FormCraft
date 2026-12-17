import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { recordAudit } from "@/domains/audit/record";
import { decide, pendingFor } from "@/domains/approvals/engine";
import { MAX_BULK } from "@/domains/approvals/flow";

const Body = z.object({ ids: z.array(z.string().uuid()).min(1).max(MAX_BULK) });

/**
 * Approves up to 50 selected responses at once (P3 spec 26): each one
 * where the caller is an approver of the current step. The others are
 * left as they are and counted.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: formId } = await params;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: `Select up to ${MAX_BULK} responses.` },
      { status: 400 },
    );
  }
  const { supabase, user, workspace } = await getCurrentWorkspace();
  const { data: visible } = await supabase
    .from("responses")
    .select("id, forms!inner(workspace_id)")
    .eq("form_id", formId)
    .eq("forms.workspace_id", workspace.id)
    .in("id", parsed.data.ids);
  const admin = createAdminClient();
  let approved = 0;
  let skipped = 0;
  for (const { id } of visible ?? []) {
    const row = await pendingFor(admin, id, { userId: user.id, email: user.email ?? "" });
    if (!row) {
      skipped += 1;
      continue;
    }
    const result = await decide(admin, {
      decisionId: row.id,
      decision: "approved",
      comment: "",
      shareComment: false,
      actorId: user.id,
    });
    if (result.ok) approved += 1;
    else skipped += 1;
  }
  skipped += parsed.data.ids.length - (visible?.length ?? 0);
  if (approved > 0) {
    await recordAudit({
      workspaceId: workspace.id,
      actorId: user.id,
      action: "approval.bulk_approved",
      target: { type: "form", id: formId },
      metadata: { approved, skipped },
    });
  }
  return NextResponse.json({ ok: true, approved, skipped });
}
