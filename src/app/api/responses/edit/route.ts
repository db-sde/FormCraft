import { z } from "zod";
import type { NextRequest } from "next/server";
import { NextResponse, after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hitRateLimit } from "@/domains/abuse";
import { reportError } from "@/lib/observability/report";
import { hashEditToken, updateFromEditLink } from "@/domains/responses/edits";
import { afterRespondentEdit } from "@/domains/responses/edit-effects";
import { endingExtras } from "@/domains/responses/after-submit";
import { ANSWERS_BODY_BYTES, apiError, getClientIp, readJsonBody } from "../shared";

// Same checks as a submission, then the integrations.
export const maxDuration = 60;

const EditBody = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  /** The version the page loaded: a newer one means another window
   * changed it first (409). */
  version: z.number().int().min(1),
  answers: z.record(z.string(), z.unknown()),
});

/**
 * A respondent's edit from their link (P2 spec 6). Under /api/responses/
 * so it works on a form's own domain. The token is never logged: errors
 * report the response id once it's known, nothing else.
 */
export async function POST(request: NextRequest) {
  const body = await readJsonBody(request, ANSWERS_BODY_BYTES);
  if (body === null)
    return apiError(
      "invalid_body",
      "These answers are too long to send. Shorten the longest one and try again.",
      400,
    );
  const parsed = EditBody.safeParse(body);
  if (!parsed.success) return apiError("invalid_body", "Invalid request.", 400);

  const admin = createAdminClient();
  // 10 updates an hour, per link and per address.
  const tokenKey = hashEditToken(parsed.data.token).slice(0, 32);
  const [byLink, byIp] = await Promise.all([
    hitRateLimit(admin, `edit:t:${tokenKey}`, 10, 60 * 60 * 1000),
    hitRateLimit(admin, `edit:ip:${getClientIp(request)}`, 10, 60 * 60 * 1000),
  ]);
  if (!byLink.allowed || !byIp.allowed) {
    return apiError("rate_limited", "Too many changes. Please try again later.", 429);
  }

  try {
    const outcome = await updateFromEditLink(admin, parsed.data.token, {
      version: parsed.data.version,
      answers: parsed.data.answers,
    });
    if (!outcome.ok) {
      return NextResponse.json(
        {
          error: {
            code: outcome.code,
            message: outcome.message,
            ...(outcome.errors ? { errors: outcome.errors } : {}),
            ...(outcome.filled ? { filled: outcome.filled } : {}),
          },
          ...(outcome.errors?.[0] ? { question_id: outcome.errors[0].questionId } : {}),
        },
        { status: outcome.status },
      );
    }

    if (outcome.changed.length > 0) {
      after(() =>
        afterRespondentEdit(
          admin,
          {
            responseId: outcome.responseId,
            formId: outcome.formId,
            version: outcome.version,
            changed: outcome.changed,
            before: outcome.before,
            after: outcome.after,
            settings: outcome.settings,
          },
          {
            report: (error, step) =>
              reportError(error, {
                operation: `edit.${step}`,
                responseId: outcome.responseId,
                formId: outcome.formId,
              }),
          },
        ).catch((error) =>
          reportError(error, { operation: "edit.after", responseId: outcome.responseId }),
        ),
      );
    }

    const extras = await endingExtras(
      admin,
      outcome.formId,
      outcome.schema,
      outcome.after,
    ).catch(() => ({}));
    return NextResponse.json({
      endingId: outcome.endingId,
      version: outcome.version,
      changed: outcome.changed.length,
      ...extras,
      changesSaved: true,
    });
  } catch (error) {
    reportError(error, { operation: "edit.update" });
    return apiError("unknown", "Something went wrong. Please try again.", 500);
  }
}
