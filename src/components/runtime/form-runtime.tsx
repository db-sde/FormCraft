"use client";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";

import { clearDependents, withDependentRequired } from "@/domains/choice-lists/model";
import { useDependentNotes, useEmptyLevels } from "./dependent-dropdown";
import type { RuntimeTimer } from "./quiz-timer";
import { questionsLeftOut, seededShuffle } from "@/domains/logic/random";
import { availableOptionIds } from "@/domains/forms/options";
import { endingRedirect } from "@/domains/forms/redirect";
import { LeadProblemContext, useLeadChecks } from "./lead-checks";
import { MadeWithBadge, MakeOneCard, type MadeWith } from "./made-with";
import { LimitAnswersContext, useOptionLimitsControls } from "./option-limits";
import { blankForPlaces } from "@/domains/forms/option-limits";
import { autoAdvances } from "@/domains/forms/auto-advance";
import { uiStrings } from "@/domains/forms/i18n";
import { RuntimeStringsContext } from "./runtime-strings";
import { UploadNamesContext, useUploadNames } from "./upload-names";
import { SummaryCard } from "./summary-card";
import { calculationsOnPath } from "@/domains/logic/calculations";
import { contactFromAnswers, schedulerEmbedUrl } from "@/domains/forms/scheduler";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CompiledFormV1 } from "@/domains/forms/schema/compile";
import type { EndingV1, QuestionV1 } from "@/domains/forms/schema/v1";
import {
  engineInputs,
  evaluateNextStep,
  firstQuestionId,
  questionLogicError,
  renderRecall,
  renderRecallUrl,
  ruleStatesAt,
  stateAt,
  withRuleRequired,
  validateAnswer,
  validateContactField,
  walkForm,
  hasAnswer,
  formProgress,
  progressText,
  afterReviewEdit,
  OTHER_PREFIX,
  type AnswerMap,
  type RecallSource,
} from "@/domains/logic";
import { RuntimeQuestionInput } from "./runtime-question-input";
import { suggestedAnswer, withSavedDefaults } from "@/domains/forms/defaults";
import { ReviewScreen } from "./review-screen";
import { DescriptionText } from "./range-consent-inputs";
import { enterKeyFor, touchScreen } from "./autofocus";
import {
  revealFocusedField,
  usePhoneKeyboard,
} from "@/components/shared/use-phone-keyboard";
import {
  Stage,
  StageActions,
  StageButton,
  StageError,
  STAGE_ERROR_ID,
  StageNumber,
  WelcomeBackBanner,
  NoticeBanner,
  stageDescClass,
  stageLabelClass,
  stageTitleClass,
  type StageMode,
} from "./stage";
import { cn } from "cn";
import { ChevronLeft } from "lucide-react";
import { EndingCelebration } from "./celebration";
import { celebrationOf, redirectsByItself } from "@/domains/forms/celebration";
import { EndingExtrasView } from "./ending-extras";
import { GameEarned, RewardGameView } from "./reward-game";
import {
  namesOutcome,
  OutcomeBadge,
  OutcomeExtras,
  outcomeHasArt,
  OutcomeSummary,
} from "./outcome-ending";
import { endingOutcome } from "@/domains/quiz/outcomes";
import { LockedAnswer } from "./locked-answer";
import { answerReview, type EndingExtras } from "@/domains/responses/after-submit";
import { usePendingSaves } from "./pending-saves";
import { canHold, mediaOf } from "@/domains/forms/media";
import {
  backgroundOf,
  isSideLayout,
  MediaShell,
  QuestionMediaView,
  useReducedMotion,
} from "./question-media";
import type { Value } from "@/domains/forms/schema/logic-model";
import { PIPE_LABEL_MAX, askedQuestion } from "@/domains/logic/pipes";
import { AnswerBelow, ContentBlocks } from "./content-blocks";
import { useEncryptedQuestions } from "./encrypted-questions";

export type CompleteOutcome =
  | {
      ok: true;
      endingId: string;
      responseId?: string;
      redirecting?: boolean;
      /** The server's final scores, by variable id (the browser may not
       * have the option points to work them out). */
      variables?: Record<string, Value>;
      /** A poll's results, a quiz's answer review (from the server). */
      extras?: EndingExtras;
    }
  | {
      ok: false;
      message: string;
      errors?: {
        questionId: string;
        message: string;
        /** The contact detail it's about. */
        field?: string;
      }[];
    };

/**
 * What the ending shows below its text when there's no server (the
 * builder's Preview, a template's try-it): the answer review, worked out
 * from the full form there, and the note for results that come later.
 * A poll's totals need real responses, so they show only on the live
 * form.
 */
export function localEndingExtras(
  schema: CompiledFormV1["schema"],
  answers: Record<string, unknown>,
): EndingExtras {
  return {
    ...(schema.meta.answerReview ? { review: answerReview(schema, answers) } : {}),
    ...(schema.meta.liveResults === "after_close" ? { resultsLater: true } : {}),
  };
}

/** How long a pick shows before the form moves on (question types §3). */
const AUTO_ADVANCE_DELAY_MS = 450;
/** Keys are dropped from a pick until the next question shows, and for
 * this long after it does, so a typed digit or letter never lands in the
 * next question's text box. */
const KEY_GRACE_MS = 150;
/** After "1" on a scale or rating that reaches 10, how long to wait for
 * a "0" (so 10 can be typed): about half a second (phone fixes P0-5). */
const SECOND_DIGIT_MS = 500;
/** A "0" this long after a "1" settled is still the end of "10": it's
 * never passed on to the next question (phone fixes P0-5). */
const LATE_ZERO_MS = 1500;

/** A "1" waiting to see whether a "0" follows; `late` is the "1" that
 * settled, still owed its "0" for a moment. */
type PendingDigit = { tile: HTMLElement; timer: ReturnType<typeof setTimeout> };
type LateZero = { ten: HTMLElement; until: number };

/**
 * Progressive profiling: starting at `id`, fills in answers this visitor
 * already gave ("ask once" questions) and steps past them — as long as
 * the remembered answer is still valid and another question follows, so
 * the last step always waits for an explicit click. Each filled question
 * joins the path, exactly as if it had been answered by hand.
 */
function passKnown(
  compiled: CompiledFormV1,
  known: Record<string, unknown> | undefined,
  options: { hidden?: Record<string, string>; seed?: string },
  id: string,
  answers: AnswerMap,
  history: string[],
): { id: string; answers: AnswerMap; history: string[]; filled: string[] } {
  const filled: string[] = [];
  if (!known) return { id, answers, history, filled };
  for (let guard = 0; guard < compiled.orderedQuestionIds.length; guard += 1) {
    const question = compiled.schema.questions.find((q) => q.id === id);
    if (!question || !(id in known)) break;
    const candidate = { ...answers, [id]: known[id] };
    const path = [...history, id];
    if (!validateAnswer(question, known[id]).ok) break;
    if (questionLogicError(compiled, candidate, path, options)) break;
    const next = evaluateNextStep(compiled, id, candidate, new Set(path), options);
    if (next.type !== "question") break;
    filled.push(id);
    answers = candidate;
    history = path;
    id = next.questionId;
  }
  return { id, answers, history, filled };
}

/** What the public runtime's step tracker is told (ids only). */
export type StepEventType = "question_viewed" | "question_answered" | "question_skipped";

export function isEntryScreen(question: QuestionV1) {
  return question.type === "welcome_screen" || question.type === "statement";
}

/** A–Z picks a choice tile, Y/N answers yes/no, 0–9 sets a rating or
 * scale value — unless the respondent is typing in a field. On a scale
 * that reaches 10, "1" waits briefly for a "0" (QA: 10 couldn't be typed,
 * and the 0 landed in the next question). */
function pickByKey(
  e: KeyboardEvent,
  container: HTMLElement | null,
  pending: { current: PendingDigit | null },
  late: { current: LateZero | null },
) {
  const waiting = pending.current;
  if (waiting && !e.metaKey && !e.ctrlKey && !e.altKey && e.key !== "Tab") {
    // "1" then "0" is 10; any other key settles on 1 and is used up.
    pending.current = null;
    clearTimeout(waiting.timer);
    waiting.tile.removeAttribute("data-waiting");
    e.preventDefault();
    const ten =
      e.key === "0" ? container?.querySelector<HTMLElement>('[data-key="10"]') : null;
    choose(ten ?? waiting.tile);
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1) return;
  const target = e.target as HTMLElement | null;
  if (!container || !target) return;
  const typing =
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable;
  if (typing) return;
  if (!(
    target === document.body ||
    container.contains(target) ||
    target.contains(container)
  ))
    return;
  const key = e.key.toUpperCase();
  const tile = container.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
  if (!tile) return;
  e.preventDefault();
  const ten =
    key === "1" ? container.querySelector<HTMLElement>('[data-key="10"]') : null;
  if (ten) {
    tile.setAttribute("data-waiting", "true");
    tile.focus({ preventScroll: true });
    pending.current = {
      tile,
      timer: setTimeout(() => {
        pending.current = null;
        tile.removeAttribute("data-waiting");
        late.current = { ten, until: performance.now() + LATE_ZERO_MS };
        choose(tile);
      }, SECOND_DIGIT_MS),
    };
    return;
  }
  choose(tile);
}

function choose(tile: HTMLElement) {
  tile.click();
  tile.focus({ preventScroll: true });
}

/**
 * Conversational (one-question-at-a-time) respondent experience.
 * Shared by the builder's Preview dialog (fed the in-memory draft
 * schema, no persistence) and the public runtime at /f/[slug] (fed
 * the published schema, wired to the response-autosave/submission API
 * by its caller via `onAnswerChange`/`onComplete`) — same component,
 * same navigation/validation/logic engine, so behavior can't drift
 * between what a creator previews and what a respondent actually sees
 * (ARCHITECTURE.md).
 *
 * This component itself never makes a network call. When `onComplete`
 * is given, the ending is only shown once it resolves `ok` — so a
 * rejected or failed submission is surfaced to the respondent instead
 * of being hidden behind a "thanks" screen.
 */
