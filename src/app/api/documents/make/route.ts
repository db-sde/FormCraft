import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEdit } from "@/domains/workspaces";
import { hasPermission } from "@/domains/workspaces/permissions";
import { responseInForm } from "@/domains/responses/records";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { recordAudit } from "@/domains/audit/record";
import { planBlocks } from "@/domains/billing/entitlements";
import { queueManual, runDocumentsNow } from "@/domains/doc-templates/jobs";

export const maxDuration = 60;

const Body = z.object({
  formId: z.string().uuid(),
  responseId: z.string().uuid(),
  templateId: z.string().uuid(),
});

const fail = (message: string, status = 400) =>
  NextResponse.json({ ok: false, message }, { status });

/**
 * "Make again" on a response's Documents panel (P3 spec 29): a new copy
 * from the template's newest version; older copies stay. Editors who
 * may see responses; 10 a minute each. Counts toward the month.
 */
export async function POST(request: NextRequest) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail("Invalid request.");
  const { formId, responseId, templateId } = body.data;
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (
    !canEdit(workspace.role) ||
    !(await hasPermission(supabase, workspace.id, "view_responses")) ||
    !(await responseInForm(supabase, workspace.id, formId, responseId))
  ) {
    return fail("That response isn't available.", 404);
  }
  const blocked = await planBlocks(supabase, workspace.id, "document_templates");
  if (blocked) return fail(blocked, 403);
  const admin = createAdminClient();
  if (!(await hitRateLimit(admin, `doc-make:${user.id}`, 10, 60_000)).allowed) {
    return fail("That's 10 in a minute. Wait a moment and try again.", 429);
  }
  const rows = await queueManual(admin, { responseId, templateId });
  if (!rows.length) return fail("That template is gone.", 404);
  await recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action: "document.made_again",
    target: { type: "response", id: responseId },
    metadata: { form_id: formId, template_id: templateId },
  });
  // Made now if it's quick; the panel asks again for the rest.
  await runDocumentsNow(admin, { responseId }, 20_000);
  return NextResponse.json({ ok: true, ids: rows.map((r) => r.id) });
}
