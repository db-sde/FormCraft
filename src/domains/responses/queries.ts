import { unsavedQuestionIds } from "@/domains/recovery/unsaved";
import {
  blankForPlaces,
  countsFromRows,
  limitedQuestions,
} from "@/domains/forms/option-limits";
import { withChoiceSnapshots } from "@/domains/sources/serve";
import {
  checkDependentAnswers,
  emptyDependentLevels,
} from "@/domains/choice-lists/queries";
import { withDependentRequired } from "@/domains/choice-lists/model";
import {
  ensureAttempt,
  finishAttempt,
  QuizMovedError,
  QuizTimeOverError,
  submitView,
  timedAnswers,
  type FinalizedBy,
} from "@/domains/quiz/attempts";
import {
  emailCodesAvailable,
  needsVerification,
  verifiedEmails,
} from "@/domains/verification/email-code";
import { UPLOAD_ANSWER_TYPES } from "@/domains/forms/schema/question-types";
import { normalizeDateRange } from "@/domains/forms/range-consent";
import {
  fieldAsQuestion,
  fieldVisible,
  groupEntries,
  isBlankEntry,
} from "@/domains/forms/repeat-group";
import { normalizeConsent } from "@/domains/forms/consent-record";
import { normalizeCheckbox } from "@/domains/forms/toggles";
import { formLanguages, translateSchema } from "@/domains/forms/i18n";
import { validVariantTag } from "@/domains/forms/variant-tests";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { compileFormSchema, parseFormSchema } from "@/domains/forms/schema";
import type { CompiledFormV1 } from "@/domains/forms/schema/compile";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { SEED_PATTERN } from "@/domains/logic/random";
import { storedCalculations } from "@/domains/logic/calculations";
import { withoutEncrypted } from "@/domains/encryption/rules";
import { answerUsesAvailableOptions } from "@/domains/forms/options";
import { withSavedDefaults } from "@/domains/forms/defaults";
import {
  stateAt,
  walkForm,
  withRuleRequired,
  validateAnswer,
  hasAnswer,
  isAnswered,
  type AnswerMap,
} from "@/domains/logic";
import type { ResponseStatus } from "./state-machine";
import { experimentForResponse } from "@/domains/experiments";
import { publishedVersionNumber } from "@/domains/forms/versions/history";
import { VISITOR_ID_PATTERN } from "@/domains/experiments/visitor";
import { usesProfiles } from "./profile";
import { lookupPlan } from "@/domains/integrations/lookups";
import {
  checkAvailability,
  getAvailabilitySettings,
  UNAVAILABLE_MESSAGE,
  refusalMessage,
} from "@/domains/forms/availability";
import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/max";
import { keptHiddenAnswers, storableAnswers } from "@/domains/forms/hidden";
import {
  readDuplicateBlocking,
  repeatMessage,
  repeatSince,
} from "@/domains/forms/duplicate-blocking";
import {
  browserRepeatExists,
  discardResponse,
  recordBlocked,
  removeUploadFiles,
  uploadPathsOf,
  repeatExists,
  repeatKey,
  saveFingerprint,
} from "./repeats";
import { renderRecall } from "@/domains/logic/recall";
import { resolveEntitlements } from "@/domains/billing/entitlements";
import { emailChecksOf, emailNeedsServer, phoneChecksOf } from "@/domains/leads/checks";
import { checkPhone } from "@/domains/leads/phone-checks";
import { phoneCountryErrors } from "@/domains/geo/lookup";
import {
  endingOutcome,
  scoringFingerprint,
  type EndingOutcome,
} from "@/domains/quiz/outcomes";
import type { EndingGame } from "@/domains/gamification/points";
import { saveGameScore } from "@/domains/gamification/score";
// Server-only (DNS, signing keys): loaded when a submit needs them.
import type { SealedCertificate } from "@/domains/leads/certificates";

type Client = SupabaseClient<Database>;

/** Answers sent for a response that's already submitted (QA FC5-01):
 * refused, not quietly accepted with a new revision. */
export class ResponseAlreadySubmittedError extends Error {
  constructor() {
    super("this response was already submitted");
    this.name = "ResponseAlreadySubmittedError";
  }
}

export class ResponseNotFoundError extends Error {
  constructor() {
    super("response not found");
    this.name = "ResponseNotFoundError";
  }
}

export class StaleResponseWriteError extends Error {
  constructor(
    /** The revision the server already holds, so the client can resync
     * to it instead of abandoning the respondent's session. */
    public readonly currentRevision: number,
  ) {
    super("a newer answer for this response was already saved");
    this.name = "StaleResponseWriteError";
  }
}

export class FormNotAvailableError extends Error {
  constructor() {
    super("this form is not currently accepting responses");
    this.name = "FormNotAvailableError";
  }
}

/** The form is published but past its close date or response cap
 * (master spec F-46, F-47). `message` is the creator's own text. */
export class FormClosedError extends Error {
  constructor(
    public readonly reason: "closed" | "full",
    public readonly respondentMessage: string,
  ) {
    super(`form is ${reason}`);
    this.name = "FormClosedError";
  }
}

/** Duplicate blocking (P1 spec 8): this person already sent the form.
 * A kind of closed form for the start route; the submit route answers
 * 409 duplicate_response. */
export class RepeatResponseError extends FormClosedError {
  constructor(respondentMessage: string) {
    super("closed", respondentMessage);
    this.name = "RepeatResponseError";
  }
}

/** Published, but it opens later (P1 spec 5): refused with the time it
 * opens, on the server's clock. */
export class FormNotOpenError extends Error {
  constructor(public readonly opensAt: string) {
    super("form is not open yet");
    this.name = "FormNotOpenError";
  }
}

/** The database's own refusal before the opening time (migration 114). */
export function isNotOpenRefusal(error: { message?: string } | null | undefined) {
  return !!error?.message && /\bform_not_open\b/.test(error.message);
}

async function opensAtOf(admin: Client, formId: string): Promise<string> {
  const { data } = await admin
    .from("forms")
    .select("opens_at")
    .eq("id", formId)
    .maybeSingle();
  return data?.opens_at ?? new Date().toISOString();
}

/** A test opens a closed or not-yet-open form (P3 spec 55), but not one
 * that's archived, paused by Haikuform staff or in a suspended
 * workspace. */
async function assertTestable(admin: Client, formId: string): Promise<void> {
  const availability = await checkAvailability(admin, formId);
  if (
    !availability.open &&
    availability.reason !== "scheduled" &&
    !testsGoThrough(availability)
  ) {
    throw new FormClosedError(availability.reason, availability.message);
  }
}

/** Closed by its date or limit, or not open yet: a test still goes
 * through. Archived, paused or suspended: it doesn't. */
export function testsGoThrough(
  availability: Awaited<ReturnType<typeof checkAvailability>>,
) {
  return (
    availability.open || availability.reason === "scheduled" || !availability.unavailable
  );
}

async function assertAcceptingResponses(admin: Client, formId: string): Promise<void> {
  const availability = await checkAvailability(admin, formId);
  if (!availability.open && availability.reason === "scheduled") {
    throw new FormNotOpenError(availability.opensAt);
  }
  if (!availability.open) {
    throw new FormClosedError(availability.reason, availability.message);
  }
}

