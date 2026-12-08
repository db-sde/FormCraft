"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Calculator,
  CircleAlert,
  CircleCheck,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import {
  CALCULATION_CURRENCIES,
  type CalculationV1,
  type Expr,
} from "@/domains/forms/schema/logic-model";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { questionNumbers } from "@/domains/forms/question-numbers";
import { parseFormula, printFormula } from "@/domains/logic/formula";
import {
  evaluateCalculations,
  exprRefs,
  formatCalculation,
  usableInFormula,
  wouldLoop,
} from "@/domains/logic/calculations";
import {
  calculationIssues,
  MAX_FORMULA_LENGTH,
  type CalculationIssue,
} from "@/domains/logic/calculation-issues";
import {
  calculationNameProblem,
  calculationUses,
  describeTestAnswer,
  testAnswers,
  withoutCalculation,
} from "@/domains/logic/calculation-builder";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "cn";
import { PanelField, Segmented, SwitchRow } from "./panel-ui";

/** The keys under the formula: what they type, what they show. */
const KEYS: [string, string][] = [
  [" + ", "+"],
  [" − ", "−"],
  [" × ", "×"],
  [" ÷ ", "÷"],
  ["(", "("],
  [")", ")"],
];
const FUNCTIONS = ["ROUND", "MIN", "MAX", "IF", "SUM", "COUNT"] as const;

/**
 * One calculation, in the builder's main area (Formflow features, stage
 * 2): its name, its formula (typed, or built from the answer chips and
 * keys), how it's shown, whether it's kept with each response, where
 * it's used, and anything wrong with it.
 */
