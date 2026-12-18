import { countryRefusal } from "@/domains/geo/server";
import { partialSaveEncryptedIds } from "@/domains/encryption/state";
import { withoutEncrypted } from "@/domains/encryption/rules";
import { enqueuePartialSaveEvents } from "@/domains/webhooks";
import { z } from "zod";
import type { NextRequest } from "next/server";
import { after, NextResponse } from "next/server";
import {
  saveResponseAnswers,
  FormClosedError,
  FormNotOpenError,
  ResponseAlreadySubmittedError,
  ResponseNotFoundError,
  StaleResponseWriteError,
} from "@/domains/responses";
import { hitRateLimit } from "@/domains/abuse";
import { QuizMovedError, QuizTimeOverError } from "@/domains/quiz/attempts";
import { MOVED_WINDOW, QUESTION_OVER, QUIZ_OVER } from "@/domains/quiz/timer";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  apiError,
  getClientIp,
  readJsonBody,
  writeDenied,
  notOpenResponse,
  ANSWERS_BODY_BYTES,
  quizTab,
} from "../../shared";

const AnswersBody = z.object({
  clientRevision: z.number().int().nonnegative(),
  lastQuestionId: z.string().min(1).max(64),
  answers: z.record(z.string(), z.unknown()),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    return apiError("invalid_body", "Invalid response id.", 400);
  }

  const body = await readJsonBody(request, ANSWERS_BODY_BYTES);
  if (body === null)
    return apiError(
      "invalid_body",
      "These answers are too long to send. Shorten the longest one and try again.",
      400,
    );

  const parsed = AnswersBody.safeParse(body);
  if (!parsed.success) return apiError("invalid_body", "Invalid request.", 400);

  const rateLimitKey = `answers:${getClientIp(request)}:${id}`;
  const rateLimit = await hitRateLimit(
    createAdminClient(),
    rateLimitKey,
    120,
    10 * 60 * 1000,
  );
  if (!rateLimit.allowed) {
    return apiError("rate_limited", "Too many attempts. Please try again shortly.", 429);
  }

  try {
    const admin = createAdminClient();
    // Only the browser that started it may change it (QA FC4-14).
    const denied = await writeDenied(request, admin, id);
    if (denied) return denied;
    // Restrict by country (P3 spec 54).
    const refused = await countryRefusal(request, admin, { responseId: id });
    if (refused) return refused;
    // Encrypted forms (P3 spec 38): encrypted answers are never saved
    // before submit (the form doesn't send them; this makes sure).
    const encryptedIds = await partialSaveEncryptedIds(admin, id);
    const result = await saveResponseAnswers(
      admin,
      id,
      parsed.data.clientRevision,
      parsed.data.lastQuestionId,
      withoutEncrypted(parsed.data.answers, encryptedIds),
      { tab: quizTab(request) },
    );
    // Partial-response webhooks (F-53): queued after the reply, never
    // holding it up or failing it.
    after(() => enqueuePartialSaveEvents(admin, id));
    return NextResponse.json({ status: result.status, revision: result.revision });
  } catch (error) {
    if (error instanceof ResponseNotFoundError) {
      return apiError("not_found", "Response not found.", 404);
    }
    // A timed quiz (P3 spec 49): the server's clock decides.
    if (error instanceof QuizTimeOverError) {
      return NextResponse.json(
        {
          error: {
            code: error.scope === "quiz" ? "quiz_time_over" : "question_time_over",
            message: error.scope === "quiz" ? QUIZ_OVER : QUESTION_OVER,
          },
          ...(error.questionId ? { question_id: error.questionId } : {}),
        },
        { status: 409 },
      );
    }
    if (error instanceof QuizMovedError) {
      return apiError("quiz_moved", MOVED_WINDOW, 409);
    }
    if (error instanceof ResponseAlreadySubmittedError) {
      return apiError("already_submitted", "This response was already submitted.", 409);
    }
    if (error instanceof FormNotOpenError) return notOpenResponse(error.opensAt);
    if (error instanceof FormClosedError) {
      return NextResponse.json(
        {
          error: {
            code: "form_closed",
            reason: error.reason,
            message: error.respondentMessage,
          },
        },
        { status: 410 },
      );
    }
    if (error instanceof StaleResponseWriteError) {
      return NextResponse.json(
        {
          error: {
            code: "stale",
            message: "A newer answer was already saved for this response.",
          },
          currentRevision: error.currentRevision,
        },
        { status: 409 },
      );
    }
    return apiError("unknown", "Something went wrong. Please try again.", 500);
  }
}