export type StartAttribution = {
  referrer?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmTerm?: string;
  utmContent?: string;
  /** Came through an embed on another site. */
  embedded?: boolean;
  /** Values for the form's declared hidden fields, from its URL. */
  hidden?: Record<string, string>;
  /** The browser's random seed for pools and option order. */
  seed?: string;
  /** The language the respondent chose (P2.21). */
  language?: string;
  /** The A/B test that served this form (P3.9); checked here. */
  experimentId?: string;
  /** The in-form variant test and arm (F-29); checked here. */
  variantTestId?: string;
  variant?: string;
  /** The browser's visitor id; kept only for forms with "ask once"
   * questions (progressive profiling) and "Same browser" blocking. */
  visitorId?: string;
  /** The sender's address, for "Same IP" blocking (only a fingerprint
   * of it is kept). */
  ip?: string;
  /** A kiosk: many people on one device, so never blocked as repeats. */
  kiosk?: boolean;
  /** Whether the sender is a signed-in member of this workspace (asked
   * only when it matters): members can always test (P1 spec 8). */
  isMember?: (workspaceId: string) => Promise<boolean>;
  /** From a test link the server has checked (P3 spec 55): the response
   * is a test, of the live version or of the draft. */
  test?: { linkId: string; target: "live" | "draft" };
};

/** Only the hidden fields the published form declares, as short strings —
 * anything else the client sends is dropped. */
export function pickHiddenFields(
  schema: FormSchemaV1,
  provided: Record<string, unknown> | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!provided) return out;
  for (const field of schema.hiddenFields ?? []) {
    const value = provided[field.name];
    if (typeof value === "string" && value !== "") out[field.name] = value.slice(0, 500);
  }
  return out;
}

export function storedHidden(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>).filter(
      (e): e is [string, string] => typeof e[1] === "string",
    ),
  );
}

/**
 * Creates the IN_PROGRESS response row for a fresh respondent session.
 * Always resolves the form's *currently published* version — never a
 * client-supplied version id — so a form that gets unpublished or
 * republished mid-session can't be spoofed into a different one.
 */
export async function startResponse(
  admin: Client,
  formId: string,
  attribution: StartAttribution = {},
): Promise<{ responseId: string; formVersionId: string }> {
  // This runs with the admin client (no RLS), so the "form isn't
  // deleted" rule the public read policies enforce has to be checked
  // explicitly here too.
  const { data: form, error: formError } = await admin
    .from("forms")
    .select("id, workspace_id, duplicate_blocking")
    .eq("id", formId)
    .is("deleted_at", null)
    .maybeSingle();
  if (formError) throw formError;
  if (!form) throw new FormNotAvailableError();

  const test = attribution.test;
  const { data: version, error: versionError } = await admin
    .from("form_versions")
    .select("id, schema, version_number, revision")
    .eq("form_id", formId)
    .eq("status", test?.target === "draft" ? "draft" : "published")
    .maybeSingle();
  if (versionError) throw versionError;
  if (!version) throw new FormNotAvailableError();
  if (test) await assertTestable(admin, formId);
  else await assertAcceptingResponses(admin, formId);
  const schema = parseFormSchema(version.schema);
  const visitorId =
    attribution.visitorId && VISITOR_ID_PATTERN.test(attribution.visitorId)
      ? attribution.visitorId
      : null;
  // Duplicate blocking (P1 spec 8): "Same browser" or "Same IP" that
  // already sent it. Without a visitor cookie (blocked in some embeds)
  // there's no telling, and the form isn't refused. Members can test.
  // Tests are never repeats, and never block anyone (P3 spec 55).
  const repeats =
    attribution.kiosk || test ? null : readDuplicateBlocking(form.duplicate_blocking);
  const member =
    repeats?.method === "ip" && (await attribution.isMember?.(form.workspace_id));
  const ipKey =
    repeats?.method === "ip" && !member
      ? repeatKey(formId, schema, repeats, { ip: attribution.ip })
      : null;
  const finished = repeats ? { ...repeats, countPartial: false } : null;
  if (
    finished &&
    ((finished.method === "browser" &&
      visitorId &&
      (await browserRepeatExists(admin, formId, finished, visitorId)) &&
      !(await attribution.isMember?.(form.workspace_id))) ||
      (ipKey && (await repeatExists(admin, formId, finished, ipKey))))
  ) {
    throw new RepeatResponseError(
      renderRecall(repeatMessage(finished), {
        schema,
        answers: {},
        variables: {},
        hidden: {},
      }),
    );
  }
  const hidden = attribution.hidden ? pickHiddenFields(schema, attribution.hidden) : {};
  // Fields a data lookup fills come from the creator's API, never from
  // the respondent's URL.
  if (Object.keys(hidden).length > 0) {
    for (const field of (await lookupPlan(admin, formId)).fields) delete hidden[field];
  }

  // A test is in no A/B or variant test.
  const experimentId = test
    ? null
    : await experimentForResponse(admin, attribution.experimentId, formId);

  const variantTag = test
    ? null
    : await validVariantTag(
        admin,
        formId,
        attribution.variantTestId,
        attribution.variant,
      );

  const { data: response, error } = await admin
    .from("responses")
    .insert({
      experiment_id: experimentId,
      variant_test_id: variantTag?.testId ?? null,
      variant: variantTag?.variant ?? null,
      // Kept only where it's needed: "ask once" questions, and "Same
      // browser" duplicate blocking.
      visitor_id:
        visitorId && (usesProfiles(schema) || repeats?.method === "browser")
          ? visitorId
          : null,
      form_id: formId,
      form_version_id: version.id,
      referrer: attribution.referrer,
      utm_source: attribution.utmSource,
      utm_medium: attribution.utmMedium,
      utm_campaign: attribution.utmCampaign,
      utm_term: attribution.utmTerm,
      utm_content: attribution.utmContent,
      embedded: attribution.embedded ?? false,
      hidden_fields: hidden,
      random_seed:
        attribution.seed && SEED_PATTERN.test(attribution.seed) ? attribution.seed : null,
      language:
        attribution.language && /^[a-z]{2}$/.test(attribution.language)
          ? attribution.language
          : null,
      ...(test
        ? {
            is_test: true,
            // Every count, rollup and check already leaves previews out.
            is_preview: true,
            test_link_id: test.linkId,
            form_revision:
              test.target === "draft"
                ? `draft:${version.revision}`
                : `v${(await publishedVersionNumber(admin, formId, version.id)) ?? version.version_number}`,
          }
        : {}),
    })
    .select("id, form_version_id")
    .single();
  if (isNotOpenRefusal(error)) throw new FormNotOpenError(await opensAtOf(admin, formId));
  if (error) throw error;
  // "Same IP" with partial responses counted: the address is kept (as a
  // fingerprint) from the start.
  if (ipKey) await saveFingerprint(admin, response.id, formId, ipKey);

  return { responseId: response.id, formVersionId: response.form_version_id };
}

/**
 * The server is authoritative over what a response's schema actually
 * is (CLAUDE.md rule 1) — a respondent's client only ever sends
 * `{ [questionId]: value }`, and nothing stops a forged request from
 * naming a questionId that was never part of this form's published
 * schema. Silently dropping unknown keys here (rather than trusting
 * the client's shape once it passes Zod) is what keeps `answers` from
 * accumulating arbitrary attacker-chosen rows tied to a real
 * response_id — a real, if modest, storage-abuse vector found via
 * live adversarial testing, not by code review.
 */
