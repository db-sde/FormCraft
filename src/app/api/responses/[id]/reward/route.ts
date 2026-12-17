import { z } from "zod";
import type { NextRequest } from "next/server";
import { NextResponse, after } from "next/server";
import { playForResponse } from "@/domains/gamification/play";
import { createAdminClient } from "@/lib/supabase/admin";
import { reportError } from "@/lib/observability/report";
import { apiError, getClientIp, readJsonBody, writeDenied } from "../../shared";

/**
 * The reward game for a submitted response (P3 spec 58): the play it
 * already had (a reload shows the same result), or, when the submit
 * couldn't play ("Too many plays from here"), the play now. Only the
 * browser that started the response may ask. A response plays at most
 * once, whatever is sent.
 */
const Body = z.object({ ageOk: z.boolean().optional() });

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const parsed = Body.safeParse((await readJsonBody(request)) ?? {});
  if (!z.string().uuid().safeParse(id).success || !parsed.success)
    return apiError("invalid_body", "Invalid request.", 400);
  const admin = createAdminClient();
  const denied = await writeDenied(request, admin, id);
  if (denied) return denied;
  try {
    const reward = await playForResponse(admin, id, {
      ip: getClientIp(request),
      ageOk: parsed.data.ageOk,
      later: (task) => after(task),
    });
    return NextResponse.json({ reward });
  } catch (error) {
    reportError(error, { operation: "reward.play", responseId: id });
    return apiError("unknown", "Something went wrong. Please try again.", 500);
  }
}
