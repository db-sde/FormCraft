"use client";
import { DescriptionText } from "./range-consent-inputs";

import { clearDependents, withDependentRequired } from "@/domains/choice-lists/model";
import { useDependentNotes, useEmptyLevels } from "./dependent-dropdown";
import { endingOutcome } from "@/domains/quiz/outcomes";
import { LeadProblemContext, useLeadChecks } from "./lead-checks";
import { MadeWithBadge } from "./made-with";
import { LockedAnswer } from "./locked-answer";
import { LimitAnswersContext, useOptionLimitsControls } from "./option-limits";
import { blankForPlaces } from "@/domains/forms/option-limits";
import { mediaOf } from "@/domains/forms/media";
import { QuestionMediaView } from "./question-media";
import type { EndingExtras } from "@/domains/responses/after-submit";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { contactFromAnswers, schedulerEmbedUrl } from "@/domains/forms/scheduler";
import { uiStrings } from "@/domains/forms/i18n";
import {
  nextPageWithContent,
  pageOf,
  shownOnPage,
  splitPages,
} from "@/domains/forms/pages";
import type { EndingV1, QuestionV1, RowV1 } from "@/domains/forms/schema/v1";
import {
  gridColumns,
  groupIntoRows,
  ROW_GAP_PX,
  sideBySideFromPx,
} from "@/domains/forms/rows";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";
import {
  engineInputs,
  hasAnswer,
  hasRecall,
  questionLogicError,
  renderRecall,
  stateAt,
  validateAnswer,
  walkForm,
  withRuleRequired,
  afterReviewEdit,
  type AnswerMap,
  type RecallSource,
} from "@/domains/logic";
import { cn } from "cn";
import { useRuntimeStrings } from "./runtime-strings";
import { usePendingSaves } from "./pending-saves";
import { RuntimeStringsContext } from "./runtime-strings";
import { UploadNamesContext, useUploadNames } from "./upload-names";
import { RuntimeQuestionInput } from "./runtime-question-input";
import { suggestedAnswer, withSavedDefaults } from "@/domains/forms/defaults";
import { ReviewScreen } from "./review-screen";
import { SummaryCard } from "./summary-card";
import { calculationsOnPath } from "@/domains/logic/calculations";
import {
  EndingScreen,
  localEndingExtras,
  FinishLater,
  withDisplayOrder,
  type FormRuntimeProps,
} from "./form-runtime";
import {
  NoticeBanner,
  Stage,
  StageButton,
  StageError,
  WelcomeBackBanner,
  stageDescClass,
  stageTitleClass,
} from "./stage";
import type { Value } from "@/domains/forms/schema/logic-model";
import { PIPE_LABEL_MAX, askedQuestion } from "@/domains/logic/pipes";
import { ContentBlocks } from "./content-blocks";
import { useEncryptedQuestions } from "./encrypted-questions";

const PAGE_TITLE = cn(
  stageTitleClass,
  "fc-page-title outline-none focus-visible:shadow-none",
);
const QUESTION_LABEL =
  "fc-question-label text-[1.2rem] leading-snug font-semibold tracking-[-0.01em] text-pretty";

/**
 * The classic layout (master spec F-01): pages of several questions,
 * split by page breaks, with Next / Back between them and Submit on the
 * last. It runs on the same engine as the one-question-at-a-time layout:
 * a page shows its questions that are on the path for the answers so far
 * (walkForm), so show conditions, jumps, scores, random and adaptive
 * groups, carried-forward options and validation behave the same — a jump
 * to a later question just leaves out what's in between, on this page or
 * the next. Like FormRuntime, it never calls the network itself.
 *
 * Not here: AI follow-ups (a conversation one question at a time; the
 * builder warns) and Enter-to-continue (several fields share the screen,
 * so Enter moves within a field and the Next button moves on).
 */
