"use client";

import { useState } from "react";
import { nanoid } from "nanoid";
import { Plus, X } from "lucide-react";
import type { CalculationV1 } from "@/domains/forms/schema/logic-model";
import type { OptionV1, QuestionV1, SummaryLineV1 } from "@/domains/forms/schema/v1";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "cn";
import { PANEL_INPUT, PanelField, PanelNote, SectionHead, SwitchRow } from "./panel-ui";

/**
 * Calculator settings on a question (Formflow features, stage 2): values
 * on a choice question's options, and the lines a summary screen shows.
 */

type ChoiceQuestion = Extract<
  QuestionV1,
  { type: "single_select" | "multi_select" | "dropdown" }
>;

/** A number typed into a value box: empty is no value, up to 2 decimals. */
function parseValue(text: string): number | undefined | null {
  if (text.trim() === "") return undefined;
  const n = Number(text.replace(/,/g, ""));
  if (!Number.isFinite(n) || Math.abs(n) > 1e9) return null;
  return Math.round(n * 100) / 100;
}

function ValueInput({
  option,
  onChange,
}: {
  option: OptionV1;
  onChange: (value: number | undefined) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const bad = draft !== null && parseValue(draft) === null;
  return (
    <Input
      inputMode="decimal"
      aria-label={`Value of “${option.label || "Untitled"}”`}
      aria-invalid={bad || undefined}
      className={cn(PANEL_INPUT, "text-right tabular-nums", bad && "border-destructive")}
      value={draft ?? (option.value === undefined ? "" : String(option.value))}
      placeholder="0"
      onChange={(e) => {
        setDraft(e.target.value);
        const v = parseValue(e.target.value);
        if (v !== null) onChange(v);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

export function OptionValuesSettings({
  question,
  onChange,
}: {
  question: ChoiceQuestion;
  onChange: (next: QuestionV1) => void;
}) {
  const settings = question.settings;
  const on = !!settings.optionValues;
  const setOption = (id: string, value: number | undefined) =>
    onChange({
      ...question,
      settings: {
        ...settings,
        options: settings.options.map((o) => {
          if (o.id !== id) return o;
          const next = { ...o };
          if (value === undefined) delete next.value;
          else next.value = value;
          return next;
        }),
      },
    } as QuestionV1);
  return (
    <>
      <SwitchRow
        label="Give options a value"
        hint="For prices, points or weights in calculations"
        checked={on}
        onCheckedChange={(optionValues) =>
          onChange({
            ...question,
            settings: { ...settings, optionValues: optionValues || undefined },
          } as QuestionV1)
        }
      />
      {on && (
        <>
          <table className="col-span-full text-[13.5px]">
            <thead>
              <tr className="text-muted-foreground text-left text-xs">
                <th className="pb-1 font-semibold">Option</th>
                <th className="w-[110px] pb-1 text-right font-semibold">Value</th>
              </tr>
            </thead>
            <tbody>
              {settings.options.map((o) => (
                <tr key={o.id}>
                  <td className="max-w-0 truncate py-1 pr-2">{o.label || "Untitled"}</td>
                  <td className="py-1">
                    <ValueInput option={o} onChange={(v) => setOption(o.id, v)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {question.type === "multi_select" && (
            <PanelField
              label="If several options are picked"
              hint="Single choice uses the picked value."
            >
              <Select
                value={question.settings.multiValue ?? "sum"}
                onValueChange={(multiValue) =>
                  onChange({
                    ...question,
                    settings: {
                      ...question.settings,
                      multiValue:
                        multiValue === "sum" ? undefined : (multiValue as "max" | "avg"),
                    },
                  })
                }
              >
                <SelectTrigger className="h-[38px] w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sum">Add their values</SelectItem>
                  <SelectItem value="max">Use the highest</SelectItem>
                  <SelectItem value="avg">Use the average</SelectItem>
                </SelectContent>
              </Select>
            </PanelField>
          )}
          <PanelNote>
            Values show only to you. People see the options, not the numbers, unless you
            write them in the label. Quiz points still work as before.
          </PanelNote>
        </>
      )}
    </>
  );
}

type StatementQuestion = Extract<QuestionV1, { type: "statement" }>;

export function SummarySettings({
  question,
  calculations,
  onChange,
  onAddCalculation,
}: {
  question: StatementQuestion;
  calculations: CalculationV1[];
  onChange: (next: QuestionV1) => void;
  onAddCalculation?: () => void;
}) {
  const summary = question.settings.summary;
  const set = (next: typeof summary) =>
    onChange({
      ...question,
      settings: { ...question.settings, summary: next },
    });
  const lines = summary?.lines ?? [];
  const lineOf = (calcId: string): SummaryLineV1 => ({
    id: `sl_${nanoid(10)}`,
    label: calculations.find((c) => c.id === calcId)?.name ?? "",
    calcId,
  });
  const calcSelect = (
    value: string,
    onValue: (calcId: string) => void,
    label: string,
    none?: string,
  ) => (
    <Select value={value} onValueChange={onValue}>
      <SelectTrigger className="h-[38px] w-full font-mono" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {none && <SelectItem value="none">{none}</SelectItem>}
        {calculations.map((c) => (
          <SelectItem key={c.id} value={c.id} className="font-mono">
            {c.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <>
      <SectionHead>Summary</SectionHead>
      {calculations.length === 0 ? (
        <div className="col-span-full flex flex-col items-start gap-2">
          <p className="text-muted-foreground text-[13px]">
            Show a quote or total here: add a calculation, then pick it as a line.
          </p>
          {onAddCalculation && (
            <Button size="sm" variant="outline" onClick={onAddCalculation}>
              <Plus /> Add a calculation
            </Button>
          )}
        </div>
      ) : (
        <>
          {lines.map((line, i) => (
            <div
              key={line.id}
              className="col-span-full grid grid-cols-[1fr_120px_28px] gap-1.5"
            >
              <Input
                className={PANEL_INPUT}
                aria-label={`Line ${i + 1} label`}
                value={line.label}
                maxLength={200}
                onChange={(e) =>
                  set({
                    ...summary!,
                    lines: lines.map((l) =>
                      l.id === line.id ? { ...l, label: e.target.value } : l,
                    ),
                  })
                }
              />
              {calcSelect(
                line.calcId,
                (calcId) =>
                  set({
                    ...summary!,
                    lines: lines.map((l) => (l.id === line.id ? { ...l, calcId } : l)),
                  }),
                `Line ${i + 1} calculation`,
              )}
              <button
                type="button"
                aria-label={`Remove line ${i + 1}`}
                onClick={() =>
                  set({ ...summary!, lines: lines.filter((l) => l.id !== line.id) })
                }
                className="fc-focus hover:bg-hover-wash grid size-[38px] place-items-center rounded-sm"
              >
                <X className="size-4" />
              </button>
            </div>
          ))}
          {lines.length < 20 && (
            <Button
              size="sm"
              variant="outline"
              className="col-span-full justify-self-start"
              onClick={() =>
                set({
                  ...(summary ?? {}),
                  lines: [...lines, lineOf(calculations[0].id)],
                })
              }
            >
              <Plus /> Add a line
            </Button>
          )}
          <PanelField label="Total (bold, last)" half>
            {calcSelect(
              summary?.total?.calcId ?? "none",
              (calcId) =>
                set({
                  lines,
                  ...(calcId === "none"
                    ? {}
                    : {
                        total: summary?.total
                          ? { ...summary.total, calcId }
                          : { ...lineOf(calcId), label: "Total" },
                      }),
                }),
              "Total calculation",
              "No total",
            )}
          </PanelField>
          {summary?.total && (
            <PanelField label="Total label" half>
              <Input
                className={PANEL_INPUT}
                value={summary.total.label}
                maxLength={200}
                onChange={(e) =>
                  set({ ...summary, total: { ...summary.total!, label: e.target.value } })
                }
              />
            </PanelField>
          )}
          <p className="text-muted-foreground col-span-full text-xs">
            Totals update as people change their answers.
          </p>
        </>
      )}
    </>
  );
}
