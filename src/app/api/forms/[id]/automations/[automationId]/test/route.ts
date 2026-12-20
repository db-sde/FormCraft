import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { automationAccess } from "@/domains/automations/access";
import { testRun } from "@/domains/automations/engine";

export const maxDuration = 60;

type Params = { params: Promise<{ id: string; automationId: string }> };

const Body = z.object({
  responseId: z.string().uuid(),
  callApps: z.boolean().default(false),
});

/**
 * "Test with a response" (P3 spec 27): runs the saved automation on one
 * response in test mode. Emails go only to the tester; other steps show
 * what they would send unless "Call apps for real" is on. 10 a minute
 * per member.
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
    return NextResponse.json(
      { ok: false, message: "Choose a response." },
      { status: 400 },
    );
  const { allowed } = await hitRateLimit(
    gate.admin,
    `automation-test:${gate.access.user.id}`,
    10,
    60_000,
  );
  if (!allowed) {
    return NextResponse.json(
      { ok: false, message: "That's a lot of tests. Try again in a minute." },
      { status: 429 },
    );
  }
  const { data: response } = await gate.admin
    .from("responses")
    .select("id, status")
    .eq("id", parsed.data.responseId)
    .eq("form_id", formId)
    .maybeSingle();
  if (!response || response.status !== "completed") {
    return NextResponse.json(
      { ok: false, message: "Choose a completed response of this form." },
      { status: 400 },
    );
  }
  const result = await testRun(gate.admin, {
    automationId,
    responseId: response.id,
    testerId: gate.access.user.id,
    callApps: parsed.data.callApps,
  });
  if (!result)
    return NextResponse.json(
      { ok: false, message: "That automation is gone." },
      { status: 404 },
    );
  return NextResponse.json({
    ok: true,
    status: result.run.status,
    error: result.run.error,
    steps: result.run.steps,
    payloads: result.payloads,
    note: result.conditionMet ? null : "Condition not met; ran anyway for the test.",
  });
}
