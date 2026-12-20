"use client";

import { useState } from "react";
import { Timer } from "lucide-react";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { createQuestion, insertQuestion } from "@/domains/forms/builder";
import {
  canBeTimed,
  DEFAULT_QUIZ_TIMER,
  EXTRA_FACTORS,
  EXTRA_LINKS_LOCKED,
  factorText,
  QUIZ_TIMER_LOCKED,
  shortSeconds,
  START_QUIZ,
  timerSummary,
  timesQuestions,
  timesQuiz,
  type QuizTimer,
  type TimerMode,
} from "@/domains/quiz/timer";
import { Input } from "@/components/ui/input";
import {
  PANEL_INPUT,
  PanelField,
  PanelNote,
  SectionHead,
  Segmented,
  SwitchRow,
} from "./panel-ui";

type Mode = TimerMode | "off";

const MODES: { value: Mode; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "quiz", label: "Whole quiz" },
  { value: "question", label: "Each question" },
  { value: "both", label: "Both" },
];

/** The range each number box keeps to (checked again on the server). */
const RANGES = {
  quizMinutes: [1, 180],
  questionSeconds: [5, 600],
  graceSeconds: [0, 30],
} as const;

function within(value: number, [min, max]: readonly [number, number]) {
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * Quiz timer (P3 spec 49), in the right panel for the welcome screen or
 * any question of a scored form. Turning it on adds a welcome screen
 * (its Start quiz button starts the clock) when the form has none.
 */
export function QuizTimerSettings({
  schema,
  question,
  allowed,
  linksAllowed,
  onChange,
}: {
  schema: FormSchemaV1;
  question: QuestionV1;
  /** Starter and up. */
  allowed: boolean;
  /** Extra-time links: Pro and up. */
  linksAllowed: boolean;
  onChange: (next: FormSchemaV1, message?: string) => void;
}) {
  const timer = schema.meta.quizTimer ?? null;
  const mode: Mode = timer?.mode ?? "off";

  const setTimer = (next: QuizTimer | null, message?: string) => {
    let questions = schema.questions;
    let note = message;
    if (next && !questions.some((q) => q.type === "welcome_screen")) {
      const welcome = createQuestion("welcome_screen", 0);
      questions = insertQuestion(
        questions,
        {
          ...welcome,
          label: schema.meta.title || "Quiz",
          settings: { ...welcome.settings, buttonLabel: START_QUIZ },
        } as QuestionV1,
        0,
      );
      note = "Welcome screen added: its Start quiz button starts the clock.";
    }
    onChange(
      { ...schema, questions, meta: { ...schema.meta, quizTimer: next ?? undefined } },
      note,
    );
  };
  const patch = (changes: Partial<QuizTimer>) =>
    timer && setTimer({ ...timer, ...changes });

  return (
    <section aria-label="Quiz timer" className="grid grid-cols-2 gap-x-3 gap-y-3.5">
      <SectionHead>
        <span className="flex items-center gap-1.5">
          <Timer className="size-3.5" aria-hidden /> Quiz timer
        </span>
      </SectionHead>
      {!allowed ? (
        <PanelNote>{QUIZ_TIMER_LOCKED}</PanelNote>
      ) : (
        <>
          <Segmented
            label="Time limit"
            value={mode}
            options={MODES}
            onChange={(value) =>
              setTimer(
                value === "off"
                  ? null
                  : { ...(timer ?? DEFAULT_QUIZ_TIMER), mode: value as TimerMode },
              )
            }
          />
          {timer && (
            <TimerFields
              key={question.id}
              schema={schema}
              timer={timer}
              question={question}
              linksAllowed={linksAllowed}
              onPatch={patch}
              onQuestion={(seconds) =>
                onChange({
                  ...schema,
                  questions: schema.questions.map((q) =>
                    q.id === question.id
                      ? ({ ...q, timeLimitSeconds: seconds } as QuestionV1)
                      : q,
                  ),
                })
              }
            />
          )}
        </>
      )}
    </section>
  );
}

function NumberBox({
  label,
  hint,
  unit,
  value,
  range,
  onCommit,
}: {
  label: string;
  hint?: string;
  unit: string;
  value: number;
  range: readonly [number, number];
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [shown, setShown] = useState(value);
  const [problem, setProblem] = useState<string | null>(null);
  // A change from elsewhere (undo) replaces what's typed.
  if (shown !== value) {
    setShown(value);
    setDraft(String(value));
    setProblem(null);
  }
  const rangeText = `Enter ${range[0]} to ${range[1]} ${unit === "s" ? "seconds" : "minutes"}`;
  return (
    <PanelField label={label} hint={hint} half>
      <div className="relative">
        <Input
          type="number"
          inputMode="numeric"
          min={range[0]}
          max={range[1]}
          value={draft}
          aria-label={`${label}, in ${unit === "s" ? "seconds" : "minutes"}`}
          aria-invalid={problem !== null}
          onChange={(e) => {
            setDraft(e.target.value);
            setProblem(null);
          }}
          onBlur={() => {
            const n = Number(draft);
            // Refused, not quietly changed (HF-116): 0, negatives and
            // anything over the top say so and keep what was saved.
            if (draft.trim() === "" || !Number.isFinite(n) || within(n, range) !== n) {
              setProblem(rangeText);
              return;
            }
            setProblem(null);
            if (n !== value) onCommit(n);
          }}
          className={`${PANEL_INPUT} pr-10`}
        />
        <span className="text-muted-foreground pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[13px]">
          {unit}
        </span>
      </div>
      {problem && (
        <p role="alert" className="text-destructive mt-1 text-[12.5px]">
          {problem}
        </p>
      )}
    </PanelField>
  );
}

function TimerFields({
  schema,
  timer,
  question,
  linksAllowed,
  onPatch,
  onQuestion,
}: {
  schema: FormSchemaV1;
  timer: QuizTimer;
  question: QuestionV1;
  linksAllowed: boolean;
  onPatch: (changes: Partial<QuizTimer>) => void;
  onQuestion: (seconds: number | undefined) => void;
}) {
  const own = question.timeLimitSeconds;
  return (
    <>
      {timesQuiz(timer) && (
        <NumberBox
          label="Whole quiz"
          hint="1 to 180 min"
          unit="min"
          value={timer.quizMinutes}
          range={RANGES.quizMinutes}
          onCommit={(quizMinutes) => onPatch({ quizMinutes })}
        />
      )}
      {timesQuestions(timer) && (
        <NumberBox
          label="Each question"
          hint="5 s to 10 min"
          unit="s"
          value={timer.questionSeconds}
          range={RANGES.questionSeconds}
          onCommit={(questionSeconds) => onPatch({ questionSeconds })}
        />
      )}
      {timesQuestions(timer) && canBeTimed(question) && (
        <>
          <PanelField label="This question" half={own !== undefined}>
            <select
              className={`border-input bg-background rounded-[8px] border ${PANEL_INPUT}`}
              value={own === undefined ? "default" : "own"}
              onChange={(e) =>
                onQuestion(e.target.value === "own" ? timer.questionSeconds : undefined)
              }
            >
              <option value="default">
                Use quiz default ({shortSeconds(timer.questionSeconds)})
              </option>
              <option value="own">Its own time</option>
            </select>
          </PanelField>
          {own !== undefined && (
            <NumberBox
              label="Its time"
              unit="s"
              value={own}
              range={RANGES.questionSeconds}
              onCommit={(seconds) => onQuestion(seconds)}
            />
          )}
        </>
      )}
      {timesQuestions(timer) && (
        <PanelField label="When a question's time runs out">
          <select
            className={`border-input bg-background rounded-[8px] border ${PANEL_INPUT}`}
            value={timer.onQuestionEnd}
            onChange={(e) =>
              onPatch({ onQuestionEnd: e.target.value as QuizTimer["onQuestionEnd"] })
            }
          >
            <option value="next">Move to the next question</option>
            <option value="submit">Submit the quiz now</option>
          </select>
        </PanelField>
      )}
      <PanelField label="Show the countdown" half>
        <select
          className={`border-input bg-background rounded-[8px] border ${PANEL_INPUT}`}
          value={timer.countdown}
          onChange={(e) =>
            onPatch({ countdown: e.target.value as QuizTimer["countdown"] })
          }
        >
          <option value="always">Always</option>
          <option value="last2">Only in the last 2 minutes</option>
        </select>
      </PanelField>
      <NumberBox
        label="Grace for slow connections"
        unit="s"
        value={timer.graceSeconds}
        range={RANGES.graceSeconds}
        onCommit={(graceSeconds) => onPatch({ graceSeconds })}
      />
      <PanelNote>
        {timesQuiz(timer)
          ? "Warnings at 5 min and 1 min. Quiz time up submits what they have."
          : "Back is hidden on timed questions. Answers given in time are kept."}
      </PanelNote>
      <SectionHead>Extra time</SectionHead>
      <SwitchRow
        label="Let people ask for extra time"
        hint="A tick box under Start quiz"
        checked={timer.extra.ask}
        onCheckedChange={(ask) => onPatch({ extra: { ...timer.extra, ask } })}
      />
      <SwitchRow
        label="Extra-time links"
        hint={linksAllowed ? "Links for named people, made in Share" : EXTRA_LINKS_LOCKED}
        checked={timer.extra.links && linksAllowed}
        disabled={!linksAllowed}
        onCheckedChange={(links) => onPatch({ extra: { ...timer.extra, links } })}
      />
      {(timer.extra.ask || (timer.extra.links && linksAllowed)) && (
        <Segmented
          label="How much extra"
          value={String(timer.extra.factor)}
          options={EXTRA_FACTORS.map((f) => ({ value: String(f), label: factorText(f) }))}
          onChange={(value) =>
            onPatch({
              extra: {
                ...timer.extra,
                factor: Number(value) as QuizTimer["extra"]["factor"],
              },
            })
          }
        />
      )}
      <p className="text-muted-foreground col-span-full text-[12.5px]" aria-live="polite">
        {timerSummary(schema, timer)}
      </p>
    </>
  );
}