export function FormRuntime({
  compiled,
  initialAnswers,
  initialQuestionId,
  initialHistory,
  onAnswerChange,
  onComplete,
  getResponseId,
  savesProgress = false,
  onStepEvent,
  className,
  mode = "auto",
  welcomeBack = false,
  onStartOver,
  redirectOnEnding = false,
  hidden,
  onFinishLater,
  notice,
  noticeOnArrival = false,
  submitNote,
  seed,
  madeWith = null,
  schedulingAllowed = true,
  language,
  followUps,
  known,
  lookups,
  scores,
  locked,
  lockedNote,
  answerNotes,
  answerAddons,
  submitLabel,
  timer,
}: {
  /** Public runtime only: a timed quiz (P3 spec 49). */
  timer?: RuntimeTimer;
  /** Edit links (P2 spec 6): questions shown as their answer with a
   * lock, not an input. */
  locked?: ReadonlySet<string>;
  /** Under a locked answer instead of "This can't be changed" ("From
   * your records", P2 spec 11). */
  lockedNote?: string;
  /** A line under a question's answer, by question id ("We filled in
   * what we know", P2 spec 11). */
  answerNotes?: Readonly<Record<string, string>>;
  /** Something of the page's own under a question's answer, by question
   * id (recovery emails' notice or tickbox, P3 spec 62). */
  answerAddons?: Readonly<Record<string, ReactNode>>;
  /** The last button's words instead of Submit ("Update response"). */
  submitLabel?: string;
  /** Public runtime only, for a form that shows a score part-way but
   * isn't sent the option points (QA FC15-45): the server's scores for
   * these answers along this path, by variable id. */
  scores?: (answers: AnswerMap, path: string[]) => Promise<Record<string, Value> | null>;
  /** Public runtime only: external data (phase 24). Leaving one of the
   * `triggers` runs the form's lookups on the server; the values come
   * back through `hidden`. */
  lookups?: {
    triggers: ReadonlySet<string>;
    run: (questionId: string, answers: AnswerMap) => Promise<unknown>;
  };
  /** Public runtime only: answers this visitor already gave to "ask
   * once" questions (progressive profiling), by question id. */
  known?: Record<string, unknown>;
  /** Public runtime only: AI follow-up questions (P3.7). `ask` returns a
   * question about an answer (or null), `reply` saves what they say. */
  followUps?: {
    ask: (questionId: string, answer: string) => Promise<string | null>;
    reply: (questionId: string, text: string) => Promise<void>;
  };
  /** The respondent's language, for Haikuform's own words (P2.21); the
   * form's text arrives already translated in `compiled`. */
  language?: string;
  /** The plan includes booking pages on endings (P2.16). */
  schedulingAllowed?: boolean;
  /** Haikuform's badge and card, decided by the server for the live
   * form (growth flywheel v1); never in the builder or its Preview. */
  madeWith?: MadeWith | null;
  /** The response's random seed: which pool questions are asked and the
   * order of shuffled options. */
  seed?: string;
  /** Public runtime, when the creator allows it: a link to finish later
   * (PRD P2.8). */
  onFinishLater?: () => Promise<
    { ok: true; url: string } | { ok: false; message: string }
  >;
  /** A note shown above the first question (e.g. a resume link that
   * no longer works). */
  notice?: string;
  /** Show the notice above the question the form opens on, even past
   * the first ("We saved your answer: 9", P3 spec 41). */
  noticeOnArrival?: boolean;
  /** Public runtime only: shown above the button that submits (the Meta
   * consent line, Formflow features stage 3). */
  submitNote?: ReactNode;
  /** Values for the form's hidden fields (from the page URL). */
  hidden?: Record<string, string>;
  /** Sizes: "auto" (the public form) follows the screen; Preview forces
   * desktop or phone. */
  mode?: StageMode;
  /** Resumed from saved progress: show the "Welcome back" pill. */
  welcomeBack?: boolean;
  /** Public form: forget the stored progress and begin again. */
  onStartOver?: () => void;
  /** The live form follows an ending's redirect after a 3s countdown;
   * Preview never navigates away. */
  redirectOnEnding?: boolean;
  /** Public runtime only: step analytics (ids only, never values). */
  onStepEvent?: (type: StepEventType, questionId: string) => void;
  /** The public form saves answers as they're given — tell respondents
   * so (PRD P2.7). Off in Preview, which never saves anything. */
  savesProgress?: boolean;
  compiled: CompiledFormV1;
  initialAnswers?: AnswerMap;
  initialQuestionId?: string;
  initialHistory?: string[];
  /** Only present in the real public runtime — see
   * runtime-question-input.tsx's FileUploadInput for why. */
  getResponseId?: () => Promise<string>;
  onAnswerChange?: (
    answers: AnswerMap,
    currentQuestionId: string,
    history: string[],
  ) => void;
  onComplete?: (answers: AnswerMap) => Promise<CompleteOutcome>;
  /** Layout for the outer container — e.g. `min-h-dvh` on the public
   * page so the theme background covers the whole viewport. */
  className?: string;
}) {
  const engineOptions = useMemo(() => ({ hidden, seed }), [hidden, seed]);
  const t = useMemo(() => uiStrings(language), [language]);
  // Places left per option, to let a question with nothing left be
  // skipped when the owner keeps the form open (HF-89).
  const limitControls = useOptionLimitsControls();
  // Where the form opens. A fresh visit starts at the first question —
  // past any the visitor has answered before; a resumed one where it was.
  // Encrypted answers aren't saved before submit (P3 spec 38, HF-106).
  const encrypted = useEncryptedQuestions();
  const [opening] = useState(() => {
    // "Save" defaults (P1 spec 15) are answers from the start, under
    // anything resumed or from the link.
    const startAnswers = withSavedDefaults(
      compiled.schema.questions,
      initialAnswers ?? {},
    );
    const resumedAt =
      initialQuestionId && compiled.orderedQuestionIds.includes(initialQuestionId)
        ? initialQuestionId
        : null;
    const start = {
      id:
        resumedAt ??
        firstQuestionId(compiled, startAnswers, { hidden, seed }) ??
        compiled.orderedQuestionIds[0],
      answers: startAnswers,
      history: initialHistory ?? [],
      filled: [] as string[],
    };
    return resumedAt
      ? start
      : passKnown(
          compiled,
          known,
          { hidden, seed },
          start.id,
          start.answers,
          start.history,
        );
  });
  const [currentId, setCurrentId] = useState(opening.id);
  // Lead capture asks one detail per screen: which one is showing.
  const [contactStep, setContactStep] = useState(0);
  // Moving on from a detail while typing keeps the keyboard up: the next
  // detail takes focus, even on a phone (bug list HF-62). A new question
  // still never focuses itself there (HF-61).
  const questionBoxRef = useRef<HTMLDivElement>(null);
  const keepTypingRef = useRef(false);
  // OK pressed while an answer (a signature) was still saving: move on
  // once it's saved, with the saved answer (QA FC4-16).
  const pendingSaves = usePendingSaves();
  const advanceWhenSavedRef = useRef(false);
  const [answers, setAnswers] = useState<AnswerMap>(opening.answers);
  const dependentNotes = useDependentNotes();
  const emptyLevels = useEmptyLevels();
  const [history, setHistory] = useState<string[]>(opening.history);
  // "Welcome back" shows on the question a resumed response reopens at,
  // until they move. Not only when no history was stored: someone who'd
  // answered a few never saw it (QA FC17-B05).
  const [resumedAt] = useState(opening.history.length);
  // "Ask once" questions filled in from what the visitor said before.
  const [autoFilled, setAutoFilled] = useState<ReadonlySet<string>>(
    () => new Set(opening.filled),
  );
  // Set by "Answer again": from then on every question is asked.
  const [askEverything, setAskEverything] = useState(false);
  const [ending, setEnding] = useState<EndingV1 | null>(null);
  const [completedResponseId, setCompletedResponseId] = useState<string | undefined>();
  // What the ending's recall reads: the final variables for these answers.
  const [endingRecall, setEndingRecall] = useState<RecallSource | null>(null);
  const [endingExtras, setEndingExtras] = useState<EndingExtras | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Whatever said it, an error takes focus to its field (HF-53), once
  // the field has been drawn as invalid. OK counts each refusal, so the
  // same message twice (a mail server check, say) still moves focus off
  // the button (retest HF-53).
  const [refusals, setRefusals] = useState(0);
  useEffect(() => {
    if (error) focusInvalidField(containerRef.current);
  }, [error, refusals]);
  const [submitting, setSubmitting] = useState(false);
  // An AI follow-up on the current question: asked at most once each.
  const [followUp, setFollowUp] = useState<{
    questionId: string;
    prompt: string;
    reply: string;
  } | null>(null);
  const [thinking, setThinking] = useState(false);
  // Lead checks (P2 spec 5): what a check found when the respondent left
  // a field shows as that question's error, if it's still on screen.
  const leadChecks = useLeadChecks();
  const shownIdRef = useRef(currentId);
  useEffect(() => {
    shownIdRef.current = currentId;
  }, [currentId]);
  const reportLeadProblem = useCallback((questionId: string, message: string | null) => {
    if (questionId === shownIdRef.current) setError(message);
  }, []);
  // The guard reads the ref: the continuation runs before React has
  // re-rendered with `thinking` back to false.
  const thinkingRef = useRef(false);
  const timerStartedRef = useRef(false);
  const askedFollowUpsRef = useRef(new Set<string>());
  // Lookups already run, by question and answer (a changed answer looks
  // up again), and a counter that resumes the step once one returns.
  const ranLookupsRef = useRef(new Set<string>());
  const [resumeAfterLookup, setResumeAfterLookup] = useState(0);
  // The review before submitting (F-60): the path it lists and where the
  // form ends; and whether the question on screen was opened from it.
  const [review, setReview] = useState<{ path: string[]; endingId: string } | null>(null);
  const [editingFromReview, setEditingFromReview] = useState(false);
  const reviewShownRef = useRef<Set<string>>(new Set());
  // Names of files uploaded in this visit, for the review (F-60).
  const outerUploadNames = useUploadNames();
  const [ownUploadNames] = useState(() => new Map<string, string>());
  const uploadNames = outerUploadNames ?? ownUploadNames;
  const reviewHeadingRef = useRef<HTMLHeadingElement | null>(null);
  // Which way the last step moved, for the slide direction.
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Keys are dropped while the form moves on after a pick, and briefly
  // once the next question shows (KEY_GRACE_MS).
  const keyLockRef = useRef({ moving: false, until: 0 });
  const pendingDigitRef = useRef<PendingDigit | null>(null);
  const lateZeroRef = useRef<LateZero | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const questionHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const endingHeadingRef = useRef<HTMLHeadingElement | null>(null);
  // Which step focus was last placed for, so the first screen (and
  // Strict Mode's repeat effect run) never grabs focus on page load.
  const focusedStepRef = useRef(currentId);

  // Logic rules can make a question required or optional while their
  // conditions hold (P1 spec 9): the star and the checks follow them.
  const ruleRequired = useMemo(
    () =>
      ruleStatesAt(
        compiled,
        answers,
        currentId ? [...history, currentId] : history,
        engineOptions,
      ).required,
    [compiled, answers, history, currentId, engineOptions],
  );
  const formQuestion = compiled.schema.questions.find((q) => q.id === currentId);
  const question =
    formQuestion &&
    withDependentRequired(
      compiled.schema,
      withRuleRequired(formQuestion, ruleRequired),
      answers,
      emptyLevels,
    );
  const requiredByRule = !!question?.required && !formQuestion?.required;
  // Video or GIF on the question (P1 spec 2). "Hold Next until the video
  // ends" is a nudge: watched once (or a player that never answers),
  // it stays released, going back included.
  const media = question ? mediaOf(question) : null;
  const reducedMotion = useReducedMotion();
  const [watched, setWatched] = useState<Record<string, true>>({});
  const [watchShare, setWatchShare] = useState<{ id: string; share: number } | null>(
    null,
  );
  const holdsNext =
    !!question &&
    media?.kind === "video_link" &&
    media.holdUntilEnded &&
    canHold(media.provider);
  const holdActive = holdsNext && !watched[question.id];
  const holdShare = holdActive
    ? watchShare?.id === question?.id
      ? (watchShare?.share ?? 0)
      : 0
    : null;
  const contactFields =
    question?.type === "contact_info" ? question.settings.fields : null;
  const onLastContactField = !contactFields || contactStep >= contactFields.length - 1;
  /** Arriving on a question: its first detail going forward, its last
   * going back. */
  function landOn(id: string, way: "forward" | "back") {
    const q = compiled.schema.questions.find((x) => x.id === id);
    const count = q?.type === "contact_info" ? q.settings.fields.length : 1;
    setContactStep(way === "back" ? count - 1 : 0);
  }
  /** The contact detail an error is about, not the first one. */
  function landOnField(at: { questionId: string; field?: string }) {
    const q = compiled.schema.questions.find((x) => x.id === at.questionId);
    if (q?.type !== "contact_info" || !at.field) return;
    const step = q.settings.fields.findIndex((f) => f === at.field);
    if (step >= 0) setContactStep(step);
  }
  const currentIndex = compiled.orderedQuestionIds.indexOf(currentId);
  // Where the respondent goes from here, given the questions they have
  // already been shown (so a form with a legacy backward jump can't
  // send them round in circles).
  function stepFrom(questionId: string, from: AnswerMap) {
    return evaluateNextStep(
      compiled,
      questionId,
      from,
      new Set([...history, questionId]),
      engineOptions,
    );
  }

  // Recall ({{score}}, {{answer:…}}) for the question on screen reads the
  // variables as they stand before it's answered.
  const resolvedHidden = useMemo(
    () => engineInputs(compiled, engineOptions).hidden,
    [compiled, engineOptions],
  );
  // A score shown on this question, when the server keeps the points.
  const [serverScores, setServerScores] = useState<{
    at: string;
    variables: Record<string, Value>;
  } | null>(null);
  const showsScore = useMemo(() => {
    if (!scores) return false;
    const q = compiled.schema.questions.find((x) => x.id === currentId);
    const text = `${q?.label ?? ""} ${q?.description ?? ""}`;
    return (compiled.schema.variables ?? []).some((v) => text.includes(`{{${v.name}}}`));
  }, [scores, compiled, currentId]);
  useEffect(() => {
    if (!scores || !showsScore) return;
    let cancelled = false;
    void scores(answers, [...history, currentId]).then(
      (variables) => {
        if (!cancelled && variables) setServerScores({ at: currentId, variables });
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
    // Asked once per question shown: answers given here don't change it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scores, showsScore, currentId]);
  const recallSource = useMemo<RecallSource>(() => {
    const path = [...history, currentId];
    const variables =
      serverScores && serverScores.at === currentId
        ? serverScores.variables
        : stateAt(compiled, answers, path, engineOptions).variables;
    return {
      schema: compiled.schema,
      answers,
      variables,
      hidden: resolvedHidden,
      // Calculations from the answers on the way here only, as the
      // server works them out (Formflow features, stage 2).
      calcs: calculationsOnPath(compiled.schema, {
        answers,
        path,
        variables,
        hidden: resolvedHidden,
      }),
    };
  }, [
    compiled,
    answers,
    history,
    currentId,
    engineOptions,
    resolvedHidden,
    serverScores,
  ]);
  const recall = (text: string | undefined) => renderRecall(text, recallSource);

  function showEnding(
    finalAnswers: AnswerMap,
    endingId: string,
    serverVariables?: Record<string, Value>,
    extras?: EndingExtras,
  ) {
    setEnding(compiled.schema.endings.find((e) => e.id === endingId) ?? null);
    const walk = walkForm(compiled, finalAnswers, engineOptions);
    // Outcome quizzes (P3 spec 56): the server's outcome; in the
    // builder's preview, the one worked out here.
    const outcome =
      extras?.outcome ??
      (walk.outcome && !onComplete
        ? endingOutcome(compiled.schema, walk.outcome)
        : undefined);
    const shown = extras ?? localEndingExtras(compiled.schema, finalAnswers);
    setEndingExtras(outcome ? { ...shown, outcome } : shown);
    setEndingRecall({
      schema: compiled.schema,
      answers: finalAnswers,
      variables: { ...walk.variables, ...serverVariables },
      hidden: resolvedHidden,
      calcs: walk.calculations,
      outcome: outcome ?? null,
    });
  }
  const isLastStep =
    question !== undefined &&
    onLastContactField &&
    stepFrom(question.id, answers).type === "ending";
  // For the keyboard's Return label, read when a field takes focus.
  const lastStepRef = useRef(isLastStep);
  useEffect(() => {
    lastStepRef.current = isLastStep;
  });

  async function finish(finalAnswers: AnswerMap, endingId: string) {
    if (!onComplete) {
      showEnding(finalAnswers, endingId);
      return;
    }

    setSubmitting(true);
    const outcome = await onComplete(finalAnswers);
    // Leaving for the payment page: stay "submitting" until we're gone.
    if (outcome.ok && outcome.redirecting) return;
    setSubmitting(false);

    if (outcome.ok) {
      setCompletedResponseId(outcome.responseId);
      const serverEndingId = compiled.schema.endings.some(
        (e) => e.id === outcome.endingId,
      )
        ? outcome.endingId
        : endingId;
      showEnding(finalAnswers, serverEndingId, outcome.variables, outcome.extras);
      return;
    }

    // Send the respondent back to the first question the server
    // rejected, with its message — instead of a vague banner on the
    // last screen about something they answered pages ago.
    const firstError = outcome.errors?.[0];
    // From the review: back to the question, then back to the review.
    if (review && firstError) {
      setReview(null);
      setEditingFromReview(true);
    }
    if (firstError && (firstError.questionId !== currentId || review)) {
      const index = history.indexOf(firstError.questionId);
      if (index >= 0) setHistory((h) => h.slice(0, index));
      setCurrentId(firstError.questionId);
      landOn(firstError.questionId, "forward");
      landOnField(firstError);
      setError(firstError.message);
      return;
    }
    if (firstError) landOnField(firstError);
    setError(firstError?.message ?? outcome.message);
  }

  function goNext(currentAnswers: AnswerMap = answers) {
    if (!question || submitting || thinkingRef.current || review) return;
    if (holdActive) return;
    // A timed quiz starts on the welcome screen's button (P3 spec 49):
    // the server starts the clock, then on to the first question.
    if (question.type === "welcome_screen" && timer && !timerStartedRef.current) {
      thinkingRef.current = true;
      setThinking(true);
      void timer
        .onStart()
        .catch(() => false)
        .then((started) => {
          thinkingRef.current = false;
          setThinking(false);
          if (!started) return;
          timerStartedRef.current = true;
          goNextRef.current();
          timerStartedRef.current = false;
        });
      return;
    }
    if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
    if (pendingSaves > 0) {
      advanceWhenSavedRef.current = true;
      return;
    }

    // Lead capture: each detail gets its own screen, checked as they go;
    // the whole block is checked again once the last one is done.
    if (question.type === "contact_info" && !onLastContactField) {
      const check = validateContactField(
        question,
        question.settings.fields[contactStep],
        currentAnswers[question.id],
      );
      if (!check.ok) {
        setError(check.message);
        return;
      }
      setError(null);
      setDirection("forward");
      const typing = document.activeElement;
      keepTypingRef.current =
        typing instanceof HTMLInputElement &&
        Boolean(questionBoxRef.current?.contains(typing));
      setContactStep(contactStep + 1);
      return;
    }

    // A required question left at its suggested default (P1 spec 15):
    // it becomes their answer, and they're asked to check it first.
    const suggestion =
      question.required && currentAnswers[question.id] === undefined
        ? question.type === "slider"
          ? undefined
          : suggestedAnswer(question)
        : undefined;
    if (suggestion !== undefined) {
      setAnswers({ ...currentAnswers, [question.id]: suggestion });
      setError(t.checkDefault);
      return;
    }
    const validation = blankForPlaces(question, limitControls?.counts, currentAnswers)
      ? { ok: true as const }
      : validateAnswer(question, currentAnswers[question.id]);
    if (!validation.ok) {
      setError(validation.message);
      // A tap on the dimmed OK says what's missing and puts the cursor
      // where it's needed (question types §4, bug list HF-53).
      focusInvalidField(containerRef.current);
      return;
    }
    // The form's own conditional / cross-field checks.
    const logicError = questionLogicError(
      compiled,
      currentAnswers,
      [...history, question.id],
      engineOptions,
    );
    if (logicError) {
      setError(logicError);
      return;
    }

    // Lead checks (P2 spec 5): an email or phone answer a check refuses
    // stays as typed, with the reason; the check runs first if it hasn't.
    const leadValue = currentAnswers[question.id];
    if (leadChecks?.applies(question, leadValue)) {
      const known = leadChecks.cached(question, leadValue);
      if (!known) {
        setError(null);
        thinkingRef.current = true;
        setThinking(true);
        void leadChecks.check(question, leadValue).then(() => {
          thinkingRef.current = false;
          setThinking(false);
          setResumeAfterLookup((n) => n + 1);
        });
        return;
      }
      if (!known.ok) {
        setError(known.message);
        setRefusals((n) => n + 1);
        return;
      }
    }

    // External data: fetch it before deciding where to go, since rules
    // may read it. Slow or failed lookups never hold the form up for
    // long — the server gives up after a few seconds.
    const lookupKey = `${question.id}:${JSON.stringify(currentAnswers[question.id] ?? null)}`;
    if (lookups?.triggers.has(question.id) && !ranLookupsRef.current.has(lookupKey)) {
      ranLookupsRef.current.add(lookupKey);
      setError(null);
      thinkingRef.current = true;
      setThinking(true);
      void lookups
        .run(question.id, currentAnswers)
        .catch(() => null)
        .then(() => {
          thinkingRef.current = false;
          setThinking(false);
          // Continue in an effect, after the new values have rendered.
          setResumeAfterLookup((n) => n + 1);
        });
      return;
    }

    // A follow-up that's showing: save the reply (if any) and move on.
    if (followUp?.questionId === question.id) {
      const reply = followUp.reply.trim();
      if (reply) void followUps?.reply(question.id, reply).catch(() => {});
      setFollowUp(null);
    } else if (
      followUps &&
      question.type === "long_text" &&
      question.settings.aiFollowUp &&
      !askedFollowUpsRef.current.has(question.id) &&
      typeof currentAnswers[question.id] === "string" &&
      (currentAnswers[question.id] as string).trim().length >= 3
    ) {
      // Ask once; whatever happens, the respondent is never held up.
      askedFollowUpsRef.current.add(question.id);
      const questionId = question.id;
      setError(null);
      thinkingRef.current = true;
      setThinking(true);
      void followUps
        .ask(questionId, currentAnswers[questionId] as string)
        .catch(() => null)
        .then((prompt) => {
          thinkingRef.current = false;
          setThinking(false);
          if (prompt) setFollowUp({ questionId, prompt, reply: "" });
          else goNextRef.current();
        });
      return;
    }

    if (!isEntryScreen(question)) {
      // Moving on from an optional question with no answer is a skip.
      onStepEvent?.(
        hasAnswer(question, currentAnswers[question.id])
          ? "question_answered"
          : "question_skipped",
        question.id,
      );
    }
    const next = stepFrom(question.id, currentAnswers);
    if (next.type === "ending") {
      if (compiled.schema.meta.reviewStep) {
        openReview([...history, question.id], next.endingId);
      } else {
        void finish(currentAnswers, next.endingId);
      }
    } else if (editingFromReview) {
      // Changed from the review: run the logic again over every answer.
      // Back to the review if the new path is all answered, else to the
      // first question it still needs (F-60).
      const after = afterReviewEdit(
        compiled,
        currentAnswers,
        new Set([...reviewShownRef.current, question.id]),
        engineOptions,
      );
      if (after.kind === "review") {
        openReview(after.path, after.endingId);
      } else {
        setError(null);
        setDirection("forward");
        setHistory(after.history);
        setCurrentId(after.questionId);
        landOn(after.questionId, "forward");
        onAnswerChange?.(currentAnswers, after.questionId, after.history);
      }
    } else {
      setError(null);
      setDirection("forward");
      const moved = passKnown(
        compiled,
        askEverything ? undefined : known,
        engineOptions,
        next.questionId,
        currentAnswers,
        [...history, question.id],
      );
      if (moved.filled.length > 0) {
        setAnswers(moved.answers);
        setAutoFilled((prev) => new Set([...prev, ...moved.filled]));
      }
      setHistory(moved.history);
      setCurrentId(moved.id);
      landOn(moved.id, "forward");
      onAnswerChange?.(moved.answers, moved.id, moved.history);
    }
  }

  /** Shows the review (F-60), with the last question on the path as the
   * one "Back" returns to. */
  function openReview(path: string[], endingId: string) {
    setError(null);
    setEditingFromReview(false);
    reviewShownRef.current = new Set(path);
    const last = path.at(-1) ?? currentId;
    setHistory(path.slice(0, -1));
    setCurrentId(last);
    setReview({ path, endingId });
    setDirection("forward");
  }

  function editFromReview(questionId: string) {
    if (!review || submitting) return;
    const at = review.path.indexOf(questionId);
    if (at < 0) return;
    setReview(null);
    setEditingFromReview(true);
    setError(null);
    setDirection("back");
    setHistory(review.path.slice(0, at));
    setCurrentId(questionId);
    landOn(questionId, "forward");
  }

  /** "Answer again": forget the filled-in answers and ask from the first
   * of those questions (someone else may be using this browser). */
  function answerKnownAgain() {
    const first = history.findIndex((id) => autoFilled.has(id));
    if (first < 0 || submitting || thinkingRef.current) return;
    const cleared = Object.fromEntries(
      Object.entries(answers).filter(([id]) => !autoFilled.has(id)),
    );
    const backTo = history[first];
    const earlier = history.slice(0, first);
    setAskEverything(true);
    setAutoFilled(new Set());
    setFollowUp(null);
    setAnswers(cleared);
    setHistory(earlier);
    setCurrentId(backTo);
    landOn(backTo, "forward");
    setError(null);
    setDirection("back");
    onAnswerChange?.(cleared, backTo, earlier);
  }

  function setAnswer(value: unknown) {
    if (!question) return;
    // Dependent dropdowns (P3 spec 57): a changed level clears the ones
    // below it.
    const { answers: next, cleared } = clearDependents(
      compiled.schema,
      { ...answers, [question.id]: value },
      question.id,
      answers[question.id],
    );
    if (cleared.length) dependentNotes(cleared, question);
    setAnswers(next);
    setError(null);
    onAnswerChange?.(next, question.id, history);

    if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
    const isTypingOther = typeof value === "string" && value.startsWith(OTHER_PREFIX);
    const willEnd = stepFrom(question.id, next).type === "ending";
    // Never auto-submit: the last step always waits for an explicit
    // click on Submit, so a stray tap can't end the form early.
    if (autoAdvances(question, compiled.schema.meta) && !isTypingOther && !willEnd) {
      keyLockRef.current.moving = true;
      advanceTimerRef.current = setTimeout(() => {
        // Stays locked if it can't move on (an error shows instead) only
        // for the grace period.
        keyLockRef.current = { moving: false, until: performance.now() + KEY_GRACE_MS };
        goNext(next);
      }, AUTO_ADVANCE_DELAY_MS);
    }
  }

  function goBack() {
    if (timer?.hidesBack(currentId, history.at(-1))) return;
    if (contactStep > 0 && !submitting) {
      setContactStep(contactStep - 1);
      setDirection("back");
      setError(null);
      return;
    }
    if (history.length === 0 || submitting || thinkingRef.current) return;
    setFollowUp(null);
    if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
    keyLockRef.current.moving = false;
    // Back to the last question they answered themselves; ones that were
    // filled in for them are stepped over (and never shown).
    let back = history.length - 1;
    while (back >= 0 && autoFilled.has(history[back])) back -= 1;
    if (back < 0) return;
    const prev = history[back];
    const prevHistory = history.slice(0, back);
    setDirection("back");
    setHistory(prevHistory);
    setCurrentId(prev);
    landOn(prev, "back");
    setError(null);
    onAnswerChange?.(answers, prev, prevHistory);
  }

  // One question_viewed per step shown (the ref also absorbs Strict
  // Mode's double effect run in development).
  const lastViewedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!onStepEvent || ending || lastViewedRef.current === currentId) return;
    lastViewedRef.current = currentId;
    onStepEvent("question_viewed", currentId);
  }, [currentId, ending, onStepEvent]);

  // When the step changes, keep keyboard and screen-reader users where
  // the form is. A text field takes focus itself (autoFocus); for every
  // other kind of question — choices, ratings, yes/no — the old field
  // just unmounted, which would leave focus on <body>: nothing is read
  // out and Tab starts again from the top of the page. Land on the new
  // question's heading instead (Tab then moves into its options).
  useEffect(() => {
    const step = ending ? `ending:${ending.id}` : review ? "review" : currentId;
    if (focusedStepRef.current === step) return;
    focusedStepRef.current = step;
    const heading = ending
      ? endingHeadingRef.current
      : review
        ? reviewHeadingRef.current
        : questionHeadingRef.current;
    const active = document.activeElement;
    const focusIsLost = !active || active === document.body;
    if (heading && (ending || review || focusIsLost))
      heading.focus({ preventScroll: true });
  }, [currentId, ending, review]);

  // A timed quiz (P3 spec 49): the clock hears which question is on
  // screen, and can move on (or submit) when time runs out.
  const timerShow = timer?.onShow;
  useEffect(() => {
    if (!timerShow || ending || review || !currentId) return;
    const type = compiled.schema.questions.find((q) => q.id === currentId)?.type;
    if (type === "welcome_screen") return;
    timerShow(currentId);
  }, [timerShow, currentId, ending, review, compiled]);
  const timerBind = timer?.bind;
  useEffect(() => {
    if (!timerBind) return;
    timerBind({
      questionTimeUp: (id, beforeSubmit) => {
        if (id !== currentId || ending || submitting || review) return false;
        if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
        setFollowUp(null);
        setError(null);
        // Its number as shown (worked out as below, where `number` is).
        const leftOutNow = seed ? questionsLeftOut(compiled.schema, seed) : new Set();
        const counted = (qid: string) => {
          const type = compiled.schema.questions.find((q) => q.id === qid)?.type;
          return !!type && !NON_ANSWERABLE_TYPES.has(type) && !leftOutNow.has(qid);
        };
        const shownNumber = counted(id) ? history.filter(counted).length + 1 : null;
        onStepEvent?.(
          formQuestion && hasAnswer(formQuestion, answers[id])
            ? "question_answered"
            : "question_skipped",
          id,
        );
        const next = stepFrom(id, answers);
        if (next.type === "ending") {
          beforeSubmit();
          void finish(answers, next.endingId);
          return { number: shownNumber, submitted: true };
        }
        const path = [...history, id];
        setDirection("forward");
        setHistory(path);
        setCurrentId(next.questionId);
        landOn(next.questionId, "forward");
        onAnswerChange?.(answers, next.questionId, path);
        return { number: shownNumber, submitted: false };
      },
      submitNow: () => {
        if (ending || submitting) return;
        setReview(null);
        setFollowUp(null);
        setError(null);
        void finish(answers, walkForm(compiled, answers, engineOptions).endingId);
      },
    });
  });

  // Latest goNext for the document-level listener below, which is
  // registered once rather than on every render.
  const goNextRef = useRef(goNext);
  useEffect(() => {
    goNextRef.current = goNext;
  });
  // Declared after the effect above, so it runs with the newest goNext —
  // the one that sees the values a lookup just returned.
  useEffect(() => {
    if (resumeAfterLookup > 0) goNextRef.current();
  }, [resumeAfterLookup]);
  // Likewise once the save OK was waiting for has finished (FC4-16).
  useEffect(() => {
    if (pendingSaves > 0 || !advanceWhenSavedRef.current) return;
    advanceWhenSavedRef.current = false;
    goNextRef.current();
  }, [pendingSaves]);

  useEffect(() => {
    // Listening on the document (not the form container) so Enter
    // still works on questions with no text input — checkboxes, stars,
    // yes/no — where focus otherwise sits on <body> after the previous
    // question's input unmounts.
    function handleKeyDown(e: KeyboardEvent) {
      if (e.isComposing) return;
      if (e.key !== "Enter" || pendingDigitRef.current) {
        pickByKey(e, containerRef.current, pendingDigitRef, lateZeroRef);
        return;
      }
      const target = e.target as HTMLElement | null;
      // Radix radio/checkbox items (they carry data-state) deliberately
      // ignore Enter per WAI-ARIA, and mark it handled; they're handled
      // below.
      const radixChoice =
        !!target &&
        (target.getAttribute("role") === "radio" ||
          target.getAttribute("role") === "checkbox") &&
        target.hasAttribute("data-state");
      // A field that handles Enter itself (e.g. the contact block moving
      // to its next input) marks the event handled. stopPropagation
      // can't express that here: React's own listeners live on the
      // document too, alongside this one.
      if (e.defaultPrevented && !radixChoice) return;
      const container = containerRef.current;
      if (!target || !container) return;
      // Only when focus is ours: inside the runtime, on <body>, or on an
      // ancestor wrapping it (the Preview dialog's content element) —
      // never while some unrelated control elsewhere has focus.
      const ours =
        target === document.body ||
        container.contains(target) ||
        target.contains(container);
      if (!ours) return;
      const tag = target.tagName;
      // A new line: Shift+Enter, or Return on a phone's keyboard, where
      // there's no Shift to hold and OK is a tap away (HF-62).
      if (tag === "TEXTAREA" && (e.shiftKey || touchScreen())) return;
      // A question with several fields (an address, a contact, a repeating
      // group): Return goes to the next field; only the last one is OK.
      const fields = typingFields(container);
      const at = fields.indexOf(target);
      if (tag === "INPUT" && at >= 0 && at < fields.length - 1) {
        e.preventDefault();
        fields[at + 1]!.focus();
        return;
      }
      // Enter means OK (bug list HF-50, HF-52): on a focused checkbox,
      // radio, yes/no switch or a closed dropdown it moves on and never
      // ticks, unticks or flips it (that unticked a default and then
      // said "required"). Space and the option's letter pick; inside an
      // open dropdown list Enter picks, as a list box does.
      const role = target.getAttribute("role");
      const meansOk =
        radixChoice ||
        role === "switch" ||
        (role === "combobox" && target.getAttribute("aria-expanded") !== "true");
      // Every other button/link activates itself natively — Enter on
      // "Yes" must choose Yes, not skip past it.
      if ((tag === "BUTTON" && !meansOk) || tag === "A") return;
      e.preventDefault();
      goNextRef.current();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Drops keys while the form moves on after a pick and for the first
  // moments of the next question. Capture phase, before any field or
  // React handler sees them, so nothing types into the next question.
  useEffect(() => {
    function drop(e: KeyboardEvent) {
      // A slow "0" after a "1" that already settled: still "10". It
      // makes 10 while the scale is showing, and is dropped once the form
      // has moved on, never typed into the next question (P0-5).
      const late = lateZeroRef.current;
      if (late && performance.now() > late.until) lateZeroRef.current = null;
      else if (late && e.key === "0" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        lateZeroRef.current = null;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (late.ten.isConnected) choose(late.ten);
        return;
      } else if (late && e.key.length === 1) {
        lateZeroRef.current = null;
      }
      const lock = keyLockRef.current;
      if (!lock.moving && performance.now() >= lock.until) return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.key === "Tab") return;
      if (e.key.length !== 1 && e.key !== "Enter") return;
      const target = e.target as HTMLElement | null;
      const container = containerRef.current;
      if (!target || !container) return;
      if (!(
        target === document.body ||
        container.contains(target) ||
        target.contains(container)
      ))
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    document.addEventListener("keydown", drop, true);
    return () => document.removeEventListener("keydown", drop, true);
  }, []);

  // Phones with the keyboard up (bug list HF-60, the phone builder's
  // pattern from 8 Dec): the answer bar stops being sticky and sits
  // right under the fields, as an inline OK, the badge hides, and a field
  // that takes focus is brought to the middle of what's visible, so
  // nothing covers the field, its caret or its error.
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (mode !== "auto") return;
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [mode]);
  const phoneSized = mode === "phone" || (mode === "auto" && narrow);
  const keyboardOpen = usePhoneKeyboard(phoneSized);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("keyboard-open", keyboardOpen);
    return () => root.classList.remove("keyboard-open");
  }, [keyboardOpen]);
  // The keyboard's Return key says what it does (HF-62): "next" between
  // a question's fields, "done" on the last of several, "send" on the
  // last question's only field, and a new line in long text on phones.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const onFocus = (e: FocusEvent) => {
      const target = e.target;
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement))
        return;
      const fields = typingFields(container);
      const at = fields.indexOf(target);
      if (at < 0) return;
      target.enterKeyHint = enterKeyFor({
        textarea: target instanceof HTMLTextAreaElement,
        touch: touchScreen(),
        index: at,
        count: fields.length,
        lastStep: lastStepRef.current,
      });
    };
    container.addEventListener("focusin", onFocus);
    return () => container.removeEventListener("focusin", onFocus);
  }, []);
  useEffect(() => {
    const container = containerRef.current;
    if (!phoneSized || !container) return;
    const onFocus = (e: FocusEvent) => revealFocusedField(e.target);
    container.addEventListener("focusin", onFocus);
    return () => container.removeEventListener("focusin", onFocus);
  }, [phoneSized]);

  // Phones: keep the sticky answer bar above the on-screen keyboard. iOS
  // Safari doesn't shrink the layout viewport for the keyboard, so a bar
  // at bottom: 0 would sit behind it (question types §4).
  useEffect(() => {
    const viewport = window.visualViewport;
    const container = containerRef.current;
    if (!viewport || !container) return;
    const place = () => {
      const covered = Math.max(
        0,
        window.innerHeight - viewport.height - viewport.offsetTop,
      );
      container.style.setProperty("--st-kb", `${Math.round(covered)}px`);
    };
    place();
    viewport.addEventListener("resize", place);
    viewport.addEventListener("scroll", place);
    return () => {
      viewport.removeEventListener("resize", place);
      viewport.removeEventListener("scroll", place);
    };
  }, []);

  // A new step: stop moving and forget a "1" still waiting for its "0".
  // The grace period after an auto-advance was set when it fired; a step
  // reached with Enter or OK gets none, so fast typing isn't cut.
  useEffect(() => {
    keyLockRef.current.moving = false;
    const waiting = pendingDigitRef.current;
    if (waiting) {
      clearTimeout(waiting.timer);
      waiting.tile.removeAttribute("data-waiting");
      pendingDigitRef.current = null;
    }
  }, [currentId, contactStep]);

  useEffect(() => {
    if (!keepTypingRef.current) return;
    keepTypingRef.current = false;
    questionBoxRef.current
      ?.querySelector<HTMLInputElement>("input:not([type=hidden])")
      ?.focus();
  }, [contactStep]);

  useEffect(
    () => () => {
      if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
    },
    [],
  );

  const theme = compiled.schema.theme;
  // The steps this respondent can be asked: not the welcome screen, page
  // breaks (never a step here), or pool questions they weren't dealt.
  const leftOut = seed ? questionsLeftOut(compiled.schema, seed) : new Set<string>();
  const numbered = compiled.orderedQuestionIds.filter((id) => {
    const type = compiled.schema.questions.find((q) => q.id === id)?.type;
    // Only screens that take an answer (HF-59): a statement has none.
    return !!type && !NON_ANSWERABLE_TYPES.has(type) && !leftOut.has(id);
  });

  if (ending) {
    return (
      <EndingScreen
        ending={ending}
        madeWith={madeWith}
        scheduler={
          schedulingAllowed && ending.scheduler && endingRecall
            ? schedulerEmbedUrl(ending.scheduler, {
                ...contactFromAnswers(compiled.schema, endingRecall.answers),
                responseId: completedResponseId,
              })
            : null
        }
        meta={compiled.schema.meta}
        recallSource={endingRecall}
        extras={endingExtras}
        theme={theme}
        mode={mode}
        className={className}
        headingRef={endingHeadingRef}
        redirect={redirectOnEnding}
        sentLine={t.responseSent}
        countdown={t.takingYouTo}
        stayHere={t.stayHere}
        note={timer?.endingNote}
      />
    );
  }

  if (!question) {
    return (
      <Stage theme={theme} mode={mode} className={cn("min-h-[420px]", className)}>
        <p className="text-center text-sm text-(--st-muted)">
          This form has no questions yet.
        </p>
      </Stage>
    );
  }

  const entry = isEntryScreen(question);
  const stageBackground = review ? null : backgroundOf(media, reducedMotion);
  const stepId = question.id;
  const mediaNode =
    media && media.layout !== "background" ? (
      <QuestionMediaView
        key={stepId}
        media={media}
        onProgress={(share) => setWatchShare({ id: stepId, share })}
        onRelease={() => setWatched((w) => ({ ...w, [stepId]: true }))}
      />
    ) : null;
  const watchedNote =
    holdsNext && !holdActive ? (
      <p role="status" className="text-[13px] text-(--st-muted)">
        {t.videoWatched}
      </p>
    ) : null;
  // Counted along the way they actually go, so nothing they skipped (a
  // page break, a question they weren't dealt) leaves a gap (QA FC5-15).
  const number = numbered.includes(question.id)
    ? history.filter((id) => numbered.includes(id)).length + 1
    : 0;
  const movesOnByItself = autoAdvances(question, compiled.schema.meta);
  const primaryLabel = entry
    ? (timer &&
      question.type === "welcome_screen" &&
      (!question.settings.buttonLabel || question.settings.buttonLabel === "Start")
        ? timer.startLabel
        : recall(question.settings.buttonLabel)) ||
      (isLastStep
        ? (submitLabel ?? t.submit)
        : question.type === "statement"
          ? t.continue
          : t.start)
    : // Its own button text, answers piped in (P1 spec 14).
      renderRecall(question.buttonLabel, recallSource, { maxPipe: PIPE_LABEL_MAX }) ||
      (isLastStep
        ? compiled.schema.meta.reviewStep
          ? t.reviewAnswers
          : (submitLabel ?? t.submit)
        : t.ok);
  const enterHint = question.type === "long_text" ? t.newLine : t.pressEnter;
  // Lead capture fills the bar a detail at a time.
  const contactShare = contactFields ? (contactStep + 1) / contactFields.length : 1;
  // Counted along the way the logic sends them (F-51), not every
  // question in the form.
  const estimate = formProgress(
    compiled,
    {
      currentId: question.id,
      answers,
      history,
      counted: new Set(numbered),
      // Lead capture: the details already given count towards it.
      currentShare: contactFields ? contactShare - 1 / contactFields.length : 0,
    },
    engineOptions,
  );
  const progress = question.type === "welcome_screen" ? 0 : estimate.share;
  const progressLabel =
    question.type === "welcome_screen"
      ? null
      : progressText(estimate, compiled.schema.theme.progressLabel ?? "none");
  const welcome = question.type === "welcome_screen";

  return (
    <RuntimeStringsContext.Provider value={t}>
      <LeadProblemContext.Provider value={reportLeadProblem}>
        <UploadNamesContext.Provider value={uploadNames}>
          <Stage
            ref={containerRef}
            theme={
              stageBackground ? { ...theme, backgroundImageUrl: stageBackground } : theme
            }
            mode={mode}
            data-keyboard={keyboardOpen ? "open" : undefined}
            contentClassName={!review && isSideLayout(media) ? "fc-wide" : undefined}
            badge={madeWith ? <MadeWithBadge madeWith={madeWith} /> : undefined}
            progress={compiled.schema.theme.showProgress === false ? undefined : progress}
            progressLabel={progressLabel}
            corner={timer?.corner}
            banner={
              timer?.note ? (
                <NoticeBanner>{timer.note}</NoticeBanner>
              ) : notice && history.length === (noticeOnArrival ? resumedAt : 0) ? (
                <NoticeBanner>{notice}</NoticeBanner>
              ) : welcomeBack && history.length === resumedAt ? (
                <WelcomeBackBanner
                  text={t.welcomeBack}
                  startOver={
                    onStartOver ? { label: t.startOver, onClick: onStartOver } : undefined
                  }
                />
              ) : undefined
            }
            className={cn("min-h-[420px]", className)}
          >
            {/* Spam trap: invisible to people and skipped by keyboard and screen
          readers; bots that fill every field reveal themselves. The name
          is deliberately meaningless — browsers and password managers
          autofill fields called "website", "url" and the like, which once
          flagged a real person's submission. Autofill hints are switched
          off for the managers that honour them. A filled trap only flags
          the response; it is never discarded. */}
            <input
              type="text"
              name="zq7_hp"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              data-lpignore="true"
              data-1p-ignore="true"
              data-bwignore="true"
              data-form-type="other"
              className="pointer-events-none absolute -left-[9999px] size-px opacity-0"
            />
            {review ? (
              <div
                key="review"
                className="fc-question fc-step-in flex flex-col gap-(--st-gap)"
              >
                <ReviewScreen
                  ref={reviewHeadingRef}
                  compiled={compiled}
                  path={review.path}
                  answers={answers}
                  onEdit={editFromReview}
                  onBack={() => {
                    setReview(null);
                    setDirection("back");
                  }}
                  onSubmit={() => void finish(answers, review.endingId)}
                  submitting={submitting}
                  error={error}
                  recall={recall}
                  pipe={(q) => askedQuestion(q, recallSource)}
                  submitNote={submitNote}
                  submitLabel={submitLabel}
                  locked={locked}
                />
              </div>
            ) : (
              <div
                key={contactFields ? `${question.id}:${contactStep}` : question.id}
                ref={questionBoxRef}
                className={cn(
                  "fc-question flex flex-col gap-(--st-gap)",
                  // Phones: the question in the space above the answer bar,
                  // which goes last and to the bottom (stage.tsx). A third of
                  // the way down, not centred, so there's no gap above it
                  // (phone fixes P2-5); the welcome screen stays centred.
                  "in-data-[mode=phone]:flex-1 in-data-[mode=phone]:before:grow in-data-[mode=phone]:before:content-[''] in-data-[mode=phone]:after:grow in-data-[mode=phone]:after:content-['']",
                  "max-md:in-data-[mode=auto]:flex-1 max-md:in-data-[mode=auto]:before:grow max-md:in-data-[mode=auto]:before:content-[''] max-md:in-data-[mode=auto]:after:grow max-md:in-data-[mode=auto]:after:content-['']",
                  !welcome &&
                    "in-data-[mode=phone]:before:max-h-6 max-md:in-data-[mode=auto]:before:max-h-6",
                  direction === "back" ? "fc-step-in-back" : "fc-step-in",
                )}
              >
                {entry ? (
                  <div
                    className={cn(
                      "flex flex-col gap-4",
                      welcome &&
                        "in-data-[mode=desktop]:items-center in-data-[mode=desktop]:text-center md:in-data-[mode=auto]:items-center md:in-data-[mode=auto]:text-center",
                    )}
                  >
                    <MediaShell media={media} node={mediaNode}>
                      <h2
                        ref={questionHeadingRef}
                        tabIndex={-1}
                        className={cn(
                          stageTitleClass,
                          "outline-none focus-visible:shadow-none",
                        )}
                      >
                        {recall(question.label)}
                      </h2>
                      {question.description && (
                        <DescriptionText
                          className={cn(stageDescClass, "max-w-[460px]")}
                          text={recall(question.description) ?? ""}
                        />
                      )}
                      <ContentBlocks
                        key={`blocks-${question.id}`}
                        blocks={question.blocks}
                        recall={(text) => recall(text) ?? ""}
                      />
                      {question.type === "statement" && question.settings.summary && (
                        <SummaryCard
                          summary={question.settings.summary}
                          schema={compiled.schema}
                          values={recallSource.calcs ?? {}}
                          recall={(text) => recall(text) ?? ""}
                        />
                      )}
                      {welcome && timer?.welcomeText}
                      {error && <StageError>{error}</StageError>}
                      {isLastStep && !compiled.schema.meta.reviewStep && submitNote}
                      <div className="mt-2 flex items-center gap-3 in-data-[mode=phone]:w-full max-md:in-data-[mode=auto]:w-full">
                        {/* A summary: back to change an answer, and the
                        totals follow (Formflow features, stage 2). */}
                        {question.type === "statement" &&
                          question.settings.summary &&
                          history.some((id) => !autoFilled.has(id)) && (
                            <button
                              type="button"
                              aria-label={t.back}
                              onClick={goBack}
                              disabled={submitting}
                              className="grid size-(--st-btn-h) shrink-0 place-items-center rounded-(--st-br) border border-(--st-line) disabled:opacity-50"
                            >
                              <ChevronLeft aria-hidden className="size-5" />
                            </button>
                          )}
                        <StageButton
                          onClick={() => goNext()}
                          disabled={submitting || holdActive || (welcome && thinking)}
                          className={cn(
                            "relative overflow-hidden px-[26px] in-data-[mode=phone]:flex-1 max-md:in-data-[mode=auto]:flex-1",
                            holdActive && "opacity-70 disabled:cursor-not-allowed",
                          )}
                        >
                          {submitting && (
                            <span className="size-[15px] animate-spin rounded-full border-2 border-current border-t-transparent" />
                          )}
                          {submitting
                            ? "Submitting…"
                            : holdActive
                              ? t.watchToContinue
                              : primaryLabel}
                          {holdShare !== null && <HoldLine share={holdShare} />}
                        </StageButton>
                        {!submitting && (
                          <span className="text-[12.5px] text-(--st-muted) in-data-[mode=phone]:hidden max-md:in-data-[mode=auto]:hidden [@media(hover:none)]:hidden">
                            {enterHint}
                          </span>
                        )}
                      </div>
                      {welcome && timer?.welcomeExtra}
                      {watchedNote}
                    </MediaShell>
                  </div>
                ) : (
                  <MediaShell media={media} node={mediaNode}>
                    {number > 0 && (timer?.ring?.(question.id) ?? null) ? (
                      <div className="flex items-center justify-between gap-3">
                        <StageNumber n={number} />
                        {timer?.ring?.(question.id)}
                      </div>
                    ) : (
                      number > 0 && <StageNumber n={number} />
                    )}
                    <div className="flex flex-col gap-2">
                      <h2
                        ref={questionHeadingRef}
                        tabIndex={-1}
                        className={cn(
                          stageLabelClass,
                          "fc-question-label outline-none focus-visible:shadow-none",
                        )}
                      >
                        {recall(question.label)}
                        {question.required && question.type !== "contact_info" && (
                          <>
                            <span aria-hidden className="text-(--st-primary-ink)">
                              {" "}
                              *
                            </span>
                            <span className="sr-only"> {t.required}</span>
                          </>
                        )}
                      </h2>
                      {/* Said as it happens: an answer just made this one
                        required (P1 spec 9). */}
                      <span aria-live="polite" className="sr-only">
                        {requiredByRule ? t.nowRequired : ""}
                      </span>
                      {question.description && (
                        <DescriptionText
                          className={cn(stageDescClass, "fc-question-description")}
                          text={recall(question.description) ?? ""}
                        />
                      )}
                      {/* Under the title (P1 spec 13). */}
                      <ContentBlocks
                        key={`blocks-${question.id}`}
                        blocks={question.blocks}
                        recall={(text) => recall(text) ?? ""}
                        className="mt-1"
                      />
                    </div>
                    {question.blocks?.length ? (
                      <AnswerBelow
                        stepId={question.id}
                        label={t.answerBelow}
                        target={answerTarget}
                      />
                    ) : null}

                    <div data-slot="question-body" className="contents">
                      {/* The answers, for places counted from "How many
                        people?" (P2 spec 12). */}
                      <LimitAnswersContext.Provider value={answers}>
                        {locked?.has(question.id) ? (
                          <LockedAnswer
                            question={question}
                            value={answers[question.id]}
                            note={lockedNote}
                          />
                        ) : (
                          <RuntimeQuestionInput
                            key={question.id}
                            contactField={
                              contactFields && contactFields.length > 1
                                ? contactFields[contactStep]
                                : undefined
                            }
                            question={withDisplayOrder(
                              askedQuestion(question, recallSource),
                              seed,
                              answers,
                            )}
                            value={answers[question.id]}
                            onChange={setAnswer}
                            getResponseId={getResponseId}
                            invalid={!!error}
                          />
                        )}
                      </LimitAnswersContext.Provider>
                      {answerNotes?.[question.id] && (
                        <p className="text-[13px] text-(--st-muted)">
                          {answerNotes[question.id]}
                        </p>
                      )}
                      {answerAddons?.[question.id]}
                    </div>

                    {followUp?.questionId === question.id && (
                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="fc-follow-up"
                          className="text-(length:--st-tile) font-semibold text-(--st-text)"
                        >
                          <span className="block text-xs font-normal text-(--st-muted)">
                            {t.followUp}
                          </span>
                          {followUp.prompt}
                        </label>
                        <textarea
                          id="fc-follow-up"
                          autoFocus
                          rows={2}
                          maxLength={5000}
                          value={followUp.reply}
                          onChange={(e) =>
                            setFollowUp((f) => (f ? { ...f, reply: e.target.value } : f))
                          }
                          className="field-sizing-content w-full min-w-0 resize-none rounded-none border-0 border-b-2 border-(--st-line) bg-transparent py-2 text-(length:--st-input) leading-[1.45] text-(--st-text) outline-none focus:border-(--st-primary) focus-visible:shadow-none"
                        />
                        <p className="text-xs text-(--st-muted)">{t.followUpHint}</p>
                      </div>
                    )}

                    {error && <StageError>{error}</StageError>}
                    {isLastStep && !compiled.schema.meta.reviewStep && submitNote}

                    <StageActions
                      backLabel={t.back}
                      showBack={
                        (contactStep > 0 || history.some((id) => !autoFilled.has(id))) &&
                        !timer?.hidesBack(question.id, history.at(-1))
                      }
                      onBack={goBack}
                      onNext={() => goNext()}
                      label={primaryLabel}
                      submitting={submitting || thinking}
                      busyLabel={thinking ? t.thinking : undefined}
                      showCheck={!isLastStep && !movesOnByItself}
                      unanswered={
                        // Lead capture checks each detail as it goes.
                        question.required &&
                        question.type !== "contact_info" &&
                        !validateAnswer(question, answers[question.id]).ok &&
                        !blankForPlaces(question, limitControls?.counts, answers) &&
                        // A suggested default: pressing OK is how it's checked.
                        (question.type === "slider" ||
                          suggestedAnswer(question) === undefined ||
                          answers[question.id] !== undefined)
                      }
                      enterHint={enterHint}
                      hold={holdShare}
                      holdLabel={t.watchToContinue}
                    />
                    {watchedNote}
                  </MediaShell>
                )}

                {autoFilled.size > 0 && !entry && (
                  <p className="text-xs text-(--st-muted)">
                    {t.skippedKnown}{" "}
                    <button
                      type="button"
                      onClick={answerKnownAgain}
                      className="underline underline-offset-2"
                    >
                      {t.answerAgain}
                    </button>
                  </p>
                )}
                {savesProgress &&
                  currentIndex >= 0 &&
                  !entry &&
                  !encrypted?.ids.has(question.id) && (
                    <p className="text-xs text-(--st-muted)">
                      {question.type === "contact_info" ? t.detailsSaved : t.savedAsYouGo}
                    </p>
                  )}
                {onFinishLater && !entry && history.length > 0 && (
                  <FinishLater
                    key={question.id}
                    create={onFinishLater}
                    label={t.finishLater}
                  />
                )}
              </div>
            )}
          </Stage>
        </UploadNamesContext.Provider>
      </LeadProblemContext.Provider>
    </RuntimeStringsContext.Provider>
  );
}

