"use client";

import { DependentChoicesProvider } from "@/components/runtime/dependent-dropdown";
import { COUNTRY_BLOCKED } from "@/domains/geo/rule";
import { HtmlBlockContext, createAnswersStore } from "@/components/runtime/html-block";
import { publishedBlockPath } from "@/domains/custom-code/block-page";
import { passableQuestion } from "@/domains/custom-code/rules";
import { pageNonce, runAfterSubmit } from "@/domains/custom-code/runner";
import { formatAnswerValue } from "@/domains/responses/format";
import { LanguagePicker } from "@/components/runtime/language-picker";
import {
  LeadChecksContext,
  consentPageUrl,
  consentTickRecorder,
  createLeadChecker,
} from "@/components/runtime/lead-checks";
import { isConsentQuestion } from "@/domains/leads/checks";
import type { MadeWith } from "@/components/runtime/made-with";
import type { EndingExtras } from "@/domains/responses/after-submit";
import { Direction } from "radix-ui";

import { AddressLookupContext } from "@/components/runtime/address-lookup";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CompiledFormV1 } from "@/domains/forms/schema/compile";
import { compileFormSchema } from "@/domains/forms/schema/compile";
import { applyVariant, ORIGINAL } from "@/domains/forms/variants";
import { walkForm, withoutHiddenPageAnswers, type AnswerMap } from "@/domains/logic";
import { storedCalculations } from "@/domains/logic/calculations";
import type { RuntimeEncryption } from "@/domains/encryption/state";
import { sealSubmission } from "@/domains/encryption/crypto";
import {
  EncryptedQuestionsContext,
  type EncryptedFileMeta,
  type EncryptedQuestions,
} from "@/components/runtime/encrypted-questions";
import { Stage } from "@/components/runtime/stage";
import { PaymentStep } from "@/components/runtime/payment-step";
import { OrdersChargedProvider } from "@/components/order-payment";
import type { Quote } from "@/domains/payments/flow";
import { FormClosedScreen } from "@/components/runtime/form-closed";
import { MetaConsentLine } from "@/components/runtime/meta-consent";
import type { MetaRuntime } from "@/domains/meta/capi";
import { Turnstile, type TurnstileHandle } from "./turnstile";
import {
  createGameProgressStore,
  PointsOverlay,
} from "@/components/runtime/points-overlay";
import { RewardAgeLine } from "@/components/runtime/reward-age-line";
import type { PointsConfig } from "@/domains/gamification/points";
import type { GameKind } from "@/domains/gamification/prizes";
import {
  type CompleteOutcome,
  type StepEventType,
} from "@/components/runtime/form-runtime";
import { StepTracker } from "@/components/runtime/step-tracker";
import {
  ChatRuntime,
  type ChatAction,
  type ChatReply,
  type ChatSession,
  type ChatTransport,
} from "@/components/runtime/chat-runtime";
import type { ChatView } from "@/domains/chat-forms/service";
import { useQuizTimer } from "@/components/runtime/quiz-timer";
import type { QuizTimer } from "@/domains/quiz/timer";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";
import type { Value } from "@/domains/forms/schema/logic-model";
import { FormCustomCss, FormRenderer } from "@/components/runtime/form-renderer";
import {
  prefillFromParams,
  sliderStartsFromParams,
  withSliderStarts,
} from "@/domains/forms/prefill";
import type { ResumeResult } from "@/domains/responses/resume";
import type { RecoveryRuntime } from "@/domains/recovery/server";
import type { ExtraLinkState } from "@/domains/quiz/attempts";
import { UploadNamesContext } from "@/components/runtime/upload-names";
import {
  PhoneCountryRuleContext,
  type PhoneCountryRule,
} from "@/components/runtime/lead-inputs";
import { EMAIL_PATTERN } from "@/domains/recovery/model";
import { newSeed } from "@/domains/logic/random";
import { evaluateNextStep } from "@/domains/logic/evaluate";
import type { InmailArrival } from "@/domains/surveys/inmail";
import { RTL_LANGUAGES, translateSchema, type LanguageCode } from "@/domains/forms/i18n";
import { EmbedStateContext } from "@/components/runtime/content-blocks";
import {
  OptionLimitsProvider,
  type LimitsState,
} from "@/components/runtime/option-limits";
import type { LimitCounts } from "@/domains/forms/option-limits";

const RESUME_NOTICE: Record<Exclude<ResumeResult, { ok: true }>["reason"], string> = {
  invalid: "That link doesn't work, so you're starting fresh.",
  expired: "That link has expired, so you're starting fresh.",
  submitted: "Those answers were already submitted. You can fill the form again.",
  changed: "The form has changed since, so you're starting fresh.",
  disabled: "That link no longer works, so you're starting fresh.",
};

type StoredResponse = {
  responseId: string;
  /** The published version this response is bound to — a republish
   * starts a fresh response rather than mixing two schemas. */
  formVersionId?: string;
  idempotencyKey: string;
  /** Last revision this browser *claimed* for a write (sent or about to
   * be sent), not the last one acknowledged. Claiming before sending is
   * what makes overlapping saves impossible to collide. */
  revision: number;
  answers: AnswerMap;
  lastQuestionId: string;
  history: string[];
  /** The hidden-field values this session started with. */
  hidden?: Record<string, string>;
  /** Random seed for question pools and option order (kept on resume). */
  seed?: string;
  /** The in-form variant this response was served (F-29): kept on resume,
   * even if the test has since been paused. */
  variant?: string;
  variantTestId?: string;
};

/** What the respondent has done so far, before or after a response
 * row exists. */
type Progress = Pick<StoredResponse, "answers" | "lastQuestionId" | "history">;

/** Resolves once the page is on screen: a link scanner or prefetch
 * that never shows it saves nothing (P3 spec 41). */
function whenVisible(): Promise<void> {
  if (document.visibilityState === "visible") return Promise.resolve();
  return new Promise((resolve) => {
    const onChange = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", onChange);
      resolve();
    };
    document.addEventListener("visibilitychange", onChange);
  });
}

function storageKey(formId: string) {
  return `haikuform:response:${formId}`;
}

/** Where a response in progress was kept before the rename (5 Dec
 * 2026): still read, so nobody loses their place. */
function legacyStorageKey(formId: string) {
  return `formcraft:response:${formId}`;
}

function readStored(formId: string): StoredResponse | null {
  try {
    const raw =
      localStorage.getItem(storageKey(formId)) ??
      localStorage.getItem(legacyStorageKey(formId));
    if (!raw) return null;
    return JSON.parse(raw) as StoredResponse;
  } catch {
    return null;
  }
}

/** The chat this browser has open for a response (P3 spec 51). */
type StoredChat = ChatSession & { responseId: string };

function chatKey(formId: string) {
  return `haikuform:chat:${formId}`;
}

function readStoredChat(formId: string): StoredChat | null {
  try {
    const raw = localStorage.getItem(chatKey(formId));
    return raw ? (JSON.parse(raw) as StoredChat) : null;
  } catch {
    return null;
  }
}

function writeStoredChat(formId: string, value: StoredChat) {
  try {
    localStorage.setItem(chatKey(formId), JSON.stringify(value));
  } catch {
    // Storage off: the chat still works until the page is closed.
  }
}

