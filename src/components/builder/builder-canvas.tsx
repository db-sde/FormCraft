"use client";

import { mediaOf } from "@/domains/forms/media";
import {
  isSideLayout,
  MediaShell,
  QuestionMediaView,
} from "@/components/runtime/question-media";
import { scrollToMediaSettings } from "./media-settings";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Eye, Flag, Palette } from "lucide-react";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { hasRecall, readableRecall } from "@/domains/logic/recall-pattern";
import { unsetJumps, optionLabel } from "@/domains/forms/answer-jumps";
import { CanvasOptions, editsOptionsOnCanvas } from "./canvas-options";
import { describeCondition } from "./logic/logic-ui";
import { ShowConditionDialog } from "./logic/question-logic-panel";
import { CONTACT_FIELD_LABELS } from "@/domains/forms/schema/question-types";
import type { EndingV1, QuestionV1, ThemeV1 } from "@/domains/forms/schema/v1";
import { celebrationOf } from "@/domains/forms/celebration";
import { EndingCelebration } from "@/components/runtime/celebration";
import { RuntimeQuestionInput } from "@/components/runtime/runtime-question-input";
import { defaultAnswer } from "@/domains/forms/defaults";
import {
  Stage,
  StageActions,
  StageButton,
  StageNumber,
  stageDescClass,
  stageLabelClass,
  stageTitleClass,
} from "@/components/runtime/stage";
import { TypeTile, questionTypeLabel, addKindOf } from "./question-meta";
import { useRecallMenu, type RecallChoice } from "./recall-menu";
import { cn } from "cn";
import { TapWord } from "@/components/shared/tap-word";
import { ContentBlocks } from "@/components/runtime/content-blocks";
import { SummaryCard } from "@/components/runtime/summary-card";
import { evaluateCalculations } from "@/domains/logic/calculations";
import { testAnswers } from "@/domains/logic/calculation-builder";
import { BLOCKS_SECTION_ID } from "./content-blocks-settings";

/** Text edited in place on the stage: the full width, growing taller as
 * it wraps with no inner scrollbar (phone fixes P2-6), no chrome until
 * focused, then a ring in the theme's primary colour. */
const EDITABLE =
  "-mx-1.5 block w-[calc(100%+0.75rem)] max-w-[calc(100%+0.75rem)] min-w-10 resize-none overflow-hidden rounded-[6px] border-0 bg-transparent px-1.5 py-0.5 [field-sizing:content] outline-none placeholder:text-current placeholder:opacity-40 focus:bg-white/35 focus:shadow-[0_0_0_2px_var(--st-primary)] focus-visible:shadow-[0_0_0_2px_var(--st-primary)]";

/**
 * Fits an in-place textarea's height to its text where the browser has
 * no `field-sizing: content` (Firefox): one row to start, taller as it
 * wraps, never an inner scrollbar. Re-fits on edits, on window resizes
 * (the column's width changes) and once the fonts load. Width always
 * comes from CSS.
 */
function useFitHeight(ref: React.RefObject<HTMLTextAreaElement | null>, value: string) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || CSS.supports("field-sizing", "content")) return;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    void document.fonts?.ready.then(fit);
    return () => window.removeEventListener("resize", fit);
  }, [ref, value]);
}

/** Escape leaves the field, so a stray key can't replace a selected
 * title (phone fixes P2-6). */
function blurOnEscape(e: React.KeyboardEvent<HTMLTextAreaElement>) {
  if (e.key !== "Escape" || e.nativeEvent.isComposing) return false;
  e.preventDefault();
  e.currentTarget.blur();
  return true;
}

const SAMPLE_QUESTION = {
  id: "sample",
  type: "single_select",
  label: "How did you hear about us?",
  description: "A sample question, styled with your theme.",
  required: true,
  order: 0,
  settings: {
    options: [
      { id: "a", label: "A friend or colleague" },
      { id: "b", label: "Search engine" },
      { id: "c", label: "A podcast" },
    ],
    allowOther: false,
  },
} as unknown as QuestionV1;

export type CanvasItem =
  | {
      kind: "question";
      question: QuestionV1;
      number: number;
      total: number;
      isLast: boolean;
    }
  | { kind: "ending"; ending: EndingV1 }
  | { kind: "theme" };

/** The builder's centre (Part 4): the selected step on the respondent
 * stage, label and description editable in place, the answer control
 * drawn but inert. */