/** A choice question's options as this respondent sees them: only the
 * carried-forward ones they're offered, and shuffled (fixed by the seed,
 * so a refresh doesn't reshuffle) when "Shuffle options" is on. */
export function withDisplayOrder(
  question: QuestionV1,
  seed: string | undefined,
  answers: AnswerMap,
): QuestionV1 {
  const settings = question.settings as {
    options?: { id: string }[];
    randomizeOptions?: boolean;
  };
  if (!settings.options) return question;
  const available = availableOptionIds(question, answers);
  let options = available
    ? settings.options.filter((o) => available.has(o.id))
    : settings.options;
  if (settings.randomizeOptions && seed) {
    options = seededShuffle(options, `${seed}:${question.id}`);
  }
  if (options === settings.options) return question;
  return { ...question, settings: { ...settings, options } } as QuestionV1;
}

/** "Finish later" (PRD P2.8): makes a resume link and shows it to copy. */
export function FinishLater({
  create,
  label,
}: {
  label: string;
  create: () => Promise<{ ok: true; url: string } | { ok: false; message: string }>;
}) {
  const [state, setState] = useState<
    | { kind: "idle" }
    | { kind: "pending" }
    | { kind: "link"; url: string; copied: boolean }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  if (state.kind === "link") {
    return (
      <div className="flex w-full max-w-[520px] flex-col gap-2 rounded-[10px] border border-(--st-line) p-3 text-[13.5px]">
        <label htmlFor="fc-resume-link" className="font-semibold">
          Your link to finish later
        </label>
        <div className="flex gap-2">
          <input
            id="fc-resume-link"
            readOnly
            value={state.url}
            onFocus={(e) => e.currentTarget.select()}
            className="min-w-0 flex-1 rounded-[6px] border border-(--st-line) bg-transparent px-2.5 py-1.5 text-[13px]"
          />
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(state.url).then(
                () => setState({ ...state, copied: true }),
                () => undefined,
              );
            }}
            className="rounded-[6px] border border-(--st-primary-ink) px-3 py-1.5 font-semibold text-(--st-primary-ink)"
          >
            {state.copied ? "Copied" : "Copy"}
          </button>
        </div>
        <span className="text-xs text-(--st-muted)">
          Open it on any device within 30 days to pick up where you left off. Anyone with
          the link can see your answers, so keep it to yourself.
        </span>
      </div>
    );
  }
  return (
    <p className="text-xs text-(--st-muted)">
      <button
        type="button"
        disabled={state.kind === "pending"}
        onClick={async () => {
          setState({ kind: "pending" });
          const result = await create();
          setState(
            result.ok
              ? { kind: "link", url: result.url, copied: false }
              : { kind: "error", message: result.message },
          );
        }}
        className="font-semibold text-(--st-primary-ink) underline underline-offset-2"
      >
        {state.kind === "pending" ? "…" : label}
      </button>
      {state.kind === "error" && <span role="alert"> {state.message}</span>}
    </p>
  );
}