export function filterAnswersToKnownQuestions(
  schema: FormSchemaV1,
  answers: AnswerMap,
  /** The respondent's language: a ticked box records its text as they
   * read it (P2 spec 10). */
  language?: string | null,
): AnswerMap {
  const shown = language ? translateSchema(schema, language) : schema;
  const byId = new Map(shown.questions.map((q) => [q.id, q]));
  const known: AnswerMap = {};
  for (const [questionId, value] of Object.entries(answers)) {
    const question = byId.get(questionId);
    if (question) known[questionId] = normalizeAnswer(question, value);
  }
  return known;
}

/**
 * Shapes an answer into what is stored. A Contact info answer keeps only
 * the fields the block asks for, trimmed, with blank ones dropped — so a
 * block the respondent emptied (or filled with spaces) becomes `{}`,
 * which the database removes, instead of lingering as a "lead" with no
 * details.
 */
export function normalizeAnswer(question: QuestionV1, value: unknown): unknown {
  // A website typed without its scheme ("example.com") is stored as a
  // link that opens ("https://example.com"), so exports agree (QA FC4-19).
  if (question.type === "url") {
    if (typeof value !== "string") return value;
    const trimmed = value.trim();
    return trimmed && !/^[a-z][a-z\d+.-]*:\/\//i.test(trimmed)
      ? `https://${trimmed}`
      : trimmed;
  }
  if (question.type === "phone") {
    return typeof value === "string"
      ? normalizePhone(value, question.settings.defaultCountry)
      : value;
  }
  // A group: each entry's fields cleaned as the questions they stand in
  // for; blank entries and fields an entry's own logic hides dropped
  // (F-56).
  if (question.type === "repeat_group") {
    if (!Array.isArray(value)) return value;
    const entries = groupEntries(value);
    if (entries.length !== value.length) return value;
    const { fields } = question.settings;
    return entries
      .filter((entry) => !isBlankEntry(entry))
      .map((entry) => ({
        id: entry.id,
        values: Object.fromEntries(
          Object.entries(entry.values)
            .filter(([fieldId]) => {
              const field = fields.find((f) => f.id === fieldId);
              // Unknown fields are left for validation to refuse.
              return !field || fieldVisible(field, entry.values, fields);
            })
            .map(([fieldId, v]) => {
              const field = fields.find((f) => f.id === fieldId);
              return [
                fieldId,
                field
                  ? normalizeAnswer(fieldAsQuestion(question, field, entry.id), v)
                  : v,
              ];
            }),
        ),
      }));
  }
  // The length is the server's own count, never the browser's (F-58).
  if (question.type === "date_range") return normalizeDateRange(question, value);
  // Which notice and when come from the server (F-62).
  if (question.type === "consent") return normalizeConsent(question, value);
  // The text as shown and when, from the server (P1 spec 16). Unticked
  // is no answer.
  if (question.type === "checkbox") return normalizeCheckbox(question, value);
  if (question.type !== "contact_info") return value;
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const record = value as Record<string, unknown>;
  const kept: Record<string, string> = {};
  for (const field of question.settings.fields) {
    const raw = record[field];
    if (typeof raw === "string" && raw.trim() !== "")
      kept[field] = field === "phone" ? normalizePhone(raw) : raw.trim();
  }
  // Fields outside the block's configuration are left for validation
  // to reject rather than silently discarded here.
  const unexpected = Object.keys(record).some(
    (key) => !(question.settings.fields as string[]).includes(key),
  );
  return unexpected ? value : kept;
}

/**
 * A phone number in the international format ("+14155552671"), but only
 * when that's certain: the respondent typed a "+country" code, or the
 * creator set the question's default country. Forms are global, so the
 * country is never guessed (from where the respondent is, say: QA run 7
 * saw a US number read as Indian). Anything else is kept exactly as
 * typed. Full metadata, so a number of the right length that isn't a
 * real number there isn't "converted" (FC4-19).
 */
export function normalizePhone(value: string, defaultCountry?: string): string {
  const typed = value.trim();
  const parsed = parsePhoneNumberFromString(
    typed,
    (defaultCountry?.toUpperCase() as CountryCode | undefined) ?? undefined,
  );
  return parsed?.isValid() ? parsed.format("E.164") : typed;
}

/** Only defined values, as plain JSON for the database functions. */
function toAnswersJson(answers: AnswerMap): Json {
  return Object.fromEntries(
    Object.entries(answers).filter(([, value]) => value !== undefined),
  ) as Json;
}

/**
 * Debounced autosave — one database transaction (save_response_progress)
 * that locks the response row, rejects a revision that isn't newer, and
 * writes the revision and the answers together. Concurrent saves are
 * therefore serialised: the stored answers always belong to the stored
 * revision (they used to be separate statements, so an older answer
 * could end up under a newer revision).
 *
 * Whether the save contains a real answer decides the status: only a
 * response with at least one answer is "partial"; one that has only
 * moved past the welcome screen stays in_progress. A form whose creator
 * turned off saving unfinished answers stores nothing (enforced inside
 * the function, not just by the runtime not sending them).
 */
export async function saveResponseAnswers(
  admin: Client,
  responseId: string,
  expectedRevision: number,
  lastQuestionId: string,
  answers: AnswerMap,
  options: {
    /** A timed quiz's window (P3 spec 49): only the window holding the
     * attempt may save. */
    tab?: string | null;
    /** False: the answers are kept, but the response stays in progress
     * rather than partial (an answer tapped in a survey email when the
     * send doesn't count those, P3 spec 41). */
    countsAsAnswer?: boolean;
  } = {},
): Promise<{ status: ResponseStatus; revision: number }> {
  const { data: response, error: responseError } = await admin
    .from("responses")
    .select("form_id, form_version_id, status, language")
    .eq("id", responseId)
    .maybeSingle();
  if (responseError) throw responseError;
  if (!response) throw new ResponseNotFoundError();
  // Submitted: nothing more is stored, and the caller is told so.
  if (response.status === "completed") throw new ResponseAlreadySubmittedError();

  const { data: versionRow, error: versionError } = await admin
    .from("form_versions")
    .select("schema, forms!inner(duplicate_blocking, workspace_id)")
    .eq("id", response.form_version_id)
    .single();
  if (versionError) throw versionError;
  const version = parseFormSchema(versionRow.schema);
  // A timed quiz (P3 spec 49): the attempt keeps the time. One that's
  // running still finishes after the form closes.
  const timed = await ensureAttempt(
    admin,
    responseId,
    version,
    versionRow.forms.workspace_id,
  );
  // A closed form keeps no new answers either.
  if (timed !== "running") await assertAcceptingResponses(admin, response.form_id);
  // Hidden on the live form (P1 spec 10): only a link value is kept.
  const storable = storableAnswers(
    version,
    filterAnswersToKnownQuestions(version, answers, response.language),
  );
  // Recovery emails on (P3 spec 62): payments, signatures and the
  // questions the owner left out aren't kept until the form is sent.
  const unsaved = await unsavedQuestionIds(admin, response.form_id, version);
  const known = unsaved
    ? Object.fromEntries(Object.entries(storable).filter(([id]) => !unsaved.has(id)))
    : storable;
  // "Same answer" counting partial responses (P1 spec 8): a saved
  // answer to the matched question is kept as a fingerprint now.
  const repeats = readDuplicateBlocking(versionRow.forms.duplicate_blocking);
  const partialKey =
    repeats?.method === "answer" && repeats.countPartial
      ? repeatKey(response.form_id, version, repeats, { answers: known })
      : null;

  const hasAny =
    options.countsAsAnswer !== false && Object.values(known).some(isAnswered);
  const save = async () => {
    if (timed === "running") {
      const { data, error } = await admin.rpc("save_timed_progress", {
        p_response_id: responseId,
        p_revision: expectedRevision,
        p_last_question_id: lastQuestionId,
        p_answers: toAnswersJson(known),
        p_has_answer: hasAny,
        p_tab: (options.tab ?? null) as unknown as string,
      });
      if (error) throw error;
      const row = data?.[0];
      if (row?.outcome === "quiz_over") throw new QuizTimeOverError("quiz");
      if (row?.outcome === "question_over")
        throw new QuizTimeOverError("question", row.question_id);
      if (row?.outcome === "moved") throw new QuizMovedError();
      // Submitted meanwhile by the server: an ordinary save says so.
      if (row?.outcome !== "not_started") return row;
    }
    const { data, error } = await admin.rpc("save_response_progress", {
      p_response_id: responseId,
      p_revision: expectedRevision,
      p_last_question_id: lastQuestionId,
      p_answers: toAnswersJson(known),
      p_has_answer: hasAny,
    });
    if (error) throw error;
    return data?.[0];
  };
  const result = await save();
  if (!result || result.outcome === "not_found") throw new ResponseNotFoundError();
  if (result.outcome === "stale") {
    throw new StaleResponseWriteError(Number(result.client_revision));
  }
  if (partialKey && result.outcome === "ok") {
    await saveFingerprint(admin, responseId, response.form_id, partialKey);
  }
  // "ok" or "completed" (a late autosave after submit is a harmless no-op).
  return {
    status: result.status as ResponseStatus,
    revision: Number(result.client_revision),
  };
}