export function BuilderCanvas({
  theme,
  item,
  onChangeQuestion,
  onChangeEnding,
  focusLabelId = null,
  onLabelFocused,
  recall = [],
  recallWarning = null,
  schema,
  onCommit,
  onOpenLogic,
  toolbar,
  banner,
}: {
  /** Above the stage: "Hidden on the live form" (P1 spec 10). */
  banner?: React.ReactNode;
  /** At the start of the row above the stage: the List / Map switch. */
  toolbar?: React.ReactNode;
  /** The whole form, for answer jumps and show conditions on the canvas
   * (builder fixes §1–3, §8). Without it the answers are a preview. */
  schema?: FormSchemaV1;
  onCommit?: (next: FormSchemaV1, undoMessage?: string) => void;
  onOpenLogic?: () => void;
  /** What "@" offers in the question's text (QA FC15-41). */
  recall?: RecallChoice[];
  /** Placeholders in the question's text that show as blank. */
  recallWarning?: string | null;
  /** A question whose text should take focus, selected, as soon as it's
   * on the stage (one just added) — so typing replaces the placeholder
   * wording without a click. */
  focusLabelId?: string | null;
  onLabelFocused?: () => void;
  theme: ThemeV1;
  item: CanvasItem;
  onChangeQuestion: (next: QuestionV1) => void;
  onChangeEnding: (next: EndingV1) => void;
}) {
  let chip: React.ReactNode;
  let typeLabel: string;
  let hint: React.ReactNode;
  let required: string | null = null;
  let foot: string;
  const [editingCondition, setEditingCondition] = useState(false);
  const [fixRule, setFixRule] = useState<{ optionId: string; n: number } | null>(null);
  const onCanvas =
    item.kind === "question" &&
    !!schema &&
    !!onCommit &&
    editsOptionsOnCanvas(item.question);
  const broken =
    item.kind === "question" && schema
      ? unsetJumps(schema).filter((u) => u.questionId === item.question.id)
      : [];

  if (item.kind === "question") {
    const q = item.question;
    chip = <TypeTile type={addKindOf(q)} size={20} bordered={false} />;
    typeLabel = questionTypeLabel(q);
    // Tap on a touch screen, and no Enter key to mention (phone fixes P3).
    hint = (
      <>
        <TapWord capital /> {onCanvas ? "any text" : "the text"} to edit it.
        <span className="pointer-coarse:hidden">
          {onCanvas ? " Enter ↵ adds the next option." : " Enter ↵ moves on."}
        </span>{" "}
        Type @ to show an earlier answer.
      </>
    );
    if (
      q.type !== "welcome_screen" &&
      q.type !== "statement" &&
      q.type !== "page_break" &&
      q.type !== "address" &&
      q.type !== "contact_info"
    ) {
      required = q.required ? "Required" : "Optional";
    }
    foot =
      q.type === "page_break"
        ? "Starts a new page in the classic layout. Use Preview to see the pages."
        : q.type === "welcome_screen" || q.type === "statement" || onCanvas
          ? "Changes save as you type. Use Preview to try the real form."
          : "This is a preview of the answer control and can’t be clicked. Use Preview to try the real form.";
  } else if (item.kind === "ending") {
    chip = (
      <span className="grid size-5 place-items-center rounded-[5px] bg-[var(--qt-screens-bg)] text-[var(--qt-screens-fg)]">
        <Flag className="size-3" />
      </span>
    );
    typeLabel = item.ending.isDefault ? "Default ending" : "Ending";
    hint =
      "Shown after the last question, or when a rule sends people here. Type @ to show an answer or a calculation.";
    foot = item.ending.redirectUrl
      ? `The button goes to ${item.ending.redirectUrl}`
      : "Add a redirect URL to show a button that takes people somewhere next.";
  } else {
    chip = (
      <span className="grid size-5 place-items-center rounded-[5px] bg-[var(--qt-scale-bg)] text-[var(--qt-scale-fg)]">
        <Palette className="size-3" />
      </span>
    );
    typeLabel = "Theme preview";
    hint = "This is what your theme looks like.";
    foot = "Showing a sample question with one option selected.";
  }

  return (
    <div className="flex min-h-full flex-col items-center gap-3.5 px-9 py-7">
      <div className="flex w-full max-w-[880px] items-center gap-2.5">
        {toolbar}
        <span className="border-ink bg-card flex shrink-0 items-center gap-2 rounded-full border py-[5px] pr-2.5 pl-1.5 text-[11.5px] font-bold tracking-[0.1em] uppercase">
          {chip}
          {typeLabel}
        </span>
        <span className="text-muted-foreground truncate text-[13px]">{hint}</span>
        <span className="flex-1" />
        {required && (
          <span className="text-muted-foreground text-[12.5px] font-semibold">
            {required}
          </span>
        )}
      </div>

      {banner}
      {item.kind === "question" && schema && item.question.visibleIf && (
        <div className="bg-card border-ink flex w-full max-w-[860px] items-center gap-2.5 rounded-md border px-3.5 py-2.5 text-[13.5px]">
          <Eye className="text-muted-foreground size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <b>Shown only when</b> {describeCondition(item.question.visibleIf, schema)}
          </span>
          <button
            type="button"
            onClick={() => setEditingCondition(true)}
            className="fc-focus text-primary shrink-0 rounded-xs font-semibold hover:underline"
          >
            Edit condition
          </button>
        </div>
      )}
      {item.kind === "question" && schema && broken.length > 0 && (
        <div
          role="status"
          className="flex w-full max-w-[860px] items-center gap-2.5 rounded-md border border-[#B42318] bg-[#FDECEA] px-3.5 py-2.5 text-[13.5px] text-[#B42318]"
        >
          <AlertTriangle className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <b>
              {broken.length === 1
                ? "A jump has nowhere to go."
                : `${broken.length} jumps have nowhere to go.`}
            </b>{" "}
            {(() => {
              const first = broken[0]!;
              const answer = first.optionId
                ? `“${optionLabel(schema, item.question.id, first.optionId)}”`
                : null;
              const went = first.was
                ? `${answer ?? "It"} went to “${first.was}”, which was deleted. `
                : "";
              return `${went}Until you fix it, people ${answer ? `who pick ${answer} ` : ""}go to the next question.`;
            })()}
          </span>
          <button
            type="button"
            onClick={() => {
              const optionId = broken[0]!.optionId;
              if (onCanvas && optionId)
                setFixRule((f) => ({ optionId, n: (f?.n ?? 0) + 1 }));
              else onOpenLogic?.();
            }}
            className="fc-focus shrink-0 rounded-xs font-semibold underline underline-offset-2"
          >
            Fix the jump
          </button>
        </div>
      )}
      {editingCondition && item.kind === "question" && schema && (
        <ShowConditionDialog
          schema={schema}
          question={item.question}
          onChange={onChangeQuestion}
          onClose={() => setEditingCondition(false)}
        />
      )}

      <div
        className={cn(
          "border-ink shadow-lift aspect-[4/3] max-h-[calc(100dvh-190px)] min-h-[460px] w-full max-w-[860px] overflow-hidden rounded-lg border bg-white",
          // Hidden on the live form: greyed, still editable.
          banner && "opacity-50 focus-within:opacity-100",
        )}
      >
        {item.kind === "question" && (
          <QuestionStage
            theme={theme}
            question={item.question}
            number={item.number}
            total={item.total}
            isLast={item.isLast}
            onChange={onChangeQuestion}
            focusLabel={focusLabelId === item.question.id}
            onLabelFocused={onLabelFocused}
            recall={recall}
            recallWarning={recallWarning}
            summary={
              schema &&
              item.question.type === "statement" &&
              item.question.settings.summary ? (
                <CanvasSummary schema={schema} summary={item.question.settings.summary} />
              ) : null
            }
            answers={
              onCanvas &&
              schema &&
              onCommit !== undefined &&
              editsOptionsOnCanvas(item.question) ? (
                <CanvasOptions
                  schema={schema}
                  question={item.question}
                  onChange={onChangeQuestion}
                  onCommit={onCommit}
                  onOpenLogic={() => onOpenLogic?.()}
                  openRuleFor={fixRule}
                />
              ) : null
            }
          />
        )}
        {item.kind === "ending" && (
          <EndingStage
            theme={theme}
            ending={item.ending}
            onChange={onChangeEnding}
            focusTitle={focusLabelId === item.ending.id}
            onTitleFocused={onLabelFocused}
            recall={recall}
          />
        )}
        {item.kind === "theme" && (
          <Stage
            theme={theme}
            mode="canvas"
            {...canvasProgress(theme, 0.3, 3, 10)}
            className="size-full"
          >
            <StageNumber n={3} />
            <div className="flex flex-col gap-2">
              <h2 className={stageLabelClass}>
                {SAMPLE_QUESTION.label}
                <span aria-hidden className="text-(--st-primary-ink)">
                  {" "}
                  *
                </span>
              </h2>
              <p className={stageDescClass}>{SAMPLE_QUESTION.description}</p>
            </div>
            <RuntimeQuestionInput
              question={SAMPLE_QUESTION}
              value="a"
              onChange={() => undefined}
              preview
            />
            <StageActions
              showBack={false}
              label="OK"
              showCheck
              inert
              enterHint="press Enter ↵"
            />
          </Stage>
        )}
      </div>

      <span className="text-muted-foreground text-center text-[12.5px]">{foot}</span>
    </div>
  );
}

