import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { recordAudit } from "@/domains/audit/record";
import { automationAccess } from "@/domains/automations/access";
import { checkContext, saveAutomation } from "@/domains/automations/manage";
import { applyPlanPauses } from "@/domains/automations/engine";

type Params = { params: Promise<{ id: string; automationId: string }> };

const fail = (message: string, status = 400, extra: object = {}) =>
  NextResponse.json({ ok: false, message, ...extra }, { status });

/**
 * Saves the builder (P3 spec 27): name, trigger, condition and steps.
 * Problems keep it from being turned on; a changed chain is a new
 * version, and running runs finish on theirs.
 */
export async function PUT(request: NextRequest, { params }: Params) {
  const { id: formId, automationId } = await params;
  const gate = await automationAccess(formId, automationId);
  if (!gate.ok) return fail(gate.message, gate.status);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail("Send the automation.");
  const check = await checkContext(gate.admin, {
    formId,
    workspaceId: gate.access.workspace.id,
    schema: gate.access.schema,
    entitlements: gate.access.entitlements,
  });
  const result = await saveAutomation(gate.admin, gate.automation!, body, check);
  if (!result.ok) return NextResponse.json(result, { status: 400 });
  await recordAudit({
    workspaceId: gate.access.workspace.id,
    actorId: gate.access.user.id,
    action: "automation.saved",
    target: { type: "form", id: formId },
    metadata: { automationId, version: result.version, enabled: result.enabled },
  });
  return NextResponse.json(result);
}

const Patch = z.object({ action: z.enum(["on", "off", "resume"]) });

/** The list's switch, and "Resume" on a paused automation. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const { id: formId, automationId } = await params;
  const gate = await automationAccess(formId, automationId);
  if (!gate.ok) return fail(gate.message, gate.status);
  const parsed = Patch.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Say on, off or resume.");
  const { admin, access } = gate;
  const automation = gate.automation!;
  const action = parsed.data.action;
  if (action === "off") {
    await admin.from("automations").update({ enabled: false }).eq("id", automationId);
  } else {
    if (action === "on") {
      const check = await checkContext(admin, {
        formId,
        workspaceId: access.workspace.id,
        schema: access.schema,
        entitlements: access.entitlements,
      });
      const result = await saveAutomation(admin, automation, { enabled: true }, check);
      if (!result.ok) return NextResponse.json(result, { status: 400 });
    }
    // Resuming (or turning on) clears a pause; the plan check runs again
    // and pauses it once more when the plan still doesn't allow it.
    await admin
      .from("automations")
      .update({
        paused_reason: null,
        consecutive_failures: 0,
        ...(action === "resume" ? { enabled: true } : {}),
      })
      .eq("id", automationId);
    await applyPlanPauses(admin, formId, access.entitlements);
    const { data: after } = await admin
      .from("automations")
      .select("paused_reason")
      .eq("id", automationId)
      .maybeSingle();
    if (after?.paused_reason)
      return fail(after.paused_reason.replace(/^Paused: /, ""), 403);
  }
  await recordAudit({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    action:
      action === "on"
        ? "automation.turned_on"
        : action === "off"
          ? "automation.turned_off"
          : "automation.resumed",
    target: { type: "form", id: formId },
    metadata: { automationId, name: automation.name },
  });
  return NextResponse.json({ ok: true });
}

/** Deletes the automation and its log. */
export async function DELETE(_request: NextRequest, { params }: Params) {
  const { id: formId, automationId } = await params;
  const gate = await automationAccess(formId, automationId);
  if (!gate.ok) return fail(gate.message, gate.status);
  await gate.admin.from("automations").delete().eq("id", automationId);
  await recordAudit({
    workspaceId: gate.access.workspace.id,
    actorId: gate.access.user.id,
    action: "automation.deleted",
    target: { type: "form", id: formId },
    metadata: { automationId, name: gate.automation!.name },
  });
  return NextResponse.json({ ok: true });
}