export type CompleteResult =
  | {
      ok: true;
      endingId: string;
      formId: string;
      alreadyCompleted: boolean;
      /** The final scores and results, by variable id, for the ending's
       * recall: the respondent's browser doesn't get option points. */
      variables?: Record<string, unknown>;
      /** Outcome quizzes (P3 spec 56): the outcome the server scored, for
       * the ending's card, recall and "Show how you scored". */
      outcome?: EndingOutcome;
      /** Points and badges (P3 spec 58), worked out from the saved
       * answers; absent when the form doesn't use them. */
      game?: EndingGame;
    }
  | {
      ok: false;
      code: "missing_required" | "invalid_answer";
      /** Every question that failed, required or otherwise — in form order. */
      missingQuestionIds: string[];
      errors: AnswerError[];
    }
  | {
      ok: false;
      code: "form_closed";
      reason: "closed" | "full";
      /** What to tell the respondent — the creator's own text. */
      message: string;
    }
  | {
      ok: false;
      /** It opens later (P1 spec 5). */
      code: "form_not_open";
      opensAt: string;
    }
  | {
      ok: false;
      /** The same person sent it already (P1 spec 8). Nothing of this
       * attempt is kept. */
      code: "duplicate";
      message: string;
    }
  | {
      ok: false;
      /** Completed already, by a different submission (QA FC4-04). */
      code: "already_submitted";
      endingId: string;
    };

/**
 * Final submission. Idempotent: if the response is already completed
 * (a retried request after a dropped network response, or a race
 * between two tabs), this returns the previously recorded ending
 * without re-validating or re-writing anything — a respondent-facing
 * retry must never surface an error for something that already
 * succeeded.
 *
 * Validation happens first and writes nothing: a rejected submission
 * leaves no trace of its answers (they used to be saved before being
 * checked, including on forms that opted out of keeping unfinished
 * answers). Only then does one database transaction
 * (complete_response_atomic) store the answers on the path actually
 * taken, discard ones left on abandoned branches, and mark the response
 * completed.
 *
 * The ending is computed server-side via the same `walkForm` used by
 * the logic engine everywhere else — never trusted from the client.
 * Required-but-unreached questions are correctly excluded.
 */
export type CheckedAnswers =
  | {
      ok: true;
      walk: ReturnType<typeof walkForm>;
      fileQuestions: QuestionV1[];
      /** The answers kept: those on the path taken, and hidden ones. */
      pathAnswers: AnswerMap;
    }
  | {
      ok: false;
      code: "missing_required" | "invalid_answer";
      missingQuestionIds: string[];
      errors: AnswerError[];
    };

/** An answer the server refused. `reason` names a lead check that
 * refused it (P2 spec 5): "disposable", "free", "landline" … */
export type AnswerError = {
  questionId: string;
  message: string;
  reason?: string;
  /** Contact details are asked one at a time: which one it's about. */
  field?: "phone";
};

/** Whether the response's workspace has the Pro lead checks. */
async function leadChecksAllowed(admin: Client, responseId: string): Promise<boolean> {
  const { data } = await admin
    .from("responses")
    .select(
      "forms!inner(workspaces!inner(entitlement_overrides, plans!workspaces_plan_id_fkey(entitlements)))",
    )
    .eq("id", responseId)
    .maybeSingle();
  const ws = (
    data?.forms as unknown as {
      workspaces: {
        entitlement_overrides: unknown;
        plans: { entitlements: unknown } | null;
      };
    } | null
  )?.workspaces;
  if (!ws) return false;
  return resolveEntitlements(ws.plans?.entitlements, ws.entitlement_overrides as never)
    .lead_checks;
}

/**
 * Email and phone lead checks (P2 spec 5) on the answers given: the same
 * as the browser ran, and these are the rule. Pro checks apply only on
 * Pro and up.
 */
async function leadCheckErrors(
  admin: Client,
  responseId: string,
  questions: QuestionV1[],
  answers: AnswerMap,
): Promise<AnswerError[]> {
  const asked = questions.filter((q) => {
    const value = answers[q.id];
    if (typeof value !== "string" || value.trim() === "") return false;
    if (q.type === "email") return emailNeedsServer(emailChecksOf(q));
    return q.type === "phone" && phoneChecksOf(q) !== null;
  });
  if (asked.length === 0) return [];
  const pro = await leadChecksAllowed(admin, responseId);
  const { checkEmail } = await import("@/domains/leads/email-checks");
  const errors: AnswerError[] = [];
  for (const q of asked) {
    const value = String(answers[q.id]);
    if (q.type === "email") {
      const outcome = await checkEmail(admin, value, emailChecksOf(q), { pro });
      if (!outcome.ok) {
        errors.push({
          questionId: q.id,
          message: outcome.message,
          reason: outcome.reason,
        });
      }
    } else if (q.type === "phone") {
      const outcome = checkPhone(value, q.settings.defaultCountry, phoneChecksOf(q), {
        pro,
      });
      if (!outcome.ok) {
        errors.push({
          questionId: q.id,
          message: outcome.message,
          reason: outcome.reason,
        });
      }
    }
  }
  return errors;
}

/**
 * The server's checks on a set of answers, as at submit: the path the
 * logic takes, each answer on it, the form's own rules, that file
 * answers are this response's uploads and that emails asking for a code
 * were confirmed. Also used by edits (P2 spec 6), which `skip` the
 * questions they keep unchanged.
 */
/** Encrypted forms (P3 spec 38): the questions this response encrypts,
 * those the envelope holds an answer for, and those whose answer the
 * form's logic reads (past the first of them on the path the server
 * can't tell the path, so it leaves blanks there to the browser). */
export type EncryptedCheck = {
  ids: ReadonlySet<string>;
  answered: ReadonlySet<string>;
  branchers: ReadonlySet<string>;
};