function QuestionStage({
  theme,
  question,
  number,
  total,
  isLast,
  onChange,
  focusLabel = false,
  onLabelFocused,
  recall,
  recallWarning,
  answers,
  summary,
}: {
  /** The answers edited in place, instead of the inert preview. */
  answers?: React.ReactNode;
  /** A summary screen's lines, worked out with test answers (NF26-18). */
  summary?: React.ReactNode;
  recall: RecallChoice[];
  recallWarning: string | null;
  theme: ThemeV1;
  question: QuestionV1;
  number: number;
  total: number;
  isLast: boolean;
  onChange: (next: QuestionV1) => void;
  focusLabel?: boolean;
  onLabelFocused?: () => void;
}) {
  const entry = question.type === "welcome_screen" || question.type === "statement";
  const labelRef = useRef<HTMLTextAreaElement | null>(null);
  const descriptionRef = useRef<HTMLTextAreaElement | null>(null);
  const labelRecall = useRecallMenu({
    ref: labelRef,
    value: question.label,
    choices: recall,
    onPick: (label) => onChange({ ...question, label }),
  });
  const descriptionRecall = useRecallMenu({
    ref: descriptionRef,
    value: question.description ?? "",
    choices: recall,
    onPick: (description) => onChange({ ...question, description }),
  });
  useFitHeight(labelRef, question.label);
  useFitHeight(descriptionRef, question.description ?? "");
  // Lead capture is asked one detail per screen; the card shows one of
  // them at a time, and the creator can flip between them.
  const [screenPick, setScreenPick] = useState({ id: question.id, index: 0 });
  const [labelFocused, setLabelFocused] = useState(false);
  const contactFields =
    question.type === "contact_info" && question.settings.fields.length > 1
      ? question.settings.fields
      : null;
  const screen = contactFields
    ? Math.min(
        screenPick.id === question.id ? screenPick.index : 0,
        contactFields.length - 1,
      )
    : 0;
  useEffect(() => {
    if (!focusLabel) return;
    const el = labelRef.current;
    if (el) {
      el.focus({ preventScroll: true });
      el.select();
    }
    onLabelFocused?.();
  }, [focusLabel, question.id, onLabelFocused]);

  // min-w-0 grow: beside the required "*" the title fills the row and
  // wraps at the column's edge, as in Preview; without it the flex item
  // shrank to the text and every title wrapped once.
  const media = mediaOf(question);
  const mediaNode =
    media && media.layout !== "background" ? (
      <QuestionMediaView media={media} preview onSelect={scrollToMediaSettings} />
    ) : null;
  const stageTheme =
    media?.layout === "background" ? { ...theme, backgroundImageUrl: media.url } : theme;
  const wide = isSideLayout(media) ? "fc-wide" : undefined;

  // Pipes read as words while the title isn't being edited (round-two
  // retest N-1); the text itself, with its {{…}}, shows on focus.
  const readableLabel =
    !labelFocused && hasRecall(question.label)
      ? readableRecall(
          question.label,
          recall
            .filter((c) => c.token.startsWith("{{answer:"))
            .map((c) => ({ id: c.token.slice(9, -2), label: c.label })),
        )
      : null;
  const label = (
    <div className="relative min-w-0 grow">
      <textarea
        key={`l-${question.id}`}
        ref={labelRef}
        rows={1}
        value={question.label}
        placeholder="Question text"
        aria-label="Question text"
        onFocus={() => setLabelFocused(true)}
        onBlur={() => setLabelFocused(false)}
        onChange={(e) => {
          onChange({ ...question, label: e.target.value });
          labelRecall.onInput(e.target.value, e.target.selectionStart);
        }}
        onKeyDown={(e) => {
          if (labelRecall.onKeyDown(e)) return;
          if (blurOnEscape(e)) return;
          // Enter moves on (Shift+Enter is a new line): to the first option
          // of a choice question, otherwise to "Add question".
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          const next =
            document.querySelector<HTMLElement>("[data-canvas-option]") ??
            document.querySelector<HTMLElement>("[data-option-input]") ??
            document.querySelector<HTMLElement>("[data-add-question]");
          if (!next) return;
          next.focus();
          if (next instanceof HTMLInputElement) next.select();
        }}
        className={cn(
          EDITABLE,
          entry ? stageTitleClass : stageLabelClass,
          readableLabel !== null && "text-transparent",
        )}
      />
      {readableLabel !== null && (
        <div
          aria-hidden
          data-testid="canvas-title-readable"
          className={cn(
            "pointer-events-none absolute inset-0 overflow-hidden pt-0.5 whitespace-pre-wrap",
            entry ? stageTitleClass : stageLabelClass,
          )}
        >
          {readableLabel}
        </div>
      )}
      {labelRecall.menu}
      {recallWarning && (
        <p role="status" className="mt-1 text-[12.5px] text-(--st-muted)">
          {recallWarning}
        </p>
      )}
    </div>
  );
  const description = (
    <div className="relative">
      <textarea
        key={`d-${question.id}`}
        ref={descriptionRef}
        rows={1}
        value={question.description ?? ""}
        placeholder="Description (optional)"
        aria-label="Description"
        onChange={(e) => {
          onChange({ ...question, description: e.target.value });
          descriptionRecall.onInput(e.target.value, e.target.selectionStart);
        }}
        onKeyDown={(e) => {
          if (descriptionRecall.onKeyDown(e)) return;
          blurOnEscape(e);
        }}
        className={cn(EDITABLE, stageDescClass, "max-w-[520px]")}
      />
      {descriptionRecall.menu}
      {question.blocks?.length ? (
        // Under the title (P1 spec 13): drawn as respondents see it; a
        // click opens its settings.
        <div
          className="mt-3 cursor-pointer"
          onClick={() =>
            document
              .getElementById(BLOCKS_SECTION_ID)
              ?.scrollIntoView({ block: "start", behavior: "smooth" })
          }
        >
          <ContentBlocks blocks={question.blocks} preview />
        </div>
      ) : null}
    </div>
  );

  if (question.type === "page_break") {
    return (
      <Stage theme={theme} mode="canvas" className="size-full">
        <div className="flex flex-col gap-4">
          <div
            aria-hidden
            className="flex items-center gap-3 text-[12px] font-bold tracking-[0.1em] text-(--st-muted) uppercase"
          >
            <span className="h-px flex-1 border-t-2 border-dashed border-(--st-line)" />
            New page
            <span className="h-px flex-1 border-t-2 border-dashed border-(--st-line)" />
          </div>
          <textarea
            key={`l-${question.id}`}
            ref={labelRef}
            rows={1}
            value={question.label}
            placeholder="Page title (optional)"
            aria-label="Page title"
            onChange={(e) => onChange({ ...question, label: e.target.value })}
            onKeyDown={blurOnEscape}
            className={cn(EDITABLE, stageTitleClass)}
          />
          {description}
        </div>
      </Stage>
    );
  }

  if (entry) {
    const buttonLabel =
      question.settings.buttonLabel ||
      (isLast ? "Submit" : question.type === "statement" ? "Continue" : "Start");
    return (
      <Stage
        theme={stageTheme}
        mode="canvas"
        contentClassName={wide}
        {...canvasProgress(
          theme,
          question.type === "welcome_screen" ? 0 : number / Math.max(total, 1),
          question.type === "welcome_screen" ? 0 : number,
          total,
        )}
        className="size-full"
      >
        <div className="flex flex-col gap-4">
          <MediaShell media={media} node={mediaNode}>
            {label}
            {description}
            {summary}
            <div className="mt-2 flex items-center gap-3">
              <StageButton
                tabIndex={-1}
                aria-hidden
                className="pointer-events-none px-[26px]"
              >
                {buttonLabel}
              </StageButton>
              <span className="text-[12.5px] text-(--st-muted) in-data-[mode=phone]:hidden pointer-coarse:hidden">
                press Enter ↵
              </span>
            </div>
          </MediaShell>
        </div>
      </Stage>
    );
  }

  return (
    <Stage
      theme={stageTheme}
      mode="canvas"
      contentClassName={wide}
      {...canvasProgress(
        theme,
        (number - 1 + (contactFields ? (screen + 1) / contactFields.length : 1)) /
          Math.max(total, 1),
        number,
        total,
      )}
      className="size-full"
    >
      <MediaShell media={media} node={mediaNode}>
        <StageNumber n={number} />
        <div className="flex flex-col gap-2">
          <div className="flex items-start">
            {label}
            {question.required && question.type !== "contact_info" && (
              <span
                aria-hidden
                className={cn(stageLabelClass, "pl-1 text-(--st-primary-ink)")}
              >
                *
              </span>
            )}
          </div>
          {description}
        </div>
        {contactFields && (
          <div
            role="tablist"
            aria-label="Screens of this question"
            className="flex flex-wrap items-center gap-1.5 text-[12.5px]"
          >
            {contactFields.map((field, i) => (
              <button
                key={field}
                type="button"
                role="tab"
                aria-selected={i === screen}
                onClick={() => setScreenPick({ id: question.id, index: i })}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 font-semibold transition-colors",
                  i === screen
                    ? "border-(--st-primary-ink) text-(--st-primary-ink)"
                    : "border-(--st-line) text-(--st-muted) hover:text-(--st-text)",
                )}
              >
                {i + 1}. {CONTACT_FIELD_LABELS[field]}
              </button>
            ))}
            <span className="text-(--st-muted)">each is its own screen</span>
          </div>
        )}
        {answers ?? (
          <RuntimeQuestionInput
            key={`${question.id}:${contactFields ? contactFields[screen] : ""}`}
            question={question}
            contactField={contactFields ? contactFields[screen] : undefined}
            // A saved default shows as the answer (P1 spec 15); a suggested
            // one shows with its tag.
            value={
              question.default?.mode === "save" ? defaultAnswer(question) : undefined
            }
            onChange={() => undefined}
            preview
          />
        )}
        <StageActions
          showBack={false}
          // Its own text, pipes named (P1 spec 14).
          label={
            (question.buttonLabel &&
              readableRecall(
                question.buttonLabel,
                recall
                  .filter((c) => c.token.startsWith("{{answer:"))
                  .map((c) => ({ id: c.token.slice(9, -2), label: c.label })),
              )) ||
            (isLast ? "Submit" : "OK")
          }
          showCheck={!isLast && !question.buttonLabel}
          inert
          enterHint={
            question.type === "long_text"
              ? "Shift ⇧ + Enter ↵ for a new line"
              : "press Enter ↵"
          }
        />
      </MediaShell>
    </Stage>
  );
}

