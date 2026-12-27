import { advance as advanceApproval, startApproval } from "@/domains/approvals/engine";
import { processSignatureJobs, startForResponse } from "@/domains/signatures/engine";
import { endingExtras } from "@/domains/responses/after-submit";
import { parseFormSchema } from "@/domains/forms/schema/validate";
import { z } from "zod";
import type { NextRequest } from "next/server";
import { NextResponse, after } from "next/server";
import { completeResponse, ResponseNotFoundError } from "@/domains/responses";
import { getConfirmationSettings } from "@/domains/notifications/confirmation";
import { runSubmitEffects } from "@/domains/responses/submit-effects";
import { endingDocuments, queueDocuments } from "@/domains/doc-templates/jobs";
import { quotePayment } from "@/domains/payments/flow";
import { reportError } from "@/lib/observability/report";
import { hitRateLimit } from "@/domains/abuse";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  apiError,
  getClientIp,
  readJsonBody,
  writeDenied,
  ANSWERS_BODY_BYTES,
  notOpenResponse,
} from "../../shared";
import { markCaptchaVerified, submissionGuards } from "@/domains/responses/guards";
import { isUnlocked, unlockCookieName } from "@/domains/forms/access";
import { verifyTurnstile } from "@/domains/abuse/turnstile";
import { saveOrder } from "@/domains/responses/orders";
import { holdBookings, settleBookings, type Held } from "@/domains/bookings/submit";
import {
  ALL_FULL_MESSAGE,
  holdOptionPlaces,
  settleOptionPlaces,
} from "@/domains/limits/server";
import { notifyFilledOptions } from "@/domains/limits/filled";
import { editLinkOrigin, editLinkUrl, issueEditLink } from "@/domains/responses/edits";
import { requestOrigin } from "@/lib/http/origin";
import { MetaSubmitSignals } from "@/domains/meta/config";
import { visitorPlace } from "@/domains/meta/consent";
import { isWorkspaceMemberVisit } from "@/lib/auth/member-visit";
import { enforceLocked } from "@/domains/sources/prefill";
import { countryRefusal, logPhoneBlock } from "@/domains/geo/server";
import { playForResponse } from "@/domains/gamification/play";
import { submitEncryption } from "@/domains/encryption/state";
import {
  SubmittedEncryption,
  calculationsReadingEncrypted,
  checkEncryptedSubmission,
  encryptedBranchers,
} from "@/domains/encryption/rules";

// Background work (emails, PDFs, deliveries) runs after the reply;
// this bounds it explicitly (seconds) instead of the platform default.
export const maxDuration = 60;

const CompleteBody = z.object({
  clientRevision: z.number().int().nonnegative(),
  lastQuestionId: z.string().min(1).max(64),
  answers: z.record(z.string(), z.unknown()),
  idempotencyKey: z.string().uuid(),
  /** Hidden spam-trap field — people never see it, bots fill it. A
   * filled trap flags the response (it is never discarded: password
   * managers and browser autofill sometimes fill hidden fields, and a
   * real person must not lose their submission to that). */
  trap: z.string().max(2000).optional(),
  /** Cloudflare Turnstile token, when the form requires the check. */
  captchaToken: z.string().max(4096).optional(),
  /** Meta Conversions API (Formflow features, stage 3): the consent
   * line, Meta's browser and click ids, and whether the pixel fired. */
  meta: MetaSubmitSignals.optional().catch(undefined),
  /** For consent certificates (P2 spec 5): the page the form is on (for
   * an embed, the page around it) and when each consent box was ticked,
   * by the browser's clock. Ignored unless the form keeps certificates. */
  consent: z
    .object({
      pageUrl: z.string().max(2000).optional(),
      ticks: z.record(z.string().max(64), z.string().max(40)).optional(),
    })
    .optional()
    .catch(undefined),
  /** Prefill from a sheet (P2 spec 11): the lookup's signed note of the
   * locked answers, which the server puts back over the request's. */
  prefillToken: z.string().max(20_000).optional().catch(undefined),
  /** The language they finished in (P2 spec 10); kept only if the form
   * offers it. */
  language: z
    .string()
    .regex(/^[a-z]{2}$/)
    .optional()
    .catch(undefined),
  /** A timed quiz (P3 spec 49): sent because the time ran out. The
   * server believes it only when its own clock agrees. */
  timeUp: z.boolean().optional().catch(undefined),
  /** A reward game that asks "I'm 18 or over" (P3 spec 58): ticked. */
  rewardAgeOk: z.boolean().optional().catch(undefined),
  /** Encrypted forms (P3 spec 38): the ciphertext envelope made in the
   * browser and the encrypted questions answered inside it. */
  encryption: SubmittedEncryption.optional(),
});

