import { z } from "zod";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { hitRateLimit } from "@/domains/abuse";
import { parseFormSchema } from "@/domains/forms/schema/validate";
import { VISITOR_COOKIE } from "@/domains/experiments/visitor";
import {
  activeTimer,
  attemptExists,
  claimAttempt,
  enterQuestion,
  startAttempt,
  type AttemptJson,
} from "@/domains/quiz/attempts";
import { LINK_INVALID, LINK_USED } from "@/domains/quiz/timer";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRepeatAtStart } from "@/domains/responses/queries";
import { isWorkspaceMemberVisit } from "@/lib/auth/member-visit";
import { apiError, getClientIp, readJsonBody, writeDenied } from "../../shared";

const tab = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const questionId = z.string().min(1).max(64);

const TimerBody = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start"),
    tab,
    /** "I need extra time" ticked (only counts if the form offers it). */
    extra: z.boolean().optional(),
    /** An extra-time link's token (Pro). */
    link: z.string().max(64).optional(),
  }),
  z.object({
    action: z.literal("enter"),
    tab,
    questionId,
    /** The question left at zero, if it was. */
    timedOut: questionId.optional(),
  }),
  z.object({ action: z.literal("claim"), tab }),
]);

/**
 * Quiz timer (P3 spec 49): the browser's side of a timed attempt.
 * "start" (Start quiz, or a refresh: the running attempt comes back with
 * the same deadline), "enter" (a question shown: its own clock starts
 * the first time) and "claim" ("Continue here" in another window). The
 * server keeps every time; replies carry its clock so the browser can
 * count down without trusting its own.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success)
    return apiError("invalid_body", "Invalid response id.", 400);
  const body = await readJsonBody(request);
  const parsed = TimerBody.safeParse(body);
  if (!parsed.success) return apiError("invalid_body", "Invalid request.", 400);

  const admin = createAdminClient();
  const ip = getClientIp(request);
  const busy = await hitRateLimit(admin, `quiz-timer:${ip}:${id}`, 120, 60 * 1000);
  if (!busy.allowed)
    return apiError("rate_limited", "Too many attempts. Please try again shortly.", 429);
  // Only the browser that started the response (QA FC4-14).
  const denied = await writeDenied(request, admin, id);
  if (denied) return denied;

  const { data: response, error } = await admin
    .from("responses")
    .select("form_id, form_version_id, status, forms!inner(workspace_id)")
    .eq("id", id)
    .maybeSingle();
  if (error) return apiError("unknown", "Something went wrong. Please try again.", 500);
  if (!response) return apiError("not_found", "Response not found.", 404);

  let state: AttemptJson;
  if (parsed.data.action === "start") {
    const { data: version } = await admin
      .from("form_versions")
      .select("schema")
      .eq("id", response.form_version_id)
      .single();
    const schema = parseFormSchema(version?.schema);
    const workspaceId = (response.forms as unknown as { workspace_id: string })
      .workspace_id;
    const timer = await activeTimer(admin, schema, workspaceId);
    if (!timer) return NextResponse.json({ outcome: "untimed" });
    // New attempts: 5 an hour per browser and form, and a generous
    // number per address (a class shares one).
    if (!(await attemptExists(admin, id))) {
      // Duplicate blocking stops a second attempt before it starts.
      const repeat = await checkRepeatAtStart(admin, id, ip, (workspaceId) =>
        isWorkspaceMemberVisit(admin, workspaceId),
      );
      if (repeat.duplicate)
        return NextResponse.json(
          { error: { code: "duplicate_response", message: repeat.message } },
          { status: 409 },
        );
      const visitor = request.cookies.get(VISITOR_COOKIE)?.value ?? `ip:${ip}`;
      for (const [key, limit] of [
        [`quiz-start:${visitor}:${response.form_id}`, 5],
        [`quiz-start-ip:${ip}:${response.form_id}`, 200],
      ] as const) {
        if (!(await hitRateLimit(admin, key, limit, 60 * 60 * 1000)).allowed)
          return apiError(
            "rate_limited",
            "Too many attempts at this quiz. Please try again later.",
            429,
          );
      }
    }
    state = await startAttempt(admin, {
      responseId: id,
      schema,
      timer,
      workspaceId,
      tab: parsed.data.tab,
      askedExtra: parsed.data.extra,
      linkToken: parsed.data.link,
    });
    if (state.outcome === "link_invalid")
      return apiError("link_invalid", LINK_INVALID, 409);
    if (state.outcome === "link_used") return apiError("link_used", LINK_USED, 409);
  } else if (parsed.data.action === "enter") {
    state = await enterQuestion(
      admin,
      id,
      parsed.data.questionId,
      parsed.data.tab,
      parsed.data.timedOut,
    );
  } else {
    state = await claimAttempt(admin, id, parsed.data.tab);
  }
  if (state.outcome === "not_found")
    return apiError("not_found", "Response not found.", 404);
  return NextResponse.json(state, { headers: { "Cache-Control": "no-store" } });
}
