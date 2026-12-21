import { withoutRecall } from "@/domains/logic/recall-pattern";
import { pollResults } from "@/domains/responses/after-submit";
import { arrivalNotice, inmailArrival } from "@/domains/surveys/inmail";
import { sheetPrefillKey } from "@/domains/sources/prefill-run";
import { openVariantTest } from "@/domains/forms/variant-tests";
import { featureEnabled } from "@/domains/flags";
import { assignVariant } from "@/domains/forms/variants";
import type { Metadata } from "next";
import { cache } from "react";
import { notFound, permanentRedirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { getPublicFormBySlug } from "@/domains/forms";
import { createAdminClient } from "@/lib/supabase/admin";
import { pdfNoteFor } from "@/domains/fillable-pdfs/manage";
import {
  PRIVACY_LINE as ENRICHMENT_PRIVACY_LINE,
  readSettings as readEnrichmentSettings,
} from "@/domains/enrichment/settings";
import { publicRewards } from "@/domains/gamification/game";
import { PublicFormRuntime } from "./public-form-runtime";
import { runtimeEncryption } from "@/domains/encryption/state";
import { withTransientRetry } from "@/lib/supabase/transient";
import { TrackingScripts } from "./tracking-scripts";
import { htmlBlocks, publicCustomCode } from "@/domains/custom-code/server";
import { pageCodeScript } from "@/domains/custom-code/runner";
import { blocksOrigin } from "@/domains/custom-code/block-page";
import { CUSTOM_DOMAIN_HEADER } from "@/lib/http/custom-domain";
import { resolveResumeToken, RESUME_PARAM } from "@/domains/responses/resume";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { effectiveWhiteLabel } from "@/domains/white-label";
import { BLANK_ICON, respondentMetadata } from "./respondent-metadata";
import { whiteLabelHere } from "./white-label-here";
import { metaRuntime, metaSetup } from "@/domains/meta/capi";
import { visitorPlace } from "@/domains/meta/consent";
import { themeForPlan } from "@/domains/themes/fonts";
import { themeForLink } from "@/domains/themes/variants";
import {
  emailCodesAvailable,
  withoutEmailVerification,
} from "@/domains/verification/email-code";
import { formLanguages, LANGUAGES, pickLanguage } from "@/domains/forms/i18n";
import {
  assignArm,
  runningExperimentFor,
  VISITOR_COOKIE,
  VISITOR_ID_PATTERN,
} from "@/domains/experiments";
import { knownAnswersFor } from "@/domains/responses/profile";
import { lookupPlan } from "@/domains/integrations/lookups";
import { getPasswordHash, isUnlocked, unlockCookieName } from "@/domains/forms/access";
import { checkAvailability } from "@/domains/forms/availability";
import { testsGoThrough } from "@/domains/responses/queries";
import { FormSchemaError } from "@/domains/forms/schema";
import { TestBanner, TestLinkMessage } from "@/components/runtime/test-banner";
import { defaultShareDescription } from "@/domains/forms/seo";
import { turnstileSiteKey } from "@/domains/abuse/turnstile";
import { FormClosedScreen } from "@/components/runtime/form-closed";
import { recoveryRuntime } from "@/domains/recovery/server";
import { headerCountry } from "@/domains/geo/countries";
import { COUNTRY_HEADER } from "@/domains/geo/server";
import { countryRuleFor } from "@/domains/geo/lookup";
import { extraLinkState } from "@/domains/quiz/attempts";
import {
  ALL_FULL_MESSAGE,
  closedByLimits,
  limitedQuestions,
} from "@/domains/forms/option-limits";
import { limitCounts } from "@/domains/limits/server";
import { FormNotOpenScreen } from "@/components/runtime/form-not-open";
import { serverClock } from "@/domains/forms/schedule";
import { PasswordGate } from "./password-gate";
import { KioskShell } from "./kiosk-shell";
import { chatForVisit } from "@/domains/chat-forms/service";
import { getKioskPinHash } from "@/domains/forms/kiosk";
import { chargesOrders } from "@/domains/payments/config";
import { needsServerScores, respondentSchema } from "@/domains/forms/respondent-schema";
import { writeSecretFor } from "@/domains/responses/write-secret";
import { isWorkspaceMemberVisit } from "@/lib/auth/member-visit";
import { resolveClientIp } from "@/lib/http/ip";
import {
  matchQuestion,
  repeatMessage,
  type DuplicateBlocking,
} from "@/domains/forms/duplicate-blocking";
import {
  browserRepeatExists,
  recordBlocked,
  repeatExists,
  repeatKey,
} from "@/domains/responses/repeats";
import { renderRecall } from "@/domains/logic/recall";
import { unavailableEmbeds } from "@/domains/forms/embeds-server";
import {
  showHaikuformBranding,
  showMakeCard,
  type BrandedForm,
} from "@/domains/flywheel/branding";
import { formOrigin, makeCardFor } from "@/domains/flywheel/server";
import { categoryFits } from "@/domains/flywheel/classify";
import { isDarkBackground } from "@/components/runtime/stage-theme";
import type { MadeWith } from "@/components/runtime/made-with";
import { UNAVAILABLE_MESSAGE } from "@/domains/forms/availability";
import { parseFormSchema } from "@/domains/forms/schema/validate";
import { timerOf } from "@/domains/quiz/timer";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";

/** A timed quiz runs one question at a time, whatever its layout. */
function oneAtATime(schema: FormSchemaV1, timed: boolean): FormSchemaV1 {
  return timed && schema.meta.layout === "classic"
    ? { ...schema, meta: { ...schema.meta, layout: undefined } }
    : schema;
}

/** One lookup per request, shared by the page and its metadata. */
const loadPublicForm = cache(async (slug: string) => {
  // Read through the server: forms and versions aren't readable by
  // anonymous or other signed-in users at all (row-level security), so
  // a stranger can't enumerate drafts or other tenants' form ids.
  return getPublicFormBySlug(createAdminClient(), slug);
});

// The public respondent runtime: no auth, reads only the currently
// published version (never the mutable draft — see ARCHITECTURE.md).
// PublicFormRuntime owns the response-lifecycle API calls (start/
// autosave/complete) and localStorage-based resume; FormRuntime
// itself (shared with the builder's Preview dialog) stays a pure,
// network-free renderer.
export type PublicQuery = {
  embed?: string;
  lang?: string;
  /** A link theme the creator saved (F-66). */
  theme?: string;
  kiosk?: string;
  /** With embed=1: a look-only preview (the WordPress block editor). */
  preview?: string;
  [RESUME_PARAM]?: string;
  /** An answer tapped in a survey email, by its index (P3 spec 41). */
  a?: string;
  /** An extra-time link's token (P3 spec 49). */
  xt?: string;
};

/** An answer tapped in a survey email (P3 spec 41): from a personal
 * link only when its send puts the question in the email; from copied
 * HTML on the form's own link. */
function inmailFor(
  schema: FormSchemaV1,
  a: string | undefined,
  invite?: InviteView,
  encryptedIds?: readonly string[],
) {
  if (a === undefined || (invite && !invite.inmail)) return undefined;
  const arrival = inmailArrival(schema, a, encryptedIds);
  return arrival
    ? { arrival, notice: arrivalNotice(arrival, invite?.firstName) }
    : undefined;
}

/** Opened from a test link (P3 spec 55), already checked. */
export type TestView = { token: string; draft: boolean };

/** Opened from a personal survey link (P3 spec 40), already checked:
 * what the contact's fields fill in. */
export type InviteView = {
  token: string;
  answers: Record<string, unknown>;
  locked: string[];
  lockToken?: string;
  hidden: Record<string, string>;
  /** For the banner after a tap in the email (P3 spec 41). */
  firstName?: string | null;
  /** The send put the first question in the email. */
  inmail?: boolean;
};

/**
 * The public form, for /f/{slug} and for a test link /t/{token}. A test
 * is the real form (logic, piping, payments, password) but is never a
 * view, a repeat or part of an A/B test, loads no pixels or owner code,
 * and opens a closed or not-yet-open form with a line in its banner.
 */
export async function renderPublicForm(
  slug: string,
  query: PublicQuery,
  test?: TestView,
  invite?: InviteView,
) {
  // Set by the embed code on the Share page.
  const embedded = query.embed === "1";
  let linked: Awaited<ReturnType<typeof loadPublicForm>>;
  if (test?.draft) {
    // The draft as saved now; one that couldn't be published says why.
    try {
      linked = await getPublicFormBySlug(createAdminClient(), slug, { draft: true });
    } catch (error) {
      return (
        <TestLinkMessage
          title="The draft can't be tested yet"
          message={
            error instanceof FormSchemaError
              ? (error.problem?.message ??
                "Fix the draft in the builder, then reload this page.")
              : "Fix the draft in the builder, then reload this page."
          }
        />
      );
    }
  } else {
    linked = await loadPublicForm(slug);
  }
  if (!linked && test) {
    return (
      <TestLinkMessage
        title="This form isn't live"
        message="It has no published version to test. Ask the form owner for a draft test link."
      />
    );
  }
  if (!linked) {
    // Taken offline by its owner (unpublished): a Free form still says
    // so, with Haikuform's card (growth flywheel v1). Never-published
    // and deleted forms stay a plain 404.
    const offline = await unpublishedFreeForm(slug, embedded);
    if (offline) return offline;
    notFound();
  }

  // On a custom domain (P2.2) only that workspace's forms are served.
  const domainId = (await headers()).get(CUSTOM_DOMAIN_HEADER);
  if (domainId) {
    const { data: domain } = await createAdminClient()
      .from("custom_domains")
      .select("workspace_id, status, hostname")
      .eq("id", domainId)
      .maybeSingle();
    if (!domain || domain.status !== "verified") notFound();
    if (domain.workspace_id !== linked.workspaceId) {
      // A form moved to another workspace (P1 spec 12): its old path on
      // this domain goes on to its new address for 12 months.
      const { data: moved } = await createAdminClient()
        .from("form_redirects")
        .select("to_url")
        .eq("from_host", domain.hostname.toLowerCase())
        .eq("from_path", `/${slug}`)
        .eq("form_id", linked.formId)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();
      if (moved) permanentRedirect(moved.to_url);
      notFound();
    }
  }

  // A resume link (P2.8) opens the same unfinished response; a link that
  // no longer works starts fresh, with a note saying why.
  // Plan features are decided here, on the server (P2.1, P2.22).
  const [{ entitlements }, whiteLabel] = await Promise.all([
    getWorkspacePlan(createAdminClient(), linked.workspaceId),
    // White-label (P1 spec 3): no badge and no brand in the page.
    effectiveWhiteLabel(createAdminClient(), linked.workspaceId).catch(() => null),
  ]);

  // An A/B test on this link (P3.9) sends some visitors to version B —
  // the same one every time, by their visitor id. Resume links carry
  // their own form's slug, so they skip the split.
  let publicForm = linked;
  let experimentId: string | undefined;
  const visitorId = (await cookies()).get(VISITOR_COOKIE)?.value ?? "";
  if (
    entitlements.ab_testing &&
    !test &&
    !query[RESUME_PARAM] &&
    VISITOR_ID_PATTERN.test(visitorId)
  ) {
    const admin = createAdminClient();
    const test = await runningExperimentFor(admin, linked.formId);
    if (test && assignArm(test.id, visitorId, test.split) === "b") {
      const { data: variant } = await admin
        .from("forms")
        .select("slug")
        .eq("id", test.variantFormId)
        .maybeSingle();
      const served = variant ? await loadPublicForm(variant.slug) : null;
      // If B has gone (unpublished or deleted), A is served untagged
      // rather than skewing the test.
      if (served && served.workspaceId === linked.workspaceId) {
        publicForm = served;
        experimentId = test.id;
      }
    } else if (test) {
      experimentId = test.id;
    }
  }
  // An in-form variant test (F-29) on the form itself: a running test
  // sends its share of visitors to the variant (the same one each time,
  // by visitor id). Paused or ended: everyone new sees the original.
  let variant: { testId?: string; id: string } | undefined;
  if (
    entitlements.ab_testing &&
    !test &&
    publicForm === linked &&
    VISITOR_ID_PATTERN.test(visitorId)
  ) {
    const test = await openVariantTest(createAdminClient(), publicForm.formId);
    if (test?.status === "running") {
      variant = {
        testId: test.id,
        id: assignVariant(test.id, visitorId, test.split, test.variantId),
      };
    }
  }
  const schema = publicForm.compiled.schema;
  // The name from the form record, so a rename shows at once (HF-74).
  const formName = publicForm.name.trim() || schema.meta.title;
  const theme = themeForPlan(
    themeForLink(schema, query.theme),
    entitlements.custom_fonts,
    process.env.NEXT_PUBLIC_SUPABASE_URL,
  );

  // Haikuform's badge on every page and, on Free, the "Make one like
  // this" card (growth flywheel v1), decided here from the plan. Never
  // on a look-only embed (the WordPress block editor's preview).
  const madeWith =
    (embedded && query.preview === "1") || test
      ? null
      : await madeWithFor(
          publicForm.formId,
          {
            brandingRemovable: entitlements.remove_branding,
            whiteLabel: whiteLabel !== null,
            schema,
          },
          theme,
          embedded,
        );

  // A password-protected form (F-48) sends only its title and theme
  // until this browser has unlocked it.
  const cookieStore = await cookies();
  if (
    !(await isUnlocked(
      createAdminClient(),
      publicForm.formId,
      cookieStore.get(unlockCookieName(publicForm.formId))?.value,
    ))
  ) {
    return (
      <PasswordGate
        formId={publicForm.formId}
        title={formName}
        theme={theme}
        embedded={embedded}
        madeWith={madeWith}
      />
    );
  }

  // Past its close date or response cap (F-46, F-47): the creator's
  // message instead of the form.
  const availability = await checkAvailability(createAdminClient(), publicForm.formId);
  // A test opens a closed or not-yet-open form, and says so (P3 spec 55).
  const closedToPublic = !!test && !availability.open && testsGoThrough(availability);
  // Not open yet (P1 spec 5): only the not-open screen is sent, no
  // question text, and it turns into the form at the opening time.
  if (!availability.open && !closedToPublic && availability.reason === "scheduled") {
    return (
      <FormNotOpenScreen
        formId={publicForm.formId}
        theme={theme}
        title={availability.screen.title}
        message={availability.screen.message}
        button={availability.screen.button}
        showCountdown={availability.screen.showCountdown}
        opensAt={availability.opensAt}
        ownerTz={availability.scheduleTz}
        serverNow={serverClock()}
        embedded={embedded}
        madeWith={madeWith}
        // The builder's preview isn't a visit (round-two retest).
        countVisit={!(embedded && query.preview === "1")}
      />
    );
  }
  if (!availability.open && !closedToPublic && availability.reason !== "scheduled") {
    return (
      <FormClosedScreen
        theme={theme}
        title={availability.title || formName}
        message={availability.message}
        button={availability.button}
        embedded={embedded}
        madeWith={madeWith}
        // Not on a page Haikuform staff took down (a moderation state).
        card={!(availability.unavailable && availability.takenDownBy === "staff")}
        // A poll that shows its results shows them once it has closed
        // (template library stage 3), but not when it's been taken down.
        results={
          schema.meta.liveResults && !availability.unavailable
            ? await pollResults(createAdminClient(), publicForm.formId, schema).catch(
                () => null,
              )
            : null
        }
      />
    );
  }

  // Duplicate blocking (P1 spec 8): "Same browser" and "Same IP
  // address" are checked as the form loads, and the message shows
  // instead of the form. Members of the workspace can always test. A
  // poll that shows its results right away shows them.
  const repeats = publicForm.duplicateBlocking;
  if (
    repeats &&
    !test &&
    repeats.method !== "answer" &&
    query.kiosk !== "1" &&
    (await loadTimeRepeat(publicForm, repeats, visitorId))
  ) {
    const message = renderRecall(repeatMessage(repeats), {
      schema,
      answers: {},
      variables: {},
      hidden: {},
    });
    return (
      <FormClosedScreen
        theme={theme}
        title={formName}
        done
        message={
          schema.meta.liveResults === "after_close"
            ? `${message} The results will show here once it closes.`
            : message
        }
        embedded={embedded}
        madeWith={madeWith}
        results={
          schema.meta.liveResults === "after_submit"
            ? await pollResults(createAdminClient(), publicForm.formId, schema).catch(
                () => null,
              )
            : null
        }
      />
    );
  }

  const compiled = {
    ...publicForm.compiled,
    schema: { ...schema, theme },
  };

  // Independent of each other, so fetched together:
  // - progressive profiling: answers this visitor already gave to "ask
  //   once" questions on this workspace's forms;
  // - external data (phase 24): which questions trigger a lookup;
  // - the unfinished response a resume link points at.
  // Kiosk mode (F-15): only on a form that has it on, and then nothing
  // tied to the device — no remembered answers, no resume link.
  const kiosk = query.kiosk === "1" && !test ? publicForm.kiosk : null;
  const hasProducts = compiled.schema.questions.some((q) => q.type === "products");
  const [
    known,
    lookup,
    resume,
    kioskPin,
    paymentRow,
    meta,
    pdfNote,
    enrichmentRow,
    rewards,
  ] = await Promise.all([
    !kiosk && VISITOR_ID_PATTERN.test(visitorId)
      ? knownAnswersFor(
          createAdminClient(),
          publicForm.workspaceId,
          visitorId,
          compiled.schema,
        )
      : {},
    entitlements.data_lookups ? lookupPlan(createAdminClient(), publicForm.formId) : null,
    !kiosk && !test && typeof query[RESUME_PARAM] === "string"
      ? resolveResumeToken(createAdminClient(), query[RESUME_PARAM], publicForm)
      : null,
    kiosk ? getKioskPinHash(createAdminClient(), publicForm.formId) : null,
    // Only a form with products needs to know whether orders are charged.
    hasProducts
      ? createAdminClient()
          .from("forms")
          .select("payment_config")
          .eq("id", publicForm.formId)
          .maybeSingle()
      : null,
    // Meta Conversions API (Formflow features, stage 3), on Pro.
    !test &&
    entitlements.meta_capi &&
    entitlements.tracking_pixels &&
    publicForm.tracking.meta
      ? metaSetup(createAdminClient(), publicForm.formId).catch(() => null)
      : null,
    // A form made from a PDF says so at the top (P3 spec 30).
    pdfNoteFor(createAdminClient(), publicForm.formId).catch(() => null),
    // Lead enrichment (P3 spec 59): the privacy line above Submit.
    entitlements.lead_enrichment
      ? createAdminClient()
          .from("forms")
          .select("enrichment")
          .eq("id", publicForm.formId)
          .maybeSingle()
      : null,
    // Points, badges and a reward game at the end (P3 spec 58).
    publicRewards(createAdminClient(), publicForm.formId, entitlements).catch(() => null),
  ]);

  // Views are counted by the page itself once it loads (see
  // /api/responses/view), not here: a server render isn't always a view.
  const requestHeaders = await headers();
  // Languages (P2.21) only on a plan that includes them.
  const offered = entitlements.multilingual
    ? formLanguages(compiled.schema)
    : [formLanguages(compiled.schema)[0]];
  const language = entitlements.multilingual
    ? pickLanguage(compiled.schema, query.lang, requestHeaders.get("accept-language"))
    : offered[0];

  // Limits per option (P2 spec 12): places left, read now; every option
  // full on a question set to close the form closes it (embeds too).
  const placesLeft =
    limitedQuestions(schema).length > 0
      ? await limitCounts(createAdminClient(), publicForm.formId).catch(() => null)
      : null;
  if (!test && placesLeft && closedByLimits(schema, placesLeft) && !resume?.ok) {
    return (
      <FormClosedScreen
        theme={theme}
        title={formName}
        message={ALL_FULL_MESSAGE}
        embedded={embedded}
        madeWith={madeWith}
        card
      />
    );
  }

  // A recovery email's link that no longer works (P3 spec 62): why, with
  // the owner's name, and no form.
  if (resume && !resume.ok && resume.recovery && resume.reason !== "changed") {
    const { data: owner } = await createAdminClient()
      .from("workspaces")
      .select("name")
      .eq("id", publicForm.workspaceId)
      .maybeSingle();
    const from = owner?.name ? ` ${owner.name}` : "";
    return (
      <FormClosedScreen
        theme={theme}
        title={formName}
        message={
          resume.reason === "submitted"
            ? `You've already sent this form. Thank you.${from ? ` —${from}` : ""}`
            : `This link has expired.${from ? ` Ask${from} for a new one if you'd like to finish.` : ""}`
        }
        embedded={embedded}
        madeWith={madeWith}
        done={resume.reason === "submitted"}
      />
    );
  }

  // Recovery emails (P3 spec 62): the notice or tickbox under the email
  // question, chosen by where the visitor is. Never on a test or kiosk.
  const recovery =
    entitlements.recovery_emails && !test && !kiosk
      ? await recoveryRuntime(
          createAdminClient(),
          { formId: publicForm.formId, workspaceId: publicForm.workspaceId },
          compiled.schema,
          headerCountry(requestHeaders.get(COUNTRY_HEADER)),
        ).catch(() => null)
      : null;

  // The country rule, when it checks phone numbers too: the phone
  // question offers only the countries it takes (HF-115).
  const geo = await countryRuleFor(createAdminClient(), {
    formId: publicForm.formId,
  }).catch(() => null);
  const phoneCountryRule =
    geo?.rule?.check_phone && geo.rule.countries.length > 0
      ? { mode: geo.rule.mode, countries: geo.rule.countries }
      : null;

  // Encrypted forms (P3 spec 38): the form's public key and the
  // questions to encrypt in this browser. Such a page loads no
  // third-party scripts and no custom code. Fails closed: a read that
  // went wrong is tried once more, then shows the error page, never the
  // form as if nothing were encrypted.
  const encryption = await withTransientRetry(() =>
    runtimeEncryption(createAdminClient(), publicForm.formId, publicForm.compiled.schema),
  );

  // The owner's own code and HTML blocks (P2 spec 7). Never on a
  // look-only embed (the WordPress block editor's preview), nor on an
  // encrypted form.
  const lookOnly = embedded && query.preview === "1";
  const custom =
    lookOnly || encryption
      ? null
      : await publicCustomCode(createAdminClient(), {
          formId: publicForm.formId,
          workspaceId: publicForm.workspaceId,
          planAllows: entitlements.custom_code,
          onCustomDomain: domainId !== null,
          hasBlocks: htmlBlocks(compiled.schema).length > 0,
        }).catch(() => null);
  const nonce = requestHeaders.get("x-nonce") ?? undefined;

  // Quiz timer (P3 spec 49): from the whole form (the browser's copy has
  // no right answers), on plans that include it. A timed quiz shows one
  // question at a time.
  const quizTimer = entitlements.quiz_timer ? timerOf(publicForm.compiled.schema) : null;
  // Unfinished responses are kept only where the plan has them (retest
  // HF-10 / D-11): a form switched on before a downgrade keeps nothing.
  const keepsUnfinished =
    publicForm.savePartialResponses && entitlements.partial_responses;
  // An extra-time link: its extra time on the start screen, or why it
  // can't be used, before Start is pressed (HF-116).
  const extraLink =
    quizTimer && typeof query.xt === "string" && query.xt
      ? await extraLinkState(createAdminClient(), {
          formId: publicForm.formId,
          workspaceId: publicForm.workspaceId,
          token: query.xt,
        }).catch(() => null)
      : null;
  // AI chat-agent forms (P3 spec 51): a plain visit to a chat-style form
  // opens the chat when the plan, AI credits and the form's own monthly
  // credits allow; anyone else gets the classic form, with no message.
  // Kiosks, test and personal links, timed quizzes, email taps and sheet
  // prefills keep the classic form.
  const chat =
    !kiosk && !test && !invite && !quizTimer && !lookOnly && !query.a
      ? await chatForVisit(createAdminClient(), {
          formId: publicForm.formId,
          workspaceId: publicForm.workspaceId,
          schema: publicForm.compiled.schema,
          entitlements,
        }).catch(() => null)
      : null;
  const runtimeProps = {
    formId: publicForm.formId,
    pdfNote: pdfNote ?? undefined,
    privacyLine: readEnrichmentSettings(enrichmentRow?.data?.enrichment).on
      ? ENRICHMENT_PRIVACY_LINE
      : undefined,
    // Nothing at all when neither is on: a form without rewards sends
    // no "points" key (QA FC4-02 checks quiz pages for one).
    rewards: rewards && (rewards.points || rewards.game) ? rewards : null,
    htmlBlocks: custom?.blocks ? { origin: blocksOrigin() } : null,
    // The owner's code runs on no test (it may fire their own tracking).
    afterSubmitCode: test ? null : custom?.code?.afterSubmit || null,
    limitCounts: placesLeft,
    formVersionId: publicForm.formVersionId,
    // Without correct answers and points the browser doesn't need (QA
    // FC4-02); the server scores from the stored form.
    compiled: {
      ...compiled,
      // No codes without an email service: the form asks for none (#8).
      schema: oneAtATime(
        respondentSchema(
          capRecordings(
            emailCodesAvailable()
              ? compiled.schema
              : withoutEmailVerification(compiled.schema),
            entitlements.recording_seconds,
          ),
        ),
        !!quizTimer,
      ),
    },
    // A timed quiz always keeps answers as they're given (P3 spec 49):
    // the server's clock counts what it has.
    savesProgress: keepsUnfinished || !!quizTimer,
    recovery: keepsUnfinished ? recovery : null,
    phoneCountryRule,
    quizTimer,
    extraLink,
    chat,
    // "Same answer" (P1 spec 8): checked once they move past the
    // question too, so they learn early. The submit's check counts.
    repeatQuestionId: matchQuestion(
      publicForm.compiled.schema,
      publicForm.duplicateBlocking,
    )?.id,
    resumeLinks: publicForm.resumeLinksEnabled && keepsUnfinished,
    // A valid resume link may write to its response from this browser.
    resume: resume?.ok
      ? {
          ...resume,
          response: {
            ...resume.response,
            writeSecret: writeSecretFor(resume.response.responseId),
          },
        }
      : resume,
    madeWith,
    serverScores: needsServerScores(compiled.schema),
    languages: offered.map((code) => ({ code, name: LANGUAGES[code] })),
    initialLanguage: language,
    // A booking page on an ending is Starter and up (bug list HF-10).
    schedulingAllowed: entitlements.scheduling && entitlements.ending_scheduler,
    leadChecksPro: entitlements.lead_checks,
    embedded: embedded,
    lookOnly,
    experimentId: experimentId,
    test: test ? { token: test.token } : undefined,
    invite,
    inmail: inmailFor(
      publicForm.compiled.schema,
      query.a,
      invite,
      encryption?.questionIds,
    ),
    // A resume link keeps the variant its response was served.
    variant:
      resume?.ok && resume.response.variant
        ? { testId: resume.response.variantTestId, id: resume.response.variant }
        : variant,
    known: known,
    lookup: lookup?.triggers.length ? lookup : undefined,
    ordersCharged:
      !hasProducts ||
      chargesOrders(paymentRow?.data?.payment_config ?? null, entitlements.payments),
    captchaSiteKey: publicForm.captchaRequired
      ? (turnstileSiteKey() ?? undefined)
      : undefined,
    // Who's asked is decided here, from where the visitor is. Never on an
    // encrypted form (no third-party scripts there).
    meta: meta && !encryption ? metaRuntime(meta, visitorPlace(requestHeaders)) : null,
    encryption,
    // Linked posts the checks found gone (P1 spec 13).
    unavailableEmbeds: await unavailableEmbeds(createAdminClient(), compiled.schema),
    // Prefill from a sheet (P2 spec 11): where the link's key is.
    sheetPrefill: entitlements.data_lookups
      ? await sheetPrefillKey(createAdminClient(), publicForm.formId).catch(() => null)
      : null,
  };

  return (
    <div className={embedded ? undefined : "min-h-screen"}>
      {test && (
        <TestBanner
          draft={test.draft ? (publicForm.draftRevision ?? 0) : null}
          closedToPublic={closedToPublic}
        />
      )}
      {entitlements.tracking_pixels && !test && !encryption && (
        <TrackingScripts
          ids={
            // LinkedIn and TikTok are Pro and up; GA4, GTM and Meta Starter.
            entitlements.advanced_pixels
              ? {
                  ...publicForm.tracking,
                  metaViewContent: runtimeProps.meta?.viewContent ?? false,
                }
              : {
                  ...publicForm.tracking,
                  linkedin: null,
                  linkedinConversion: null,
                  tiktok: null,
                }
          }
          formId={publicForm.formId}
          consent={publicForm.pixelConsent}
          neutral={whiteLabel !== null}
          nonce={nonce}
        />
      )}
      {custom?.code?.page && !test && (
        <script
          nonce={nonce}
          // The owner's head and body code (P2 spec 7), loaded by our own
          // script: its inline scripts get this nonce; others must come
          // from a domain they allowed.
          dangerouslySetInnerHTML={{ __html: pageCodeScript(custom.code.page) }}
        />
      )}
      {kiosk ? (
        <KioskShell config={kiosk} hasPin={kioskPin !== null} runtime={runtimeProps} />
      ) : (
        <PublicFormRuntime {...runtimeProps} />
      )}
    </div>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const publicForm = await loadPublicForm(slug);
  if (!publicForm) {
    const robots = { index: false, follow: false };
    const whiteLabel = await whiteLabelHere();
    return whiteLabel
      ? respondentMetadata("This form isn't available", whiteLabel, { robots })
      : { title: { absolute: "This form isn't available" }, robots };
  }
  return shareMetadata(publicForm);
}

/**
 * The link preview and search tags (developer spec item 1), rendered on
 * the server for every public address: the default link, a custom slug
 * and a custom domain (whose address is the canonical one). Respondent
 * tabs show only the form's title (Part 8 §4). Custom fields apply on a
 * plan with custom SEO; otherwise the automatic preview: the form's title
 * and the card made at publish. Password-protected, closed and archived
 * forms show only the share title and description and are never indexed.
 */
async function shareMetadata(
  publicForm: NonNullable<Awaited<ReturnType<typeof loadPublicForm>>>,
): Promise<Metadata> {
  const admin = createAdminClient();
  const schema = publicForm.compiled.schema;
  // The name from the form record, so a rename shows at once (HF-74).
  const formName = publicForm.name.trim() || schema.meta.title;
  const [{ entitlements }, passwordHash, { data: domains }, seoOn, whiteLabel] =
    await Promise.all([
      getWorkspacePlan(admin, publicForm.workspaceId),
      getPasswordHash(admin, publicForm.formId),
      admin
        .from("custom_domains")
        .select("hostname, default_form_id")
        .eq("workspace_id", publicForm.workspaceId)
        .eq("status", "verified")
        .limit(5),
      featureEnabled("link_preview_seo", publicForm.workspaceId, admin),
      effectiveWhiteLabel(admin, publicForm.workspaceId).catch(() => null),
    ]);
  const seo = publicForm.seo;
  const custom = entitlements.custom_seo && seoOn ? seo : {};
  const closed =
    publicForm.archived ||
    (publicForm.closesAt !== null && Date.parse(publicForm.closesAt) <= Date.now()) ||
    // Full (its response limit reached) is closed too (QA FC15-06).
    !(await checkAvailability(createAdminClient(), publicForm.formId)).open;
  const restricted = Boolean(passwordHash) || closed;

  const shareTitle = custom.title || withoutRecall(formName) || formName;
  const shareDescription =
    custom.description ||
    (restricted ? undefined : defaultShareDescription(schema)) ||
    undefined;
  const image = custom.imageUrl || seo.cardUrl;

  const domain =
    domains?.find((d) => d.default_form_id === publicForm.formId) ?? domains?.[0];
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  const canonical = domain
    ? `https://${domain.hostname}${domain.default_form_id === publicForm.formId ? "/" : `/${publicForm.slug}`}`
    : `${appUrl}/f/${publicForm.slug}`;
  // White-label (P1 spec 3): the agency's mark, never Haikuform's icon.
  const icon =
    custom.faviconUrl ||
    whiteLabel?.markUrl ||
    (entitlements.remove_branding && schema.theme.logoUrl
      ? schema.theme.logoUrl
      : undefined) ||
    (whiteLabel ? BLANK_ICON : undefined);
  const index = !restricted && custom.indexing === true;

  return {
    title: { absolute: withoutRecall(formName) || formName },
    description: shareDescription,
    alternates: { canonical },
    openGraph: {
      type: "website",
      url: canonical,
      ...(whiteLabel ? { siteName: whiteLabel.productName } : {}),
      title: shareTitle,
      description: shareDescription,
      ...(image ? { images: [{ url: image, width: 1200, height: 630 }] } : {}),
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title: shareTitle,
      description: shareDescription,
      ...(image ? { images: [image] } : {}),
    },
    ...(icon
      ? { icons: { icon, ...(whiteLabel ? { apple: whiteLabel.markUrl ?? icon } : {}) } }
      : {}),
    robots: index ? { index: true, follow: true } : { index: false, follow: false },
  };
}

/** The badge and card for a live form, or null when it shows none. */
async function madeWithFor(
  formId: string,
  form: BrandedForm & { schema: FormSchemaV1 },
  theme: { backgroundColor: string },
  embedded: boolean,
): Promise<MadeWith | null> {
  if (!showHaikuformBranding(form)) return null;
  const admin = createAdminClient();
  const stored = await formOrigin(admin, formId).catch(() => ({
    category: null,
    sourceTemplateSlug: null,
  }));
  // One rule for the badge link, end card and closed page (bug list
  // HF-81): a quiz kind only on a quiz, else the general wording.
  const origin = {
    ...stored,
    category:
      stored.sourceTemplateSlug || categoryFits(stored.category, form.schema)
        ? stored.category
        : null,
  };
  const card = showMakeCard(form)
    ? await makeCardFor(admin, origin).catch(() => null)
    : null;
  return {
    formId,
    category: origin.category,
    embedded,
    dark: isDarkBackground(theme),
    card,
  };
}

/**
 * A Free form its owner unpublished (it was live once): "isn't available
 * right now" in its last theme, with the badge and card. Null for
 * anything else (never published, deleted, a paid plan, white-label, or
 * another workspace's custom domain), which stays a 404.
 */
async function unpublishedFreeForm(slug: string, embedded: boolean) {
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) return null;
  if ((await headers()).get(CUSTOM_DOMAIN_HEADER)) return null;
  const admin = createAdminClient();
  const { data: form } = await admin
    .from("forms")
    .select("id, workspace_id, title")
    .eq("slug", slug)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) return null;
  const { data: last } = await admin
    .from("form_versions")
    .select("schema")
    .eq("form_id", form.id)
    .eq("status", "archived")
    // Was live once (an import's snapshot never was, P3 spec 60).
    .not("published_at", "is", null)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!last) return null;
  const [{ entitlements }, whiteLabel] = await Promise.all([
    getWorkspacePlan(admin, form.workspace_id),
    effectiveWhiteLabel(admin, form.workspace_id).catch(() => null),
  ]);
  let schema;
  try {
    schema = parseFormSchema(last.schema);
  } catch {
    return null;
  }
  const branded = {
    brandingRemovable: entitlements.remove_branding,
    whiteLabel: whiteLabel !== null,
    schema,
  };
  if (!showMakeCard(branded)) return null;
  const theme = themeForPlan(
    schema.theme,
    entitlements.custom_fonts,
    process.env.NEXT_PUBLIC_SUPABASE_URL,
  );
  const madeWith = await madeWithFor(form.id, branded, theme, embedded);
  return (
    <FormClosedScreen
      theme={theme}
      title={schema.meta.title || form.title}
      message={UNAVAILABLE_MESSAGE}
      embedded={embedded}
      madeWith={madeWith}
      card
    />
  );
}

