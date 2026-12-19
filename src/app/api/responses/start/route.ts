import { z } from "zod";
import { SEED_PATTERN } from "@/domains/logic/random";
import type { NextRequest } from "next/server";
import { NextResponse, after } from "next/server";
import {
  startResponse,
  FormClosedError,
  FormNotAvailableError,
  FormNotOpenError,
} from "@/domains/responses";
import { isUnlocked, unlockCookieName } from "@/domains/forms/access";
import { recordAnalyticsEvent } from "@/domains/analytics";
import { recordView, startNeedsView, viewerKey } from "@/domains/analytics/view-count";
import { captureServerEvent } from "@/lib/analytics/posthog-server";
import { hitRateLimit } from "@/domains/abuse";
import { START_LIMITS } from "@/domains/abuse/start-limits";
import { createAdminClient } from "@/lib/supabase/admin";
import { VISITOR_COOKIE, VISITOR_ID_PATTERN } from "@/domains/experiments/visitor";
import {
  isSignedVisitor,
  VISITOR_SIG_COOKIE,
} from "@/domains/experiments/visitor-signature";
import { writeSecretCookie } from "@/domains/responses/write-secret";
import {
  resolveTestToken,
  TEST_LINK_EXPIRED,
  TOO_MANY_TESTS,
} from "@/domains/testing/links";
import { trimTestResponses } from "@/domains/testing/responses";
import { ANSWERED, CLOSED, inviteForStart, linkResponse } from "@/domains/surveys/invite";
import { apiError, getClientIp, notOpenResponse, readJsonBody } from "../shared";
import { isWorkspaceMemberVisit } from "@/lib/auth/member-visit";
import { countryRefusal } from "@/domains/geo/server";

const StartBody = z.object({
  formId: z.string().uuid(),
  referrer: z.string().max(2000).optional(),
  utmSource: z.string().max(200).optional(),
  utmMedium: z.string().max(200).optional(),
  utmCampaign: z.string().max(200).optional(),
  utmTerm: z.string().max(200).optional(),
  utmContent: z.string().max(200).optional(),
  embedded: z.boolean().optional(),
  /** The form's hidden fields from its URL; undeclared names are dropped. */
  hidden: z
    .record(z.string().max(40), z.string().max(500))
    .refine((v) => Object.keys(v).length <= 20, "too many hidden fields")
    .optional(),
  /** The browser's random seed (question pools, option order). */
  seed: z.string().regex(SEED_PATTERN).optional(),
  /** The language the respondent is filling the form in (P2.21). */
  language: z
    .string()
    .regex(/^[a-z]{2}$/)
    .optional(),
  /** The A/B test whose link served the form (P3.9). */
  experimentId: z.string().uuid().optional(),
  /** The in-form variant test and arm the page served (F-29). */
  variantTestId: z.string().uuid().optional(),
  variant: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,64}$/)
    .optional(),
  /** A kiosk session (F-15): one device, many people, so the response
   * isn't tied to the device's visitor id. */
  kiosk: z.boolean().optional(),
  /** A test link's token (P3 spec 55). The server checks it; without a
   * valid one the response is a live one. */
  testToken: z.string().max(64).optional(),
  /** A personal survey link's token (P3 spec 40): the response is tied
   * to its recipient, with the contact's hidden values. */
  inviteToken: z.string().max(64).optional(),
});