export async function checkAnswers(
  admin: Client,
  responseId: string,
  compiled: CompiledFormV1,
  knownAnswers: AnswerMap,
  answers: AnswerMap,
  context: {
    hidden: Record<string, string>;
    seed?: string;
    /** Locked answers kept as they were: not checked again. */
    skip?: ReadonlySet<string>;
    /** A timed quiz (P3 spec 49): questions that may be left blank
     * because their time (or the quiz's) ran out. */
    timedOut?: (questionId: string) => boolean;
    /** Encrypted forms (P3 spec 38): see EncryptedCheck. */
    encrypted?: EncryptedCheck;
    /** Limits per option (bug list HF-89): questions whose every option
     * is full on a form kept open; they may be left blank. */
    noPlaces?: ReadonlySet<string>;
    /** Dependent dropdowns (HF-118): required levels with nothing to
     * choose under the pick above; they may be left blank. */
    emptyLevels?: ReadonlySet<string>;
  },
): Promise<CheckedAnswers> {
  const walk = walkForm(compiled, knownAnswers, {
    hidden: context.hidden,
    now: new Date(),
    seed: context.seed,
  });
  const reached = new Set(walk.visitedQuestionIds);
  // Only questions on the path actually taken are validated: an answer
  // left behind on a branch the respondent later logic-jumped away
  // from, or on a page a rule hides, is irrelevant to this submission.
  // "Required" is as the rules say with these answers (P1 spec 9).
  const pathQuestions = compiled.schema.questions
    .filter((q) => reached.has(q.id))
    .map((q) => withRuleRequired(q, walk.required))
    // Dependent dropdowns (P3 spec 57): nothing to pick under a blank level.
    .map((q) =>
      withDependentRequired(compiled.schema, q, knownAnswers, context.emptyLevels),
    );
  const ranOut = (q: QuestionV1) =>
    (!!context.timedOut?.(q.id) || !!context.noPlaces?.has(q.id)) &&
    !hasAnswer(q, knownAnswers[q.id]);
  const encrypted = context.encrypted;
  // Encrypted forms (P3 spec 38): the server's walk is sure of the path
  // up to the first question on it whose encrypted answer the logic
  // reads. After that it can't follow the respondent, so only there are
  // blanks left to the browser.
  const branchAt = encrypted
    ? walk.visitedQuestionIds.findIndex((id) => encrypted.branchers.has(id))
    : -1;
  const surePath =
    branchAt >= 0 ? new Set(walk.visitedQuestionIds.slice(0, branchAt + 1)) : null;
  const unsure = (questionId: string) => surePath !== null && !surePath.has(questionId);
  const errors: AnswerError[] = pathQuestions.flatMap((q) => {
    if (ranOut(q)) return [];
    // Encrypted (P3 spec 38): the browser checked the answer; the server
    // checks there is one where it's required.
    if (encrypted?.ids.has(q.id)) {
      if (encrypted.answered.has(q.id) || unsure(q.id)) return [];
      const missing = validateAnswer(q, undefined);
      return missing.ok ? [] : [{ questionId: q.id, message: missing.message }];
    }
    // Past logic that reads an encrypted answer, a blank answer is left to
    // the browser.
    if (unsure(q.id) && !hasAnswer(q, knownAnswers[q.id])) return [];
    const result = validateAnswer(q, knownAnswers[q.id]);
    if (!result.ok) return [{ questionId: q.id, message: result.message }];
    // Carried-forward options: only the ones this respondent was offered.
    if (!answerUsesAvailableOptions(q, knownAnswers[q.id], knownAnswers)) {
      return [{ questionId: q.id, message: "Choose one of the options shown." }];
    }
    return [];
  });
  // The form's own conditional / cross-field checks, on the path taken.
  for (const failure of walk.validationErrors) {
    const q = pathQuestions.find((x) => x.id === failure.questionId);
    if (q && ranOut(q)) continue;
    if (
      encrypted &&
      (encrypted.ids.has(failure.questionId) || unsure(failure.questionId))
    )
      continue;
    if (!errors.some((e) => e.questionId === failure.questionId)) errors.push(failure);
  }

  // A file answer is an upload id; it must be a real upload of *this*
  // response for *this* question, not any string the client sent.
  const fileQuestions = pathQuestions.filter(
    (q) =>
      UPLOAD_ANSWER_TYPES.has(q.type) &&
      hasAnswer(q, knownAnswers[q.id]) &&
      !context.skip?.has(q.id),
  );
  if (fileQuestions.length > 0) {
    const { data: uploads, error: uploadsError } = await admin
      .from("uploads")
      .select("id, question_id, status")
      .eq("response_id", responseId);
    if (uploadsError) throw uploadsError;
    for (const q of fileQuestions) {
      const value = knownAnswers[q.id];
      const valid = (uploads ?? []).some(
        (u) =>
          u.id === value &&
          u.question_id === q.id &&
          u.status !== "quarantined" &&
          u.status !== "deleted",
      );
      if (!valid && !errors.some((e) => e.questionId === q.id)) {
        errors.push({
          questionId: q.id,
          message: "That file isn't available — upload it again.",
        });
      }
    }
  }

  // Email verification (roadmap #8): an address that asks for a code
  // must be the one this response verified. Skipped when codes can't be
  // sent at all, so nobody is stuck on a form that can't verify.
  const toVerify = emailCodesAvailable()
    ? pathQuestions.filter(
        (q) =>
          needsVerification(q) &&
          hasAnswer(q, knownAnswers[q.id]) &&
          !context.skip?.has(q.id),
      )
    : [];
  if (toVerify.length > 0) {
    const verified = await verifiedEmails(admin, responseId);
    for (const q of toVerify) {
      const given = String(knownAnswers[q.id]).trim().toLowerCase();
      if (verified.get(q.id) !== given && !errors.some((e) => e.questionId === q.id)) {
        errors.push({
          questionId: q.id,
          message: "Confirm this email with the code we sent to it.",
        });
      }
    }
  }

  // Lead checks (P2 spec 5), on answers that passed everything else.
  for (const failure of await leadCheckErrors(
    admin,
    responseId,
    pathQuestions.filter(
      (q) => !context.skip?.has(q.id) && !errors.some((e) => e.questionId === q.id),
    ),
    knownAnswers,
  )) {
    errors.push(failure);
  }

  // Phone numbers from countries the form keeps out (P3 spec 54).
  for (const failure of await phoneCountryErrors(
    admin,
    responseId,
    pathQuestions.filter(
      (q) => !context.skip?.has(q.id) && !errors.some((e) => e.questionId === q.id),
    ),
    knownAnswers,
  )) {
    errors.push(failure);
  }

  if (errors.length > 0) {
    const onlyMissing = errors.every((e) => {
      const q = compiled.schema.questions.find((x) => x.id === e.questionId);
      return q !== undefined && !hasAnswer(q, knownAnswers[q.id]);
    });
    return {
      ok: false,
      code: onlyMissing ? "missing_required" : "invalid_answer",
      missingQuestionIds: errors.map((e) => e.questionId),
      errors,
    };
  }

  // Past that point the server can't tell which questions were reached,
  // so answers to later questions are kept; earlier ones it skipped stay
  // out.
  const order = compiled.orderedQuestionIds;
  const branchOrder =
    branchAt >= 0 ? order.indexOf(walk.visitedQuestionIds[branchAt]) : -1;
  const pastBranch = (questionId: string) =>
    branchOrder >= 0 && order.indexOf(questionId) > branchOrder;
  const pathAnswers = {
    ...Object.fromEntries(
      Object.entries(knownAnswers).filter(
        ([questionId]) => reached.has(questionId) || pastBranch(questionId),
      ),
    ),
    // A hidden question is never on the path, but a link value for it is
    // still saved: owners pass data through that way (P1 spec 10).
    // (What was sent, not a default filled in for it.)
    ...keptHiddenAnswers(
      compiled.schema,
      filterAnswersToKnownQuestions(compiled.schema, answers),
    ),
  };
  return { ok: true, walk, fileQuestions, pathAnswers };
}