/** Recordings no longer than the plan allows (1 / 3 / 10 minutes), so
 * the recorder stops and says so in time; the upload is capped to the
 * same length on the server (QA FC15-38). */
function capRecordings<T extends { questions: { type: string; settings: unknown }[] }>(
  schema: T,
  planSeconds: number | null,
): T {
  if (planSeconds == null) return schema;
  return {
    ...schema,
    questions: schema.questions.map((q) => {
      const settings = q.settings as { maxSeconds?: number };
      if (q.type !== "media" || (settings.maxSeconds ?? 60) <= planSeconds) return q;
      return { ...q, settings: { ...settings, maxSeconds: planSeconds } };
    }),
  };
}

/** "Same browser" or "Same IP address": an earlier finished response
 * from here. (Partial ones count at submit, where this visitor's own
 * unfinished response can be told apart.) A blocked load is noted. */
async function loadTimeRepeat(
  publicForm: NonNullable<Awaited<ReturnType<typeof loadPublicForm>>>,
  settings: DuplicateBlocking,
  visitorId: string,
): Promise<boolean> {
  const admin = createAdminClient();
  const finished = { ...settings, countPartial: false };
  let repeat = false;
  if (settings.method === "browser") {
    repeat =
      VISITOR_ID_PATTERN.test(visitorId) &&
      (await browserRepeatExists(admin, publicForm.formId, finished, visitorId));
  } else {
    const requestHeaders = await headers();
    const key = repeatKey(publicForm.formId, publicForm.compiled.schema, settings, {
      ip: resolveClientIp((name) => requestHeaders.get(name)),
    });
    repeat = key ? await repeatExists(admin, publicForm.formId, finished, key) : false;
  }
  if (!repeat || (await isWorkspaceMemberVisit(admin, publicForm.workspaceId))) {
    return false;
  }
  await recordBlocked(admin, publicForm.formId, settings.method, null).catch(() => {});
  return true;
}