/** How long the server took, in the reply's Server-Timing header, so a
 * slow submit can be told apart from a slow network (QA FC15-58). */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const started = performance.now();
  const response = await complete(request, context);
  response.headers.set(
    "Server-Timing",
    `total;dur=${Math.round(performance.now() - started)}`,
  );
  return response;
}

async function complete(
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

  const parsed = CompleteBody.safeParse(body);
  if (!parsed.success) return apiError("invalid_body", "Invalid request.", 400);

  // Independent lookups go together, not one after another: each is a
  // round trip to the database, and a submit used to make ~18 in a row
  // (QA FC4-28). Server-Timing reports the server's own time.
  const startedAt = performance.now();
  const admin = createAdminClient();
  const [rateLimit, denied, guards] = await Promise.all([
    hitRateLimit(admin, `complete:${getClientIp(request)}:${id}`, 10, 10 * 60 * 1000),
    // Only the browser that started it may change it (QA FC4-14).
    writeDenied(request, admin, id),
    submissionGuards(admin, id),
  ]);
  if (!rateLimit.allowed) {
    return apiError("rate_limited", "Too many attempts. Please try again shortly.", 429);
  }

  let encryptionInput: NonNullable<Parameters<typeof completeResponse>[6]>["encryption"];
  try {
    if (denied) return denied;
    if (!guards) return apiError("not_found", "Response not found.", 404);
    // Restrict by country (P3 spec 54); a retry of a submit that already
    // went through isn't stopped.
    if (!guards.completed) {
      const refused = await countryRefusal(request, admin, { responseId: id });
      if (refused) return refused;
    }
    // Locked answers from a sheet can't be changed by editing the request.
    parsed.data.answers = enforceLocked(
      parsed.data.answers,
      parsed.data.prefillToken,
      guards.formId,
    );

    // What this form needs at submit: bookings, a product order. Read
    // alongside the password check.
    const unlock = request.cookies.get(unlockCookieName(guards.formId))?.value;
    const [unlocked, version] = await Promise.all([
      // A retry of a submit that already went through skips the checks:
      // it must succeed even after the password changed or the token
      // expired.
      guards.completed ? true : isUnlocked(admin, guards.formId, unlock),
      admin
        .from("form_versions")
        .select("schema")
        .eq("id", guards.formVersionId)
        .single(),
    ]);
    // Encrypted forms (P3 spec 38): no plain value for an encrypted
    // question (422) and an envelope for the form's current key. The
    // server never looks inside it.
    const versionSchema = parseFormSchema(version.data?.schema);
    const encryption = guards.completed
      ? null
      : await submitEncryption(admin, guards.formId, versionSchema);
    if (encryption) {
      const check = checkEncryptedSubmission({
        encryptedIds: encryption.encryptedIds,
        answers: parsed.data.answers,
        submitted: parsed.data.encryption,
        key: encryption.key,
      });
      if (!check.ok) {
        return NextResponse.json(
          {
            error: { code: check.code, message: check.message },
            ...(check.questionId ? { question_id: check.questionId } : {}),
          },
          { status: check.status },
        );
      }
      encryptionInput =
        encryption.encryptedIds.length > 0
          ? {
              ids: encryption.encryptedIds,
              answered: check.answered,
              envelope: parsed.data.encryption?.envelope ?? null,
              branchers: encryptedBranchers(versionSchema, encryption.encryptedIds),
              calculations: calculationsReadingEncrypted(
                versionSchema,
                encryption.encryptedIds,
              ),
            }
          : undefined;
    }
    const questionTypes = new Set(
      (
        (version.data?.schema as { questions?: { type: string }[] } | null)?.questions ??
        []
      ).map((q) => q.type),
    );
    if (!guards.completed) {
      if (!unlocked) {
        return apiError("locked", "Enter the form's password to continue.", 403);
      }
      if (guards.needsCaptcha) {
        const check = await verifyTurnstile(parsed.data.captchaToken, {
          remoteIp: getClientIp(request),
        });
        if (!check.ok) {
          // Counted in the logs, never with answers or the token.
          console.warn(
            JSON.stringify({
              event: "captcha_failed",
              formId: guards.formId,
              reason: check.reason,
              codes: check.codes ?? [],
            }),
          );
          const ours =
            check.reason === "unavailable" || check.reason === "not_configured";
          return apiError(
            ours ? "captcha_unavailable" : "captcha_failed",
            ours
              ? "We couldn't run the security check. Please try again in a moment."
              : "Please complete the security check, then submit again.",
            ours ? 503 : 400,
          );
        }
        await markCaptchaVerified(admin, id);
      }
    }

    // Bookings (F-27): hold the chosen slot before the response
    // completes; a slot that's gone is an answer error. A submit caught by
    // the spam trap is kept quietly but books nothing — otherwise a bot
    // could fill a host's calendar.
    // A test response (P3 spec 55) books nothing either.
    const test = guards.test;
    const holds =
      parsed.data.trap || test || !questionTypes.has("booking")
        ? { ok: true as const, held: [] as Held[] }
        : await holdBookings(admin, id, parsed.data.answers);
    if (!holds.ok) {
      return NextResponse.json(
        {
          error: {
            code: "invalid_answer",
            message: "Some answers need fixing before you can submit.",
            missingQuestionIds: holds.errors.map((e) => e.questionId),
            errors: holds.errors,
          },
        },
        { status: 400 },
      );
    }

    // Limits per option (P2 spec 12): the places this response picked,
    // all or nothing, held before it completes. An option that filled
    // meanwhile sends the respondent back to that question (409).
    // A repeat of a submit that went through already settled its places.
    const places =
      parsed.data.trap || guards.completed
        ? null
        : await holdOptionPlaces(admin, id, parsed.data.answers, {
            takesPayment: guards.takesPayment,
          }).catch(() => null);
    if (places && !places.ok) {
      await settleBookings(admin, holds.held, id, false);
      if (places.closed) {
        return NextResponse.json(
          { error: { code: "form_closed", reason: "full", message: ALL_FULL_MESSAGE } },
          { status: 410 },
        );
      }
      return NextResponse.json(
        {
          error: {
            code: "option_full",
            message: places.errors[0]?.message ?? "That option just filled up.",
            errors: places.errors,
            filled: places.filled,
          },
          question_id: places.errors[0]?.questionId,
        },
        { status: 409 },
      );
    }
    const tookPlaces = Boolean(places?.ok && places.taken);

    let result: Awaited<ReturnType<typeof completeResponse>>;
    try {
      result = await completeResponse(
        admin,
        id,
        parsed.data.clientRevision,
        parsed.data.lastQuestionId,
        parsed.data.answers,
        parsed.data.idempotencyKey,
        {
          spamSuspected: Boolean(parsed.data.trap),
          ip: getClientIp(request),
          isMember: (workspaceId) => isWorkspaceMemberVisit(admin, workspaceId),
          consent: {
            ...parsed.data.consent,
            userAgent: request.headers.get("user-agent") ?? undefined,
          },
          language: parsed.data.language,
          auto: parsed.data.timeUp,
          encryption: encryptionInput,
        },
      );
    } catch (error) {
      // Nothing completed: free the slots now rather than in 15 minutes.
      await settleBookings(admin, holds.held, id, false);
      if (tookPlaces) await settleOptionPlaces(admin, id, "failed");
      throw error;
    }
    // Confirmed or released before the reply, so the booking and the
    // response never disagree.
    const confirmedBookings = await settleBookings(admin, holds.held, id, result.ok);
    if (tookPlaces && !result.ok) await settleOptionPlaces(admin, id, "failed");

    if (!result.ok && result.code === "already_submitted") {
      return NextResponse.json(
        {
          error: {
            code: "already_submitted",
            message: "This response has already been submitted.",
            endingId: result.endingId,
          },
        },
        { status: 409 },
      );
    }
    if (!result.ok && result.code === "form_not_open") {
      return notOpenResponse(result.opensAt);
    }
    // Duplicate blocking (P1 spec 8): the same person sent it already.
    // Nothing was saved and nothing goes out.
    if (!result.ok && result.code === "duplicate") {
      return NextResponse.json(
        { error: { code: "duplicate_response", message: result.message } },
        { status: 409 },
      );
    }
    if (!result.ok && result.code === "form_closed") {
      return NextResponse.json(
        {
          error: { code: "form_closed", reason: result.reason, message: result.message },
        },
        { status: 410 },
      );
    }
    if (!result.ok) {
      // A phone number from a country the form keeps out (P3 spec 54).
      // A test is refused the same way but never logged (HF-108).
      if (!guards.test && result.errors.some((e) => e.reason === "country"))
        logPhoneBlock(request, guards.formId);
      return NextResponse.json(
        {
          error: {
            code: result.code,
            message:
              result.code === "missing_required"
                ? "Please answer all required questions before submitting."
                : "Some answers need fixing before you can submit.",
            missingQuestionIds: result.missingQuestionIds,
            errors: result.errors,
          },
          // The first question to fix (P1 spec 9), and the lead check that
          // refused it, if one did (P2 spec 5).
          question_id: result.missingQuestionIds[0],
          ...(result.errors[0]?.reason ? { reason: result.errors[0].reason } : {}),
        },
        // Answers that don't pass the form's rules (P1 spec 9: 422).
        { status: 422 },
      );
    }

    // The reward game (P3 spec 58): drawn now, on the server, before the
    // reply and before the confirmation email (which can show the code).
    // Suspected spam never plays. Never fails the submission.
    const reward = parsed.data.trap
      ? null
      : await playForResponse(admin, id, {
          ip: getClientIp(request),
          ageOk: parsed.data.rewardAgeOk,
          atSubmit: true,
          later: (task) => after(task),
        }).catch((error) => {
          reportError(error, { operation: "submit.reward", responseId: id });
          return null;
        });

    // Their link to change their answers later (P2 spec 6), when the form
    // offers it: shown once, here and in the confirmation email. Not on a
    // repeat submit (it can't be shown again) or suspected spam.
    const editLink =
      !result.alreadyCompleted && !parsed.data.trap
        ? await issueEditLink(admin, id)
            .then(async (issued) =>
              issued
                ? {
                    ...issued,
                    url: editLinkUrl(
                      await editLinkOrigin(admin, id, requestOrigin(request)),
                      issued.token,
                    ),
                  }
                : null,
            )
            .catch((error) => {
              reportError(error, { operation: "submit.edit_link", responseId: id });
              return null;
            })
        : null;

    // Suspected spam is kept but quiet: no email, webhook, Sheets row, or
    // funnel event.
    if (!result.alreadyCompleted && !parsed.data.trap) {
      // Read now: what Meta needs to match the event (stage 3).
      const metaInput = {
        meta: parsed.data.meta,
        place: visitorPlace(request.headers),
        ip: ((ip) => (ip === "unknown" ? null : ip))(getClientIp(request)),
        userAgent: request.headers.get("user-agent"),
      };
      // Runs after the response has been sent to the respondent —
      // next/server's after() keeps the serverless function alive for
      // this, unlike a bare unawaited promise, which can be killed
      // before it finishes once the response is flushed. The canonical
      // write already succeeded above, so a failure in any of these
      // (missing API key, an unreachable webhook endpoint, ...) can
      // never affect the response itself (see ARCHITECTURE.md).
      after(() =>
        runSubmitEffects(admin, {
          responseId: id,
          formId: result.formId,
          endingId: result.endingId,
          test: !!test,
          confirmedBookings,
          editLinkUrl: editLink?.viaEmail ? editLink.url : undefined,
          metaInput,
        }),
      );
    }

    // The order from any product blocks (F-04), priced by the server.
    // Saved before the reply so the response and its order arrive
    // together. A failure never fails the submission; a repeat submit
    // (same idempotency key) tries again, and saving is idempotent.
    if (!parsed.data.trap && questionTypes.has("products")) {
      await saveOrder(admin, id).catch(() => null);
    }

    // Payment (P2.17, F-22): the response is already saved; the server
    // works out what's owed and the form shows its payment step.
    const payment =
      parsed.data.trap || !guards.takesPayment
        ? null
        : await quotePayment(admin, id).catch(() => ({
            ok: false as const,
            message: "The payment couldn't be started.",
          }));
    const owes =
      payment?.ok && payment.status !== "paid" && payment.status !== "refunded";
    // Places stay held while the payment step is open; otherwise they're
    // taken now. Then "Email me when an option fills up" and option.full.
    if (tookPlaces) {
      await settleOptionPlaces(admin, id, owes ? "payment_due" : "completed");
      if (!owes) {
        after(() => notifyFilledOptions(admin, result.formId, id).catch(() => null));
      }
    }
    const { data: formSlug } = owes
      ? await createAdminClient()
          .from("forms")
          .select("slug")
          .eq("id", result.formId)
          .maybeSingle()
      : { data: null };

    // A poll's results and a quiz's answer review (template library
    // stage 3), from the stored form. Never fails the submission.
    const extras = await (async () =>
      endingExtras(admin, result.formId, versionSchema, parsed.data.answers))().catch(
      () => ({}),
    );

    // Documents from the owner's templates (P3 spec 29): queued now and
    // made after the reply; the ending page asks after the ones the
    // respondent may download (a link for this response, 24 hours).
    const documents = parsed.data.trap
      ? []
      : await queueDocuments(admin, id, "trigger")
          .then(async (rows) => {
            if (!rows.length) return [];
            const confirmation = await getConfirmationSettings(admin, result.formId);
            return endingDocuments(admin, rows, {
              confirmationEmail:
                confirmation.enabled && !!confirmation.recipientQuestionId,
            });
          })
          .catch((error) => {
            reportError(error, { operation: "submit.documents", responseId: id });
            return [];
          });

    // Approvals (P3 spec 26): the flow starts now, its first step's
    // emails after the reply; the ending page links the status page.
    const approval =
      result.alreadyCompleted || parsed.data.trap
        ? null
        : await startApproval(admin, id, { deferAdvance: true }).catch((error) => {
            reportError(error, { operation: "submit.approval", responseId: id });
            return null;
          });
    if (approval) {
      after(() =>
        advanceApproval(admin, id).catch((error) =>
          reportError(error, { operation: "submit.approval_step", responseId: id }),
        ),
      );
    }

    // E-signatures (P3 spec 28): the request starts now and its document
    // is prepared after the reply; a respondent who signs first gets
    // their signing link on the ending page.
    const signing =
      result.alreadyCompleted || parsed.data.trap
        ? null
        : await startForResponse(admin, id).catch((error) => {
            reportError(error, { operation: "submit.signing", responseId: id });
            return null;
          });
    if (signing) {
      after(() =>
        processSignatureJobs(admin, {}, { requestId: signing.requestId }).catch((error) =>
          reportError(error, { operation: "submit.signing_prepare", responseId: id }),
        ),
      );
    }

    const reply = NextResponse.json({
      endingId: result.endingId,
      ...(approval?.statusUrl ? { approvalStatus: approval.statusUrl } : {}),
      ...(signing?.signUrl
        ? { signing: `${signing.signUrl}?from=ending`, signingAlone: signing.alone }
        : {}),
      ...extras,
      ...(documents.length ? { documents } : {}),
      ...(editLink?.viaEnding
        ? { editLink: { url: editLink.url, expiresAt: editLink.expiresAt } }
        : {}),
      // Final scores for the ending's recall ("You scored {{score}}"): the
      // browser wasn't sent option points (QA FC4-02).
      ...(result.variables ? { variables: result.variables } : {}),
      // Outcome quizzes (P3 spec 56): the outcome the server scored.
      ...(result.outcome ? { outcome: result.outcome } : {}),
      // Points, badges and the reward game's result (P3 spec 58).
      ...(result.game ? { game: result.game } : {}),
      ...(reward ? { reward } : {}),
      // The respondent pays in the form's payment step (F-22).
      ...(owes
        ? {
            payment: {
              quote: payment.quote,
              // Where to come back and pay later (the response id is the
              // respondent's own, unguessable).
              payLater: formSlug ? `/f/${formSlug.slug}/payment?response=${id}` : null,
            },
          }
        : {}),
      ...(payment && !payment.ok ? { paymentError: payment.message } : {}),
    });
    reply.headers.set(
      "Server-Timing",
      `app;desc="submit";dur=${Math.round(performance.now() - startedAt)}`,
    );
    return reply;
  } catch (error) {
    if (error instanceof ResponseNotFoundError) {
      return apiError("not_found", "Response not found.", 404);
    }
    return apiError("unknown", "Something went wrong. Please try again.", 500);
  }
}