export async function POST(request: NextRequest) {
  const body = await readJsonBody(request);
  if (body === null)
    return apiError("invalid_body", "Request body is missing or too large.", 400);

  const parsed = StartBody.safeParse(body);
  if (!parsed.success) return apiError("invalid_body", "Invalid request.", 400);

  // Limits (QA FC4-03). Per address alone isn't enough: a caller can
  // send each request from a different address (QA's tool did, through a
  // relay), so there are also limits it can't step around:
  // - a browser that opened the form has a visitor cookie: 30 starts per
  //   visitor per form every 10 minutes (a kiosk, many people on one
  //   device, is exempt from this one);
  // - a caller without the cookie (a script) shares one budget per form:
  //   20 a minute, whatever address it comes from;
  // - per address: a burst limit and a generous overall one, since a
  //   school or office shares one address. Decision D-15: a group on one
  //   Wi-Fi starting together (60 in a minute, 120 in 10 minutes) gets
  //   in; about 10 was refused before.
  // The browser waits and tries again when it's turned away, so a class
  // starting together is only slowed, never refused.
  const ip = getClientIp(request);
  const formId = parsed.data.formId;
  const visitor = request.cookies.get(VISITOR_COOKIE)?.value;
  // Only a visitor id Haikuform issued counts (QA FC11-12): a made-up
  // cookie on each request is no visitor at all.
  const hasVisitor =
    !!visitor &&
    VISITOR_ID_PATTERN.test(visitor) &&
    isSignedVisitor(visitor, request.cookies.get(VISITOR_SIG_COOKIE)?.value);
  const isKiosk =
    !!parsed.data.kiosk &&
    !!(
      await createAdminClient()
        .from("forms")
        .select("kiosk_config")
        .eq("id", formId)
        .maybeSingle()
    ).data?.kiosk_config;
  const limits: [string, number, number][] = [
    [`start-burst:${ip}:${formId}`, START_LIMITS.ipBurst, 60 * 1000],
    [`start:${ip}:${formId}`, START_LIMITS.ipTenMinutes, 10 * 60 * 1000],
    // Everyone together, whatever their address or cookie: a busy form
    // still gets a start a second; the browser retries when turned away.
    [`start-form:${formId}`, 60, 60 * 1000],
  ];
  if (!hasVisitor) limits.push([`start-anon:${formId}`, 20, 60 * 1000]);
  else if (!isKiosk)
    limits.push([
      `start-visitor:${visitor}:${formId}`,
      START_LIMITS.visitorTenMinutes,
      10 * 60 * 1000,
    ]);
  for (const [key, limit, windowMs] of limits) {
    if (!(await hitRateLimit(createAdminClient(), key, limit, windowMs)).allowed) {
      const refused = apiError(
        "rate_limited",
        "Too many attempts. Please try again shortly.",
        429,
      );
      refused.headers.set("Retry-After", "10");
      return refused;
    }
  }

  // A test link (P3 spec 55): checked here, and only here, so nothing the
  // browser says can make a response a test. 20 a minute per link, 200 a
  // day per form, and at most 1,000 kept per form (the oldest go).
  let test: { linkId: string; target: "live" | "draft" } | undefined;
  if (parsed.data.testToken) {
    const link = await resolveTestToken(createAdminClient(), parsed.data.testToken);
    if (!link || link.form_id !== formId)
      return apiError("test_link_expired", TEST_LINK_EXPIRED, 410);
    for (const [key, limit, windowMs] of [
      [`test-link:${link.id}`, 20, 60 * 1000],
      [`test-form:${formId}`, 200, 24 * 60 * 60 * 1000],
    ] as const) {
      if (!(await hitRateLimit(createAdminClient(), key, limit, windowMs)).allowed)
        return apiError("rate_limited", TOO_MANY_TESTS, 429);
    }
    test = { linkId: link.id, target: link.target };
  }

  // A personal survey link (P3 spec 40): checked here; a closed or
  // already-answered link starts nothing.
  let invite: { recipientId: string; hidden: Record<string, string> } | null = null;
  if (parsed.data.inviteToken && !test) {
    const found = await inviteForStart(
      createAdminClient(),
      parsed.data.inviteToken,
      parsed.data.formId,
    );
    if (found === "closed") return apiError("form_closed", CLOSED.title, 410);
    if (found === "answered") return apiError("form_closed", ANSWERED.title, 410);
    if (found) {
      invite = found;
      parsed.data.hidden = { ...(parsed.data.hidden ?? {}), ...found.hidden };
    }
  }

  try {
    const admin = createAdminClient();
    // Restrict by country (P3 spec 54): a test link is never blocked.
    if (!test) {
      const refused = await countryRefusal(request, admin, { formId });
      if (refused) return refused;
    }
    const unlock = request.cookies.get(unlockCookieName(parsed.data.formId))?.value;
    if (!(await isUnlocked(admin, parsed.data.formId, unlock))) {
      return apiError("locked", "Enter the form's password to continue.", 403);
    }
    const result = await startResponse(admin, parsed.data.formId, {
      referrer: parsed.data.referrer,
      utmSource: parsed.data.utmSource,
      utmMedium: parsed.data.utmMedium,
      utmCampaign: parsed.data.utmCampaign,
      utmTerm: parsed.data.utmTerm,
      utmContent: parsed.data.utmContent,
      embedded: parsed.data.embedded,
      hidden: parsed.data.hidden,
      seed: parsed.data.seed,
      language: parsed.data.language,
      experimentId: parsed.data.experimentId,
      variantTestId: parsed.data.variantTestId,
      variant: parsed.data.variant,
      // From the cookie, never the body: it's httpOnly, so a page script
      // can't choose whose remembered answers a response updates.
      visitorId: parsed.data.kiosk
        ? undefined
        : request.cookies.get(VISITOR_COOKIE)?.value,
      ip,
      kiosk: parsed.data.kiosk,
      isMember: (workspaceId) => isWorkspaceMemberVisit(admin, workspaceId),
      test,
    });
    if (test) after(() => trimTestResponses(admin, formId).catch(() => null));
    if (invite) await linkResponse(admin, invite.recipientId, result.responseId);

    // A response row only gets created here — never on a resumed
    // session (see PublicFormRuntime) — so this is exactly the "valid
    // start" count computeCompletionRate/computeFunnelSummary expect.
    const who = viewerKey(
      request.cookies.get(VISITOR_COOKIE)?.value,
      getClientIp(request),
      request.headers.get("user-agent"),
    );
    after(async () => {
      // A test is left out of views and funnels (P3 spec 55).
      if (test) return;
      // Every start was a view (QA FC15-59): see startNeedsView.
      try {
        if (await startNeedsView(admin, who, parsed.data.formId)) {
          await recordView(admin, parsed.data.formId, !!parsed.data.embedded);
        }
      } catch {
        // Analytics must never affect the respondent-facing result.
      }
      try {
        await recordAnalyticsEvent(admin, {
          formId: parsed.data.formId,
          eventType: "form_started",
          sessionId: result.responseId,
        });
      } catch {
        // Analytics must never affect the respondent-facing result.
      }
      await captureServerEvent({
        distinctId: result.responseId,
        event: "form_started",
        properties: { formId: parsed.data.formId },
      });
    });

    const response = NextResponse.json({
      responseId: result.responseId,
      formVersionId: result.formVersionId,
    });
    // The response's write secret, for this browser only (QA FC4-14).
    const secret = writeSecretCookie(
      result.responseId,
      request.nextUrl.protocol === "https:",
    );
    response.cookies.set(secret.name, secret.value, secret.options);
    return response;
  } catch (error) {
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
    if (error instanceof FormNotAvailableError) {
      return apiError(
        "form_not_available",
        "This form is not currently accepting responses.",
        404,
      );
    }
    return apiError("unknown", "Something went wrong. Please try again.", 500);
  }
}
