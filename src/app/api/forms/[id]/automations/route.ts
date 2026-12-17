import { NextResponse, type NextRequest } from "next/server";
import { recordAudit } from "@/domains/audit/record";
import { automationAccess } from "@/domains/automations/access";
import { createAutomation } from "@/domains/automations/manage";

/** "New automation" (P3 spec 27): an empty one, off, for the builder. */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: formId } = await params;
  const gate = await automationAccess(formId);
  if (!gate.ok)
    return NextResponse.json(
      { ok: false, message: gate.message },
      { status: gate.status },
    );
  const result = await createAutomation(gate.admin, {
    formId,
    workspaceId: gate.access.workspace.id,
    userId: gate.access.user.id,
    entitlements: gate.access.entitlements,
  });
  if (!result.ok) return NextResponse.json(result, { status: 403 });
  await recordAudit({
    workspaceId: gate.access.workspace.id,
    actorId: gate.access.user.id,
    action: "automation.saved",
    target: { type: "form", id: formId },
    metadata: { automationId: result.id, created: true },
  });
  return NextResponse.json(result);
}
