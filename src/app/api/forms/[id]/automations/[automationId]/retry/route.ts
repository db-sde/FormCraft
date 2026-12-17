import { NextResponse, type NextRequest } from "next/server";
import { after } from "next/server";
import { z } from "zod";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { recordAudit } from "@/domains/audit/record";
import { automationAccess } from "@/domains/automations/access";
import {
  processAutomationRuns,
  retryAllFailed,
  retryFromStep,
} from "@/domains/automations/engine";

export const maxDuration = 60;

type Params = { params: Promise<{ id: string; automationId: string }> };

const Body = z.union([
  z.object({
    runId: z.string().uuid(),
    stepId: z.string().max(20).nullable().default(null),
  }),
  z.object({ all: z.literal(true) }),
]);

/**
 * "Retry from this step" on one run, or "Retry all failed" (up to 200).
 * Steps that already succeeded are never sent again. 5 a minute per
 * member.
 */
export async function POST(request: NextRequest, { params }: Params) {
  const { id: formId, automationId } = await params;
  const gate = await automationAccess(formId, automationId);
  if (!gate.ok)
    return NextResponse.json(
      { ok: false, message: gate.message },
      { status: gate.status },
    );
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ ok: false, message: "Say which run." }, { status: 400 });
  const { allowed } = await hitRateLimit(
    gate.admin,
    `automation-retry:${gate.access.user.id}`,
    5,
    60_000,
  );
  if (!allowed) {
    return NextResponse.json(
      { ok: false, message: "Too many retries. Try again in a minute." },
      { status: 429 },
    );
  }
  const { admin, access } = gate;
  let retried = 0;
  let runIds: string[] = [];
  if ("all" in parsed.data) {
    retried = await retryAllFailed(admin, automationId);
  } else {
    const { data: run } = await admin
      .from("automation_runs")
      .select("id")
      .eq("id", parsed.data.runId)
      .eq("automation_id", automationId)
      .maybeSingle();
    if (!run)
      return NextResponse.json(
        { ok: false, message: "That run is gone." },
        { status: 404 },
      );
    const result = await retryFromStep(admin, run.id, parsed.data.stepId);
    if (!result.ok) return NextResponse.json(result, { status: 400 });
    retried = 1;
    runIds = [run.id];
  }
  await recordAudit({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    action: "all" in parsed.data ? "automation.retried_all" : "automation.retried",
    target: { type: "form", id: formId },
    metadata: { automationId, runs: retried },
  });
  // One run carries on now; many are left to the worker.
  if (runIds.length) {
    after(() =>
      processAutomationRuns(admin, { runIds })
        .then(() => undefined)
        .catch(() => undefined),
    );
  } else if (retried) {
    after(() =>
      processAutomationRuns(admin, { limit: 20 })
        .then(() => undefined)
        .catch(() => undefined),
    );
  }
  return NextResponse.json({ ok: true, retried });
}
