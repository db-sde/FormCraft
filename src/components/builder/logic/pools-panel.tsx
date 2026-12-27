"use client";

import { Plus, Shuffle, Trash2, TrendingUp } from "lucide-react";
import { nanoid } from "nanoid";
import { readableTitle } from "@/domains/logic/recall-pattern";
import type { QuestionPoolV1 } from "@/domains/forms/schema/logic-model";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ADAPTIVE_LEVELS, DEFAULT_ADAPTIVE_LEVEL } from "@/domains/logic/adaptive";
import { cn } from "cn";
import { numberedQuestions } from "./logic-ui";

/**
 * Random groups (question pools, logic spec phase 19): each respondent
 * is asked a few questions picked at random from a group — fixed for
 * their response, so the server asks the same ones. Skipped questions
 * are never required. A group can instead be adaptive (phase 20): asked
 * one at a time by difficulty, following right and wrong answers.
 */
export function PoolsPanel({
  schema,
  onChange,
}: {
  schema: FormSchemaV1;
  onChange: (patch: Partial<FormSchemaV1>) => void;
}) {
  const pools = schema.pools ?? [];
  // Only questions a respondent answers can be pooled: no welcome
  // screen, statement or page break (QA FC4-13 listed page breaks as
  // "0 · Untitled").
  const questions = numberedQuestions(schema).filter(
    ({ question }) =>
      question.type !== "welcome_screen" &&
      question.type !== "page_break" &&
      question.type !== "statement",
  );
  const taken = new Map(pools.flatMap((p) => p.questionIds.map((id) => [id, p.id])));
  const free = questions.filter(({ question }) => !taken.has(question.id));
  const commit = (next: QuestionPoolV1[]) =>
    onChange({ pools: next.length ? next : undefined });
  const update = (id: string, patch: Partial<QuestionPoolV1>) =>
    commit(pools.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground max-w-[620px] text-[14px] leading-[1.55]">
        Ask each person a few questions picked at random from a group: good for quizzes
        with a question bank, or long surveys you want to keep short. Questions that
        aren&apos;t picked are skipped and never required.
      </p>
      {pools.map((pool, index) => {
        const label = pool.name?.trim() || `Random group ${index + 1}`;
        return (
          <section
            key={pool.id}
            aria-label={label}
            className="border-ink bg-card flex flex-col gap-3 rounded-lg border p-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              {pool.adaptive ? (
                <TrendingUp className="size-4" aria-hidden />
              ) : (
                <Shuffle className="size-4" aria-hidden />
              )}
              <Input
                aria-label="Group name"
                value={pool.name ?? ""}
                placeholder={`Random group ${index + 1}`}
                maxLength={80}
                onChange={(e) => update(pool.id, { name: e.target.value || undefined })}
                className="h-[34px] max-w-[260px] text-sm font-semibold"
              />
              <span className="flex-1" />
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Delete ${label}`}
                onClick={() => commit(pools.filter((p) => p.id !== pool.id))}
              >
                <Trash2 />
              </Button>
            </div>
            <div className="flex items-center gap-2 text-sm">
              Ask
              <Input
                type="number"
                aria-label={`How many questions to ask from ${label}`}
                min={1}
                max={Math.max(1, pool.questionIds.length - 1)}
                value={pool.pick}
                onChange={(e) => {
                  const pick = Math.floor(Number(e.target.value));
                  if (pick >= 1) update(pool.id, { pick });
                }}
                className="h-[34px] w-[72px] text-sm"
              />
              of these {pool.questionIds.length} questions:
            </div>
            <ul className="flex flex-wrap gap-1.5">
              {questions.map(({ question, number }) => {
                const inThis = pool.questionIds.includes(question.id);
                const elsewhere = !inThis && taken.has(question.id);
                return (
                  <li key={question.id}>
                    <button
                      type="button"
                      aria-pressed={inThis}
                      disabled={elsewhere}
                      title={elsewhere ? "Already in another random group" : undefined}
                      onClick={() =>
                        update(pool.id, {
                          questionIds: inThis
                            ? pool.questionIds.filter((id) => id !== question.id)
                            : [...pool.questionIds, question.id],
                        })
                      }
                      className={cn(
                        "fc-focus rounded-full border px-2.5 py-1 text-[12.5px] font-semibold",
                        inThis
                          ? "border-ink bg-primary text-primary-foreground"
                          : "border-input hover:bg-hover-wash",
                        elsewhere && "opacity-40",
                      )}
                    >
                      {number} ·{" "}
                      {readableTitle(question.label, schema.questions).slice(0, 28)}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="border-border flex flex-col gap-3 border-t pt-3">
              <label className="flex items-start gap-3 text-sm">
                <Switch
                  aria-label={`Make ${label} adaptive`}
                  checked={!!pool.adaptive}
                  onCheckedChange={(on) =>
                    update(pool.id, {
                      adaptive: on
                        ? { start: DEFAULT_ADAPTIVE_LEVEL, levels: {} }
                        : undefined,
                    })
                  }
                />
                <span className="flex flex-col gap-0.5">
                  <b>Adaptive</b>
                  <span className="text-muted-foreground">
                    Instead of a random draw, ask one at a time by difficulty: a harder
                    question after a right answer, an easier one after a wrong one. Mark
                    the right answers on each question.
                  </span>
                </span>
              </label>
              {pool.adaptive && (
                <>
                  <label className="flex items-center gap-2 text-sm">
                    Start at difficulty
                    <select
                      aria-label={`Starting difficulty for ${label}`}
                      value={pool.adaptive.start}
                      onChange={(e) =>
                        update(pool.id, {
                          adaptive: { ...pool.adaptive!, start: Number(e.target.value) },
                        })
                      }
                      className="border-input bg-background h-[34px] rounded-md border px-2 text-sm"
                    >
                      {ADAPTIVE_LEVELS.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                    <span className="text-muted-foreground">(1 easiest, 5 hardest)</span>
                  </label>
                  <ul className="flex flex-col gap-1.5">
                    {questions
                      .filter(({ question }) => pool.questionIds.includes(question.id))
                      .map(({ question, number }) => (
                        <li key={question.id} className="flex items-center gap-2 text-sm">
                          <span className="min-w-0 flex-1 truncate">
                            {number} · {readableTitle(question.label, schema.questions)}
                          </span>
                          <select
                            aria-label={`Difficulty of question ${number}`}
                            value={
                              pool.adaptive!.levels[question.id] ?? DEFAULT_ADAPTIVE_LEVEL
                            }
                            onChange={(e) =>
                              update(pool.id, {
                                adaptive: {
                                  ...pool.adaptive!,
                                  levels: {
                                    ...pool.adaptive!.levels,
                                    [question.id]: Number(e.target.value),
                                  },
                                },
                              })
                            }
                            className="border-input bg-background h-[32px] rounded-md border px-2 text-sm"
                          >
                            {ADAPTIVE_LEVELS.map((n) => (
                              <option key={n} value={n}>
                                Level {n}
                              </option>
                            ))}
                          </select>
                        </li>
                      ))}
                  </ul>
                </>
              )}
            </div>
          </section>
        );
      })}
      <Button
        className="h-[42px] self-start px-[18px]"
        // A group needs two questions no other group has (QA FC17-R01).
        disabled={free.length < 2}
        aria-describedby={free.length < 2 ? "pool-needs-two" : undefined}
        onClick={() => {
          commit([
            ...pools,
            {
              id: `pool_${nanoid(8)}`,
              questionIds: free.slice(0, 2).map(({ question }) => question.id),
              pick: 1,
            },
          ]);
        }}
      >
        <Plus /> Add a random group
      </Button>
      {/* Says why it's off (QA FC18-07). */}
      {free.length < 2 && (
        <p id="pool-needs-two" className="text-muted-foreground text-xs">
          {questions.length < 2
            ? "A random group needs at least 2 questions. Add another question first."
            : "A random group needs at least 2 questions that aren't in another group."}
        </p>
      )}
    </div>
  );
}