function EndingStage({
  theme,
  ending,
  onChange,
  focusTitle = false,
  onTitleFocused,
  recall,
}: {
  theme: ThemeV1;
  ending: EndingV1;
  onChange: (next: EndingV1) => void;
  /** A new ending: its title takes focus, selected, ready to type over. */
  focusTitle?: boolean;
  onTitleFocused?: () => void;
  /** What "@" offers: every answer, and the calculations (NF26-11). */
  recall: RecallChoice[];
}) {
  const titleRef = useRef<HTMLTextAreaElement | null>(null);
  const descriptionRef = useRef<HTMLTextAreaElement | null>(null);
  const titleRecall = useRecallMenu({
    ref: titleRef,
    value: ending.title,
    choices: recall,
    onPick: (title) => onChange({ ...ending, title }),
  });
  const descriptionRecall = useRecallMenu({
    ref: descriptionRef,
    value: ending.description ?? "",
    choices: recall,
    onPick: (description) => onChange({ ...ending, description }),
  });
  useFitHeight(titleRef, ending.title);
  useFitHeight(descriptionRef, ending.description ?? "");
  useEffect(() => {
    if (!focusTitle) return;
    titleRef.current?.focus({ preventScroll: true });
    titleRef.current?.select();
    onTitleFocused?.();
  }, [focusTitle, ending.id, onTitleFocused]);
  const endingMedia = mediaOf(ending);
  return (
    <Stage
      theme={
        endingMedia?.layout === "background"
          ? { ...theme, backgroundImageUrl: endingMedia.url }
          : theme
      }
      contentClassName={isSideLayout(endingMedia) ? "fc-wide" : undefined}
      mode="canvas"
      {...canvasProgress(theme, 1, 0, 0)}
      className="size-full"
    >
      <div className="my-auto flex flex-col items-center gap-4 pb-10 text-center">
        <MediaShell
          media={endingMedia}
          node={
            endingMedia && endingMedia.layout !== "background" ? (
              <QuestionMediaView
                media={endingMedia}
                preview
                onSelect={scrollToMediaSettings}
              />
            ) : null
          }
        >
          {(!endingMedia || endingMedia.layout === "background") && (
            <EndingCelebration
              celebration={celebrationOf(ending)}
              color={theme.primaryColor}
              still
            />
          )}
          <div className="relative w-full text-left">
            <textarea
              key={`l-${ending.id}`}
              ref={titleRef}
              rows={1}
              value={ending.title}
              placeholder="Thank you!"
              aria-label="Ending title"
              onChange={(e) => {
                onChange({ ...ending, title: e.target.value });
                titleRecall.onInput(e.target.value, e.target.selectionStart);
              }}
              onKeyDown={(e) => {
                if (titleRecall.onKeyDown(e)) return;
                blurOnEscape(e);
              }}
              className={cn(EDITABLE, stageTitleClass, "text-center")}
            />
            {titleRecall.menu}
          </div>
          <div className="relative w-full max-w-[460px] text-left">
            <textarea
              key={`d-${ending.id}`}
              ref={descriptionRef}
              rows={1}
              value={ending.description ?? ""}
              placeholder="Your response has been sent."
              aria-label="Ending description"
              onChange={(e) => {
                onChange({ ...ending, description: e.target.value });
                descriptionRecall.onInput(e.target.value, e.target.selectionStart);
              }}
              onKeyDown={(e) => {
                if (descriptionRecall.onKeyDown(e)) return;
                blurOnEscape(e);
              }}
              className={cn(EDITABLE, stageDescClass, "text-center")}
            />
            {descriptionRecall.menu}
          </div>
          {ending.blocks?.length ? (
            <div
              className="w-full max-w-[560px] cursor-pointer"
              onClick={() =>
                document
                  .getElementById(BLOCKS_SECTION_ID)
                  ?.scrollIntoView({ block: "start", behavior: "smooth" })
              }
            >
              <ContentBlocks blocks={ending.blocks} preview centered />
            </div>
          ) : null}
          {ending.redirectUrl && (
            <StageButton
              tabIndex={-1}
              aria-hidden
              className="pointer-events-none mt-2 px-[26px]"
            >
              {ending.buttonLabel || "Continue"}
            </StageButton>
          )}
        </MediaShell>
      </div>
    </Stage>
  );
}

