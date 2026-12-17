"use client";

import { Sparkles } from "lucide-react";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import {
  activeOutcomes,
  highestPossible,
  outcomeWeight,
  pointAnswers,
  POINTS_MAX,
  POINTS_MIN,
  shortName,
} from "@/domains/quiz/outcomes";
import { oneOutcomeEach, setPoints } from "@/domains/quiz/outcome-builder";
import { SectionHead, Segmented } from "./panel-ui";

const WEIGHTS = [
  { value: "1", label: "1" },
  { value: "2", label: "2" },
  { value: "3", label: "3" },
];

/**
 * The points grid (P3 spec 56), in the right panel of a question that
 * can give points on an outcome quiz: each answer × each outcome, whole
 * numbers from −5 to 10, empty meaning 0; and the question's weight.
 */
export function OutcomePointsSettings({
  schema,
  question,
  onChange,
}: {
  schema: FormSchemaV1;
  question: QuestionV1;
  onChange: (next: QuestionV1, message?: string) => void;
}) {
  const outcomes = activeOutcomes(schema.outcomes ?? { list: [] });
  const answers = pointAnswers(question);
  const weight = outcomeWeight(question);
  const highest = highestPossible(schema);
  if (outcomes.length === 0 || answers.length === 0) return null;

  return (
    <section aria-label="Points" className="grid grid-cols-2 gap-x-3 gap-y-3.5">
      <SectionHead>
        <span className="flex items-center gap-1.5">
          <Sparkles className="size-3.5" aria-hidden /> Points
        </span>
      </SectionHead>
      <p className="text-muted-foreground col-span-full -mt-1 text-[12.5px] leading-[1.45]">
        Each answer adds points to one or more outcomes. Whole numbers from {POINTS_MIN}{" "}
        to {POINTS_MAX}. Empty means 0.
      </p>
      <div className="col-span-full overflow-x-auto">
        <table
          className="w-full border-separate border-spacing-0 text-[13px]"
          data-testid="points-grid"
        >
          <thead>
            <tr>
              <th scope="col" className="sr-only">
                Answer
              </th>
              {outcomes.map((o) => (
                <th
                  key={o.id}
                  scope="col"
                  className="px-1 pb-1.5 text-center text-[11.5px] font-semibold"
                  title={o.label}
                >
                  {o.emoji && (
                    <span aria-hidden className="block text-[15px] leading-none">
                      {o.emoji}
                    </span>
                  )}
                  <span className="block max-w-[64px] truncate">
                    {shortName(o.label)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {answers.map((answer) => (
              <tr key={answer.value}>
                <th
                  scope="row"
                  className="max-w-[110px] truncate py-1 pr-2 text-left font-medium"
                  title={answer.label}
                >
                  {answer.label || "Untitled option"}
                </th>
                {outcomes.map((o) => {
                  const points = question.outcomePoints?.[answer.value]?.[o.id];
                  return (
                    <td key={o.id} className="px-0.5 py-0.5">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={POINTS_MIN}
                        max={POINTS_MAX}
                        step={1}
                        aria-label={`${answer.label || "Untitled option"}: points for ${o.label}`}
                        value={points ?? ""}
                        placeholder="0"
                        onChange={(e) =>
                          onChange(
                            setPoints(
                              question,
                              answer.value,
                              o.id,
                              e.target.value === "" ? 0 : Number(e.target.value),
                            ),
                          )
                        }
                        className="fc-focus border-input bg-field placeholder:text-muted-foreground/60 h-8 w-full min-w-[44px] rounded-[5px] border px-1 text-center tabular-nums"
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Segmented
        label="Weight"
        value={String(weight) as "1" | "2" | "3"}
        options={WEIGHTS}
        onChange={(value) =>
          onChange({ ...question, weight: Number(value) } as QuestionV1)
        }
      />
      <p className="text-muted-foreground col-span-full -mt-2 text-[12.5px]">
        {weight === 1
          ? "1 · points count once"
          : `${weight} multiplies every point from this question`}
      </p>
      <button
        type="button"
        onClick={() =>
          onChange(
            oneOutcomeEach(question, schema.outcomes ?? { list: [] }),
            "Gave each answer 1 point for one outcome.",
          )
        }
        className="fc-focus text-muted-foreground hover:text-foreground col-span-full justify-self-start text-[13px] font-semibold underline underline-offset-2"
      >
        Give each option to one outcome
      </button>
      <div className="col-span-full flex flex-col gap-1">
        <span className="text-[13px] font-semibold">Highest possible totals</span>
        <span className="flex flex-wrap gap-1.5" data-testid="highest-totals">
          {outcomes.map((o) => (
            <span
              key={o.id}
              className="border-border rounded-full border px-2 py-0.5 text-[12px] tabular-nums"
              title={o.label}
            >
              {o.emoji ? `${o.emoji} ` : `${shortName(o.label)} `}
              {highest[o.id] ?? 0}
            </span>
          ))}
        </span>
      </div>
    </section>
  );
}