export async function completeResponse(
  admin: Client,
  responseId: string,
  expectedRevision: number,
  lastQuestionId: string,
  answers: AnswerMap,
  idempotencyKey: string,
  options: {
    spamSuspected?: boolean;
    /** For "Same IP" duplicate blocking. */
    ip?: string;
    /** Members of the workspace are never blocked as repeats, and their
     * tests don't block anyone (P1 spec 8). */
    isMember?: (workspaceId: string) => Promise<boolean>;
    /** For a consent certificate (P2 spec 5): the page the form was on,
     * when each consent box was ticked (the browser's clock) and the
     * browser. */
    consent?: { pageUrl?: string; ticks?: Record<string, string>; userAgent?: string };
    /** The language it was filled in at the end (the respondent may have
     * switched): recorded if the form offers it (P2 spec 10). */
    language?: string;
    /** A timed quiz (P3 spec 49): the browser submits because time ran
     * out (believed only when it has), or the server's job does. */
    auto?: boolean;
    finalizedBy?: FinalizedBy;
    /** Encrypted forms (P3 spec 38), checked by the route already: the
     * questions this form encrypts, those answered inside the envelope,
     * the envelope itself, and the stored calculations it carries. */
    encryption?: {
      ids: string[];
      answered: string[];
      envelope: unknown;
      /** Encrypted questions whose answer the logic reads. */
      branchers: string[];
      calculations: string[];
    };
  } = {},
): Promise<CompleteResult> {
  const { data: response, error } = await admin
    .from("responses")
    .select(
      "status, form_id, form_version_id, ending_id, hidden_fields, random_seed, idempotency_key, visitor_id, language, is_preview, is_test",
    )
    .eq("id", responseId)
    .maybeSingle();
  if (error) throw error;
  if (!response) throw new ResponseNotFoundError();

  // Completing is one-way. The same submission again (same key: a retry
  // whose reply was lost) gets the same answer; a different one is told
  // it's already in, and changes nothing.
  if (
    response.status === "completed" &&
    response.idempotency_key &&
    response.idempotency_key !== idempotencyKey
  ) {
    return {
      ok: false,
      code: "already_submitted",
      endingId: response.ending_id ?? "",
    };
  }
  if (response.status === "completed") {
    return {
      ok: true,
      endingId: response.ending_id ?? "",
      formId: response.form_id,
      alreadyCompleted: true,
    };
  }

  const { data: versionRow, error: versionError } = await admin
    .from("form_versions")
    .select(
      "schema, version_number, forms!inner(workspace_id, duplicate_blocking, keep_consent_certificates, workspaces!inner(entitlement_overrides, plans!workspaces_plan_id_fkey(entitlements)))",
    )
    .eq("id", response.form_version_id)
    .single();
  if (versionError) throw versionError;
  // Sheet choices (P2 spec 11) are checked against the latest snapshot.
  const compiled = compileFormSchema(
    await withChoiceSnapshots(
      admin,
      response.form_id,
      parseFormSchema(versionRow.schema),
    ),
  );
  // The language it was finished in, if the form offers it.
  let language = response.language;
  if (
    options.language &&
    options.language !== response.language &&
    (formLanguages(compiled.schema) as string[]).includes(options.language)
  ) {
    language = options.language;
    const { error: languageError } = await admin
      .from("responses")
      .update({ language })
      .eq("id", responseId)
      .neq("status", "completed");
    if (languageError) throw languageError;
  }
  // A timed quiz (P3 spec 49): what still counts, by the server's clock.
  const timed = await ensureAttempt(
    admin,
    responseId,
    compiled.schema,
    versionRow.forms.workspace_id,
  );
  const quiz =
    timed === "running"
      ? await submitView(admin, responseId, !!options.auto || !!options.finalizedBy)
      : null;
  if (quiz) answers = timedAnswers(quiz, answers);
  const repeatSettings = readDuplicateBlocking(versionRow.forms.duplicate_blocking);
  const repeats =
    repeatSettings &&
    !response.is_test &&
    // A preview is never a respondent, so never a blocked repeat (round-two retest).
    !response.is_preview &&
    !(await options.isMember?.(versionRow.forms.workspace_id))
      ? repeatSettings
      : null;
  // A "save" default (P1 spec 15) with nothing sent is their answer: an
  // older page or the API may not send it. "Today" is the server's date
  // here; the form itself sends the respondent's.
  const encryption = options.encryption?.ids.length ? options.encryption : null;
  const knownAnswers = withoutEncrypted(
    withSavedDefaults(
      compiled.schema.questions,
      filterAnswersToKnownQuestions(compiled.schema, answers, language),
    ),
    // Never a plain value (or a "save" default) for an encrypted question.
    encryption?.ids ?? [],
  );

  // Said before any answer is checked: fixing answers can't help once
  // the form has closed. complete_response_atomic decides for certain.
  const availability = await checkAvailability(admin, response.form_id);
  // A test goes through a closed or not-yet-open form (P3 spec 55), and
  // a running quiz finishes (P3 spec 49).
  if (
    !availability.open &&
    !quiz &&
    !(response.is_test && testsGoThrough(availability))
  ) {
    if (availability.reason === "scheduled") {
      return { ok: false, code: "form_not_open", opensAt: availability.opensAt };
    }
    return {
      ok: false,
      code: "form_closed",
      reason: availability.reason,
      message: availability.message,
    };
  }
  const repeatText = () =>
    renderRecall(repeatMessage(repeats!), {
      schema: compiled.schema,
      answers: knownAnswers,
      variables: {},
      hidden: storedHidden(response.hidden_fields),
    });
  // "Same browser" (P1 spec 8): two tabs started before either was sent,
  // or an earlier partial response when those count.
  if (
    repeats?.method === "browser" &&
    response.visitor_id &&
    (await browserRepeatExists(
      admin,
      response.form_id,
      repeats,
      response.visitor_id,
      responseId,
    ))
  ) {
    await recordBlocked(admin, response.form_id, "browser", null);
    await discardResponse(admin, responseId);
    return { ok: false, code: "duplicate", message: repeatText() };
  }

  const timeUp = !!quiz && (quiz.time_up || quiz.quiz_over || !!options.finalizedBy);
  const ranOut = new Set(quiz?.ran_out ?? []);
  // Every option full on a form kept open: nothing to pick (HF-89).
  const keptOpen = limitedQuestions(compiled.schema).filter(
    (q) => q.settings.limits?.allFull === "open",
  );
  const counts = keptOpen.length
    ? await admin
        .from("option_limits")
        .select("question_id, option_id, max_count, taken, held")
        .eq("form_id", response.form_id)
        .then(({ data }) => (data ? countsFromRows(data) : null))
    : null;
  const noPlaces = new Set(
    keptOpen.filter((q) => blankForPlaces(q, counts, knownAnswers)).map((q) => q.id),
  );
  const emptyLevels = await emptyDependentLevels(
    admin,
    versionRow.forms.workspace_id,
    compiled.schema,
    knownAnswers,
  );
  const checked = await checkAnswers(admin, responseId, compiled, knownAnswers, answers, {
    hidden: storedHidden(response.hidden_fields),
    noPlaces,
    emptyLevels,
    seed: response.random_seed ?? undefined,
    ...(quiz ? { timedOut: (id: string) => timeUp || ranOut.has(id) } : {}),
    ...(encryption
      ? {
          encrypted: {
            ids: new Set(encryption.ids),
            answered: new Set(encryption.answered),
            branchers: new Set(encryption.branchers),
          },
        }
      : {}),
  });
  if (!checked.ok) return checked;
  const { walk, fileQuestions } = checked;
  // Dependent dropdowns (P3 spec 57): each level must sit under the
  // level above; labels come from the list, not the request.
  const dependent = await checkDependentAnswers(
    admin,
    versionRow.forms.workspace_id,
    compiled.schema,
    checked.pathAnswers,
  );
  if (!dependent.ok) {
    return {
      ok: false,
      code: "invalid_answer",
      missingQuestionIds: [dependent.questionId],
      errors: [{ questionId: dependent.questionId, message: dependent.message }],
    };
  }
  const pathAnswers = dependent.answers as typeof checked.pathAnswers;
  // "Same answer" and "Same IP" (P1 spec 8) are decided inside the
  // completing transaction, so two quick submits can't both pass.
  const repeat =
    repeats && !options.spamSuspected
      ? repeatKey(response.form_id, compiled.schema, repeats, {
          answers: pathAnswers,
          ip: options.ip,
        })
      : null;
  const repeatUploads =
    repeat && fileQuestions.length > 0 ? await uploadPathsOf(admin, responseId) : [];
  const certificate = await consentCertificate(
    {
      responseId,
      formId: response.form_id,
      // As Version history numbers it, publish order (retest HF-44).
      formVersion:
        (versionRow.forms.keep_consent_certificates
          ? await publishedVersionNumber(
              admin,
              response.form_id,
              response.form_version_id,
            )
          : null) ?? versionRow.version_number,
      workspaceId: versionRow.forms.workspace_id,
      keep: versionRow.forms.keep_consent_certificates,
      workspace: versionRow.forms.workspaces as unknown as CertificateWorkspace,
      language,
      preview: response.is_preview,
      spam: !!options.spamSuspected,
    },
    compiled.schema,
    new Set(walk.visitedQuestionIds),
    pathAnswers,
    {
      hidden: storedHidden(response.hidden_fields),
      variables: walk.variables,
      ip: options.ip ?? "",
      ...options.consent,
    },
  );
  // Encrypted forms (P3 spec 38): the ciphertext and which questions it
  // holds, written before completing (a completed response's envelope
  // never changes). [] marks a response to an encrypting form with no
  // encrypted answer.
  if (encryption) {
    const { error: envelopeError } = await admin
      .from("responses")
      .update({
        encrypted_payload:
          encryption.answered.length > 0 ? (encryption.envelope as Json) : null,
        encrypted_question_ids: encryption.answered,
      })
      .eq("id", responseId)
      .neq("status", "completed");
    if (envelopeError) throw envelopeError;
  }
  const { data, error: completeError } = await admin.rpc("complete_response_atomic", {
    p_response_id: responseId,
    p_revision: expectedRevision,
    p_last_question_id: lastQuestionId,
    p_answers: toAnswersJson(pathAnswers),
    p_ending_id: walk.endingId,
    p_idempotency_key: idempotencyKey,
    // Outcome quizzes (P3 spec 56): scored here, never by the browser.
    ...(walk.outcome
      ? {
          p_outcome: {
            key: walk.outcome.key,
            points: walk.outcome.points,
            scored_with: scoringFingerprint(compiled.schema),
          } as unknown as Json,
        }
      : {}),
    p_spam: options.spamSuspected ?? false,
    ...(repeat && repeats
      ? {
          p_repeat_kind: repeat.kind,
          p_repeat_fingerprint: repeat.fingerprint,
          p_repeat_since: repeatSince(repeats.window) ?? undefined,
          p_repeat_count_partial: repeats.countPartial ?? false,
          p_repeat_masked: repeat.masked ?? undefined,
          p_repeat_method: repeat.method,
        }
      : {}),
    ...(certificate ? { p_certificate: certificate as unknown as Json } : {}),
  });

  // Paused by staff or suspended while this person was answering: the
  // database refused it, so say the form isn't available, not "error".
  if (
    completeError &&
    /\b(form_paused|workspace_suspended)\b/.test(completeError.message)
  ) {
    return {
      ok: false,
      code: "form_closed",
      reason: "closed",
      message: UNAVAILABLE_MESSAGE,
    };
  }
  if (isNotOpenRefusal(completeError)) {
    return {
      ok: false,
      code: "form_not_open",
      opensAt: await opensAtOf(admin, response.form_id),
    };
  }
  if (completeError) throw completeError;

  const result = data?.[0];
  if (!result || result.outcome === "not_found") throw new ResponseNotFoundError();
  if (result.outcome === "duplicate" && repeats) {
    // The database removed the attempt; its files go too.
    await removeUploadFiles(admin, repeatUploads).catch(() => {});
    return { ok: false, code: "duplicate", message: repeatText() };
  }
  if (result.outcome === "closed" || result.outcome === "full") {
    const settings = await getAvailabilitySettings(admin, response.form_id);
    return {
      ok: false,
      code: "form_closed",
      reason: result.outcome,
      message: refusalMessage(
        result.outcome,
        settings ?? {
          closedMessage: null,
          fullMessage: null,
        },
      ),
    };
  }
  // Who submitted a timed quiz, how long it took, what ran out.
  if (quiz && result.outcome !== "already") {
    await finishAttempt(
      admin,
      responseId,
      options.finalizedBy ?? (timeUp && options.auto ? "auto_browser" : "respondent"),
      [...ranOut],
    );
  }
  // Calculations (Formflow features): the server's values, from the
  // answers on the path taken, are the ones kept and charged.
  // One that reads an encrypted answer travels inside the envelope.
  const calculations = Object.fromEntries(
    Object.entries(storedCalculations(compiled.schema, walk.calculations)).filter(
      ([name]) => !encryption?.calculations.includes(name),
    ),
  );
  if (result.outcome !== "already" && Object.keys(calculations).length > 0) {
    const { error: calcError } = await admin
      .from("responses")
      .update({ calculations })
      .eq("id", responseId);
    if (calcError) throw calcError;
  }
  // Points and badges (P3 spec 58): from the saved answers on the path
  // taken, never the browser's counter.
  const game =
    result.outcome !== "already"
      ? await saveGameScore(
          admin,
          responseId,
          response.form_id,
          compiled.schema,
          { answers: pathAnswers, path: walk.visitedQuestionIds },
          resolveEntitlements(
            (versionRow.forms.workspaces as unknown as CertificateWorkspace).plans
              ?.entitlements,
            (versionRow.forms.workspaces as unknown as CertificateWorkspace)
              .entitlement_overrides as never,
          ),
        )
      : null;
  return {
    ok: true,
    endingId: result.ending_id ?? walk.endingId,
    formId: result.form_id ?? response.form_id,
    // "already": another request completed it first; its ending stands.
    alreadyCompleted: result.outcome === "already",
    variables: result.outcome === "already" ? undefined : walk.variables,
    ...(walk.outcome ? { outcome: endingOutcome(compiled.schema, walk.outcome) } : {}),
    ...(game ? { game } : {}),
  };
}