export function CalculationEditor({
  schema,
  calcId,
  onChange,
  onReplace,
  onSelectQuestion,
  onSelectCalculation,
}: {
  schema: FormSchemaV1;
  calcId: string;
  /** Changes this calculation. */
  onChange: (calcId: string, patch: Partial<CalculationV1>) => void;
  /** Replaces the whole form (delete, with its summary lines). */
  onReplace: (next: FormSchemaV1, undoMessage: string) => void;
  onSelectQuestion: (id: string) => void;
  onSelectCalculation: (id: string) => void;
}) {
  const calc = schema.calculations?.find((c) => c.id === calcId);
  const numbers = useMemo(
    () => questionNumbers([...schema.questions].sort((a, b) => a.order - b.order)),
    [schema.questions],
  );
  const formulaId = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const printed = calc?.expr ? printFormula(calc.expr, schema) : "";
  const [text, setText] = useState(printed);
  const [problem, setProblem] = useState<string | null>(null);
  // Another calculation opened, or the formula changed elsewhere (a fix
  // applied, undo, a question renumbered): show it as stored. What's
  // typed stays as typed while it's what's stored.
  const shownFor = useRef({ calcId, printed });
  // Where the cursor goes after a chip or key is put in: set as soon as
  // the new text is on screen, before anything else is typed (a frame
  // later could land after the next keystroke and move it back).
  const cursorAfter = useRef<number | null>(null);
  useLayoutEffect(() => {
    const at = cursorAfter.current;
    const el = box.current;
    if (at === null || !el) return;
    cursorAfter.current = null;
    el.focus();
    el.setSelectionRange(at, at);
  });
  useEffect(() => {
    if (shownFor.current.calcId !== calcId || shownFor.current.printed !== printed) {
      setText(printed);
      setProblem(null);
    }
    shownFor.current = { calcId, printed };
  }, [calcId, printed]);

  // What's typed in the name box, while it's for the name as stored (a
  // rename elsewhere, or undo, shows the stored one).
  const [name, setName] = useState({ for: calc?.name, draft: calc?.name ?? "" });
  const nameDraft = name.for === calc?.name ? name.draft : (calc?.name ?? "");
  const setNameDraft = (draft: string) => setName({ for: calc?.name, draft });
  const nameProblem =
    nameDraft === calc?.name ? null : calculationNameProblem(schema, calcId, nameDraft);

  const tests = useMemo(() => testAnswers(schema), [schema]);
  const values = useMemo(
    () => evaluateCalculations(schema, { answers: tests }),
    [schema, tests],
  );
  const issues = useMemo(
    () => calculationIssues(schema).filter((i) => i.calcId === calcId),
    [schema, calcId],
  );
  const uses = useMemo(() => calculationUses(schema, calcId), [schema, calcId]);

  if (!calc) return null;

  const usable = [...schema.questions]
    .sort((a, b) => a.order - b.order)
    .filter((q) => usableInFormula(q) && numbers.has(q.id));
  const others = (schema.calculations ?? []).filter(
    (c) =>
      c.id !== calcId &&
      !wouldLoop(schema.calculations ?? [], calcId, { type: "calc", calcId: c.id }),
  );
  const refs = exprRefs(calc.expr);
  const tested = usable.filter((q) => refs.questions.includes(q.id));

  function commit(next: string) {
    setText(next);
    if (next.length > MAX_FORMULA_LENGTH) {
      setProblem(`A formula can be up to ${MAX_FORMULA_LENGTH} characters.`);
      return;
    }
    if (!next.trim()) {
      setProblem(null);
      shownFor.current = { calcId, printed: "" };
      onChange(calcId, { expr: undefined });
      return;
    }
    const parsed = parseFormula(next, schema);
    if (!parsed.ok) {
      setProblem(parsed.message);
      return;
    }
    if (wouldLoop(schema.calculations ?? [], calcId, parsed.expr)) {
      setProblem(
        "That would make a loop: a calculation it uses already uses this one. Pick something else.",
      );
      return;
    }
    setProblem(null);
    shownFor.current = { calcId, printed: printFormula(parsed.expr, schema) };
    onChange(calcId, { expr: parsed.expr });
  }

  /** Puts a piece in at the cursor, then the cursor after it. */
  function insert(piece: string) {
    const el = box.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = text.slice(0, start) + piece + text.slice(end);
    cursorAfter.current = start + piece.length;
    commit(next);
  }

  function applyFix(issue: CalculationIssue) {
    if (!issue.fix) return;
    onChange(calcId, { expr: issue.fix as Expr });
  }

  const format = calc.format;
  const value = values[calcId] ?? 0;

  return (
    <div className="mx-auto flex w-full max-w-[860px] flex-col gap-[18px] px-9 pt-8 pb-16 max-lg:px-4 max-lg:pt-4">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground flex items-center gap-1.5 text-[13px] font-semibold">
            <Calculator className="size-3.5" aria-hidden /> Calculation
          </p>
          <h1 className="font-heading mt-1 truncate font-mono text-[34px] leading-none font-bold tracking-[-0.015em]">
            {calc.name}
          </h1>
          <p className="text-muted-foreground mt-2 text-[14px]">
            {calc.expr ? (
              <>
                <b className="text-foreground tabular-nums">
                  {formatCalculation(value, format)}
                </b>{" "}
                with test answers
              </>
            ) : (
              "No formula yet"
            )}
          </p>
        </div>
        <Button
          variant="outline"
          className="h-9"
          onClick={() =>
            onReplace(
              withoutCalculation(schema, calcId),
              `Deleted calculation ${calc.name}`,
            )
          }
        >
          <Trash2 /> Delete
        </Button>
      </div>

      {issues.length > 0 && (
        <section aria-label="Issues" className="flex flex-col gap-2">
          {issues.map((issue) => (
            <div
              key={`${issue.code}-${issue.questionId ?? ""}`}
              role="alert"
              className={cn(
                "flex flex-col gap-2 rounded-sm border px-3 py-2.5 text-[13.5px] leading-[1.45]",
                issue.severity === "error"
                  ? "border-[var(--alert-error-border)] bg-[var(--alert-error-bg)] text-[var(--alert-error-fg)]"
                  : "border-[var(--alert-warning-border,var(--border))] bg-[var(--alert-warning-bg,var(--secondary))]",
              )}
            >
              <span className="flex gap-2">
                {issue.severity === "error" ? (
                  <CircleAlert className="mt-px size-4 shrink-0" />
                ) : (
                  <TriangleAlert className="mt-px size-4 shrink-0" />
                )}
                <span>
                  <b>{issue.title}.</b> {issue.message}
                </span>
              </span>
              {(issue.fix || issue.questionId) && (
                <span className="flex flex-wrap gap-2 pl-6">
                  {issue.fix && (
                    <Button size="sm" variant="outline" onClick={() => applyFix(issue)}>
                      Apply this: {printFormula(issue.fix, schema)}
                    </Button>
                  )}
                  {issue.questionId && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onSelectQuestion(issue.questionId!)}
                    >
                      Open question {numbers.get(issue.questionId)}
                    </Button>
                  )}
                </span>
              )}
            </div>
          ))}
        </section>
      )}

      <section className="border-ink bg-card grid gap-4 rounded-lg border p-5 max-lg:p-4">
        <PanelField
          label="Name"
          hint={
            nameProblem ??
            "Use it in text ({{" +
              calc.name +
              "}}), logic, other calculations and the payment amount."
          }
        >
          <Input
            value={nameDraft}
            aria-invalid={!!nameProblem || undefined}
            className="h-[38px] font-mono"
            onChange={(e) => {
              const next = e.target.value.toLowerCase().replace(/\s+/g, "_");
              setNameDraft(next);
              if (!calculationNameProblem(schema, calcId, next))
                onChange(calcId, { name: next });
            }}
            onBlur={() => setNameDraft(calc.name)}
          />
        </PanelField>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={formulaId} className="text-[13.5px] font-semibold">
            Formula
          </label>
          <textarea
            id={formulaId}
            ref={box}
            value={text}
            rows={2}
            spellCheck={false}
            maxLength={MAX_FORMULA_LENGTH + 50}
            aria-invalid={!!problem || undefined}
            aria-describedby={`${formulaId}-status`}
            placeholder="q3 × q4 + q5 × q4"
            onChange={(e) => commit(e.target.value)}
            className={cn(
              "fc-focus border-input bg-background w-full resize-y rounded-sm border px-3 py-2.5 font-mono text-[15px] leading-[1.5]",
              problem && "border-destructive",
            )}
          />
          <p
            id={`${formulaId}-status`}
            aria-live="polite"
            className={cn(
              "flex items-center gap-1.5 text-[13px]",
              problem ? "text-destructive font-semibold" : "text-muted-foreground",
            )}
          >
            {problem ? (
              <>
                <CircleAlert className="size-3.5 shrink-0" /> {problem}
              </>
            ) : calc.expr && issues.some((i) => i.severity === "error") ? (
              <>
                <TriangleAlert className="size-3.5 shrink-0" /> Fix the issue above: until
                then, what&apos;s missing counts as 0.
              </>
            ) : calc.expr ? (
              <>
                <CircleCheck className="size-3.5 shrink-0" /> This formula works.
                Unanswered questions count as 0.
              </>
            ) : (
              "Type a formula, or build one with the answers and keys below."
            )}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[13.5px] font-semibold">Insert an answer</span>
          {usable.length === 0 && others.length === 0 ? (
            <p className="text-muted-foreground text-[13px]">
              Add a number, rating or choice question to use its answer.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {usable.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => insert(`q${numbers.get(q.id)}`)}
                  title={`Insert q${numbers.get(q.id)}`}
                  className="fc-focus border-input bg-background hover:bg-hover-wash flex h-11 max-w-[240px] items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold"
                >
                  <span className="text-muted-foreground font-mono">
                    q{numbers.get(q.id)}
                  </span>
                  <span className="truncate">{q.label || "Untitled"}</span>
                </button>
              ))}
              {others.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => insert(c.name)}
                  className="fc-focus border-ink bg-accent hover:bg-hover-wash flex h-11 items-center rounded-full border px-3 font-mono text-[13px] font-semibold"
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}
          <p className="text-muted-foreground text-xs">
            Choice questions use the value you gave each option; yes counts as 1.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5" aria-label="Keys" role="group">
          {KEYS.map(([piece, label]) => (
            <button
              key={label}
              type="button"
              onClick={() => insert(piece)}
              aria-label={`Insert ${label}`}
              className="fc-focus border-input bg-background hover:bg-hover-wash grid size-11 place-items-center rounded-sm border text-lg font-semibold"
            >
              {label}
            </button>
          ))}
          {FUNCTIONS.map((fn) => (
            <button
              key={fn}
              type="button"
              onClick={() => insert(`${fn}(`)}
              className="fc-focus border-input bg-background hover:bg-hover-wash h-11 rounded-sm border px-3 font-mono text-[13px] font-semibold"
            >
              {fn.toLowerCase()}()
            </button>
          ))}
        </div>

        {calc.expr && (
          <div className="bg-background flex flex-wrap items-baseline justify-between gap-2 rounded-sm px-3 py-2.5">
            <span className="text-muted-foreground text-[13px]">
              With test answers
              {tested.length > 0 &&
                `: ${tested
                  .map(
                    (q) => `q${numbers.get(q.id)} ${describeTestAnswer(q, tests[q.id])}`,
                  )
                  .join(", ")}`}
            </span>
            <b className="font-heading text-xl tabular-nums">
              {formatCalculation(value, format)}
            </b>
          </div>
        )}
      </section>

      <section className="border-ink bg-card grid grid-cols-2 gap-4 rounded-lg border p-5 max-lg:p-4">
        <Segmented
          label="Show as"
          value={format.kind}
          options={[
            { value: "number", label: "Number" },
            { value: "currency", label: "Currency" },
            { value: "percent", label: "Percent" },
          ]}
          onChange={(kind) =>
            onChange(calcId, {
              format: {
                ...format,
                kind,
                currency: kind === "currency" ? (format.currency ?? "INR") : undefined,
              },
            })
          }
        />
        {format.kind === "currency" && (
          <PanelField label="Currency" half>
            <Select
              value={format.currency ?? "INR"}
              onValueChange={(currency) =>
                onChange(calcId, {
                  format: { ...format, currency: currency as typeof format.currency },
                })
              }
            >
              <SelectTrigger className="h-[38px] w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CALCULATION_CURRENCIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </PanelField>
        )}
        <PanelField label="Decimals" half>
          <Select
            value={String(format.decimals)}
            onValueChange={(d) =>
              onChange(calcId, {
                format: { ...format, decimals: Number(d) as 0 | 1 | 2 },
              })
            }
          >
            <SelectTrigger className="h-[38px] w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["0", "1", "2"].map((d) => (
                <SelectItem key={d} value={d}>
                  {d}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </PanelField>
        <SwitchRow
          label="Store with each response"
          hint={`Adds a ${calc.name} column to Responses and exports`}
          checked={calc.store}
          onCheckedChange={(store) => onChange(calcId, { store })}
        />
      </section>

      <section className="border-ink bg-card flex flex-col gap-2 rounded-lg border p-5 max-lg:p-4">
        <b className="text-[13.5px]">Used in</b>
        {uses.length === 0 ? (
          <p className="text-muted-foreground text-[13px]">
            Nothing yet. Show it on a Summary screen, write {`{{${calc.name}}}`} in a
            question or ending, use it in logic, or charge it on the Integrations page.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {uses.map((use, i) => (
              <li key={i}>
                {use.kind === "calculation" ? (
                  <button
                    type="button"
                    onClick={() => onSelectCalculation(use.id)}
                    className="fc-focus border-ink bg-accent rounded-full border px-2.5 py-1 font-mono text-[13px] font-semibold"
                  >
                    {use.name}
                  </button>
                ) : use.kind === "logic" ? (
                  <span className="border-input rounded-full border px-2.5 py-1 text-[13px] font-semibold">
                    Logic
                  </span>
                ) : use.questionId ? (
                  <button
                    type="button"
                    onClick={() => onSelectQuestion(use.questionId!)}
                    className="fc-focus border-input hover:bg-hover-wash rounded-full border px-2.5 py-1 text-[13px] font-semibold"
                  >
                    {use.number ? `${use.number} · ` : ""}
                    {use.label}
                    {use.kind === "summary" ? " (summary)" : ""}
                  </button>
                ) : (
                  <span className="border-input rounded-full border px-2.5 py-1 text-[13px] font-semibold">
                    {use.label}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
