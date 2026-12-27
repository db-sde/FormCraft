"use client";

import { endingTitleFor } from "@/domains/quiz/outcomes";
import { useState } from "react";
import { confirmDialog } from "@/components/ui/confirm";
import { isQuizForm, MODE_LABEL, QUIZ_TIMER_LOCKED } from "@/domains/quiz/timer";
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Sparkles, X } from "lucide-react";
import type { FormSchemaV1, OutcomesV1, QuestionV1 } from "@/domains/forms/schema/v1";
import {
  activeOutcomes,
  givesPoints,
  highestPossible,
  MAX_OUTCOMES,
  NO_CLEAR_OUTCOME,
  OUTCOME_QUIZ_LOCKED,
  OUTCOMES_KEPT_DAYS,
  pointAnswers,
  rareOutcomeWarnings,
  scoreOutcomes,
  shortName,
} from "@/domains/quiz/outcomes";
import {
  addOutcome,
  moveOutcome,
  removeOutcome,
  setOutcomesOn,
  updateOutcome,
} from "@/domains/quiz/outcome-builder";
import { readableRecall, readableTitle } from "@/domains/logic/recall-pattern";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import { numberedQuestions } from "./logic/logic-ui";
import { PanelNote, Segmented, SwitchRow } from "./panel-ui";

type Mode = "right_wrong" | "outcomes";

const TIES: { value: OutcomesV1["tie"]; label: string; hint: string }[] = [
  {
    value: "deciding",
    label: "Use a deciding question, then list order",
    hint: "The tied outcome that got more points from this question wins",
  },
  { value: "first", label: "The outcome listed first", hint: "Order the list to choose" },
  {
    value: "all",
    label: "Show all tied outcomes",
    hint: "Each tied outcome is shown. The first one is saved",
  },
  {
    value: "random",
    label: "Pick one at random",
    hint: "The same respondent always gets the same one",
  },
];

/** The "show all" example names one of this quiz's own outcomes, never
 * one that was deleted or never existed (round-two retest HF-117). */
export function tiedHint(list: readonly { label: string; hidden?: boolean }[]): string {
  const named = list.filter((o) => !o.hidden && o.label.trim());
  // One outcome can't tie with itself (round-three retest).
  const other = named[1]?.label.trim();
  return other
    ? `“You're also ${other}.” The first one is saved`
    : "Each tied outcome is shown. The first one is saved";
}

const SELECT =
  "fc-focus border-input bg-field h-[38px] rounded-sm border px-2.5 text-sm disabled:opacity-60";

/**
 * Outcome quizzes (P3 spec 56): how the quiz scores, its outcomes and
 * their endings, ties, "No clear outcome", the score bars on the ending,
 * and "Test the scoring". Points are set on each question.
 */