type CertificateWorkspace = {
  entitlement_overrides: unknown;
  plans: { entitlements: unknown } | null;
};

/**
 * The consent certificate to seal with this response (P2 spec 5): when
 * the form keeps them, the plan has them (Business and Agency) and the
 * respondent passed a consent question. Not for preview or suspected
 * spam.
 */
async function consentCertificate(
  form: {
    responseId: string;
    formId: string;
    formVersion: number;
    workspaceId: string;
    keep: boolean;
    workspace: CertificateWorkspace;
    language: string | null;
    preview: boolean;
    spam: boolean;
  },
  schema: FormSchemaV1,
  pathIds: ReadonlySet<string>,
  answers: AnswerMap,
  context: {
    hidden: Record<string, string>;
    variables: Record<string, unknown>;
    ip: string;
    pageUrl?: string;
    ticks?: Record<string, string>;
    userAgent?: string;
  },
): Promise<SealedCertificate | null> {
  if (!form.keep || form.preview || form.spam) return null;
  const entitled = resolveEntitlements(
    form.workspace.plans?.entitlements,
    form.workspace.entitlement_overrides as never,
  ).consent_certificates;
  if (!entitled) return null;
  const { certificateConsents, cleanPageUrl, sealCertificate } =
    await import("@/domains/leads/certificates");
  const now = new Date();
  const consents = certificateConsents(schema, pathIds, answers, {
    language: form.language,
    hidden: context.hidden,
    variables: context.variables,
    ticks: context.ticks,
    now,
  });
  if (consents.length === 0) return null;
  return sealCertificate(
    {
      responseId: form.responseId,
      formId: form.formId,
      formVersion: form.formVersion,
      createdAt: now.toISOString(),
      consents,
      pageUrl: cleanPageUrl(context.pageUrl),
      ipAddress: context.ip,
      userAgent: (context.userAgent ?? "").slice(0, 500),
    },
    form.workspaceId,
  );
}