/** An ending (Part 6 §6.4, Part 8 §3). With a redirect URL on the live
 * form: the response is already saved, so count down (the ending's or
 * the form's delay, 3s by default), then go in the same tab; if the
 * browser blocks it, the button stays. */
export function EndingScreen({
  ending,
  madeWith = null,
  scheduler,
  meta,
  recallSource,
  theme,
  mode,
  className,
  headingRef,
  redirect,
  sentLine = "Your response has been sent.",
  countdown = "Taking you to {host} in {n}…",
  stayHere = "Stay here",
  extras = null,
  note = null,
}: {
  /** Above everything: "Time's up. Your answers were submitted." (P3
   * spec 49). */
  note?: string | null;
  /** The countdown line and its link, in the form's language. */
  countdown?: string;
  stayHere?: string;
  /** A poll's results, a quiz's answer review (template library stage 3). */
  extras?: EndingExtras | null;
  ending: EndingV1;
  /** The live form's badge and card (runtime/made-with.tsx). */
  madeWith?: MadeWith | null;
  /** The booking page to show, already prefilled; null for none. */
  scheduler: string | null;
  meta: CompiledFormV1["schema"]["meta"];
  /** Final answers and variables, for {{score}}-style recall. */
  recallSource: RecallSource | null;
  theme: CompiledFormV1["schema"]["theme"];
  mode: StageMode;
  className?: string;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  redirect: boolean;
  /** The short line under a title with no text of its own (P2-1). */
  sentLine?: string;
}) {
  // {{reward.prize}}, {{reward.code}} and {{game.points}} (P3 spec 58).
  const source: RecallSource | null =
    recallSource && (extras?.reward || extras?.game)
      ? {
          ...recallSource,
          reward:
            extras.reward?.status === "played" && !extras.reward.noPrize
              ? { prize: extras.reward.label, code: extras.reward.code }
              : null,
          gamePoints: extras.game?.points ?? null,
        }
      : recallSource;
  const recall = (text: string | undefined) =>
    source ? renderRecall(text, source) : text;
  const destination = endingRedirect({ meta }, ending);
  const target =
    destination && recallSource
      ? renderRecallUrl(destination.url, recallSource)
      : destination?.url;
  // A booking page stays put: no countdown away from it (the button
  // still offers the redirect). An ending's own link only goes by itself
  // when its switch is on (P1 spec 17); "Stay here" stops it.
  const [stayed, setStayed] = useState(false);
  const counting =
    redirect &&
    !!target &&
    !scheduler &&
    !stayed &&
    // A reward game (P3 spec 58) waits for them: no countdown away.
    !extras?.reward &&
    (destination?.fromDefault || redirectsByItself(ending));
  const [secondsLeft, setSecondsLeft] = useState(destination?.delaySeconds ?? 0);
  const host = target ? safeHost(target) : null;
  const media = mediaOf(ending);
  const background = backgroundOf(media, useReducedMotion());
  const celebration = celebrationOf(ending);

  useEffect(() => {
    if (!counting || !target) return;
    if (secondsLeft <= 0) {
      leave(target, false);
      return;
    }
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [counting, target, secondsLeft]);

  return (
    <Stage
      theme={background ? { ...theme, backgroundImageUrl: background } : theme}
      mode={mode}
      progress={1}
      badge={madeWith ? <MadeWithBadge madeWith={madeWith} /> : undefined}
      className={cn("min-h-[420px]", className)}
      contentClassName={isSideLayout(media) ? "fc-wide" : undefined}
    >
      {/* Centred like the welcome screen (phone fixes P2-1). */}
      <div className="fc-ending fc-step-in relative z-[1] my-auto flex flex-col items-center gap-4 pb-10 text-center">
        <MediaShell
          media={media}
          node={media ? <QuestionMediaView key={ending.id} media={media} /> : null}
        >
          {note && (
            <p
              role="status"
              className="rounded-full border border-(--st-line) px-3.5 py-1 text-[14px] font-semibold text-(--st-text)"
            >
              {note}
            </p>
          )}
          {/* The reward game comes first (P3 spec 58). */}
          {extras?.reward && <RewardGameView reward={extras.reward} game={extras.game} />}
          {extras?.changesSaved && (
            <p
              role="status"
              data-testid="changes-saved"
              className="rounded-full border border-(--st-line) px-3.5 py-1 text-[14px] font-semibold text-(--st-text)"
            >
              Your changes are saved
            </p>
          )}
          {(!media || media.layout === "background") &&
          !extras?.changesSaved &&
          !(
            extras?.outcome &&
            recallSource &&
            outcomeHasArt(recallSource.schema, extras.outcome)
          ) ? (
            <EndingCelebration
              key={ending.id}
              celebration={celebration}
              color={theme.primaryColor}
              still={mode === "canvas"}
            />
          ) : null}
          {extras?.outcome && recallSource && (
            <OutcomeBadge schema={recallSource.schema} outcome={extras.outcome} />
          )}
          <h2
            ref={headingRef}
            tabIndex={-1}
            className={cn(stageTitleClass, "outline-none focus-visible:shadow-none")}
          >
            {recall(ending.title)}
          </h2>
          {extras?.outcome &&
            recallSource &&
            !namesOutcome(ending.title, ending.description) && (
              <OutcomeSummary schema={recallSource.schema} outcome={extras.outcome} />
            )}
          <p className={cn(stageDescClass, "max-w-[460px]")}>
            {ending.description ? recall(ending.description) : sentLine}
          </p>
          <ContentBlocks
            blocks={ending.blocks}
            recall={(text) => recall(text) ?? ""}
            centered
            className="max-w-[560px]"
          />
          {extras?.outcome && recallSource && (
            <OutcomeExtras schema={recallSource.schema} outcome={extras.outcome} />
          )}
          {extras?.game && !extras.reward && <GameEarned game={extras.game} />}
          {extras && recallSource && (
            <EndingExtrasView
              extras={extras}
              schema={recallSource.schema}
              answers={recallSource.answers}
            />
          )}
          {scheduler && (
            <iframe
              src={scheduler}
              title="Book a time"
              className="h-[660px] w-full rounded-[10px] border border-(--st-line) bg-white"
            />
          )}
          {counting && secondsLeft > 0 && (
            <p data-testid="redirect-countdown" className="text-[15px] text-(--st-muted)">
              {/* Heard once, not every second (P1 spec 17). */}
              <span className="sr-only" role="status">
                {fillCountdown(countdown, host ?? "", destination?.delaySeconds ?? 0)}
              </span>
              <span aria-hidden>
                {splitCountdown(countdown).map((part, i) =>
                  part === "{host}" ? (
                    <strong key={i} className="text-(--st-text)">
                      {host}
                    </strong>
                  ) : part === "{n}" ? (
                    <span key={i} className="tabular-nums">
                      {secondsLeft}
                    </span>
                  ) : (
                    part
                  ),
                )}
              </span>{" "}
              <button
                type="button"
                onClick={() => setStayed(true)}
                className="font-medium text-(--st-text) underline underline-offset-2"
              >
                {stayHere}
              </button>
            </p>
          )}
          {target && (
            <div className="mt-2 flex flex-col items-center gap-2 in-data-[mode=phone]:w-full max-md:in-data-[mode=auto]:w-full">
              <StageButton
                onClick={() => leave(target, true)}
                className="px-[26px] in-data-[mode=phone]:w-full max-md:in-data-[mode=auto]:w-full"
              >
                {recall(ending.buttonLabel) || `Continue to ${host}`}
              </StageButton>
            </div>
          )}
          {/* Free forms: under the creator's own button, if it has one
              (D-1). Only forms whose plan can't remove the badge get a card. */}
          {madeWith?.card && mode !== "canvas" && (
            <MakeOneCard madeWith={madeWith} place="endcard" />
          )}
        </MediaShell>
      </div>
    </Stage>
  );
}

function splitCountdown(template: string): string[] {
  return template.split(/(\{host\}|\{n\})/).filter(Boolean);
}

function fillCountdown(template: string, host: string, seconds: number): string {
  return template.replace("{host}", host).replace("{n}", String(seconds));
}

/**
 * Go to an ending's link. In a frame the page around it goes instead:
 * a tap may move the top window itself; the countdown asks the embed
 * script, which only does it for frames it made, and the button stays
 * for embeds that don't (P1 spec 17).
 */
function leave(url: string, tapped: boolean) {
  let framed = false;
  try {
    framed = window.self !== window.top;
  } catch {
    framed = true;
  }
  if (!framed) {
    window.location.assign(url);
    return;
  }
  if (tapped) {
    window.open(url, "_top");
    return;
  }
  for (const type of ["haikuform:redirect", "form:redirect"]) {
    window.parent.postMessage({ type, url }, "*");
  }
}

/** The answer area's first element: "Answer below" scrolls to it. */
function answerTarget(): Element | null {
  return document.querySelector('[data-slot="question-body"] > *');
}

function safeHost(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export type FormRuntimeProps = Parameters<typeof FormRuntime>[0];

/** The thin line on OK while Next waits for the video (P1 spec 2). */
function HoldLine({ share }: { share: number }) {
  return (
    <span
      aria-hidden
      data-testid="hold-progress"
      className="absolute inset-x-0 bottom-0 h-[3px] bg-current/25"
    >
      <span
        className="block h-full bg-current transition-[width] duration-500"
        style={{ width: `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%` }}
      />
    </span>
  );
}

/**
 * After an error: focus the field it's about (the first one marked
 * invalid, else the question's first control) and point it at the
 * message, so a screen reader reads both (bug list HF-53).
 */
function focusInvalidField(container: HTMLElement | null) {
  const inBody = (selectors: string[]) =>
    container?.querySelector<HTMLElement>(
      selectors.map((f) => `[data-slot="question-body"] ${f}`).join(", "),
    ) ?? null;
  const field =
    inBody(['[aria-invalid="true"]']) ??
    inBody([
      'input:not([type="hidden"]):not([disabled])',
      "textarea",
      '[role="radio"]',
      '[role="checkbox"]',
      '[role="switch"]',
      '[role="combobox"]',
      "button",
    ]);
  if (!field) return;
  const described = (field.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean);
  if (!described.includes(STAGE_ERROR_ID))
    field.setAttribute("aria-describedby", [...described, STAGE_ERROR_ID].join(" "));
  field.focus({ preventScroll: true });
}

/** The fields of the question on screen that take typing, in order
 * (a long text's box included). */
export function typingFields(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      [
        'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not([type="button"]):not([disabled]):not([readonly])',
        "textarea:not([disabled]):not([readonly])",
      ]
        .map((f) => `[data-slot="question-body"] ${f}`)
        .join(", "),
    ),
  );
}
