import { z } from "zod";
import { NextResponse, after, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hitRateLimit } from "@/domains/abuse";
import { isUnlocked, unlockCookieName } from "@/domains/forms/access";
import { recordAnalyticsEvent } from "@/domains/analytics";
import { captureServerEvent } from "@/lib/analytics/posthog-server";
import { countryRefusal } from "@/domains/geo/server";
import { isWorkspaceMemberVisit } from "@/lib/auth/member-visit";
import { SEED_PATTERN } from "@/domains/logic/random";
import { writeSecretCookie } from "@/domains/responses/write-secret";
import { findInvite } from "@/domains/surveys/invite";
import { recordInmailAnswer } from "@/domains/surveys/inmail-answer";
import { hashToken, TOKEN_PATTERN } from "@/domains/surveys/tokens";
import { apiError, getClientIp, readJsonBody } from "../../responses/shared";

const Body = z.object({
  token: z.string().regex(TOKEN_PATTERN),
  value: z.number().int().min(0).max(10),
  seed: z.string().regex(SEED_PATTERN).optional(),
});

/**
 * Saves an answer tapped in a survey email (P3 spec 41). The form page
 * calls this once it's on screen: a link scanner that opens every link
 * runs no script, so it saves nothing. 20 a minute per link, 60 per
 * address.
 */
export async function POST(request: NextRequest) {
  const parsed = Body.safeParse(await readJsonBody(request, 2_000));
  if (!parsed.success) return apiError("invalid_request", "Invalid request.", 400);
  const admin = createAdminClient();
  const ip = getClientIp(request);
  for (const [key, limit] of [
    [`inmail-token:${hashToken(parsed.data.token)}`, 20],
    [`inmail-ip:${ip}`, 60],
  ] as const) {
    if (!(await hitRateLimit(admin, key, limit, 60_000)).allowed)
      return apiError("rate_limited", "Too many tries. Wait a minute.", 429);
  }

  // The form's own gates, as for any start.
  const invite = await findInvite(admin, parsed.data.token);
  if (invite) {
    const refused = await countryRefusal(request, admin, { formId: invite.form_id });
    if (refused) return refused;
    const unlock = request.cookies.get(unlockCookieName(invite.form_id))?.value;
    if (!(await isUnlocked(admin, invite.form_id, unlock)))
      return apiError("locked", "Enter the form's password to continue.", 403);
  }

  const result = await recordInmailAnswer(admin, {
    token: parsed.data.token,
    value: parsed.data.value,
    seed: parsed.data.seed,
    ip,
    isMember: (workspaceId) => isWorkspaceMemberVisit(admin, workspaceId),
  });
  if (!result.ok) return apiError(result.code, result.message, result.status);

  if (result.created) {
    after(async () => {
      try {
        await recordAnalyticsEvent(admin, {
          formId: result.formId,
          eventType: "form_started",
          sessionId: result.responseId,
        });
      } catch {
        // Analytics never affects the respondent.
      }
      await captureServerEvent({
        distinctId: result.responseId,
        event: "form_started",
        properties: { formId: result.formId, source: "survey_email" },
      });
    });
  }

  const response = NextResponse.json({
    responseId: result.responseId,
    formVersionId: result.formVersionId,
    revision: result.revision,
    answers: result.answers,
    nextQuestionId: result.nextQuestionId,
  });
  const secret = writeSecretCookie(
    result.responseId,
    request.nextUrl.protocol === "https:",
  );
  response.cookies.set(secret.name, secret.value, secret.options);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