export function ClassicFormRuntime({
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
  redirectOnEnding = false,
  hidden,
  onFinishLater,
  notice,
  submitNote,
  seed,
  madeWith = null,
  schedulingAllowed = true,
  language,
  known,
  lookups,
  scores,
  locked,
  lockedNote,
  answerNotes,
  answerAddons,
  submitLabel,
}: FormRuntimeProps) {
  const engineOptions = useMemo(() => ({ hidden, seed }), [hidden, seed]);
  const t = useMemo(() => uiStrings(language), [language]);
  const limitControls = useOptionLimitsControls();
  const pages = useMemo(() => splitPages(compiled), [compiled]);
  const formById = useMemo(
    () => new Map(compiled.schema.questions.map((q) => [q.id, q])),
    [compiled],
  );

  // Answers this visitor gave on another form ("ask once") are filled in
  // here — shown and editable — rather than skipped as one at a time.
  const dependentNotes = useDependentNotes();
  const emptyLevels = useEmptyLevels();
  const [answers, setAnswers] = useState<AnswerMap>(() => {
    const filled: AnswerMap = {};
    for (const [id, value] of Object.entries(known ?? {})) {
      const question = formById.get(id);
      if (question && validateAnswer(question, value).ok) filled[id] = value;
    }
    // "Save" defaults (P1 spec 15) under everything else.
    return withSavedDefaults(compiled.schema.questions, {
      ...filled,
      ...(initialAnswers ?? {}),
    });
  });
  const walk = useMemo(
    () => walkForm(compiled, answers, engineOptions),
    [compiled, answers, engineOptions],
  );
  const onPath = useMemo(() => new Set(walk.visitedQuestionIds), [walk]);
  // Questions as the logic rules say right now: a rule can make one
  // required or optional while its conditions hold (P1 spec 9).
  // Dependent dropdowns (P3 spec 57): not required while the level above
  // has nothing to pick under.
  const byId = useMemo(
    () =>
      new Map(
        [...formById].map(([id, q]) => [
          id,
          withDependentRequired(
            compiled.schema,
            withRuleRequired(q, walk.required),
            answers,
            emptyLevels,
          ),
        ]),
      ),
    [formById, walk, compiled.schema, answers, emptyLevels],
  );

  // Resumed: back on the page they were on, with the pages before it to
  // go back to. Fresh: the first page with something to show.
  const [opening] = useState(() => {
    const resumedAt = initialQuestionId ? pageOf(pages, initialQuestionId) : -1;
    const first = nextPageWithContent(pages, onPath, 0);
    const stack = [
      ...new Set((initialHistory ?? []).map((id) => pageOf(pages, id))),
    ].filter((i) => i >= 0 && i < resumedAt);
    return resumedAt >= 0
      ? { page: resumedAt, stack }
      : { page: first === -1 ? 0 : first, stack: [] as number[] };
  });
  const [pageIndex, setPageIndex] = useState(opening.page);
  const [pageStack, setPageStack] = useState<number[]>(opening.stack);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [thinking, setThinking] = useState(false);
  // Lead checks (P2 spec 5): what a check found when the respondent left
  // a field shows under that question.
  const leadChecks = useLeadChecks();
  const reportLeadProblem = useCallback((questionId: string, message: string | null) => {
    setErrors(({ [questionId]: _old, ...rest }) => {
      void _old;
      return message ? { ...rest, [questionId]: message } : rest;
    });
  }, []);
  // Next pressed while a signature was still saving: go on once saved.
  const pendingSaves = usePendingSaves();
  const advanceWhenSavedRef = useRef(false);
  const [ending, setEnding] = useState<EndingV1 | null>(null);
  // The review before submitting (F-60), and whether the page on screen
  // was opened from it (its button then goes back to the review).
  const [reviewing, setReviewing] = useState(false);
  const [editingFromReview, setEditingFromReview] = useState(false);
  const reviewShownRef = useRef<Set<string>>(new Set());
  // Names of files uploaded in this visit, for the review (F-60).
  const outerUploadNames = useUploadNames();
  const [ownUploadNames] = useState(() => new Map<string, string>());
  const uploadNames = outerUploadNames ?? ownUploadNames;
  const reviewHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const [endingRecall, setEndingRecall] = useState<RecallSource | null>(null);
  const [endingExtras, setEndingExtras] = useState<EndingExtras | null>(null);
  const [completedResponseId, setCompletedResponseId] = useState<string | undefined>();
  const ranLookupsRef = useRef(new Set<string>());
  const [resumeAfterLookup, setResumeAfterLookup] = useState(0);
  const pageHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const endingHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const page = pages[pageIndex];
  const shown = page ? shownOnPage(page, onPath) : [];
  // Encrypted answers aren't saved before submit (P3 spec 38, HF-106).
  const encrypted = useEncryptedQuestions();
  const encryptedOnPage = shown.some((id) => encrypted?.ids.has(id));
  const nextIndex = nextPageWithContent(pages, onPath, pageIndex + 1);
  const isLastPage = nextIndex === -1;
  const contentPages = pages.filter((p) => shownOnPage(p, onPath).length > 0);
  const position = page ? Math.max(0, contentPages.indexOf(page)) : 0;

  const resolvedHidden = useMemo(
    () => engineInputs(compiled, engineOptions).hidden,
    [compiled, engineOptions],
  );
  // Scores shown on this page, when the server keeps the points (QA
  // FC15-45): asked once as the page opens, for the answers before it.
  const [serverScores, setServerScores] = useState<{
    page: number;
    variables: Record<string, Value>;
  } | null>(null);
  const pageShowsScore = useMemo(() => {
    if (!scores || !page) return false;
    const names = (compiled.schema.variables ?? []).map((v) => `{{${v.name}}}`);
    const text = page.ids
      .map((id) => compiled.schema.questions.find((q) => q.id === id))
      .map((q) => `${q?.label ?? ""} ${q?.description ?? ""}`)
      .join(" ");
    return names.some((n) => text.includes(n));
  }, [scores, page, compiled]);
  useEffect(() => {
    if (!scores || !pageShowsScore || !page) return;
    let cancelled = false;
    const first = page.ids[0];
    const at = first ? walk.visitedQuestionIds.indexOf(first) : -1;
    const path =
      at === -1 ? walk.visitedQuestionIds : walk.visitedQuestionIds.slice(0, at + 1);
    void scores(answers, path).then(
      (variables) => {
        if (!cancelled && variables) setServerScores({ page: pageIndex, variables });
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
    // Asked once per page shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scores, pageShowsScore, pageIndex]);

  // A page's button takes the text of its last question that has one
  // (P1 spec 14), answers piped in.
  const buttonFrom = [...shown]
    .reverse()
    .map((id) => byId.get(id))
    .find((q) => q?.buttonLabel);
  const pageButtonLabel = buttonFrom
    ? renderRecall(buttonFrom.buttonLabel, sourceFor(buttonFrom.id), {
        maxPipe: PIPE_LABEL_MAX,
      })
    : "";

  /** Recall for an item reads the variables and calculations as they
   * stand before it: from the answers on the way there only. */
  function sourceFor(questionId: string): RecallSource {
    const path = walk.visitedQuestionIds.slice(
      0,
      walk.visitedQuestionIds.indexOf(questionId) + 1,
    );
    const variables =
      serverScores && serverScores.page === pageIndex
        ? serverScores.variables
        : stateAt(compiled, answers, path, engineOptions).variables;
    return {
      schema: compiled.schema,
      answers,
      variables,
      hidden: resolvedHidden,
      calcs: calculationsOnPath(compiled.schema, {
        answers,
        path,
        variables,
        hidden: resolvedHidden,
      }),
    };
  }
  function recall(text: string | undefined, questionId: string) {
    if (!text || !hasRecall(text)) return text;
    return renderRecall(text, sourceFor(questionId));
  }
  /** A summary screen's card, recalculated as answers on the page change. */
  function summaryFor(question: QuestionV1) {
    if (question.type !== "statement" || !question.settings.summary) return undefined;
    const source = sourceFor(question.id);
    return (
      <SummaryCard
        summary={question.settings.summary}
        schema={compiled.schema}
        values={source.calcs ?? {}}
        recall={(text) => renderRecall(text, source)}
      />
    );
  }

  /** The first question of each page before `index` that was on the path:
   * what's saved as this respondent's history, so a refresh comes back to
   * the same page with the same pages behind it. */
  function historyFor(stack: number[]): string[] {
    return stack.map((i) => shownOnPage(pages[i], onPath)[0] ?? pages[i].ids[0]);
  }

  function setAnswer(questionId: string, value: unknown) {
    // Dependent dropdowns (P3 spec 57): a changed level clears the ones
    // below it.
    const { answers: next, cleared } = clearDependents(
      compiled.schema,
      { ...answers, [questionId]: value },
      questionId,
      answers[questionId],
    );
    const changed = byId.get(questionId);
    if (cleared.length && changed) dependentNotes(cleared, changed);
    setAnswers(next);
    if (errors[questionId]) {
      setErrors(({ [questionId]: _done, ...rest }) => {
        void _done;
        return rest;
      });
    }
    setFormError(null);
    onAnswerChange?.(next, questionId, historyFor(pageStack));
  }

  /** Every check a question on this page has: its own answer rules, then
   * the form's conditional / cross-field checks. */
  function pageErrors(): Record<string, string> {
    const found: Record<string, string> = {};
    for (const id of shown) {
      const question = byId.get(id);
      if (!question || NON_ANSWERABLE_TYPES.has(question.type)) continue;
      // Nothing left to pick on a form kept open (HF-89).
      if (blankForPlaces(question, limitControls?.counts, answers)) continue;
      const check = validateAnswer(question, answers[id]);
      if (!check.ok) {
        found[id] = check.message;
        continue;
      }
      const path = walk.visitedQuestionIds.slice(
        0,
        walk.visitedQuestionIds.indexOf(id) + 1,
      );
      const logic = questionLogicError(compiled, answers, path, engineOptions);
      if (logic) found[id] = logic;
    }
    return found;
  }

  function focusQuestion(id: string) {
    const heading = document.getElementById(`fc-q-${id}`);
    heading?.focus({ preventScroll: false });
  }

  async function finish(finalAnswers: AnswerMap, endingId: string) {
    const show = (
      id: string,
      serverVariables?: Record<string, Value>,
      extras?: EndingExtras,
    ) => {
      setEnding(compiled.schema.endings.find((e) => e.id === id) ?? null);
      const walked = walkForm(compiled, finalAnswers, engineOptions);
      // Outcome quizzes (P3 spec 56): the server's outcome; in the
      // builder's preview, the one worked out here.
      const outcome =
        extras?.outcome ??
        (walked.outcome && !onComplete
          ? endingOutcome(compiled.schema, walked.outcome)
          : undefined);
      const shown = extras ?? localEndingExtras(compiled.schema, finalAnswers);
      setEndingExtras(outcome ? { ...shown, outcome } : shown);
      setEndingRecall({
        schema: compiled.schema,
        answers: finalAnswers,
        // The server's final scores win: the browser may not have the
        // option points to work them out (QA FC4-02).
        variables: { ...walked.variables, ...serverVariables },
        hidden: resolvedHidden,
        calcs: walked.calculations,
        outcome: outcome ?? null,
      });
    };
    if (!onComplete) return show(endingId);
    setSubmitting(true);
    const outcome = await onComplete(finalAnswers);
    if (outcome.ok && outcome.redirecting) return;
    setSubmitting(false);
    if (outcome.ok) {
      setCompletedResponseId(outcome.responseId);
      show(
        compiled.schema.endings.some((e) => e.id === outcome.endingId)
          ? outcome.endingId
          : endingId,
        outcome.variables,
        outcome.extras,
      );
      return;
    }
    // The server's answer is final: take the respondent to the page of the
    // first question it rejected, with each message under its question.
    const rejected = outcome.errors ?? [];
    if (rejected.length > 0 && reviewing) {
      setReviewing(false);
      setEditingFromReview(true);
    }
    if (rejected.length > 0) {
      const target = pageOf(pages, rejected[0].questionId);
      setErrors(Object.fromEntries(rejected.map((e) => [e.questionId, e.message])));
      if (target >= 0 && (target !== pageIndex || reviewing)) {
        setPageStack((stack) => stack.filter((i) => i < target));
        setPageIndex(target);
      } else {
        focusQuestion(rejected[0].questionId);
      }
      return;
    }
    setFormError(outcome.message);
  }

  function goNext() {
    if (submitting || thinking) return;
    if (pendingSaves > 0) {
      advanceWhenSavedRef.current = true;
      return;
    }
    // Required questions left at a suggested default (P1 spec 15) take it
    // as their answer, and ask to be checked first.
    const confirm: Record<string, string> = {};
    const confirmed: AnswerMap = {};
    for (const id of shown) {
      const question = byId.get(id);
      if (!question?.required || answers[id] !== undefined || question.type === "slider")
        continue;
      const suggestion = suggestedAnswer(question);
      if (suggestion === undefined) continue;
      confirmed[id] = suggestion;
      confirm[id] = t.checkDefault;
    }
    if (Object.keys(confirm).length > 0) {
      setAnswers({ ...answers, ...confirmed });
      setErrors(confirm);
      focusQuestion(shown.find((id) => confirm[id])!);
      return;
    }
    const found = pageErrors();
    setErrors(found);
    const firstInvalid = shown.find((id) => found[id]);
    if (firstInvalid) {
      focusQuestion(firstInvalid);
      return;
    }

    // Lead checks (P2 spec 5) on this page's email and phone answers: run
    // the ones not run yet, then refuse the page if any check failed.
    const leadIds = shown.filter((id) => {
      const q = byId.get(id);
      return !!q && !!leadChecks?.applies(q, answers[id]);
    });
    if (leadChecks && leadIds.length > 0) {
      const unchecked = leadIds.filter(
        (id) => !leadChecks.cached(byId.get(id)!, answers[id]),
      );
      if (unchecked.length > 0) {
        setThinking(true);
        void Promise.all(
          unchecked.map((id) => leadChecks.check(byId.get(id)!, answers[id])),
        ).then(() => {
          setThinking(false);
          setResumeAfterLookup((n) => n + 1);
        });
        return;
      }
      const refused: Record<string, string> = {};
      for (const id of leadIds) {
        const result = leadChecks.cached(byId.get(id)!, answers[id]);
        if (result && !result.ok) refused[id] = result.message;
      }
      const firstRefused = leadIds.find((id) => refused[id]);
      if (firstRefused) {
        setErrors(refused);
        focusQuestion(firstRefused);
        return;
      }
    }

    // External data for this page's trigger questions, before deciding
    // where to go (rules may read it).
    const pending = shown.filter((id) => {
      const key = `${id}:${JSON.stringify(answers[id] ?? null)}`;
      return lookups?.triggers.has(id) && !ranLookupsRef.current.has(key);
    });
    if (lookups && pending.length > 0) {
      setThinking(true);
      void (async () => {
        for (const id of pending) {
          ranLookupsRef.current.add(`${id}:${JSON.stringify(answers[id] ?? null)}`);
          await lookups.run(id, answers).catch(() => null);
        }
        setThinking(false);
        setResumeAfterLookup((n) => n + 1);
      })();
      return;
    }

    for (const id of shown) {
      const question = byId.get(id);
      if (question && !NON_ANSWERABLE_TYPES.has(question.type)) {
        // Shown on the page and left empty (it was optional): a skip.
        onStepEvent?.(
          hasAnswer(question, answers[id]) ? "question_answered" : "question_skipped",
          id,
        );
      }
    }
    if (editingFromReview) {
      // Changed from the review: run the logic again over every answer;
      // back to the review, or to the page of the first question the new
      // path still needs (F-60).
      const after = afterReviewEdit(
        compiled,
        answers,
        new Set([...reviewShownRef.current, ...shown]),
        engineOptions,
      );
      if (after.kind === "review") {
        openReview(after.path);
        return;
      }
      const target = pageOf(pages, after.questionId);
      if (target >= 0 && target !== pageIndex) {
        setPageStack(pagesBefore(target));
        setPageIndex(target);
        return;
      }
    }
    if (isLastPage) {
      if (compiled.schema.meta.reviewStep) {
        openReview(walk.visitedQuestionIds);
        return;
      }
      void finish(answers, walk.endingId);
      return;
    }
    const stack = [...pageStack, pageIndex];
    setPageStack(stack);
    setPageIndex(nextIndex);
    onAnswerChange?.(
      answers,
      shownOnPage(pages[nextIndex], onPath)[0] ?? pages[nextIndex].ids[0],
      historyFor(stack),
    );
  }

  /** The pages on the path before `target`: what Back walks through. */
  function pagesBefore(target: number): number[] {
    return pages
      .map((_, i) => i)
      .filter((i) => i < target && shownOnPage(pages[i], onPath).length > 0);
  }

  function openReview(path: string[]) {
    reviewShownRef.current = new Set(path);
    setEditingFromReview(false);
    setFormError(null);
    setReviewing(true);
  }

  function editFromReview(questionId: string) {
    if (submitting) return;
    const target = pageOf(pages, questionId);
    if (target < 0) return;
    setReviewing(false);
    setEditingFromReview(true);
    setPageStack(pagesBefore(target));
    setPageIndex(target);
    // Once the page is drawn, to the question itself.
    setTimeout(() => focusQuestion(questionId), 0);
  }

  function goBack() {
    if (pageStack.length === 0 || submitting || thinking) return;
    const prev = pageStack[pageStack.length - 1];
    const stack = pageStack.slice(0, -1);
    setPageStack(stack);
    setPageIndex(prev);
    setErrors({});
    setFormError(null);
    onAnswerChange?.(
      answers,
      shownOnPage(pages[prev], onPath)[0] ?? pages[prev].ids[0],
      historyFor(stack),
    );
  }

  // Latest goNext for the effect that resumes after a lookup returns.
  const goNextRef = useRef(goNext);
  useEffect(() => {
    goNextRef.current = goNext;
  });
  useEffect(() => {
    if (resumeAfterLookup > 0) goNextRef.current();
  }, [resumeAfterLookup]);
  useEffect(() => {
    if (pendingSaves > 0 || !advanceWhenSavedRef.current) return;
    advanceWhenSavedRef.current = false;
    goNextRef.current();
  }, [pendingSaves]);

  // A new page: back to its top, the page heading focused for screen
  // readers, and its questions counted as viewed (ids only).
  const viewedRef = useRef(new Set<string>());
  const firstPageRef = useRef(true);
  useEffect(() => {
    if (ending) return;
    for (const id of shown) {
      if (viewedRef.current.has(id)) continue;
      viewedRef.current.add(id);
      const question = byId.get(id);
      if (question && !NON_ANSWERABLE_TYPES.has(question.type)) {
        onStepEvent?.("question_viewed", id);
      }
    }
  });
  useEffect(() => {
    if (firstPageRef.current) {
      firstPageRef.current = false;
      return;
    }
    stageRef.current?.scrollIntoView?.({ block: "start" });
    pageHeadingRef.current?.focus({ preventScroll: true });
  }, [pageIndex]);
  useEffect(() => {
    if (ending) endingHeadingRef.current?.focus({ preventScroll: true });
  }, [ending]);
  useEffect(() => {
    if (reviewing) reviewHeadingRef.current?.focus({ preventScroll: true });
  }, [reviewing]);

  const theme = compiled.schema.theme;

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
      />
    );
  }

  if (!page) {
    return (
      <Stage theme={theme} mode={mode} className={cn("min-h-[420px]", className)}>
        <p className="text-center text-sm text-(--st-muted)">
          This form has no questions yet.
        </p>
      </Stage>
    );
  }

  const welcome = shown
    .map((id) => byId.get(id))
    .find((q) => q?.type === "welcome_screen");
  const heading =
    page.title ?? (position === 0 && !welcome ? compiled.schema.meta.title : null);
  const anyAnswered = Object.keys(answers).length > 0;

  return (
    <RuntimeStringsContext.Provider value={t}>
      <LeadProblemContext.Provider value={reportLeadProblem}>
        <UploadNamesContext.Provider value={uploadNames}>
          <Stage
            ref={stageRef}
            theme={theme}
            mode={mode}
            badge={madeWith ? <MadeWithBadge madeWith={madeWith} /> : undefined}
            progress={
              contentPages.length > 1 && compiled.schema.theme.showProgress !== false
                ? position / contentPages.length
                : undefined
            }
            progressLabel={pageProgressText(
              position,
              contentPages.length,
              compiled.schema.theme.progressLabel ?? "none",
            )}
            banner={
              notice && pageStack.length === 0 ? (
                <NoticeBanner>{notice}</NoticeBanner>
              ) : welcomeBack && pageStack.length === 0 ? (
                <WelcomeBackBanner text={t.welcomeBack} />
              ) : undefined
            }
            className={cn("fc-classic min-h-[420px]", className)}
            contentClassName="gap-8 py-6"
          >
            {/* Spam trap: see FormRuntime. */}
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
            {reviewing ? (
              <ReviewScreen
                ref={reviewHeadingRef}
                compiled={compiled}
                path={walk.visitedQuestionIds}
                answers={answers}
                onEdit={editFromReview}
                onBack={() => setReviewing(false)}
                onSubmit={() => void finish(answers, walk.endingId)}
                submitting={submitting}
                error={formError}
                recall={(text) => recall(text, walk.visitedQuestionIds.at(-1) ?? "")}
                pipe={(q) => askedQuestion(q, sourceFor(q.id))}
                submitNote={submitNote}
                submitLabel={submitLabel}
                locked={locked}
              />
            ) : (
              <>
                {heading && (
                  <header className="flex flex-col gap-2">
                    <h1 ref={pageHeadingRef} tabIndex={-1} className={PAGE_TITLE}>
                      {heading}
                    </h1>
                    {page.description && (
                      <p className={stageDescClass}>{page.description}</p>
                    )}
                  </header>
                )}
                <ClassicRows rows={compiled.schema.rows} shown={shown}>
                  {(id, i, inRow) => {
                    const question = byId.get(id);
                    if (!question) return null;
                    return (
                      <ClassicItem
                        key={id}
                        inRow={inRow}
                        question={question}
                        requiredByRule={question.required && !formById.get(id)?.required}
                        headingRef={!heading && i === 0 ? pageHeadingRef : undefined}
                        label={recall(question.label, id) ?? ""}
                        description={recall(question.description, id)}
                        blocks={
                          question.blocks?.length ? (
                            <ContentBlocks
                              blocks={question.blocks}
                              recall={(text) => recall(text, id) ?? ""}
                            />
                          ) : null
                        }
                        summary={summaryFor(question)}
                        input={
                          <LimitAnswersContext.Provider value={answers}>
                            {locked?.has(id) ? (
                              <LockedAnswer
                                question={question}
                                value={answers[id]}
                                note={lockedNote}
                              />
                            ) : (
                              <RuntimeQuestionInput
                                question={withDisplayOrder(
                                  askedQuestion(question, sourceFor(id)),
                                  seed,
                                  answers,
                                )}
                                value={answers[id]}
                                onChange={(value) => setAnswer(id, value)}
                                getResponseId={getResponseId}
                                invalid={!!errors[id]}
                                autoFocus={false}
                                idPrefix={`fc-${id}`}
                              />
                            )}
                            {answerNotes?.[id] && (
                              <p className="mt-1.5 text-[13px] text-(--st-muted)">
                                {answerNotes[id]}
                              </p>
                            )}
                            {answerAddons?.[id] && (
                              <div className="mt-1.5">{answerAddons[id]}</div>
                            )}
                          </LimitAnswersContext.Provider>
                        }
                        error={errors[id]}
                      />
                    );
                  }}
                </ClassicRows>

                {formError && <StageError>{formError}</StageError>}
                {isLastPage &&
                  !editingFromReview &&
                  !compiled.schema.meta.reviewStep &&
                  submitNote}
                <div className="flex flex-wrap items-center gap-3">
                  {pageStack.length > 0 && (
                    <button
                      type="button"
                      onClick={goBack}
                      disabled={submitting || thinking}
                      className="fc-back h-(--st-btn-h) rounded-(--st-br) border border-(--st-line) px-5 font-semibold disabled:opacity-50"
                    >
                      {t.back}
                    </button>
                  )}
                  <StageButton
                    onClick={goNext}
                    disabled={submitting || thinking}
                    aria-busy={submitting || thinking || undefined}
                    className="px-[26px] in-data-[mode=phone]:flex-1 max-md:in-data-[mode=auto]:flex-1"
                  >
                    {(submitting || thinking) && (
                      <span className="size-[15px] animate-spin rounded-full border-2 border-current border-t-transparent" />
                    )}
                    {submitting
                      ? "Submitting…"
                      : thinking
                        ? t.thinking
                        : editingFromReview
                          ? t.backToReview
                          : pageButtonLabel ||
                            (isLastPage
                              ? compiled.schema.meta.reviewStep
                                ? t.reviewAnswers
                                : (submitLabel ?? t.submit)
                              : t.next)}
                  </StageButton>
                  {contentPages.length > 1 && (
                    <span className="text-[13px] text-(--st-muted)">
                      Page {position + 1} of {contentPages.length}
                    </span>
                  )}
                </div>
                {savesProgress && !encryptedOnPage && (
                  <p className="text-xs text-(--st-muted)">{t.savedAsYouGo}</p>
                )}
                {onFinishLater && anyAnswered && (
                  <FinishLater
                    key={pageIndex}
                    create={onFinishLater}
                    label={t.finishLater}
                  />
                )}
              </>
            )}
          </Stage>
        </UploadNamesContext.Provider>
      </LeadProblemContext.Provider>
    </RuntimeStringsContext.Provider>
  );
}

function ClassicItem({
  question,
  label,
  description,
  blocks,
  summary,
  input,
  error,
  headingRef,
  requiredByRule,
  inRow,
}: {
  /** Side by side with others (P1 spec 7): its title block, input and
   * error are the row's three grid tracks, so the inputs line up and an
   * error under one doesn't move the others. */
  inRow?: boolean;
  question: QuestionV1;
  label: string;
  description?: string;
  /** Text, pictures and media under the title (P1 spec 13). */
  blocks?: React.ReactNode;
  summary?: React.ReactNode;
  input: React.ReactNode;
  error?: string;
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
  requiredByRule?: boolean;
}) {
  const t = useRuntimeStrings();
  const screen = question.type === "welcome_screen" || question.type === "statement";
  // The classic layout shows media above each question, whatever its
  // layout, and doesn't hold Next for a video (P1 spec 2).
  const media = mediaOf(question);
  const image = media ? (
    <QuestionMediaView key={question.id} media={{ ...media, layout: "above" }} />
  ) : null;

  if (question.type === "welcome_screen") {
    return (
      <header className="fc-welcome flex flex-col gap-3">
        {image}
        <h1
          id={`fc-q-${question.id}`}
          ref={headingRef}
          tabIndex={-1}
          className={PAGE_TITLE}
        >
          {label}
        </h1>
        {description && <DescriptionText className={stageDescClass} text={description} />}
        {blocks}
      </header>
    );
  }
  const head = (
    <>
      {image}
      <h2
        id={`fc-q-${question.id}`}
        ref={headingRef}
        tabIndex={-1}
        className={cn(QUESTION_LABEL, "outline-none focus-visible:shadow-none")}
      >
        {label}
        {question.required && !screen && question.type !== "contact_info" && (
          <>
            <span aria-hidden className="text-(--st-primary-ink)">
              {" "}
              *
            </span>
            <span className="sr-only"> {t.required}</span>
          </>
        )}
      </h2>
      {/* Said as it happens: an answer just made this one required (P1
          spec 9). */}
      <span aria-live="polite" className="sr-only">
        {requiredByRule ? t.nowRequired : ""}
      </span>
      {description && (
        <DescriptionText
          className={cn(stageDescClass, "fc-question-description -mt-1")}
          text={description}
        />
      )}
      {blocks}
      {summary}
    </>
  );
  return (
    <section
      aria-labelledby={`fc-q-${question.id}`}
      data-step-question={screen ? undefined : question.id}
      className={cn("fc-question flex flex-col gap-3", screen && "fc-statement")}
    >
      {inRow ? (
        <>
          <div className="fc-question-head flex min-w-0 flex-col gap-3">{head}</div>
          <div className="min-w-0">{input}</div>
          <div className="fc-row-error empty:hidden">
            {error && <StageError>{error}</StageError>}
          </div>
        </>
      ) : (
        <>
          {head}
          {input}
          {error && <StageError>{error}</StageError>}
        </>
      )}
    </section>
  );
}

/**
 * A page's questions, side by side where the form puts them in a row
 * (P1 spec 7). The page is a container: each row goes side by side once
 * the form card (not the window, so embeds behave the same) is wide
 * enough for every column's smallest width, and stacks below that.
 * Tab and screen readers go in the page's order: left to right, then
 * down.
 */
function ClassicRows({
  rows,
  shown,
  children,
}: {
  rows: RowV1[] | undefined;
  shown: string[];
  children: (id: string, index: number, inRow: boolean) => React.ReactNode;
}) {
  const grouped = groupIntoRows(shown, rows);
  if (!grouped.some((r) => r.row)) {
    return <>{shown.map((id, i) => children(id, i, false))}</>;
  }
  let index = 0;
  const css: string[] = [];
  const out = grouped.map(({ row, ids }) => {
    if (!row) return children(ids[0], index++, false);
    const key = `${row.id}-${ids.length}`;
    css.push(
      `@container fc-page (min-width:${sideBySideFromPx(row, ids.length)}px){` +
        `[data-fc-row="${key}"]{display:grid;grid-template-columns:${gridColumns(row.widths, ids.length)};column-gap:${ROW_GAP_PX}px;row-gap:12px}` +
        `[data-fc-row="${key}"]>.fc-question{display:grid;grid-row:span 3;grid-template-rows:subgrid;row-gap:12px}` +
        `[data-fc-row="${key}"] .fc-question-head{align-self:end}}`,
    );
    return (
      <div key={key} data-fc-row={key} className="fc-row flex flex-col gap-8">
        {ids.map((id) => children(id, index++, true))}
      </div>
    );
  });
  return (
    <div className="fc-page flex flex-col gap-8 [container:fc-page/inline-size]">
      <style>{css.join("")}</style>
      {out}
    </div>
  );
}

/** The classic layout counts pages, along the way the logic goes (F-51). */
function pageProgressText(
  position: number,
  pageCount: number,
  label: "none" | "percent" | "count" | "remaining",
): string | null {
  if (pageCount <= 1) return null;
  // The page on screen is one of those left (QA FC15-48).
  const left = pageCount - position;
  switch (label) {
    case "percent":
      return `${Math.round((position / pageCount) * 100)}% complete`;
    case "count":
      return `Page ${position + 1} of ${pageCount}`;
    case "remaining":
      return left <= 1 ? "Last page" : `${left} pages left`;
    default:
      return null;
  }
}