/**
 * A response's scores so far (QA FC15-45), for a form that shows a score
 * mid-way ("So far: {{score}}") without branching on it. The browser
 * isn't sent the option points then, so it asks here with the answers
 * and the path taken; the server scores them from the stored form, the
 * same way it does at the end. Null when the response is unknown or
 * already completed.
 */
export async function runningScores(
  admin: Client,
  responseId: string,
  answers: AnswerMap,
  path: string[],
): Promise<Record<string, unknown> | null> {
  const { data: response } = await admin
    .from("responses")
    .select("form_id, form_version_id, status, hidden_fields, random_seed")
    .eq("id", responseId)
    .maybeSingle();
  if (!response || response.status === "completed") return null;
  const { data: versionRow } = await admin
    .from("form_versions")
    .select("schema")
    .eq("id", response.form_version_id)
    .maybeSingle();
  if (!versionRow) return null;
  const compiled = compileFormSchema(
    await withChoiceSnapshots(
      admin,
      response.form_id,
      parseFormSchema(versionRow.schema),
    ),
  );
  const known = new Set(compiled.schema.questions.map((q) => q.id));
  return stateAt(
    compiled,
    filterAnswersToKnownQuestions(compiled.schema, answers),
    path.filter((id) => known.has(id)),
    {
      hidden: storedHidden(response.hidden_fields),
      now: new Date(),
      seed: response.random_seed ?? undefined,
    },
  ).variables;
}

/**
 * A timed quiz's Start quiz (P3 spec 49): "Same browser" and "Same IP"
 * blocking stop a second attempt before its clock starts, not only its
 * submit. Like a blocked submit, nothing of it is kept.
 */
export async function checkRepeatAtStart(
  admin: Client,
  responseId: string,
  ip: string | null,
  isMember?: (workspaceId: string) => Promise<boolean>,
): Promise<{ duplicate: false } | { duplicate: true; message: string }> {
  const { data: response, error } = await admin
    .from("responses")
    .select(
      "form_id, status, visitor_id, hidden_fields, is_preview, is_test, form_versions!inner(schema), forms!inner(workspace_id, duplicate_blocking)",
    )
    .eq("id", responseId)
    .maybeSingle();
  if (error) throw error;
  if (!response || response.status === "completed") return { duplicate: false };
  // Previews and test responses are never blocked or counted (round-two retest).
  if (response.is_preview || response.is_test) return { duplicate: false };
  const settings = readDuplicateBlocking(response.forms.duplicate_blocking);
  if (settings?.method !== "browser" && settings?.method !== "ip")
    return { duplicate: false };
  const schema = parseFormSchema(response.form_versions.schema);
  const key =
    settings.method === "ip"
      ? repeatKey(response.form_id, schema, settings, { ip })
      : null;
  const repeated =
    settings.method === "browser"
      ? !!response.visitor_id &&
        (await browserRepeatExists(
          admin,
          response.form_id,
          settings,
          response.visitor_id,
          responseId,
        ))
      : !!key && (await repeatExists(admin, response.form_id, settings, key, responseId));
  if (!repeated || (await isMember?.(response.forms.workspace_id)))
    return { duplicate: false };
  await recordBlocked(admin, response.form_id, settings.method, null);
  await discardResponse(admin, responseId);
  return {
    duplicate: true,
    message: renderRecall(repeatMessage(settings), {
      schema,
      answers: {},
      variables: {},
      hidden: storedHidden(response.hidden_fields),
    }),
  };
}

/**
 * "Same answer" checked as the respondent moves past the matched
 * question (P1 spec 8), so they learn early. Not the final word: the
 * submit checks again inside its transaction. A repeat ends the attempt
 * here: it's noted (masked) and nothing of it is kept.
 */
export async function checkRepeatEarly(
  admin: Client,
  responseId: string,
  value: unknown,
  isMember?: (workspaceId: string) => Promise<boolean>,
): Promise<{ duplicate: false } | { duplicate: true; message: string }> {
  const { data: response, error } = await admin
    .from("responses")
    .select(
      "form_id, status, hidden_fields, is_preview, is_test, form_versions!inner(schema), forms!inner(workspace_id, duplicate_blocking)",
    )
    .eq("id", responseId)
    .maybeSingle();
  if (error) throw error;
  if (!response || response.status === "completed") return { duplicate: false };
  if (response.is_preview || response.is_test) return { duplicate: false };
  const settings = readDuplicateBlocking(response.forms.duplicate_blocking);
  if (settings?.method !== "answer" || !settings.questionId) return { duplicate: false };
  const schema = parseFormSchema(response.form_versions.schema);
  const answers = { [settings.questionId]: value } as AnswerMap;
  const key = repeatKey(response.form_id, schema, settings, { answers });
  if (
    !key ||
    !(await repeatExists(admin, response.form_id, settings, key, responseId)) ||
    (await isMember?.(response.forms.workspace_id))
  ) {
    return { duplicate: false };
  }
  await recordBlocked(admin, response.form_id, "answer", key.masked);
  await discardResponse(admin, responseId);
  return {
    duplicate: true,
    message: renderRecall(repeatMessage(settings), {
      schema,
      answers,
      variables: {},
      hidden: storedHidden(response.hidden_fields),
    }),
  };
}
