import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { recordAudit } from "@/domains/audit/record";
import { automationAccess } from "@/domains/automations/access";
import {
  checkContext,
  createAutomation,
  previewProblems,
} from "@/domains/automations/manage";

const Body = z
  .object({
    /** Only what would stop it being turned on; nothing is saved. */
    check: z.boolean().optional(),
    /** Duplicate this automation of the form. */
    copyOf: z.string().uuid().optional(),
    name: z.unknown().optional(),
    trigger: z.unknown().optional(),
    definition: z.unknown().optional(),
    enabled: z.unknown().optional(),
  })
  .nullable();

/**
 * Automations of a form (P3 spec 27, bug list HF-111): the builder's
 * first Save makes one (a new automation is a draft until then), a
 * copy of another for Duplicate, or with `check` only its problems.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: formId } = await params;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { ok: false, message: "Send the automation." },
      { status: 400 },
    );
  const body = parsed.data ?? {};
  const gate = await automationAccess(formId, body.copyOf);
  if (!gate.ok)
    return NextResponse.json(
      { ok: false, message: gate.message },
      { status: gate.status },
    );
  const check = await checkContext(gate.admin, {
    formId,
    workspaceId: gate.access.workspace.id,
    schema: gate.access.schema,
    entitlements: gate.access.entitlements,
  });
  if (body.check)
    return NextResponse.json({ ok: true, problems: previewProblems(body, check) });
  const result = await createAutomation(gate.admin, {
    formId,
    workspaceId: gate.access.workspace.id,
    userId: gate.access.user.id,
    entitlements: gate.access.entitlements,
    ...(gate.automation
      ? { copyOf: gate.automation }
      : { body: { ...body, enabled: body.enabled ?? false }, check }),
  });
  if (!result.ok) return NextResponse.json(result, { status: 400 });
  await recordAudit({
    workspaceId: gate.access.workspace.id,
    actorId: gate.access.user.id,
    action: "automation.saved",
    target: { type: "form", id: formId },
    metadata: {
      automationId: result.id,
      created: true,
      ...(gate.automation ? { copyOf: gate.automation.id } : {}),
    },
  });
  return NextResponse.json(result);
}
