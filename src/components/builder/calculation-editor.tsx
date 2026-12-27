"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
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
import { readableTitle } from "@/domains/logic/recall-pattern";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { questionNumbers } from "@/domains/forms/question-numbers";
import {
  parseFormula,
  printFormula,
  printFormulaForEditor,
  type Span,
} from "@/domains/logic/formula";
import {
  evaluateCalculations,
  exprRefs,
  formatCalculation,
  usableInFormula,
  wouldLoop,
} from "@/domains/logic/calculations";
import {
  calculationIssues,
  formulaLengthProblem,
  type CalculationIssue,
} from "@/domains/logic/calculation-issues";
import {
  calculationNameProblem,
  calculationUses,
  describeTestAnswer,
  testAnswerOptions,
  testAnswers,
  withoutCalculation,
} from "@/domains/logic/calculation-builder";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { FormulaInput, type FormulaInputHandle, type FormulaRef } from "./formula-input";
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
  editedTests,
  onEditTests,
  onChange,
  onReplace,
  onSelectQuestion,
  onSelectCalculation,
  phone = false,
}: {
  /** In the phone's bottom sheet (calc-m1): answers scroll sideways and
   * there's a ⌫ key. */
  phone?: boolean;
  schema: FormSchemaV1;
  calcId: string;
  /** Test answers changed with "Edit test answers", by question id. */
  editedTests: Record<string, unknown>;
  onEditTests: (next: Record<string, unknown>) => void;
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
  const box = useRef<FormulaInputHandle>(null);
  const printed = calc?.expr ? printFormulaForEditor(calc.expr, schema) : "";
  const [text, setText] = useState(printed);
  const [problem, setProblem] = useState<string | null>(null);
  // Where the problem is in the formula text, underlined (NF26-19).
  const [problemAt, setProblemAt] = useState<Span | null>(null);
  // The "@" picker is open: what's typed is unfinished, so no problem
  // line yet (NF26-06).
  const [picking, setPicking] = useState(false);
  const [editingTests, setEditingTests] = useState(false);
  // Another calculation opened, or the formula changed elsewhere (a fix
  // applied, undo, a question renumbered): show it as stored. What's
  // typed stays as typed while it's what's stored.
  const shownFor = useRef({ calcId, printed });
  useEffect(() => {
    if (shownFor.current.calcId !== calcId || shownFor.current.printed !== printed) {
      setText(printed);
      setProblem(null);
      setProblemAt(null);
    }
    shownFor.current = { calcId, printed };
  }, [calcId, printed]);

  // What's typed in the name box, while it's for the name as stored (a
  // rename elsewhere, or undo, shows the stored one). The name is saved
  // when the box is left or Enter is pressed, and only if it can be
  // used; otherwise the box goes back to the saved name and says why
  // (NF26-09), so it never shows a name that isn't the one saved.
  const [name, setName] = useState({ for: calc?.name, draft: calc?.name ?? "" });
  const nameDraft = name.for === calc?.name ? name.draft : (calc?.name ?? "");
  const setNameDraft = (draft: string) => setName({ for: calc?.name, draft });
  const nameProblem =
    nameDraft === calc?.name ? null : calculationNameProblem(schema, calcId, nameDraft);
  const [nameRefused, setNameRefused] = useState<string | null>(null);
  function commitName() {
    if (!calc || nameDraft === calc.name) return;
    const why = calculationNameProblem(schema, calcId, nameDraft);
    if (why) {
      setNameRefused(`Not saved, it's still ${calc.name}. ${why}`);
      setNameDraft(calc.name);
      return;
    }
    setNameRefused(null);
    onChange(calcId, { name: nameDraft });
  }

  const tests = useMemo(() => testAnswers(schema, editedTests), [schema, editedTests]);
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
  const formulaRefs: FormulaRef[] = [
    ...usable.map((q) => ({
      token: `q${numbers.get(q.id)}`,
      label: `${numbers.get(q.id)} · ${readableTitle(q.label, schema.questions)}`,
      kind: "question" as const,
    })),
    ...others.map((c) => ({
      token: c.name,
      label: c.name,
      kind: "calculation" as const,
    })),
  ];

  function commit(next: string) {
    setText(next);
    setProblemAt(null);
    const tooLong = formulaLengthProblem(next);
    if (tooLong) {
      setProblem(tooLong);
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
      setProblemAt(parsed.at ?? null);
      return;
    }
    if (wouldLoop(schema.calculations ?? [], calcId, parsed.expr)) {
      // The spec's words (Formflow 01, formula rules; QA NF26-17).
      setProblem("This would loop back to itself. Pick something else.");
      return;
    }
    setProblem(null);
    shownFor.current = { calcId, printed: printFormulaForEditor(parsed.expr, schema) };
    onChange(calcId, { expr: parsed.expr });
  }

  /** Puts a chip or key in at the caret in the formula box. */
  function insert(piece: string) {
    box.current?.insert(piece);
  }

  /** Once the formula area is left, typed references become chips. */
  function tidyFormula() {
    if (!problem && calc?.expr) setText(printFormulaForEditor(calc.expr, schema));
  }

  function setTest(question: QuestionV1, answer: unknown) {
    onEditTests({ ...editedTests, [question.id]: answer });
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
            nameRefused ??
            "Use it in text ({{calc:" +
              calc.name +
              "}}), logic, other calculations and the payment amount."
          }
        >
          <Input
            value={nameDraft}
            aria-invalid={!!nameProblem || undefined}
            className="h-[38px] font-mono"
            spellCheck={false}
            autoCapitalize="none"
            onChange={(e) => {
              setNameRefused(null);
              setNameDraft(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitName();
              } else if (e.key === "Escape") {
                setNameRefused(null);
                setNameDraft(calc.name);
              }
            }}
            onBlur={commitName}
          />
        </PanelField>

        <div
          className="flex flex-col gap-4"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) tidyFormula();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <span id={`${formulaId}-label`} className="text-[13.5px] font-semibold">
              Formula
            </span>
            <FormulaInput
              ref={box}
              id={formulaId}
              labelledBy={`${formulaId}-label`}
              describedBy={`${formulaId}-help ${formulaId}-status`}
              value={text}
              refs={formulaRefs}
              invalid={!!problem && !picking}
              problemAt={problemAt}
              placeholder="Type @ to insert an answer"
              onChange={commit}
              onPickingChange={setPicking}
            />
            <p id={`${formulaId}-help`} className="text-muted-foreground text-xs">
              Type <b>@</b> or a question number (q3) to insert an answer. Choice
              questions use the value you gave each option; yes counts as 1.
            </p>
            <p
              id={`${formulaId}-status`}
              aria-live="polite"
              className={cn(
                "flex items-center gap-1.5 text-[13px]",
                problem && !picking
                  ? "text-destructive font-semibold"
                  : "text-muted-foreground",
              )}
            >
              {picking ? (
                "Pick an answer or a calculation, or keep typing to narrow the list."
              ) : problem ? (
                <>
                  <CircleAlert className="size-3.5 shrink-0" /> {problem}
                </>
              ) : calc.expr && issues.some((i) => i.severity === "error") ? (
                <>
                  <TriangleAlert className="size-3.5 shrink-0" /> Fix the issue above:
                  until then, what&apos;s missing counts as 0.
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
              <div
                className={cn(
                  "flex gap-1.5",
                  // On a phone the answers scroll sideways (calc-m1).
                  phone ? "-mx-1 overflow-x-auto px-1 pb-1" : "flex-wrap",
                )}
              >
                {usable.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insert(`q${numbers.get(q.id)}`)}
                    title={`Insert q${numbers.get(q.id)}`}
                    className="fc-focus border-input bg-background hover:bg-hover-wash flex h-11 max-w-[240px] shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold"
                  >
                    <span className="text-muted-foreground font-mono">
                      q{numbers.get(q.id)}
                    </span>
                    <span className="truncate">
                      {readableTitle(q.label, schema.questions)}
                    </span>
                  </button>
                ))}
                {others.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insert(c.name)}
                    className="fc-focus border-ink bg-accent hover:bg-hover-wash flex h-11 shrink-0 items-center rounded-full border px-3 font-mono text-[13px] font-semibold"
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5" aria-label="Keys" role="group">
            {KEYS.map(([piece, label]) => (
              <button
                key={label}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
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
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insert(`${fn}(`)}
                className="fc-focus border-input bg-background hover:bg-hover-wash h-11 rounded-sm border px-3 font-mono text-[13px] font-semibold"
              >
                {fn.toLowerCase()}()
              </button>
            ))}
            {phone && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => box.current?.backspace()}
                aria-label="Delete the last piece"
                className="fc-focus border-input bg-background hover:bg-hover-wash grid h-11 min-w-11 place-items-center rounded-sm border px-3 text-lg"
              >
                ⌫
              </button>
            )}
          </div>
        </div>

        {calc.expr && (
          <div className="bg-background flex flex-col gap-2 rounded-sm px-3 py-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-muted-foreground text-[13px]">
                With test answers
                {tested.length > 0 &&
                  `: ${tested
                    .map(
                      (q) =>
                        `q${numbers.get(q.id)} ${describeTestAnswer(q, tests[q.id])}`,
                    )
                    .join(", ")}`}
              </span>
              <b className="font-heading text-xl tabular-nums">
                {formatCalculation(value, format)}
              </b>
            </div>
            {tested.length > 0 && (
              <Button
                variant="link"
                size="sm"
                className="h-auto self-start p-0"
                aria-expanded={editingTests}
                onClick={() => setEditingTests((v) => !v)}
              >
                {editingTests ? "Done" : "Edit test answers"}
              </Button>
            )}
            {editingTests && tested.length > 0 && (
              <TestAnswersForm
                questions={tested}
                allQuestions={schema.questions}
                numbers={numbers}
                tests={tests}
                edited={tested.some((q) => q.id in editedTests)}
                onSet={setTest}
                onReset={() => {
                  const next = { ...editedTests };
                  for (const q of tested) delete next[q.id];
                  onEditTests(next);
                }}
              />
            )}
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
            Nothing yet. Show it on a Summary screen, write {`{{calc:${calc.name}}}`} in a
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

/**
 * "Edit test answers" (NF26-07): a small form to try the formula with
 * other answers, such as the other branch of an IF or a 0 to divide by.
 * Only the builder uses them; they're never saved with the form.
 */
function TestAnswersForm({
  questions,
  allQuestions,
  numbers,
  tests,
  edited,
  onSet,
  onReset,
}: {
  questions: QuestionV1[];
  /** The whole form's, so a title's pipes can be named. */
  allQuestions: QuestionV1[];
  numbers: Map<string, number>;
  tests: Record<string, unknown>;
  edited: boolean;
  onSet: (question: QuestionV1, answer: unknown) => void;
  onReset: () => void;
}) {
  const formId = useId();
  return (
    <fieldset className="border-input grid gap-2.5 rounded-sm border p-3">
      <legend className="px-1 text-[13px] font-semibold">Test answers</legend>
      {questions.map((q) => {
        const id = `${formId}-${q.id}`;
        const label = `${numbers.get(q.id)} · ${readableTitle(q.label, allQuestions)}`;
        const answer = tests[q.id];
        return (
          <div
            key={q.id}
            className="grid grid-cols-[1fr_200px] items-center gap-2 max-sm:grid-cols-1"
          >
            <label htmlFor={id} className="truncate text-[13px]">
              {label}
            </label>
            {q.type === "yes_no" ? (
              <Select
                value={answer === false ? "no" : "yes"}
                onValueChange={(v) => onSet(q, v === "yes")}
              >
                <SelectTrigger id={id} className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="yes">Yes</SelectItem>
                  <SelectItem value="no">No</SelectItem>
                </SelectContent>
              </Select>
            ) : q.type === "multi_select" ? (
              <div
                id={id}
                role="group"
                aria-label={label}
                className="flex flex-col gap-1"
              >
                {testAnswerOptions(q).map((o) => {
                  const picked = Array.isArray(answer) ? (answer as string[]) : [];
                  return (
                    <label key={o.id} className="flex items-center gap-2 text-[13px]">
                      <input
                        type="checkbox"
                        className="size-4"
                        checked={picked.includes(o.id)}
                        onChange={(e) =>
                          onSet(
                            q,
                            e.target.checked
                              ? [...picked, o.id]
                              : picked.filter((p) => p !== o.id),
                          )
                        }
                      />
                      <span className="truncate">{o.label}</span>
                    </label>
                  );
                })}
              </div>
            ) : testAnswerOptions(q).length > 0 ? (
              <Select
                value={typeof answer === "string" ? answer : ""}
                onValueChange={(v) => onSet(q, v)}
              >
                <SelectTrigger id={id} className="h-9 w-full">
                  <SelectValue placeholder="No answer" />
                </SelectTrigger>
                <SelectContent>
                  {testAnswerOptions(q).map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                id={id}
                type="number"
                inputMode="decimal"
                className="h-9"
                value={typeof answer === "number" ? String(answer) : ""}
                placeholder="No answer"
                onChange={(e) =>
                  onSet(q, e.target.value === "" ? undefined : Number(e.target.value))
                }
              />
            )}
          </div>
        );
      })}
      {edited && (
        <Button
          variant="ghost"
          size="sm"
          className="justify-self-start"
          onClick={onReset}
        >
          Reset test answers
        </Button>
      )}
    </fieldset>
  );
}