/** The progress bar and its words as the live form shows them: no bar
 * when it's switched off, and the chosen label (QA FC17-24). */
/** A summary screen's lines on the canvas, with the test answers the
 * calculation editor uses, so the owner sees what respondents will. */
function CanvasSummary({
  schema,
  summary,
}: {
  schema: FormSchemaV1;
  summary: NonNullable<Extract<QuestionV1, { type: "statement" }>["settings"]["summary"]>;
}) {
  const values = useMemo(
    () => evaluateCalculations(schema, { answers: testAnswers(schema) }),
    [schema],
  );
  return (
    <div className="flex flex-col gap-1.5">
      <SummaryCard summary={summary} schema={schema} values={values} recall={(t) => t} />
      <span className="text-[12px] text-(--st-muted)">Shown with test answers.</span>
    </div>
  );
}

function canvasProgress(
  theme: ThemeV1,
  share: number,
  current: number,
  total: number,
): { progress?: number; progressLabel?: string | null } {
  if (theme.showProgress === false) return {};
  const label =
    theme.progressLabel === "percent"
      ? `${Math.round(share * 100)}% complete`
      : theme.progressLabel === "count" && current > 0
        ? `Question ${current} of ${total}`
        : theme.progressLabel === "remaining" && current > 0
          ? total - current + 1 <= 1
            ? "Last question"
            : `${total - current + 1} questions left`
          : null;
  return { progress: share, progressLabel: label };
}
