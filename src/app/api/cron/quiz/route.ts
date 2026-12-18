import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { completeResponse } from "@/domains/responses";
import { runSubmitEffects } from "@/domains/responses/submit-effects";
import { dueAttempts, finishAttempt } from "@/domains/quiz/attempts";
import { createAdminClient } from "@/lib/supabase/admin";
import { rejectUnlessCron } from "@/lib/http/cron-auth";
import { reportError } from "@/lib/observability/report";

// A batch of background work: bounded explicitly (seconds).
export const maxDuration = 60;

/**
 * Quiz timer (P3 spec 49), once a minute from pg_cron
 * (`haikuform-quiz-timer`, migration 142): submits every timed attempt
 * whose time and grace are over and whose browser never did (closed,
 * offline), with the answers the server already has. Up to 500 a run,
 * each taken by one run only. Protected by CRON_SECRET.
 */
async function run(request: NextRequest) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  const admin = createAdminClient();
  const due = await dueAttempts(admin, 500);
  let submitted = 0;
  let failed = 0;
  for (const responseId of due) {
    try {
      const { data: response } = await admin
        .from("responses")
        .select("last_question_id, client_revision, status, is_test")
        .eq("id", responseId)
        .maybeSingle();
      if (!response) continue;
      if (response.status === "completed") {
        // Completed but never marked (a failure between the two).
        await finishAttempt(admin, responseId, "auto_server", []);
        continue;
      }
      const result = await completeResponse(
        admin,
        responseId,
        Number(response.client_revision ?? 0) + 1,
        response.last_question_id ?? "timer",
        {},
        randomUUID(),
        { finalizedBy: "auto_server" },
      );
      if (result.ok && !result.alreadyCompleted) {
        submitted += 1;
        await runSubmitEffects(admin, {
          responseId,
          formId: result.formId,
          endingId: result.endingId,
          test: !!response.is_test,
          // Many in one run: the connectors cron looks the companies up.
          enrichment: "queue",
        });
      } else if (!result.ok) {
        // Refused for good (the form filled up, say): kept as it is, and
        // not tried again.
        failed += 1;
        if (result.code !== "duplicate")
          await finishAttempt(admin, responseId, "auto_server", []);
        reportError(new Error(`quiz auto-submit refused: ${result.code}`), {
          operation: "quiz.auto_submit",
          responseId,
        });
      }
    } catch (error) {
      failed += 1;
      reportError(error, { operation: "quiz.auto_submit", responseId });
    }
  }
  return NextResponse.json({ due: due.length, submitted, failed });
}

// GET for Vercel Cron, POST for pg_cron and other schedulers.
export const GET = run;
export const POST = run;