async function chatCall(
  responseId: string,
  body: Record<string, unknown>,
): Promise<ChatReply & { sessionId?: string; token?: string }> {
  const res = await fetch(`/api/responses/${responseId}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as {
    view?: ChatView;
    sessionId?: string;
    token?: string;
    error?: { code?: string; message?: string };
  } | null;
  if (res.ok && data?.view)
    return { ok: true, view: data.view, sessionId: data.sessionId, token: data.token };
  return {
    ok: false,
    code: data?.error?.code ?? "unknown",
    message: data?.error?.message ?? "Something went wrong. Please try again.",
  };
}

function writeStored(formId: string, value: StoredResponse) {
  try {
    localStorage.setItem(storageKey(formId), JSON.stringify(value));
  } catch {
    // Private browsing / storage disabled — the session still works,
    // it just won't survive a refresh. Not fatal.
  }
}

function clearStored(formId: string) {
  try {
    localStorage.removeItem(storageKey(formId));
    localStorage.removeItem(legacyStorageKey(formId));
  } catch {
    // ignore
  }
}

/** Where this visit came from (PRD P2.11) — the page URL's UTM
 * parameters and the referring page. Respondent-controlled, so it's
 * only ever stored and displayed, never trusted for anything else. */
function attribution() {
  const params = new URLSearchParams(window.location.search);
  const pick = (key: string) => params.get(key)?.slice(0, 200) || undefined;
  return {
    referrer: document.referrer ? document.referrer.slice(0, 2000) : undefined,
    utmSource: pick("utm_source"),
    utmMedium: pick("utm_medium"),
    utmCampaign: pick("utm_campaign"),
    utmTerm: pick("utm_term"),
    utmContent: pick("utm_content"),
    embedded: params.get("embed") === "1",
  };
}

/** Values for the form's declared hidden fields from the page URL
 * (`?source=linkedin`). Respondent-controlled: for routing and
 * personalisation only; the server keeps declared names only. */
function hiddenFromUrl(
  compiled: CompiledFormV1,
  /** Fields a data lookup fills: never taken from the URL. */
  reserved: readonly string[] = [],
): Record<string, string> {
  const params = new URLSearchParams(window.location.search);
  const out: Record<string, string> = {};
  for (const field of compiled.schema.hiddenFields ?? []) {
    if (reserved.includes(field.name)) continue;
    const value = params.get(field.name);
    if (value) out[field.name] = value.slice(0, 500);
  }
  return out;
}

/** The form closed or filled up (F-46, F-47): the server's message. */
class FormClosedSignal extends Error {
  constructor(public readonly respondentMessage: string) {
    super("form closed");
  }
}

/** The form's password changed or the unlock expired (F-48). */
class FormLockedSignal extends Error {
  constructor() {
    super("form locked");
  }
}

async function closedMessageOf(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as {
    error?: { message?: string };
  } | null;
  return body?.error?.message ?? "This form is no longer accepting responses.";
}

async function startSession(
  formId: string,
  hidden: Record<string, string>,
  seed: string,
  language: string,
  experimentId: string | undefined,
  kiosk: boolean,
  variant: { testId?: string; id: string } | undefined,
  testToken?: string,
  inviteToken?: string,
): Promise<{
  responseId: string;
  formVersionId: string;
}> {
  const send = () =>
    fetch("/api/responses/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        formId,
        ...attribution(),
        hidden,
        seed,
        language,
        experimentId,
        kiosk: kiosk || undefined,
        ...(variant?.testId
          ? { variantTestId: variant.testId, variant: variant.id }
          : {}),
        // A test link (P3 spec 55): the server checks it and marks the
        // response as a test; nothing the browser says makes one.
        ...(testToken ? { testToken } : {}),
        // A personal survey link (P3 spec 40): checked by the server.
        ...(inviteToken ? { inviteToken } : {}),
      }),
    });
  let res = await send();
  // Turned away by the burst limit (a class on one address starting
  // together): wait as asked and try again, a few times.
  for (let attempt = 1; res.status === 429 && attempt <= 4; attempt += 1) {
    const wait = Number(res.headers.get("Retry-After")) || 10;
    await new Promise((resolve) => setTimeout(resolve, wait * 1000 * attempt));
    res = await send();
  }
  if (res.status === 410) throw new FormClosedSignal(await closedMessageOf(res));
  if (res.status === 403) {
    // Restrict by country (P3 spec 54): the owner's message, like a
    // closed form. Any other 403 is the password.
    const body = (await res.json().catch(() => null)) as {
      error?: { code?: string; message?: string };
    } | null;
    if (body?.error?.code === "country_blocked")
      throw new FormClosedSignal(body.error.message ?? COUNTRY_BLOCKED);
    throw new FormLockedSignal();
  }
  if (!res.ok) throw new Error(`start failed: ${res.status}`);
  return (await res.json()) as { responseId: string; formVersionId: string };
}

/** What the sheet lookup filled (P2 spec 11). */
type SheetFill = {
  status: "filled" | "no_match" | "unavailable" | "off";
  answers: Record<string, unknown>;
  locked: string[];
  token?: string;
  stop?: string;
};

/** The key the link carries for a sheet lookup, if any. */
function sheetKey(
  config: { from: "signed" | "param" | "hidden"; name: string } | null,
  hidden: Record<string, string>,
): string | null {
  if (!config || typeof window === "undefined") return null;
  const value =
    config.from === "hidden"
      ? hidden[config.name]
      : new URLSearchParams(window.location.search).get(config.name);
  return value?.trim() ? value.trim().slice(0, 1200) : null;
}

function lockedValues(fill: SheetFill): Record<string, unknown> {
  return Object.fromEntries(fill.locked.map((id) => [id, fill.answers[id]]));
}

const AUTOSAVE_DEBOUNCE_MS = 600;
/** How long to leave the server alone after a failed start. */
const START_RETRY_COOLDOWN_MS = 5000;

/**
 * Owns the network/localStorage side of the public response lifecycle
 * (start → debounced autosave → complete) and renders the shared
 * FormRuntime underneath. Kept separate from FormRuntime itself so
 * that component stays a pure, network-free renderer usable by the
 * builder's Preview dialog too (see form-runtime.tsx).
 *
 * Start: the response row is created on the respondent's first real
 * interaction — pressing Start, typing, choosing — not on page load
 * (PRD: a "form start" is the first interaction). Visitors who only look
 * count as views, never as starts or empty responses.
 *
 * Resume: a response id + its answers, position and back-history are
 * cached in localStorage per form, so a refresh picks up exactly where
 * the respondent left off.
 *
 * Autosave is single-flight: at most one save request is in the air,
 * and each claims a fresh revision before it's sent (reusing the last
 * acknowledged revision once let two overlapping saves collide, and the
 * old reaction — wipe and reload — restarted the form). A conflict
 * resyncs to the server's revision and saves again.
 *
 * When the creator has turned off saving unfinished responses,
 * nothing is written anywhere (server or this browser) until submit.
 */

/** How long a submit may take before the respondent is asked to try
 * again (QA FC15-58). */
const SUBMIT_TIMEOUT_MS = 20_000;
/** Encrypted forms (P3 spec 38): what the respondent is told. */
const ENCRYPTION_NOTICE =
  "Your answers to marked questions are encrypted on this device before they're sent.";
const ENCRYPTED_NOTE = "Encrypted. Only the form's team can read this answer.";
export function PublicFormRuntime({
  formId,
  formVersionId,
  compiled: baseCompiled,
  variant,
  savesProgress = true,
  recovery = null,
  phoneCountryRule = null,
  repeatQuestionId,
  embedded = false,
  test,
  invite,
  inmail,
  pdfNote,
  privacyLine,
  resumeLinks = false,
  resume = null,
  madeWith = null,
  limitCounts = null,
  serverScores = false,
  schedulingAllowed = false,
  leadChecksPro = false,
  languages = [],
  initialLanguage = "en",
  experimentId,
  known,
  lookup,
  captchaSiteKey,
  ordersCharged = true,
  kiosk = false,
  lookOnly = false,
  onCompleted,
  meta = null,
  unavailableEmbeds = [],
  htmlBlocks = null,
  afterSubmitCode = null,
  sheetPrefill = null,
  quizTimer = null,
  extraLink: extraLinkInfo = null,
  rewards = null,
  chat = null,
  encryption = null,
}: {
  /** Points, badges and a reward game at the end (P3 spec 58). */
  rewards?: {
    points: PointsConfig | null;
    game: { kind: GameKind; ageCheck: boolean } | null;
  } | null;
  /** AI chat-agent forms (P3 spec 51): the form opens as a chat with
   * this agent; null for the classic form. Decided on the server (plan,
   * credits, the form's settings) for this visit. */
  chat?: { agentName: string; initials: string } | null;
  /** Encrypted forms (P3 spec 38): the form's public key and the
   * questions this browser encrypts before sending. */
  encryption?: RuntimeEncryption | null;
  /** A timed quiz (P3 spec 49), when the plan includes the timer. The
   * schema the browser gets has no right answers, so the server says. */
  quizTimer?: QuizTimer | null;
  /** The extra-time link in the address, as the server found it. */
  extraLink?: ExtraLinkState | null;
  /** Prefill from a sheet (P2 spec 11): where the link's key is. Null:
   * the form has none. */
  sheetPrefill?: { from: "signed" | "param" | "hidden"; name: string } | null;
  /** HTML blocks show (P2 spec 7), from `origin` when they've been moved
   * off the form's own address. Null: they don't. */
  htmlBlocks?: { origin: string | null } | null;
  /** The owner's after-submit code (P2 spec 7, custom domains only). */
  afterSubmitCode?: string | null;
  /** A look-only preview (the WordPress block's editor preview, P1 spec
   * 6): counts no view and sends no step analytics. The editor shows it
   * where it can't be clicked, so nothing is answered either. */
  lookOnly?: boolean;
  /** Meta Conversions API (Formflow features, stage 3): the consent line
   * and the events the pixel shares ids with the server for. */
  meta?: MetaRuntime | null;
  /** Linked posts that aren't there any more (P1 spec 13). */
  unavailableEmbeds?: string[];
  /** False when the form's Products orders aren't charged (FC4-08). */
  ordersCharged?: boolean;
  /** Kiosk mode (F-15): nothing is kept in this browser between people
   * (no resume, no finish later), and the response isn't tied to the
   * device's visitor id. */
  kiosk?: boolean;
  /** Told when a submit succeeds — the kiosk starts over after it. */
  onCompleted?: () => void;
  /** Set when the form requires a CAPTCHA to submit (F-26). */
  captchaSiteKey?: string;
  /** External data (phase 24): the questions that trigger a lookup and
   * the URL fields lookups fill. */
  lookup?: { triggers: string[]; fields: string[] };
  /** Answers this visitor already gave to "ask once" questions
   * (progressive profiling), by question id. */
  known?: Record<string, unknown>;
  /** The A/B test whose link served this form (P3.9). */
  experimentId?: string;
  /** The in-form variant this visitor is assigned (F-29); a resumed
   * response's own variant wins. */
  variant?: { testId?: string; id: string };
  /** Languages the respondent can choose (P2.21), default first. */
  languages?: { code: string; name: string }[];
  initialLanguage?: string;
  /** Haikuform's badge and card, decided on the server from the plan
   * (growth flywheel v1); null for none. */
  madeWith?: MadeWith | null;
  /** Places left per limited option, read with the page (P2 spec 12). */
  limitCounts?: LimitCounts | null;
  /** The page isn't sent option points, but shows a score part-way:
   * ask the server for it (QA FC15-45). */
  serverScores?: boolean;
  /** From the plan: booking pages on endings (P2.16). */
  schedulingAllowed?: boolean;
  /** The workspace has the Pro lead checks (P2 spec 5): mobile-only
   * numbers are checked here too (the server always checks). */
  leadChecksPro?: boolean;
  /** Creator setting: respondents can get a link to finish later (P2.8). */
  resumeLinks?: boolean;
  /** A resume link this page was opened with, already checked on the server. */
  resume?: ResumeResult | null;
  /** Rendered inside another site's iframe (Share → Embed). */
  embedded?: boolean;
  /** Opened from a test link (P3 spec 55). */
  test?: { token: string };
  /** Opened from a personal survey link (P3 spec 40): the contact's
   * answers, locks and hidden values, and the link's token for /start. */
  invite?: {
    token: string;
    answers: Record<string, unknown>;
    locked: string[];
    lockToken?: string;
    hidden: Record<string, string>;
  };
  /** "This form fills in …pdf" on a form made from a PDF (P3 spec 30). */
  pdfNote?: string;
  /** Lead enrichment (P3 spec 59): what's looked up, above Submit. */
  privacyLine?: string;
  /** An answer tapped in a survey email (P3 spec 41), and the banner
   * that says it was saved. */
  inmail?: { arrival: InmailArrival; notice: string };
  formId: string;
  formVersionId: string;
  compiled: CompiledFormV1;
  /** Creator setting: keep answers from respondents who don't finish. */
  savesProgress?: boolean;
  /** Recovery emails (P3 spec 62): the notice or tickbox shown under the
   * email question once it holds an address. */
  recovery?: RecoveryRuntime | null;
  /** The country rule's countries when it checks phone numbers too: the
   * phone question offers only those (HF-115). */
  phoneCountryRule?: PhoneCountryRule | null;
  /** Duplicate blocking, "Same answer" (P1 spec 8): the matched
   * question, checked once they move past it. */
  repeatQuestionId?: string;
}) {
  const unavailableKey = unavailableEmbeds.join(" ");
  const embedState = useMemo(
    () => ({
      unavailable: new Set(unavailableKey ? unavailableKey.split(" ") : []),
      live: true,
    }),
    [unavailableKey],
  );
  // Encrypted forms (P3 spec 38): the questions encrypted here, and the
  // keys of files encrypted before upload (this tab's memory only).
  const [encryptedFiles] = useState(() => new Map<string, EncryptedFileMeta>());
  const encryptedQuestions = useMemo<EncryptedQuestions | null>(
    () =>
      encryption ? { ids: new Set(encryption.questionIds), files: encryptedFiles } : null,
    [encryption, encryptedFiles],
  );
  /** Encrypted answers are never saved before submit. */
  function savable(answers: AnswerMap): AnswerMap {
    if (!encryption) return answers;
    const out = { ...answers };
    for (const id of encryption.questionIds) delete out[id];
    return out;
  }
  // HTML blocks (P2 spec 7): each is sent only the answers it lists.
  const answersStore = useMemo(createAnswersStore, []);
  const blockFrames = useMemo(
    () => ({
      src: (blockId: string) =>
        htmlBlocks
          ? `${htmlBlocks.origin ?? ""}${publishedBlockPath(formVersionId, blockId)}`
          : null,
      answers: answersStore,
    }),
    [htmlBlocks, formVersionId, answersStore],
  );
  // In-form variant (F-29): the assigned arm, until a resumed response
  // says which arm it was served.
  const [activeVariant, setActiveVariant] = useState(variant);
  const compiled = useMemo(
    () =>
      activeVariant && activeVariant.id !== ORIGINAL
        ? compileFormSchema(applyVariant(baseCompiled.schema, activeVariant.id))
        : baseCompiled,
    [baseCompiled, activeVariant],
  );
  // undefined = still checking this browser for a session to resume.
  const [resumed, setResumed] = useState<StoredResponse | null | undefined>(undefined);
  // Opened from an answer tapped in a survey email (P3 spec 41): where
  // the form opens when there's no response yet, and whether the
  // answer went in (the banner says so).
  const [opening, setOpening] = useState<Progress | null>(null);
  const [arrived, setArrived] = useState(false);
  const tapRef = useRef<{ opening: Progress | null; arrived: boolean; saved: boolean }>({
    opening: null,
    arrived: false,
    saved: false,
  });
  // The form closed or filled up while open: the message to show.
  const [closedMessage, setClosedMessage] = useState<string | null>(null);
  // Sent before (P1 spec 8): the form's message, styled like an ending.
  const [repeatMessage, setRepeatMessage] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileHandle>(null);
  const limitsRef = useRef<LimitsState | null>(null);
  const sessionRef = useRef<StoredResponse | null>(null);
  // This browser's copy of an unfinished response, for picking up after
  // a refresh — none in a kiosk, where the next person mustn't see it.
  // A test link keeps its own copy, so a test is never picked up on the
  // live link, or the other way round (P3 spec 55).
  const testToken = test?.token;
  // A personal survey link keeps its own copy too: its response belongs
  // to that recipient (P3 spec 40).
  const inviteKey = invite ? `:i:${invite.token.slice(0, 12)}` : "";
  const store = useMemo(() => {
    const key = (id: string) => (testToken ? `${id}:test` : `${id}${inviteKey}`);
    return kiosk
      ? { read: () => null, write: () => {}, clear: () => {} }
      : {
          read: (id: string) => readStored(key(id)),
          // Never once submitted: a save finishing after the submit
          // wrote the finished response back, and a reload reopened it
          // (QA FC17-18).
          write: (id: string, value: StoredResponse) => {
            if (!submittedRef.current) writeStored(key(id), value);
          },
          clear: (id: string) => clearStored(key(id)),
        };
  }, [kiosk, testToken, inviteKey]);
  const progressRef = useRef<Progress>({
    answers: {},
    lastQuestionId: compiled.orderedQuestionIds[0] ?? "",
    history: [],
  });
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The in-flight save (if any), and whether newer changes arrived
  // while it was running and need their own save afterwards.
  const inFlightRef = useRef<Promise<void> | null>(null);
  const dirtyRef = useRef(false);
  // The last revision the server confirmed, so leaving the page can tell
  // whether anything is still unsaved.
  const savedRevisionRef = useRef(0);
  // Submitted: the response is done, and nothing may be saved (or kept
  // in this browser) for it any more.
  const submittedRef = useRef(false);
  const [paying, setPaying] = useState<{
    responseId: string;
    quote: Quote;
    payLater: string | null;
    resolve: (how: "paid" | "later" | { redirect: string }) => void;
  } | null>(null);
  const viewSentRef = useRef(false);
  // The Meta consent line (stage 3): unticked until they tick it.
  const [metaConsent, setMetaConsent] = useState(false);
  // Reward games (P3 spec 58): "I'm 18 or over", and the running points.
  const [ageOk, setAgeOk] = useState(false);
  const gameStore = useMemo(createGameProgressStore, []);
  const metaAllowed = !!meta && (!meta.askConsent || metaConsent);
  // Per-step analytics (Formflow features, stage 1): made on the first
  // step shown, so a closed or locked form never counts a session.
  const trackerRef = useRef<StepTracker | null>(null);
  // Refs survive React Strict Mode's mount → unmount → mount in dev, so
  // both runs share one localStorage read and one /start request.
  const resumeCheckRef = useRef<Promise<StoredResponse | null> | null>(null);
  const startPromiseRef = useRef<Promise<StoredResponse> | null>(null);
  const startFailedAtRef = useRef(0);
  // Read once: a resumed session keeps the values it started with.
  const [urlHidden] = useState<Record<string, string>>(() => ({
    ...(typeof window === "undefined" ? {} : hiddenFromUrl(compiled, lookup?.fields)),
    // The contact's values from a personal survey link win.
    ...(invite?.hidden ?? {}),
  }));

  // Answers the link fills in (F-28): read once, validated, still
  // editable. They win over saved answers when resuming (P1 spec 15).
  const [prefilled] = useState<AnswerMap>(() =>
    typeof window === "undefined"
      ? {}
      : prefillFromParams(
          compiled.schema.questions,
          new URLSearchParams(window.location.search),
        ),
  );
  // Sliders' starting positions from the link (P1 spec 4): placed, not
  // answered.
  const [sliderStarts] = useState<Record<string, number>>(() =>
    typeof window === "undefined"
      ? {}
      : sliderStartsFromParams(
          compiled.schema.questions,
          new URLSearchParams(window.location.search),
        ),
  );
  // The values have been read: take them out of the address bar so a
  // shared screen, a bookmark or the history doesn't keep them.
  useEffect(() => {
    const url = new URL(window.location.href);
    let changed = false;
    for (const question of compiled.schema.questions) {
      if (question.prefillKey && url.searchParams.has(question.prefillKey)) {
        url.searchParams.delete(question.prefillKey);
        changed = true;
      }
    }
    if (changed) window.history.replaceState(window.history.state, "", url);
  }, [compiled]);
  // Prefill from a sheet (P2 spec 11): one lookup as the form opens,
  // with the key from the link. Undefined while it runs (the form waits
  // at most ~3 seconds); null when there's nothing to fill.
  const [sheet, setSheet] = useState<SheetFill | null | undefined>(() =>
    // A personal survey link fills in what the send maps (P3 spec 40),
    // the same way a sheet lookup does, locks included.
    invite
      ? {
          status: "filled",
          answers: invite.answers,
          locked: invite.locked,
          ...(invite.lockToken ? { token: invite.lockToken } : {}),
        }
      : sheetPrefill
        ? undefined
        : null,
  );
  useEffect(() => {
    if (sheet !== undefined || !sheetPrefill) return;
    const key = sheetKey(sheetPrefill, urlHidden);
    // The key is personal data: out of the address bar once read.
    if (key && sheetPrefill.from !== "hidden") {
      const url = new URL(window.location.href);
      url.searchParams.delete(sheetPrefill.name);
      window.history.replaceState(window.history.state, "", url);
    }
    let live = true;
    // No key in the link: an ordinary visit, nothing to look up.
    const lookup: Promise<SheetFill | null> = !key
      ? Promise.resolve(null)
      : fetch("/api/responses/prefill", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            formId,
            ...(sheetPrefill.from === "signed" ? { pf: key } : {}),
            ...(sheetPrefill.from === "param"
              ? { params: { [sheetPrefill.name]: key } }
              : {}),
            ...(sheetPrefill.from === "hidden" ? { hidden: urlHidden } : {}),
          }),
          signal: AbortSignal.timeout(4000),
        })
          .then((res) => (res.ok ? (res.json() as Promise<SheetFill>) : null))
          .catch(() => null);
    void lookup.then((fill) => {
      if (live) setSheet(fill && (fill.status === "filled" || fill.stop) ? fill : null);
    });
    return () => {
      live = false;
    };
    // Once, as the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const sheetLocked = useMemo(() => new Set(sheet?.locked ?? []), [sheet]);
  const sheetNotes = useMemo(() => {
    const first = compiled.schema.questions.find(
      (q) => sheet?.answers?.[q.id] !== undefined,
    );
    return first
      ? { [first.id]: "We filled in what we know. Please check it." }
      : undefined;
  }, [compiled, sheet]);

  // Encrypted forms (P3 spec 38): each encrypted question says so.
  const encryptedNotes = useMemo(
    () =>
      encryption
        ? Object.fromEntries(encryption.questionIds.map((id) => [id, ENCRYPTED_NOTE]))
        : undefined,
    [encryption],
  );

  // A filled-in answer is shown, not skipped as a remembered one would be.
  const knownForRuntime = useMemo(() => {
    if (!known) return known;
    const rest = { ...known };
    for (const id of Object.keys(prefilled)) delete rest[id];
    for (const id of Object.keys(sheet?.answers ?? {})) delete rest[id];
    return rest;
  }, [known, prefilled, sheet]);

  // A new respondent's seed; a resumed session keeps the one it had.
  const [freshSeed] = useState(newSeed);
  // Chat or classic (P3 spec 51). The classic form is always one tap
  // away, and back to the chat from it while answers remain.
  const [style, setStyle] = useState<"chat" | "classic">(chat ? "chat" : "classic");
  const [classicKey, setClassicKey] = useState(0);
  const [chatStored, setChatStored] = useState<StoredChat | null | undefined>(undefined);
  const [chatResume, setChatResume] = useState<AnswerMap | undefined>(undefined);
  // The server said no chat for this visit (credits, plan): classic only.
  const [chatGone, setChatGone] = useState(false);
  // The respondent's language: the form's text is translated here, by
  // stable ids, so switching never touches answers or the path.
  const [language, setLanguage] = useState(initialLanguage);
  const languageRef = useRef(initialLanguage);
  languageRef.current = language;
  const shown = useMemo(
    () => ({
      ...compiled,
      schema: withSliderStarts(translateSchema(compiled.schema, language), sliderStarts),
    }),
    [compiled, language, sliderStarts],
  );

  const theme = compiled.schema.theme;

  // File names chosen in this visit, shared by the chat and the classic
  // form, so switching shows the file's own name (HF-119).
  const [pageUploadNames] = useState(() => new Map<string, string>());
  const ensureSessionRef = useRef(ensureSession);
  ensureSessionRef.current = ensureSession;

  // Quiz timer (P3 spec 49). An extra-time link's token is read once and
  // taken out of the address bar.
  const [extraLink] = useState<string | null>(() => {
    if (typeof window === "undefined" || !quizTimer) return null;
    const value = new URLSearchParams(window.location.search).get("xt");
    return value && /^[A-Za-z0-9_-]{20,64}$/.test(value) ? value : null;
  });
  useEffect(() => {
    if (!extraLink) return;
    // A link is for a new attempt: an old one kept in this browser (say
    // one whose time ran out) doesn't stand in its way (HF-116).
    store.clear(formId);
    const url = new URL(window.location.href);
    url.searchParams.delete("xt");
    window.history.replaceState(window.history.state, "", url);
  }, [extraLink, store, formId]);
  const showRepeatRef = useRef<(message: string) => void>(() => {});
  showRepeatRef.current = (message) => showRepeat(message);
  const flushNowRef = useRef<() => Promise<void>>(async () => {});
  flushNowRef.current = () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    if (!sessionRef.current) return Promise.resolve();
    updateSession(progressRef.current);
    dirtyRef.current = true;
    return flushSaves();
  };
  const quizCalls = useMemo(
    () => ({
      responseId: () => sessionRef.current?.responseId ?? null,
      ensureResponse: () =>
        ensureSessionRef.current({ force: true }).then((s) => s.responseId),
      flush: () => flushNowRef.current(),
      onFinished: () => {
        submittedRef.current = true;
        store.clear(formId);
      },
      onRepeat: (message: string) => showRepeatRef.current(message),
    }),
    [store, formId],
  );
  const quiz = useQuizTimer({
    formId,
    timer: quizTimer,
    schema: shown.schema,
    linkToken: extraLink,
    linkInfo: extraLinkInfo,
    ...quizCalls,
  });
  const quizRef = useRef(quiz);
  quizRef.current = quiz;

  // External data (phase 24): values the server looked up for this
  // response, layered over the URL's. Needs a saved response, so — like
  // follow-ups — only on forms that save answers as they're given.
  const afterSubmitRanRef = useRef(false);
  const [lookupValues, setLookupValues] = useState<Record<string, string>>({});
  const shownHidden = useMemo(
    () => ({ ...(resumed?.hidden ?? urlHidden), ...lookupValues }),
    [resumed, urlHidden, lookupValues],
  );
  // What a chat's first question and count are worked out from.
  const chatOptions = useMemo(
    () => ({ hidden: shownHidden, seed: resumed?.seed ?? freshSeed }),
    [shownHidden, resumed, freshSeed],
  );
  const scores = useMemo(() => {
    if (!serverScores) return undefined;
    return async (answers: AnswerMap, path: string[]) => {
      const session = await ensureSessionRef.current();
      const res = await fetch(`/api/responses/${session.responseId}/scores`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers, path }),
      });
      if (!res.ok) return null;
      const { variables } = (await res.json()) as { variables: Record<string, Value> };
      return variables ?? null;
    };
  }, [serverScores]);
  // Lead checks (P2 spec 5): run when a field is left and on Next.
  const leadChecker = useMemo(
    () =>
      createLeadChecker({ formId: lookOnly ? undefined : formId, pro: leadChecksPro }),
    [formId, lookOnly, leadChecksPro],
  );
  const [consentTicks] = useState(consentTickRecorder);
  const hasConsentQuestion = useMemo(
    () => compiled.schema.questions.some(isConsentQuestion),
    [compiled],
  );
  const lookups = useMemo(() => {
    if (!lookup?.triggers.length || !savesProgress) return undefined;
    return {
      triggers: new Set(lookup.triggers),
      run: async (questionId: string, answers: AnswerMap) => {
        const session = await ensureSessionRef.current();
        const res = await fetch(`/api/responses/${session.responseId}/lookup`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ questionId, answers }),
        });
        if (!res.ok) return;
        const { values } = (await res.json()) as { values: Record<string, string> };
        if (!values || Object.keys(values).length === 0) return;
        setLookupValues((prev) => ({ ...prev, ...values }));
        // Kept with the session so a refresh has them too.
        const current = sessionRef.current;
        if (current) {
          sessionRef.current = { ...current, hidden: { ...current.hidden, ...values } };
          if (savesProgress) store.write(formId, sessionRef.current);
        }
      },
    };
  }, [lookup, savesProgress, formId, store]);

  // AI follow-ups (P3.7): only where the creator switched them on, and
  // only when answers are saved as they're given — a form that keeps
  // nothing until submit sends nothing early either.
  const followUps = useMemo(() => {
    const wanted = compiled.schema.questions.some(
      (q) => q.type === "long_text" && q.settings.aiFollowUp,
    );
    if (!wanted || !savesProgress) return undefined;
    const call = async (method: "POST" | "PUT", body: unknown) => {
      const { responseId } = await ensureSessionRef.current();
      return fetch(`/api/responses/${responseId}/follow-up`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    };
    return {
      ask: async (questionId: string, answer: string) => {
        const res = await call("POST", { questionId, answer });
        if (!res.ok) return null;
        return ((await res.json()) as { question: string | null }).question;
      },
      reply: async (questionId: string, reply: string) => {
        await call("PUT", { questionId, reply });
      },
    };
  }, [compiled, savesProgress]);

  useEffect(() => () => trackerRef.current?.dispose(), []);

  // One view per page load, sent by the page itself (embeds included).
  useEffect(() => {
    // A test (P3 spec 55) isn't a view.
    if (viewSentRef.current || lookOnly || testToken) return;
    viewSentRef.current = true;
    const body = JSON.stringify({ formId, embedded });
    try {
      if (navigator.sendBeacon?.("/api/responses/view", body)) return;
    } catch {
      // fall through to fetch
    }
    void fetch("/api/responses/view", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body,
    }).catch(() => undefined);
  }, [formId, embedded, lookOnly, testToken]);

  // Leaving the page (closing the tab, navigating away, switching apps on
  // a phone): send whatever hasn't been saved yet, in a request the
  // browser finishes after the page is gone. The debounced save would
  // otherwise be dropped, losing the last answer.
  useEffect(() => {
    if (!savesProgress) return;
    function saveBeforeLeaving() {
      if (submittedRef.current) return;
      const pending = saveTimerRef.current !== null || dirtyRef.current;
      const session = sessionRef.current;
      if (!session || (!pending && session.revision <= savedRevisionRef.current)) return;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      dirtyRef.current = false;
      // Bypasses the one-at-a-time queue on purpose: a save still in the
      // air may be cut off with the page. This one claims a newer
      // revision, so whichever arrives second is the stale one.
      const claimed = updateSession({
        ...progressRef.current,
        revision: session.revision + 1,
      });
      if (!claimed) return;
      void fetch(`/api/responses/${claimed.responseId}/answers`, {
        method: "PATCH",
        headers: quizHeaders(),
        keepalive: true,
        body: JSON.stringify({
          clientRevision: claimed.revision,
          lastQuestionId: claimed.lastQuestionId,
          answers: savable(claimed.answers),
        }),
      }).catch(() => undefined);
    }
    const onVisibility = () => {
      if (document.visibilityState === "hidden") saveBeforeLeaving();
    };
    window.addEventListener("pagehide", saveBeforeLeaving);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", saveBeforeLeaving);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // updateSession only reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savesProgress, formId]);

  // The page behind the form takes the theme's colour, so a frame (or a
  // window) taller than the form shows no band of the app's own colour.
  useEffect(() => {
    const targets = [document.documentElement, document.body];
    const before = targets.map((el) => el.style.backgroundColor);
    targets.forEach((el) => (el.style.backgroundColor = theme.backgroundColor));
    return () => targets.forEach((el, i) => (el.style.backgroundColor = before[i]));
  }, [theme.backgroundColor]);

  // Embedded: tell the host page how tall the form is, on load and on
  // every change (each step, errors, follow-ups), so its iframe grows and
  // shrinks to fit. Measured on the form itself: the document's scroll
  // height can never be smaller than the iframe, so it only ever grew.
  const frameRef = useRef<HTMLDivElement | null>(null);
  const ready = resumed !== undefined;
  useEffect(() => {
    const frame = frameRef.current;
    if (!embedded || !ready || !frame || window.parent === window) return;
    // Under every name: snippets pasted before the rename listen for
    // "formcraft:height", and the white-label script (P1 spec 3) for
    // "form:height".
    const report = () => {
      const height = Math.ceil(frame.getBoundingClientRect().height);
      for (const type of ["haikuform:height", "formcraft:height", "form:height"]) {
        window.parent.postMessage({ type, formId, height }, "*");
      }
    };
    const observer = new ResizeObserver(report);
    observer.observe(frame);
    report();
    return () => observer.disconnect();
  }, [embedded, formId, ready]);

  // Embedded in an overlay (F-24): Escape inside the form closes it. The
  // host page can't hear keys pressed in the frame, so the form says so;
  // the SDK only acts on it from the frame it opened.
  useEffect(() => {
    if (!embedded || window.parent === window) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        for (const type of ["haikuform:escape", "form:escape"]) {
          window.parent.postMessage({ type, formId }, "*");
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [embedded, formId]);

  useEffect(() => {
    let cancelled = false;
    if (!resumeCheckRef.current && resume) {
      // The link's token shouldn't linger in the address bar, history or
      // a later page's referrer.
      const url = new URL(window.location.href);
      url.searchParams.delete("resume");
      window.history.replaceState(null, "", url);
    }
    if (!resumeCheckRef.current && resume?.ok) {
      const { writeSecret, ...resumed } = resume.response;
      const fromLink: StoredResponse = {
        ...resumed,
        idempotencyKey: crypto.randomUUID(),
      };
      if (savesProgress) store.write(formId, fromLink);
      // This browser didn't start the response: claim its write secret
      // (a cookie) before anything is saved to it (QA FC4-14).
      resumeCheckRef.current = (
        writeSecret
          ? fetch(`/api/responses/${resumed.responseId}/claim`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ secret: writeSecret }),
            }).catch(() => undefined)
          : Promise.resolve()
      ).then(() => fromLink);
    }
    if (!resumeCheckRef.current && resume && !resume.ok) {
      // A link that no longer works starts fresh, as its note says —
      // including over this browser's copy of that same response.
      store.clear(formId);
      resumeCheckRef.current = Promise.resolve(null);
    }
    const tap = inmail && !("invalid" in inmail.arrival) ? inmail.arrival : null;
    if (!resumeCheckRef.current && tap && invite) {
      // A personal link: the server saves the answer on the recipient's
      // one response, once this page is on screen (P3 spec 41).
      resumeCheckRef.current = whenVisible()
        .then(() =>
          fetch("/api/surveys/inmail", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              token: invite.token,
              value: tap.index,
              seed: freshSeed,
            }),
          }),
        )
        .then(async (res) => {
          const body = await res.json().catch(() => null);
          if (!res.ok) {
            if (res.status === 409 || res.status === 410)
              setClosedMessage(body?.error?.message ?? "This survey has closed.");
            return null;
          }
          const data = body as {
            responseId: string;
            formVersionId: string;
            revision: number;
            answers: AnswerMap;
            nextQuestionId: string;
          };
          const kept = savesProgress ? store.read(formId) : null;
          const same = kept?.responseId === data.responseId ? kept : null;
          const session: StoredResponse = {
            responseId: data.responseId,
            formVersionId: data.formVersionId,
            idempotencyKey: same?.idempotencyKey ?? crypto.randomUUID(),
            revision: Math.max(data.revision, same?.revision ?? 0),
            answers: { ...data.answers, ...same?.answers, [tap.questionId]: tap.answer },
            lastQuestionId: data.nextQuestionId,
            history: data.nextQuestionId === tap.questionId ? [] : [tap.questionId],
            hidden: urlHidden,
            seed: same?.seed ?? freshSeed,
          };
          if (savesProgress) store.write(formId, session);
          tapRef.current.arrived = true;
          return session;
        })
        .catch(() => null);
    }
    if (!resumeCheckRef.current) {
      const existing = savesProgress ? store.read(formId) : null;
      // A response started against an older published version can't be
      // continued on the new one — its question ids may not exist.
      const resumable =
        existing &&
        (existing.formVersionId === undefined || existing.formVersionId === formVersionId)
          ? { ...existing, history: existing.history ?? [] }
          : null;
      resumeCheckRef.current = Promise.resolve(resumable);
      if (tap && !invite) {
        // Copied HTML in the owner's own email tool (P3 spec 41): the
        // answer goes in like any other, saved once the page is on
        // screen (below), so link scanners create nothing.
        resumeCheckRef.current = resumeCheckRef.current.then((existing) => {
          const answers = { ...existing?.answers, [tap.questionId]: tap.answer };
          const next = evaluateNextStep(
            compiled,
            tap.questionId,
            answers,
            new Set([tap.questionId]),
            { hidden: existing?.hidden ?? urlHidden, seed: existing?.seed ?? freshSeed },
          );
          const progress: Progress =
            next.type === "question"
              ? { answers, lastQuestionId: next.questionId, history: [tap.questionId] }
              : { answers, lastQuestionId: tap.questionId, history: [] };
          tapRef.current = { opening: progress, arrived: true, saved: false };
          return existing ? { ...existing, ...progress } : null;
        });
      }
    }
    void resumeCheckRef.current.then((existing) => {
      if (cancelled) return;
      sessionRef.current = existing;
      if (existing?.variant) {
        setActiveVariant({ testId: existing.variantTestId, id: existing.variant });
      }
      if (existing) {
        progressRef.current = {
          answers: existing.answers,
          lastQuestionId: existing.lastQuestionId,
          history: existing.history,
        };
      }
      setResumed(existing);
      // A chat this browser had open on this same response (P3 spec 51).
      const storedChat = chat ? readStoredChat(formId) : null;
      setChatStored(
        storedChat && existing && storedChat.responseId === existing.responseId
          ? storedChat
          : null,
      );
      const tapped = tapRef.current;
      setArrived(tapped.arrived);
      if (!existing) setOpening(tapped.opening);
      if (tapped.opening && !tapped.saved) {
        tapped.saved = true;
        const progress = tapped.opening;
        void whenVisible().then(() =>
          handleAnswerChange(progress.answers, progress.lastQuestionId, progress.history),
        );
      }
    });
    return () => {
      cancelled = true;
    };
    // The tapped answer (P3 spec 41) is read once, with the values the
    // session starts with; the promise above runs a single time anyway.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formId, formVersionId, savesProgress, resume, store]);

  /** A timed quiz's saves say which window they come from. */
  function quizHeaders(): Record<string, string> {
    const tab = quizRef.current.tab;
    return {
      "Content-Type": "application/json",
      ...(tab ? { "X-Quiz-Tab": tab } : {}),
    };
  }

  /**
   * "Start over" (bug list HF-55): forget this response first, so the
   * save that runs as the page unloads has nothing to write back, then
   * clear the saved copy, drop any values the link filled in and open
   * the first screen.
   */
  function startOver() {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    dirtyRef.current = false;
    sessionRef.current = null;
    store.clear(formId);
    const url = new URL(window.location.href);
    for (const question of compiled.schema.questions) {
      if (question.prefillKey) url.searchParams.delete(question.prefillKey);
    }
    window.history.replaceState(null, "", url);
    window.location.reload();
  }

  function updateSession(patch: Partial<StoredResponse>) {
    const current = sessionRef.current;
    if (!current) return null;
    const updated = { ...current, ...patch };
    sessionRef.current = updated;
    if (savesProgress) store.write(formId, updated);
    return updated;
  }

  /** The response row, created on first need and shared by everyone
   * who asks while it's being created. A failed start is retried on the
   * next call. */
  function ensureSession(options?: { force?: boolean }): Promise<StoredResponse> {
    if (sessionRef.current) return Promise.resolve(sessionRef.current);
    // After a failure, don't re-ask on every answer (that would hammer a
    // struggling server and eat the rate limit). Submitting always tries.
    if (
      !options?.force &&
      !startPromiseRef.current &&
      Date.now() - startFailedAtRef.current < START_RETRY_COOLDOWN_MS
    ) {
      return Promise.reject(new Error("start recently failed"));
    }
    if (!startPromiseRef.current) {
      startPromiseRef.current = startSession(
        formId,
        urlHidden,
        freshSeed,
        languageRef.current,
        experimentId,
        kiosk,
        activeVariant,
        testToken,
        invite?.token,
      ).then(
        (data) => {
          const fresh: StoredResponse = {
            responseId: data.responseId,
            formVersionId: data.formVersionId,
            idempotencyKey: crypto.randomUUID(),
            revision: 0,
            hidden: urlHidden,
            seed: freshSeed,
            ...(activeVariant?.testId
              ? { variant: activeVariant.id, variantTestId: activeVariant.testId }
              : {}),
            ...progressRef.current,
          };
          sessionRef.current = fresh;
          if (savesProgress) store.write(formId, fresh);
          pixel("start");
          return fresh;
        },
        (error: unknown) => {
          startPromiseRef.current = null;
          startFailedAtRef.current = Date.now();
          if (error instanceof FormClosedSignal)
            setClosedMessage(error.respondentMessage);
          // The page asks for the password again.
          if (error instanceof FormLockedSignal) window.location.reload();
          throw error;
        },
      );
    }
    return startPromiseRef.current;
  }

  // Recovery emails (P3 spec 62): agreeing is moving on past the notice,
  // or ticking the box. The server records what it would show here.
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [recoveryTicked, setRecoveryTicked] = useState(false);
  const recoveryTickedRef = useRef(false);
  const recoveryPostedRef = useRef<string | null>(null);
  function noteRecovery(answers: AnswerMap, currentQuestionId: string | null) {
    if (!recovery || !savesProgress || lookOnly) return;
    const value = answers[recovery.questionId];
    const email = typeof value === "string" ? value.trim() : "";
    setRecoveryEmail(email);
    if (!EMAIL_PATTERN.test(email)) return;
    const agreed =
      recovery.kind === "notice"
        ? currentQuestionId !== recovery.questionId
        : recoveryTickedRef.current;
    if (!agreed || recoveryPostedRef.current === email) return;
    recoveryPostedRef.current = email;
    void ensureSession()
      .then((s) =>
        fetch(`/api/responses/${s.responseId}/recovery`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, kind: recovery.kind }),
        }),
      )
      .then((res) => {
        if (!res.ok) recoveryPostedRef.current = null;
      })
      .catch(() => {
        recoveryPostedRef.current = null;
      });
  }
  function tickRecovery(on: boolean) {
    recoveryTickedRef.current = on;
    setRecoveryTicked(on);
    if (on) {
      noteRecovery(progressRef.current.answers, null);
      return;
    }
    recoveryPostedRef.current = null;
    const id = sessionRef.current?.responseId;
    if (id)
      void fetch(`/api/responses/${id}/recovery`, { method: "DELETE" }).catch(
        () => undefined,
      );
  }
  const recoveryAddons =
    recovery && savesProgress && EMAIL_PATTERN.test(recoveryEmail)
      ? {
          [recovery.questionId]:
            recovery.kind === "notice" ? (
              <p className="text-[13px] text-(--st-muted)" data-testid="recovery-notice">
                {recovery.text}
              </p>
            ) : (
              <label
                className="flex cursor-pointer items-start gap-2 text-[13px] text-(--st-muted)"
                data-testid="recovery-tickbox"
              >
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-current"
                  checked={recoveryTicked}
                  onChange={(e) => tickRecovery(e.target.checked)}
                />
                <span>{recovery.text}</span>
              </label>
            ),
        }
      : undefined;

  function handleAnswerChange(
    answers: AnswerMap,
    currentQuestionId: string,
    history: string[],
  ) {
    noteRecovery(answers, currentQuestionId);
    if (blockAnswerIds.size > 0) answersStore.set(blockAnswers(answers));
    if (rewards?.points) gameStore.set({ answers, history });
    const changed = compiled.schema.questions.find((q) => q.id === currentQuestionId);
    if (changed && isConsentQuestion(changed)) {
      consentTicks.note(changed, answers[currentQuestionId]);
    }
    // Moving to another question saves straight away; typing within one
    // waits for a pause.
    const movedOn = currentQuestionId !== progressRef.current.lastQuestionId;
    progressRef.current = { answers, lastQuestionId: currentQuestionId, history };
    ensureSession().then(
      () => {
        updateSession(progressRef.current);
        if (!savesProgress) return;
        dirtyRef.current = true;
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        if (movedOn) {
          void flushSaves();
          return;
        }
        saveTimerRef.current = setTimeout(() => {
          saveTimerRef.current = null;
          void flushSaves();
        }, AUTOSAVE_DEBOUNCE_MS);
      },
      () => {
        // Offline for now — the next change (or the submit) tries again.
      },
    );
  }

  /** Saves until nothing is dirty, one request at a time. */
  function flushSaves(): Promise<void> {
    if (inFlightRef.current) return inFlightRef.current;
    const run = (async () => {
      while (dirtyRef.current) {
        dirtyRef.current = false;
        await saveLatest();
      }
    })().finally(() => {
      inFlightRef.current = null;
    });
    inFlightRef.current = run;
    return run;
  }

  async function saveLatest(retriesLeft = 2): Promise<void> {
    const current = sessionRef.current;
    if (!current) return;
    // Claim the revision before sending so no other request reuses it.
    const claimed = updateSession({ revision: current.revision + 1 });
    if (!claimed) return;

    try {
      const res = await fetch(`/api/responses/${claimed.responseId}/answers`, {
        method: "PATCH",
        headers: quizHeaders(),
        body: JSON.stringify({
          clientRevision: claimed.revision,
          lastQuestionId: claimed.lastQuestionId,
          answers: savable(claimed.answers),
        }),
      });

      if (res.status === 409 && retriesLeft > 0) {
        const body = (await res.json().catch(() => null)) as {
          currentRevision?: number;
          error?: { code?: string };
        } | null;
        // Already submitted (in another tab): nothing left to save.
        if (body?.error?.code === "already_submitted") return;
        // A timed quiz (P3 spec 49): the server's clock said no. Nothing
        // to retry; the timer acts on it.
        const code = body?.error?.code ?? "";
        if (/^(quiz_time_over|question_time_over|quiz_moved)$/.test(code)) {
          quizRef.current.refused(code);
          return;
        }
        // The server already holds a newer revision (e.g. this response
        // is open in another tab). Jump past it and save again — these
        // are the respondent's own answers either way.
        const serverRevision = body?.currentRevision ?? claimed.revision;
        updateSession({
          revision: Math.max(sessionRef.current?.revision ?? 0, serverRevision),
        });
        await saveLatest(retriesLeft - 1);
        return;
      }
      if (res.ok) {
        savedRevisionRef.current = Math.max(savedRevisionRef.current, claimed.revision);
      }
      if (res.status === 410) {
        // The form closed meanwhile; there's nothing left to save to.
        setClosedMessage(await closedMessageOf(res));
        return;
      }
      if (res.status === 404) {
        // The response itself is gone — nothing to continue.
        store.clear(formId);
        return;
      }
      if (!res.ok) dirtyRef.current = true; // retried on the next change / submit
    } catch {
      // Network hiccup — keep it dirty so the next save/submit carries it.
      dirtyRef.current = true;
    }
  }

  // The answers HTML blocks are sent, as text: only those a block lists
  // and may have (never payments, files, signatures or private answers).
  const blockAnswerIds = useMemo(() => {
    const ids = new Set<string>();
    for (const holder of [...compiled.schema.questions, ...compiled.schema.endings]) {
      for (const block of holder.blocks ?? []) {
        if (block.kind === "html") block.answersIn.forEach((id) => ids.add(id));
      }
    }
    return ids;
  }, [compiled.schema]);
  function blockAnswers(answers: AnswerMap): Record<string, string> {
    const out: Record<string, string> = {};
    for (const q of compiled.schema.questions) {
      if (!blockAnswerIds.has(q.id) || !passableQuestion(q)) continue;
      const text = formatAnswerValue(q, answers[q.id]);
      if (text) out[q.id] = text.slice(0, 2000);
    }
    return out;
  }

  /** A finished submit runs the owner's after-submit code once (P2 spec
   * 7), unless the ending sends them elsewhere. */
  async function completeAndRunCode(answers: AnswerMap): Promise<CompleteOutcome> {
    const outcome = await handleComplete(answers);
    if (
      afterSubmitCode &&
      outcome.ok &&
      !outcome.redirecting &&
      outcome.responseId &&
      !afterSubmitRanRef.current
    ) {
      afterSubmitRanRef.current = true;
      runAfterSubmit(
        afterSubmitCode,
        { id: outcome.responseId, formId, hiddenFields: shownHidden },
        pageNonce(),
      );
    }
    return outcome;
  }

  /** Sent: the kiosk's callback, and in an embed, the page around it
   * (an exit popup stops showing there, P3 spec 52). The SDK only acts on
   * it from a frame it made, on this app's origin. */
  function reportCompleted() {
    if (embedded && window.parent !== window) {
      for (const type of ["haikuform:submitted", "form:submitted"]) {
        window.parent.postMessage({ type, formId }, "*");
      }
    }
    onCompleted?.();
  }

  /** Stored calculations that read an encrypted answer, worked out here
   * (the server can't), to travel inside the envelope. */
  function sealedCalculations(answers: AnswerMap): Record<string, number> {
    if (!encryption?.calculations.length) return {};
    try {
      const walk = walkForm(compiled, answers, {
        hidden: urlHidden,
        seed: resumed?.seed ?? freshSeed,
        now: new Date(),
      });
      return Object.fromEntries(
        Object.entries(storedCalculations(compiled.schema, walk.calculations)).filter(
          ([name]) => encryption.calculations.includes(name),
        ),
      );
    } catch {
      return {};
    }
  }

  async function handleComplete(answers: AnswerMap): Promise<CompleteOutcome> {
    progressRef.current = { ...progressRef.current, answers };
    let session: StoredResponse;
    try {
      session = await ensureSession({ force: true });
    } catch {
      return {
        ok: false,
        message: "Couldn't reach the server — check your connection and try again.",
      };
    }
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    // Let any in-flight autosave land first; the submit carries every
    // answer itself, so pending (unsent) changes don't need their own save.
    dirtyRef.current = false;
    // At most a few seconds: a slow save held "Submitting…" for as long as
    // it took (QA FC15-58). The submit carries every answer, and a save
    // landing after it can't change a completed response.
    await Promise.race([
      inFlightRef.current?.catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 4_000)),
    ]);
    const current = updateSession({
      answers,
      revision: (sessionRef.current?.revision ?? session.revision) + 1,
    });
    if (!current) {
      return { ok: false, message: "Your session expired. Please refresh the page." };
    }

    // Not the answers on a page a rule hides now (P1 spec 9).
    const toSend = withoutHiddenPageAnswers(compiled, answers, {
      hidden: urlHidden,
      seed: resumed?.seed ?? freshSeed,
    });
    // Encrypted forms (P3 spec 38): encrypted answers (and stored
    // calculations that used them) leave this device only as ciphertext.
    let sealed: Awaited<ReturnType<typeof sealSubmission>> | null = null;
    if (encryption) {
      try {
        sealed = await sealSubmission(
          encryption,
          toSend,
          encryptedFiles,
          sealedCalculations(toSend),
        );
      } catch {
        return {
          ok: false,
          message: "This browser couldn't encrypt your answers. Try another browser.",
        };
      }
    }

    try {
      const res = await fetch(`/api/responses/${current.responseId}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientRevision: current.revision,
          lastQuestionId: current.lastQuestionId,
          answers: sealed ? sealed.plain : toSend,
          ...(sealed?.encryption ? { encryption: sealed.encryption } : {}),
          // Same key on every retry: a submit whose response was lost
          // in transit is recognised server-side, never duplicated.
          idempotencyKey: current.idempotencyKey,
          // The language they finished in (P2 spec 10).
          language: languageRef.current,
          // A timed quiz submitted at zero (P3 spec 49): believed only
          // if the server's clock agrees.
          ...(quizRef.current.autoRef.current ? { timeUp: true } : {}),
          // Locked answers from a sheet (P2 spec 11): the server keeps
          // the lookup's values whatever the answers say.
          ...(sheet?.token ? { prefillToken: sheet.token } : {}),
          // Spam trap (see FormRuntime): real respondents never fill it.
          trap: honeypotValue(),
          ...(rewards?.game?.ageCheck ? { rewardAgeOk: ageOk } : {}),
          captchaToken: turnstileRef.current?.token() ?? undefined,
          // Consent certificates (P2 spec 5): where the form is and when
          // each consent box was ticked. Only for forms with consent
          // questions; the server decides whether a certificate is kept.
          ...(hasConsentQuestion
            ? {
                consent: {
                  pageUrl: consentPageUrl(embedded),
                  ticks: consentTicks.ticks(),
                },
              }
            : {}),
          ...(meta
            ? {
                meta: {
                  ...metaSignals(),
                  consent: meta.askConsent ? metaConsent : undefined,
                },
              }
            : {}),
        }),
        // Never "Submitting…" for ever (QA FC15-58): give up and let them
        // press Submit again. The same idempotency key makes that safe.
        signal: AbortSignal.timeout(SUBMIT_TIMEOUT_MS),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          endingId: string;
          variables?: Record<string, Value>;
          payment?: { quote: Quote; payLater: string | null };
          paymentError?: string;
        } & EndingExtras;
        const extras: EndingExtras = {
          pollResults: data.pollResults,
          resultsLater: data.resultsLater,
          review: data.review,
          // Outcome quizzes (P3 spec 56): what the server scored.
          outcome: data.outcome,
          // Points, badges and the reward game (P3 spec 58), from the server.
          game: data.game && Array.isArray(data.game.badges) ? data.game : undefined,
          reward:
            data.reward && typeof data.reward.status === "string"
              ? data.reward
              : undefined,
          // Documents from the owner's templates (P3 spec 29).
          documents: Array.isArray(data.documents)
            ? data.documents.filter(
                (d) =>
                  typeof d?.id === "string" &&
                  /^[0-9a-f-]{36}$/.test(d.id) &&
                  typeof d.token === "string",
              )
            : undefined,
          // Where their approval stands (P3 spec 26).
          approvalStatus:
            typeof data.approvalStatus === "string" &&
            /^https?:\/\/[^\s]+\/a\/[A-Za-z0-9_-]{43}$/.test(data.approvalStatus)
              ? data.approvalStatus
              : undefined,
          // The document they sign first (P3 spec 28).
          signing:
            typeof data.signing === "string" &&
            /^https?:\/\/[^\s]+\/s\/[A-Za-z0-9_-]{43}\?from=ending$/.test(data.signing)
              ? data.signing
              : undefined,
          signingAlone: data.signingAlone === true ? true : undefined,
          // Their link to change their answers (P2 spec 6).
          editLink:
            data.editLink && /^https?:\/\//.test(data.editLink.url)
              ? data.editLink
              : undefined,
        };
        pixel(
          "submit",
          // With the server's event id, so Meta counts the Lead once; not
          // at all without consent (stage 3).
          meta
            ? metaAllowed && meta.submitEvent
              ? { eventId: `lead_${current.responseId}`, metaEvent: meta.submitEvent }
              : { meta: false }
            : undefined,
        );
        trackerRef.current?.end();
        gameStore.set({ done: true });
        // Submitted: nothing left for leaving the page to save.
        submittedRef.current = true;
        savedRevisionRef.current = current.revision;
        if (data.payment) {
          // Answers are saved; the payment step shows over the form, and
          // the ending follows once the server confirms payment (F-22) —
          // or when the respondent chooses to pay later.
          store.clear(formId);
          const responseId = current.responseId;
          const how = await new Promise<"paid" | "later" | { redirect: string }>(
            (resolve) =>
              setPaying({
                responseId,
                quote: data.payment!.quote,
                payLater: data.payment!.payLater,
                resolve,
              }),
          );
          setPaying(null);
          if (typeof how === "object") {
            window.location.assign(how.redirect);
            return { ok: true, endingId: data.endingId, redirecting: true };
          }
          reportCompleted();
          return {
            ok: true,
            endingId: data.endingId,
            responseId,
            variables: data.variables,
            extras,
          };
        }
        // Only now is the response durably complete — clearing earlier
        // would lose the respondent's answers if the submit failed.
        store.clear(formId);
        quizRef.current.submitted();
        reportCompleted();
        return {
          ok: true,
          endingId: data.endingId,
          responseId: current.responseId,
          variables: data.variables,
          extras,
        };
      }

      const body = (await res.json().catch(() => null)) as {
        error?: {
          code?: string;
          message?: string;
          endingId?: string;
          errors?: { questionId: string; message: string; field?: string }[];
        };
      } | null;
      // Already submitted (another tab, or a resume link opened after the
      // response was finished elsewhere): show its ending, not an error.
      if (res.status === 409 && body?.error?.code === "already_submitted") {
        submittedRef.current = true;
        store.clear(formId);
        quizRef.current.submitted();
        reportCompleted();
        return {
          ok: true,
          endingId: body.error.endingId ?? "",
          responseId: current.responseId,
        };
      }
      // An option filled up while they answered (P2 spec 12): back to
      // that question, marked Full; their other answers stay.
      if (res.status === 409 && body?.error?.code === "option_full") {
        const filled = (
          body.error as {
            filled?: { questionId: string; optionId: string; left: number }[];
          }
        ).filled;
        if (filled?.length) limitsRef.current?.markFilled(filled);
        return {
          ok: false,
          message: body.error.message ?? "That option just filled up.",
          errors: body.error.errors,
        };
      }
      // The same person sent it before (P1 spec 8): nothing was saved.
      if (res.status === 409 && body?.error?.code === "duplicate_response") {
        const message = body.error.message ?? "";
        showRepeat(message);
        return { ok: false, message };
      }
      if (res.status === 429) {
        return {
          ok: false,
          message: "Too many attempts. Please wait a moment and try again.",
        };
      }
      if (res.status === 410) {
        const message =
          body?.error?.message ?? "This form is no longer accepting responses.";
        setClosedMessage(message);
        return { ok: false, message };
      }
      if (res.status === 403 && body?.error?.code === "country_blocked") {
        const message = body.error.message ?? COUNTRY_BLOCKED;
        setClosedMessage(message);
        return { ok: false, message };
      }
      if (res.status === 403) {
        window.location.reload();
        return { ok: false, message: "Enter the form's password to continue." };
      }
      // A refused token can't be sent again; get a fresh check.
      if (body?.error?.code?.startsWith("captcha_")) turnstileRef.current?.reset();
      return {
        ok: false,
        message:
          body?.error?.message ?? "We couldn't submit your answers. Please try again.",
        errors: body?.error?.errors,
      };
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof DOMException && error.name === "TimeoutError"
            ? "This is taking longer than usual. Your answers are saved: press Submit again."
            : "Couldn't reach the server — check your connection and try again.",
      };
    }
  }

  async function finishLater(): Promise<
    { ok: true; url: string } | { ok: false; message: string }
  > {
    try {
      const session = await ensureSession({ force: true });
      // The link should open with everything answered so far.
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      dirtyRef.current = true;
      await flushSaves();
      const res = await fetch(`/api/responses/${session.responseId}/resume-link`, {
        method: "POST",
      });
      const body = (await res.json().catch(() => null)) as {
        path?: string;
        error?: { message?: string };
      } | null;
      if (!res.ok || !body?.path) {
        return {
          ok: false,
          message: body?.error?.message ?? "Couldn't make a link. Try again.",
        };
      }
      return { ok: true, url: new URL(body.path, window.location.origin).toString() };
    } catch {
      return { ok: false, message: "Couldn't reach the server. Try again." };
    }
  }

  /** "Same answer": a repeat learns as soon as they've given it. */
  async function checkRepeat(questionId: string) {
    const value = progressRef.current.answers[questionId];
    if (typeof value !== "string" && typeof value !== "number") return;
    try {
      const session = await ensureSession();
      const res = await fetch(`/api/responses/${session.responseId}/repeat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value }),
      });
      if (res.status !== 409) return;
      const body = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      showRepeat(body?.error?.message ?? "");
    } catch {
      // The submit checks again.
    }
  }

  function showRepeat(message: string) {
    submittedRef.current = true;
    trackerRef.current?.discard();
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    store.clear(formId);
    setRepeatMessage(message || "We already have your response. Thank you!");
  }

  function sendStepEvent(type: StepEventType, questionId: string) {
    if (lookOnly) return;
    if (type === "question_answered" && questionId === repeatQuestionId) {
      void checkRepeat(questionId);
    }
    // Nor are its steps part of drop-off (P3 spec 55).
    if (testToken) return;
    try {
      trackerRef.current ??= new StepTracker({
        formId,
        versionId: formVersionId,
        classic: compiled.schema.meta.layout === "classic",
        responseId: () => sessionRef.current?.responseId,
        answerable: new Set(
          compiled.schema.questions
            .filter((q) => !NON_ANSWERABLE_TYPES.has(q.type))
            .map((q) => q.id),
        ),
      });
      const tracker = trackerRef.current;
      if (type === "question_viewed") tracker.view(questionId);
      else if (type === "question_answered") tracker.answer(questionId);
      else tracker.skip(questionId);
    } catch {
      // Analytics never affects respondents.
    }
  }

  if (repeatMessage !== null) {
    return (
      <FormClosedScreen
        theme={theme}
        title={shown.schema.meta.title}
        message={repeatMessage}
        embedded={embedded}
        done
      />
    );
  }

  if (closedMessage !== null) {
    return (
      <FormClosedScreen
        theme={theme}
        title={shown.schema.meta.title}
        message={closedMessage}
        embedded={embedded}
      />
    );
  }

  if (sheet?.stop) {
    // No row matched and the owner chose to stop (P2 spec 11).
    return (
      <Stage theme={theme} className={embedded ? "min-h-[480px]" : "min-h-dvh"}>
        <p role="status" className="max-w-md px-6 text-center text-lg text-(--st-text)">
          {sheet.stop}
        </p>
      </Stage>
    );
  }

  if (resumed === undefined || sheet === undefined) {
    // Loading: the themed background plus a spinner (Part 6 §6.1).
    return (
      <Stage
        theme={theme}
        aria-busy="true"
        className={embedded ? "min-h-[480px]" : "min-h-dvh"}
      >
        <div
          role="status"
          className="flex flex-col items-center gap-3.5 text-(--st-primary-ink)"
        >
          <span className="size-9 animate-spin rounded-full border-[3px] border-current border-t-transparent" />
          <span className="text-sm text-(--st-muted)">Loading…</span>
        </div>
      </Stage>
    );
  }

  // AI chat-agent forms (P3 spec 51): the chat makes the response on its
  // first answer, like the classic form, and keeps it in step.
  const chatTransport: ChatTransport = {
    async start() {
      const session = await ensureSession({ force: true });
      const started = await chatCall(session.responseId, { action: "start" });
      if (started.ok && started.sessionId && started.token) {
        const stored = {
          responseId: session.responseId,
          sessionId: started.sessionId,
          token: started.token,
        };
        if (!kiosk) writeStoredChat(formId, stored);
        setChatStored(stored);
        return {
          ok: true,
          sessionId: started.sessionId,
          token: started.token,
          view: started.view,
        };
      }
      return started;
    },
    async act(chatSession, action: ChatAction) {
      const responseId = sessionRef.current?.responseId;
      if (!responseId)
        return { ok: false, code: "not_found", message: "Please reload the page." };
      return chatCall(responseId, { ...action, ...chatSession });
    },
  };

  /** Where the classic form picks up from the chat: the current
   * question, every answer, and the questions before it as history. */
  function keepChatProgress(view: ChatView) {
    const lastQuestionId =
      view.current ?? view.path.at(-1) ?? progressRef.current.lastQuestionId;
    const history = view.path.filter((id) => id !== lastQuestionId);
    progressRef.current = { answers: view.answers, lastQuestionId, history };
    updateSession({
      ...progressRef.current,
      ...(view.revision !== null
        ? { revision: Math.max(view.revision, sessionRef.current?.revision ?? 0) }
        : {}),
    });
  }

  function openClassic(view: ChatView | null) {
    if (view) keepChatProgress(view);
    else if (!chatStored) setChatGone(true);
    if (sessionRef.current) setResumed(sessionRef.current);
    setClassicKey((k) => k + 1);
    setStyle("classic");
  }

  function backToChat() {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    dirtyRef.current = true;
    void flushSaves();
    setChatResume(progressRef.current.answers);
    setStyle("chat");
  }

  const chatOn = !!chat && style === "chat" && chatStored !== undefined;

  // A timed quiz open in another window, or already submitted at zero.
  if (quiz.blocked) {
    return (
      <Stage theme={theme} className={embedded ? "min-h-[480px]" : "min-h-dvh"}>
        {quiz.blocked}
      </Stage>
    );
  }

  return (
    <OptionLimitsProvider
      formId={formId}
      initialCounts={limitCounts}
      controlsRef={limitsRef}
    >
      <OrdersChargedProvider value={ordersCharged}>
        <EmbedStateContext.Provider value={embedState}>
          <HtmlBlockContext.Provider value={blockFrames}>
            {/* Radix controls (radio groups, menus) follow the language's
          direction too; on their own they say ltr (QA FC15-50). */}
            <Direction.Provider
              dir={RTL_LANGUAGES.has(language as LanguageCode) ? "rtl" : "ltr"}
            >
              <div
                ref={frameRef}
                dir={RTL_LANGUAGES.has(language as LanguageCode) ? "rtl" : undefined}
                // No sideways scrolling in a right-to-left form.
                className="fc-custom-scope relative overflow-x-clip"
              >
                <FormCustomCss css={compiled.schema.theme.customCss} />
                {languages.length > 1 && (
                  <LanguagePicker
                    languages={languages}
                    value={language}
                    onChange={setLanguage}
                  />
                )}
                {captchaSiteKey && (
                  <Turnstile siteKey={captchaSiteKey} ref={turnstileRef} />
                )}
                {rewards?.points && !lookOnly && (
                  <PointsOverlay
                    config={rewards.points}
                    schema={compiled.schema}
                    store={gameStore}
                    primary={compiled.schema.theme.primaryColor}
                  />
                )}
                {paying && (
                  <PaymentStep
                    theme={theme}
                    embedded={embedded}
                    responseId={paying.responseId}
                    initialQuote={paying.quote}
                    payLaterUrl={kiosk ? null : paying.payLater}
                    onPaid={(paid) => {
                      if (meta?.purchase && metaAllowed) {
                        pixel("purchase", {
                          eventId: `pay_${paying.responseId}`,
                          value:
                            paid.amount /
                            (paid.currency.toLowerCase() === "jpy" ? 1 : 100),
                          currency: paid.currency.toUpperCase(),
                        });
                      }
                      paying.resolve("paid");
                    }}
                    onLater={() => paying.resolve("later")}
                    onRedirect={(url) => paying.resolve({ redirect: url })}
                  />
                )}
                <UploadNamesContext.Provider value={pageUploadNames}>
                  <EncryptedQuestionsContext.Provider value={encryptedQuestions}>
                    <LeadChecksContext.Provider value={leadChecker}>
                      <PhoneCountryRuleContext.Provider value={phoneCountryRule}>
                        <AddressLookupContext.Provider value={{ formId, language }}>
                          {chat && !chatOn && !chatGone && (
                            <button
                              type="button"
                              data-testid="back-to-chat"
                              onClick={backToChat}
                              className="fc-focus absolute top-3 right-4 z-[2] rounded-full border border-neutral-300 bg-white/90 px-3 py-1.5 text-[13px] font-semibold text-neutral-900 shadow-sm"
                            >
                              Switch back to the chat
                            </button>
                          )}
                          {chatOn ? (
                            // Dependent dropdowns load their choices in a
                            // chat card too (round-two retest).
                            <DependentChoicesProvider
                              formId={formId}
                              version={formVersionId}
                              test={test?.token ?? null}
                              schema={shown.schema}
                            >
                              <ChatRuntime
                                key={`chat-${classicKey}`}
                                compiled={shown}
                                engineOptions={chatOptions}
                                agentName={chat.agentName}
                                initials={chat.initials}
                                transport={chatTransport}
                                session={chatStored}
                                resumeAnswers={chatResume}
                                onView={keepChatProgress}
                                onSwitchToClassic={openClassic}
                                onSubmit={completeAndRunCode}
                                getResponseId={() =>
                                  ensureSession().then((s) => s.responseId)
                                }
                                className={embedded ? "h-[620px]" : "h-dvh"}
                              />
                            </DependentChoicesProvider>
                          ) : (
                            <FormRenderer
                              key={`classic-${classicKey}`}
                              compiled={shown}
                              choices={{
                                formId,
                                version: formVersionId,
                                test: test?.token ?? null,
                              }}
                              language={language}
                              // A value from the link wins over a saved partial answer, which
                              // wins over a default (P1 spec 15).
                              initialAnswers={
                                sheet
                                  ? {
                                      // From the sheet (P2 spec 11): editable ones
                                      // give way to what they already changed;
                                      // locked ones never do.
                                      ...sheet.answers,
                                      ...resumed?.answers,
                                      ...prefilled,
                                      ...lockedValues(sheet),
                                    }
                                  : resumed
                                    ? { ...resumed.answers, ...prefilled }
                                    : opening
                                      ? { ...prefilled, ...opening.answers }
                                      : Object.keys(prefilled).length
                                        ? prefilled
                                        : undefined
                              }
                              locked={sheetLocked.size ? sheetLocked : undefined}
                              lockedNote="From your records"
                              answerNotes={
                                encryptedNotes
                                  ? { ...encryptedNotes, ...sheetNotes }
                                  : sheetNotes
                              }
                              answerAddons={recoveryAddons}
                              initialQuestionId={
                                resumed?.lastQuestionId ?? opening?.lastQuestionId
                              }
                              initialHistory={resumed?.history ?? opening?.history}
                              welcomeBack={
                                !arrived && !!resumed && !!resumed.lastQuestionId
                              }
                              // Not for a resume link: that reopens the same answers anyway.
                              onStartOver={resume ? undefined : startOver}
                              hidden={shownHidden}
                              seed={resumed?.seed ?? freshSeed}
                              madeWith={lookOnly ? null : madeWith}
                              schedulingAllowed={schedulingAllowed}
                              redirectOnEnding
                              onAnswerChange={handleAnswerChange}
                              onComplete={completeAndRunCode}
                              getResponseId={() =>
                                ensureSession().then((s) => s.responseId)
                              }
                              savesProgress={savesProgress}
                              timer={quiz.runtime}
                              onStepEvent={sendStepEvent}
                              followUps={followUps}
                              known={resumed ? known : knownForRuntime}
                              lookups={lookups}
                              scores={scores}
                              onFinishLater={
                                resumeLinks && savesProgress && !kiosk
                                  ? finishLater
                                  : undefined
                              }
                              notice={
                                resume && !resume.ok
                                  ? RESUME_NOTICE[resume.reason]
                                  : inmail && (arrived || "invalid" in inmail.arrival)
                                    ? inmail.notice
                                    : (pdfNote ??
                                      (encryption ? ENCRYPTION_NOTICE : undefined))
                              }
                              noticeOnArrival={arrived}
                              submitNote={
                                meta?.askConsent ||
                                privacyLine ||
                                rewards?.game?.ageCheck ? (
                                  <>
                                    {meta?.askConsent && (
                                      <MetaConsentLine
                                        text={meta.consentText}
                                        privacyUrl={meta.privacyUrl}
                                        checked={metaConsent}
                                        onChange={setMetaConsent}
                                      />
                                    )}
                                    {privacyLine && (
                                      <p
                                        className="fc-enrichment-note max-w-[560px] text-[13px] leading-[1.45] text-(--st-muted)"
                                        data-testid="enrichment-privacy-line"
                                      >
                                        {privacyLine}
                                      </p>
                                    )}
                                    {rewards?.game?.ageCheck && (
                                      <RewardAgeLine
                                        checked={ageOk}
                                        onChange={setAgeOk}
                                      />
                                    )}
                                  </>
                                ) : undefined
                              }
                              // Embedded: natural height, reported to the host page so its
                              // iframe grows/shrinks to fit (full-viewport height would pin the
                              // iframe at whatever size it started with).
                              className={embedded ? "min-h-[480px]" : "min-h-dvh"}
                            />
                          )}
                        </AddressLookupContext.Provider>
                      </PhoneCountryRuleContext.Provider>
                    </LeadChecksContext.Provider>
                  </EncryptedQuestionsContext.Provider>
                </UploadNamesContext.Provider>
              </div>
            </Direction.Provider>
          </HtmlBlockContext.Provider>
        </EmbedStateContext.Provider>
      </OrdersChargedProvider>
    </OptionLimitsProvider>
  );
}

/** Tells the creator's analytics pixels (if the form has any, see
 * tracking-scripts.tsx) about a start, a submit or a payment — never
 * answers. Options carry Meta's shared event id (stage 3). */
function pixel(event: "start" | "submit" | "purchase", options?: object) {
  try {
    const w = window as {
      haikuformTrack?: (e: string, o?: object) => void;
      __formsTrack?: (e: string, o?: object) => void;
    };
    (w.haikuformTrack ?? w.__formsTrack)?.(event, options);
  } catch {
    // Third-party scripts must never affect the form.
  }
}

/**
 * What Meta needs to match a server event to the ad click (stage 3):
 * its browser id (_fbp) and click id (_fbc, or one made from fbclid),
 * the host page's when embedded (the embed script passes them), and
 * whether the pixel library actually loaded (a blocker stops it).
 */
function metaSignals() {
  const params = new URLSearchParams(window.location.search);
  const cookie = (name: string) => {
    const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]+)`));
    return match ? decodeURIComponent(match[1]) : undefined;
  };
  const fbclid = params.get("fc_fbclid") ?? params.get("fbclid");
  const fbq = (window as { fbq?: { callMethod?: unknown } }).fbq;
  return {
    fbp: params.get("fc_fbp") ?? cookie("_fbp"),
    fbc:
      params.get("fc_fbc") ??
      cookie("_fbc") ??
      (fbclid ? `fb.1.${Date.now()}.${fbclid}` : undefined),
    pixelFired: typeof fbq?.callMethod === "function",
    url: window.location.href,
  };
}

/** Reads the hidden spam-trap field FormRuntime renders. */
function honeypotValue(): string | undefined {
  const field = document.querySelector<HTMLInputElement>('input[name="zq7_hp"]');
  return field?.value || undefined;
}