export function OutcomesEditor({
  schema,
  onChange,
  allowed,
  timerAllowed = true,
  usedKeys,
}: {
  schema: FormSchemaV1;
  onChange: (next: FormSchemaV1, message?: string) => void;
  /** Starter and up. Free can build and preview, not publish. */
  allowed: boolean;
  /** The quiz timer: Starter and up. */
  timerAllowed?: boolean;
  /** Outcome keys saved on responses: fixed, and can't be deleted. */
  usedKeys: readonly string[];
}) {
  const outcomes = schema.outcomes;
  const mode: Mode = outcomes?.on ? "outcomes" : "right_wrong";
  const used = new Set(usedKeys);
  const highest = highestPossible(schema);
  const rare = new Map(rareOutcomeWarnings(schema).map((w) => [w.outcomeId, w.message]));
  const patch = (changes: Partial<OutcomesV1>) =>
    outcomes && onChange({ ...schema, outcomes: { ...outcomes, ...changes } });
  const singleChoice = numberedQuestions(schema).filter(
    ({ question: q }) => q.type === "single_select" && givesPoints(q),
  );
  const endingName = (id: string) => {
    const e = schema.endings.find((x) => x.id === id);
    return e
      ? readableRecall(endingTitleFor(schema, e), schema.questions) || "Untitled ending"
      : "";
  };

  return (
    <div className="mx-auto flex w-full max-w-[860px] flex-col gap-5 p-6 max-md:p-4">
      <header className="flex flex-col gap-1">
        <h2 className="font-heading flex items-center gap-2 text-xl font-bold">
          <Sparkles className="size-5" aria-hidden /> Quiz scoring
        </h2>
        <p className="text-muted-foreground text-[13.5px]">
          Right or wrong answers give a score. Outcomes give each person a result, like
          “The Explorer”, from the points their answers add up to.
        </p>
      </header>
      {!allowed && (
        <PanelNote>{`${OUTCOME_QUIZ_LOCKED} You can build and preview it now.`}</PanelNote>
      )}
      <p className="text-muted-foreground text-[13px]" data-testid="quiz-timer-where">
        {quizTimerWhere(schema, timerAllowed)}
      </p>

      <div className="grid grid-cols-2 gap-3">
        <Segmented
          label="How this quiz scores"
          value={mode}
          options={[
            { value: "right_wrong", label: "Right or wrong answers" },
            { value: "outcomes", label: "Outcomes" },
          ]}
          onChange={(value) =>
            onChange(
              setOutcomesOn(schema, value === "outcomes"),
              value === "outcomes"
                ? "Outcome scoring on. Set the points on each question."
                : outcomes?.list.length === 1
                  ? `Outcome kept for ${OUTCOMES_KEPT_DAYS} days in case you switch back. Its ending was removed.`
                  : `Outcomes kept for ${OUTCOMES_KEPT_DAYS} days in case you switch back. Their endings were removed.`,
            )
          }
        />
      </div>
      {outcomes && !outcomes.on && outcomes.list.length > 0 && (
        <PanelNote>
          {outcomes.list.length === 1
            ? `Your outcome is kept for ${OUTCOMES_KEPT_DAYS} days in case you switch back.`
            : `Your ${outcomes.list.length} outcomes are kept for ${OUTCOMES_KEPT_DAYS} days in case you switch back.`}
        </PanelNote>
      )}

      {outcomes?.on && (
        <>
          <section aria-labelledby="outcomes-heading" className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <h3 id="outcomes-heading" className="font-heading text-base font-bold">
                Outcomes and their endings · {outcomes.list.length}
              </h3>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={outcomes.list.length >= MAX_OUTCOMES}
                onClick={() =>
                  onChange(addOutcome(schema), "Outcome added, with its own ending.")
                }
              >
                <Plus aria-hidden /> Add outcome
              </Button>
            </div>
            <ol className="flex flex-col gap-2.5" aria-label="Outcomes">
              {outcomes.list.map((o, index) => {
                const locked = used.has(o.key);
                return (
                  <li
                    key={o.id}
                    data-testid="outcome-row"
                    className={cn(
                      "border-ink bg-card flex flex-col gap-2.5 rounded-lg border p-3.5",
                      o.hidden && "opacity-70",
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        aria-label={`Outcome ${index + 1} emoji`}
                        value={o.emoji ?? ""}
                        maxLength={16}
                        placeholder="🙂"
                        onChange={(e) =>
                          onChange(
                            updateOutcome(schema, o.id, {
                              emoji: e.target.value.trim() || undefined,
                            }),
                          )
                        }
                        className="h-[38px] w-14 text-center text-lg"
                      />
                      <Input
                        aria-label={`Outcome ${index + 1} name`}
                        value={o.label}
                        maxLength={60}
                        placeholder="The Explorer"
                        onChange={(e) =>
                          onChange(updateOutcome(schema, o.id, { label: e.target.value }))
                        }
                        className="h-[38px] min-w-[180px] flex-1 font-semibold"
                      />
                      <Input
                        aria-label={`Outcome ${index + 1} key`}
                        value={o.key}
                        maxLength={40}
                        disabled={locked}
                        title={
                          locked
                            ? "Responses have this outcome, so its key can't change."
                            : "Used by integrations and {{outcome.points.key}}"
                        }
                        onChange={(e) =>
                          onChange(
                            updateOutcome(schema, o.id, {
                              key: e.target.value
                                .toLowerCase()
                                .replace(/[^a-z0-9_]/g, "_"),
                            }),
                          )
                        }
                        className="h-[38px] w-36 font-mono text-[13px]"
                      />
                      <div className="flex items-center gap-0.5">
                        <IconButton
                          label={`Move ${o.label || "outcome"} up`}
                          disabled={index === 0}
                          onClick={() => onChange(moveOutcome(schema, o.id, -1))}
                        >
                          <ArrowUp />
                        </IconButton>
                        <IconButton
                          label={`Move ${o.label || "outcome"} down`}
                          disabled={index === outcomes.list.length - 1}
                          onClick={() => onChange(moveOutcome(schema, o.id, 1))}
                        >
                          <ArrowDown />
                        </IconButton>
                        <IconButton
                          label={o.hidden ? `Show ${o.label}` : `Hide ${o.label}`}
                          onClick={() =>
                            onChange(
                              updateOutcome(schema, o.id, {
                                hidden: !o.hidden || undefined,
                              }),
                              o.hidden
                                ? `${o.label} is back in the scoring.`
                                : `${o.label} is hidden: no new response gets it.`,
                            )
                          }
                        >
                          {o.hidden ? <Eye /> : <EyeOff />}
                        </IconButton>
                        <IconButton
                          label={`Delete ${o.label || "outcome"}`}
                          // The last one stays: a quiz with outcomes needs
                          // one to give (round-two retest HF-117).
                          disabled={locked || outcomes.list.length <= 1}
                          title={
                            locked
                              ? `${o.label} has responses, so it can't be deleted. Hide it instead.`
                              : outcomes.list.length <= 1
                                ? "An outcome quiz needs at least one outcome. Add another first, or turn outcome scoring off."
                                : undefined
                          }
                          onClick={async () => {
                            // Its ending goes too, or stays with the name
                            // written in (HF-117). Undo brings both back.
                            const deleteEnding = await confirmDialog({
                              title: `Delete ${o.label || "this outcome"}'s ending too?`,
                              description: `Its ending, “You're ${o.label || "…"}”, has no outcome left to show. Keep it to reuse it yourself; it then says “You're ${o.label || "…"}” for anyone who reaches it.`,
                              confirmLabel: "Delete ending too",
                              cancelLabel: "Keep ending",
                              destructive: true,
                            });
                            onChange(
                              removeOutcome(
                                schema,
                                o.id,
                                deleteEnding ? "delete" : "keep",
                              ),
                              deleteEnding
                                ? `${o.label} and its ending deleted.`
                                : `${o.label} deleted. Its ending was kept.`,
                            );
                          }}
                        >
                          <X />
                        </IconButton>
                      </div>
                    </div>
                    <Textarea
                      aria-label={`Outcome ${index + 1} description`}
                      value={o.description ?? ""}
                      maxLength={300}
                      rows={2}
                      placeholder="You'd rather get lost than follow a plan."
                      onChange={(e) =>
                        onChange(
                          updateOutcome(schema, o.id, {
                            description: e.target.value || undefined,
                          }),
                        )
                      }
                      className="min-h-0 text-sm"
                    />
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
                      <label className="flex items-center gap-2">
                        <span className="text-muted-foreground">Ending page</span>
                        <select
                          aria-label={`Outcome ${index + 1} ending page`}
                          className={SELECT}
                          value={o.endingId ?? ""}
                          onChange={(e) =>
                            onChange(
                              updateOutcome(schema, o.id, {
                                endingId: e.target.value || undefined,
                              }),
                            )
                          }
                        >
                          <option value="">The default ending</option>
                          {schema.endings.map((e) => (
                            <option key={e.id} value={e.id}>
                              {endingLabel(schema, e.id, endingName(e.id))}
                            </option>
                          ))}
                        </select>
                      </label>
                      <span
                        className="text-muted-foreground tabular-nums"
                        data-testid="outcome-highest"
                      >
                        Highest possible:{" "}
                        <b className="text-foreground">{highest[o.id] ?? 0}</b>
                      </span>
                      {o.hidden && <span className="text-muted-foreground">Hidden</span>}
                    </div>
                    {rare.get(o.id) && (
                      <p
                        className="text-[13px] text-[var(--alert-warning-fg)]"
                        role="note"
                      >
                        {rare.get(o.id)}
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>

          <section aria-labelledby="ties-heading" className="flex flex-col gap-2.5">
            <h3 id="ties-heading" className="font-heading text-base font-bold">
              When outcomes tie
            </h3>
            <div
              role="radiogroup"
              aria-labelledby="ties-heading"
              className="flex flex-col gap-1.5"
            >
              {TIES.map((t) => (
                <label
                  key={t.value}
                  className={cn(
                    "border-input flex cursor-pointer items-start gap-2.5 rounded-sm border px-3 py-2",
                    outcomes.tie === t.value && "border-ink bg-accent",
                  )}
                >
                  <input
                    type="radio"
                    name="outcome-tie"
                    className="mt-1"
                    checked={outcomes.tie === t.value}
                    onChange={() => patch({ tie: t.value })}
                  />
                  <span className="flex flex-col">
                    <b className="text-sm">{t.label}</b>
                    <span className="text-muted-foreground text-[12.5px]">
                      {t.value === "all" ? tiedHint(outcomes.list) : t.hint}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            {outcomes.tie === "deciding" && (
              <label className="flex flex-wrap items-center gap-2 text-[13px]">
                <span className="text-muted-foreground">Deciding question</span>
                <select
                  aria-label="Deciding question"
                  className={SELECT}
                  value={outcomes.decidingQuestionId ?? ""}
                  onChange={(e) =>
                    patch({ decidingQuestionId: e.target.value || undefined })
                  }
                >
                  <option value="">None: list order</option>
                  {singleChoice.map(({ question: q, number }) => (
                    <option key={q.id} value={q.id}>
                      {number} ·{" "}
                      {readableTitle(q.label, schema.questions, "Untitled question")}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </section>

          <section aria-label="No clear outcome" className="flex flex-col gap-2.5">
            <SwitchRow
              label={NO_CLEAR_OUTCOME}
              hint={
                outcomes.minimum
                  ? "Under this total, people see the fallback ending"
                  : "Off: the highest total always wins"
              }
              checked={!!outcomes.minimum}
              onCheckedChange={(on) =>
                patch({
                  minimum: on
                    ? {
                        total: 5,
                        endingId:
                          schema.endings.find((e) => e.isDefault)?.id ??
                          schema.endings[0].id,
                      }
                    : undefined,
                })
              }
            />
            {outcomes.minimum && (
              <div className="flex flex-wrap items-center gap-3 text-[13px]">
                <label className="flex items-center gap-2">
                  <span className="text-muted-foreground">Lowest winning total</span>
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    aria-label="Lowest winning total"
                    value={outcomes.minimum.total}
                    onChange={(e) =>
                      patch({
                        minimum: {
                          ...outcomes.minimum!,
                          total: Math.min(
                            100,
                            Math.max(1, Math.round(Number(e.target.value) || 1)),
                          ),
                        },
                      })
                    }
                    className="h-[38px] w-20"
                  />
                </label>
                <label className="flex items-center gap-2">
                  <span className="text-muted-foreground">Fallback ending</span>
                  <select
                    aria-label="Fallback ending"
                    className={SELECT}
                    value={outcomes.minimum.endingId}
                    onChange={(e) =>
                      patch({
                        minimum: { ...outcomes.minimum!, endingId: e.target.value },
                      })
                    }
                  >
                    {schema.endings.map((e) => (
                      <option key={e.id} value={e.id}>
                        {endingLabel(schema, e.id, endingName(e.id))}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            <SwitchRow
              label="Show how you scored"
              hint="Bars on the ending: each outcome's share of the respondent's points"
              checked={!!outcomes.showScores}
              onCheckedChange={(on) => patch({ showScores: on || undefined })}
            />
          </section>

          <TestScoring schema={schema} />
        </>
      )}
    </div>
  );
}

/** "Ending: Explorer" for an outcome's own ending (titled {{outcome}}). */
function endingLabel(schema: FormSchemaV1, endingId: string, name: string): string {
  const owners = (schema.outcomes?.list ?? []).filter((o) => o.endingId === endingId);
  if (
    owners.length &&
    /\{\{\s*outcome/.test(schema.endings.find((e) => e.id === endingId)?.title ?? "")
  )
    return `Ending: ${owners.map((o) => shortName(o.label)).join(", ")}`;
  return name;
}

function IconButton({
  label,
  title,
  disabled,
  onClick,
  children,
}: {
  label: string;
  title?: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title ?? label}
      disabled={disabled}
      onClick={onClick}
      className="fc-focus hover:bg-hover-wash grid size-8 place-items-center rounded-sm disabled:opacity-40 [&_svg]:size-4"
    >
      {children}
    </button>
  );
}

const TEST_SEED = "test-the-scoring";

/** "Test the scoring": pick answers, see the totals and the winner. */
function TestScoring({ schema }: { schema: FormSchemaV1 }) {
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const questions = numberedQuestions(schema).filter(({ question: q }) => givesPoints(q));
  const outcomes = activeOutcomes(schema.outcomes ?? { list: [] });
  const asked = questions
    .map(({ question: q }) => q.id)
    .filter((id) => answers[id] !== undefined);
  const result = scoreOutcomes(schema, answers, asked, TEST_SEED);
  const tiedNames = result
    ? outcomes.filter(
        (o) => (result.points[o.key] ?? 0) === Math.max(...Object.values(result.points)),
      )
    : [];

  return (
    <section
      aria-labelledby="test-scoring-heading"
      data-testid="test-scoring"
      className="border-ink bg-card flex flex-col gap-3 rounded-lg border p-4"
    >
      <h3 id="test-scoring-heading" className="font-heading text-base font-bold">
        Test the scoring
      </h3>
      {questions.length === 0 ? (
        <p className="text-muted-foreground text-[13px]">
          Give answers points on their questions, then try them here.
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            {questions.map(({ question: q, number }) => (
              <TestAnswer
                key={q.id}
                question={q}
                title={readableTitle(q.label, schema.questions, "Untitled question")}
                number={number}
                value={answers[q.id]}
                onChange={(value) =>
                  setAnswers((a) => {
                    const next = { ...a };
                    if (value === undefined) delete next[q.id];
                    else next[q.id] = value;
                    return next;
                  })
                }
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5" data-testid="test-totals">
            {outcomes.map((o) => (
              <span
                key={o.id}
                className="border-border rounded-full border px-2 py-0.5 text-[12.5px] tabular-nums"
              >
                {o.emoji ? `${o.emoji} ` : ""}
                {shortName(o.label)} {result?.points[o.key] ?? 0}
              </span>
            ))}
          </div>
          {result && asked.length > 0 && (
            <p className="text-[13.5px]" data-testid="test-winner">
              {result.tie && tiedNames.length > 1 && (
                <>
                  {tiedNames.map((o) => shortName(o.label)).join(" and ")} tie on{" "}
                  {result.points[tiedNames[0].key] ?? 0}.{" "}
                </>
              )}
              Winner: <b>{result.label}</b>
              {result.how === "deciding" && " (the deciding question)"}
              {result.how === "random" && " (picked at random for each respondent)"}
              {result.how === "minimum" &&
                " (no outcome reached the lowest winning total)"}
            </p>
          )}
        </>
      )}
    </section>
  );
}

function TestAnswer({
  question,
  title,
  number,
  value,
  onChange,
}: {
  question: QuestionV1;
  title: string;
  number: number;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const choices = pointAnswers(question);
  const name = `${number} · ${title}`;
  if (question.type === "multi_select") {
    const chosen = Array.isArray(value) ? (value as string[]) : [];
    return (
      <fieldset className="flex flex-wrap items-center gap-2 text-[13px]">
        <legend className="text-muted-foreground mb-1 w-full">{name}</legend>
        {choices.map((c) => (
          <label key={c.value} className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={chosen.includes(c.value)}
              onChange={(e) => {
                const next = e.target.checked
                  ? [...chosen, c.value]
                  : chosen.filter((v) => v !== c.value);
                onChange(next.length ? next : undefined);
              }}
            />
            {c.label || "Untitled option"}
          </label>
        ))}
      </fieldset>
    );
  }
  const toValue = (raw: string): unknown => {
    if (raw === "") return undefined;
    if (question.type === "yes_no") return raw === "yes";
    if (question.type === "rating" || question.type === "opinion_scale")
      return Number(raw);
    return raw;
  };
  const fromValue =
    value === undefined
      ? ""
      : typeof value === "boolean"
        ? value
          ? "yes"
          : "no"
        : String(value);
  return (
    <label className="flex flex-wrap items-center gap-2 text-[13px]">
      <span className="text-muted-foreground min-w-[200px] flex-1 truncate">{name}</span>
      <select
        aria-label={`Test answer: ${name}`}
        className={SELECT}
        value={fromValue}
        onChange={(e) => onChange(toValue(e.target.value))}
      >
        <option value="">Not answered</option>
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label || "Untitled option"}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Where the quiz timer is set (bug list HF-116): it shows in a
 * question's panel once the form scores, which wasn't easy to find. */
export function quizTimerWhere(schema: FormSchemaV1, allowed: boolean): string {
  if (!allowed) return `${QUIZ_TIMER_LOCKED} It's set in any question's panel.`;
  const timer = schema.meta.quizTimer;
  if (timer)
    return `Quiz timer: ${MODE_LABEL[timer.mode]}. Change it in any question's panel.`;
  if (!isQuizForm(schema))
    return "Quiz timer: mark a right answer or turn on Outcomes, then set a time limit in any question's panel.";
  return "Quiz timer: off. Set a time limit in any question's panel.";
}
