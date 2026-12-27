"use client";

import { endingListName } from "./logic/logic-ui";

import { readableRecall, readableTitle } from "@/domains/logic/recall-pattern";
import {
  checkLogic,
  freeName,
  pathIssueText,
  renameDuplicateNames,
} from "./logic/check-logic";
import type { MapIssue } from "./flow/graph";

import { OutcomeOperandContext } from "./logic/operand";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Braces,
  Calculator,
  CircleAlert,
  CircleCheck,
  Flag,
  List,
  Plus,
  Shuffle,
  Split,
  Trash2,
  TriangleAlert,
  Trophy,
  Workflow,
} from "lucide-react";
import { nanoid } from "nanoid";
import type { ActionV1, Condition, RuleV1 } from "@/domains/forms/schema/logic-model";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { allRules } from "@/domains/forms/references";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "cn";
import { TypeTile } from "./question-meta";
import { ConditionEditor } from "./logic/condition-editor";
import { ActionsEditor } from "./logic/actions-editor";
import { VariablesPanel } from "./logic/variables-panel";
import { PoolsPanel } from "./logic/pools-panel";
import { DescribeRule, type ProposeRule } from "./logic/describe-rule";
import { CopilotReview, type ReviewForm } from "./logic/copilot-review";
import {
  answerChoices,
  defaultCompare,
  describeAction,
  describeCondition,
  describeRule,
  numberedQuestions,
} from "./logic/logic-ui";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";
import { RuleStatesSummary } from "./logic/rule-states-summary";
import { conditionCount } from "@/domains/forms/schema/analyze";
import {
  MAX_RULE_ACTIONS,
  MAX_RULE_CONDITIONS,
  MAX_RULES,
} from "@/domains/forms/schema/logic-model";

export { describeRule };

type View = "rules" | "variables" | "pools" | "map" | "check";

type StarterId = "skip" | "end" | "score" | "total" | "outcome";
/** Common goals, in the creator's words. Each adds a filled-in rule. */
const STARTERS: { id: StarterId; title: string; body: string; icon: typeof Split }[] = [
  {
    id: "skip",
    title: "Skip a question",
    body: "Depending on an answer, jump ahead past questions that don't apply.",
    icon: Split,
  },
  {
    id: "end",
    title: "Show a different ending",
    body: "Send some people to another ending, like “Let's talk” instead of “Thanks”.",
    icon: Flag,
  },
  {
    id: "score",
    title: "Keep a score",
    body: "Add points for certain answers, for quizzes or ranking leads.",
    icon: Braces,
  },
  // QA FC15-44: the five logic templates.
  {
    id: "total",
    title: "Add up a total",
    body: "Add a number someone enters to a running total, for quotes and calculators.",
    icon: Calculator,
  },
  {
    id: "outcome",
    title: "Pick the ending by score",
    body: "Keep a score per outcome and show the ending that scores highest, for personality quizzes.",
    icon: Trophy,
  },
];

/** The builder's Logic view (Part 4): rules (simple by default, grouped
 * conditions when needed), variables and URL fields, a map generated from
 * the same rules, and the static checks. */
export function LogicEditor({
  schema,
  onChange,
  onSelectQuestion,
  ai,
  request,
  pathIssues,
}: {
  /** The flow map's path problems, when the builder has them already. */
  pathIssues?: MapIssue[];
  schema: FormSchemaV1;
  onChange: (patch: Partial<FormSchemaV1>) => void;
  onSelectQuestion?: (questionId: string) => void;
  /** From the phone's flow map: open this rule, or add one after this
   * question. `tick` repeats a request. */
  request?: { kind: "focus" | "add" | "check"; id: string; tick: number } | null;
  /** "Describe a rule": whether AI is set up, and the server call. */
  ai?: { enabled: boolean; propose: ProposeRule; review?: ReviewForm };
}) {
  const [view, setView] = useState<View>("rules");
  const rules = useMemo(() => allRules(schema), [schema]);
  // The same check the builder's header counts (bug list HF-73).
  const check = useMemo(() => checkLogic(schema, pathIssues), [schema, pathIssues]);
  const issues = check.rules;
  const errors = issues.filter((i) => i.severity === "error").length;

  // Editing writes every rule into `rules` (legacy ones keep their ids
  // and order), so there's one list from then on.
  const commit = (next: RuleV1[]) => onChange({ logic: [], rules: next });

  // A rule picked on the Map (builder fixes §4): shown in the list,
  // scrolled to and outlined for a moment.
  const [focusRule, setFocusRule] = useState<string | null>(null);
  useEffect(() => {
    if (!focusRule || view !== "rules") return;
    const el = document.getElementById(`rule-${focusRule}`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    el?.focus({ preventScroll: true });
    const t = setTimeout(() => setFocusRule(null), 2400);
    return () => clearTimeout(t);
  }, [focusRule, view]);

  function editRule(id: string) {
    setView("rules");
    setFocusRule(id);
  }

  /** "+" on a Map question: a new rule after it, opened in the list. */
  function addRuleAfter(questionId: string) {
    const ordered = numberedQuestions(schema).map(({ question }) => question);
    const later = ordered
      .slice(ordered.findIndex((q) => q.id === questionId) + 1)
      .filter((q) => q.type !== "page_break");
    const rule: RuleV1 = {
      id: `rule_${nanoid(8)}`,
      on: { event: "question_answered", questionId },
      when: freshCompare(questionId),
      then: [
        later[0]
          ? { type: "jump_to_question", questionId: later[0].id }
          : { type: "jump_to_ending", endingId: schema.endings[0].id },
      ],
    };
    commit([...rules, rule]);
    editRule(rule.id);
  }

  const answerable = numberedQuestions(schema).filter(
    ({ question: q }) => !NON_ANSWERABLE_TYPES.has(q.type),
  );

  const handledRequest = useRef<number | null>(null);
  useEffect(() => {
    if (!request || handledRequest.current === request.tick) return;
    const t = setTimeout(() => {
      handledRequest.current = request.tick;
      if (request.kind === "focus") editRule(request.id);
      else if (request.kind === "check") setView("check");
      else addRuleAfter(request.id);
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.tick]);

  // Questions a rule already reacts to: a new rule starts elsewhere, so it
  // isn't a copy of one already there, which would never run (QA FC17-B18).
  const ruled = new Set(
    rules.flatMap((r) => (r.on.event === "question_answered" ? [r.on.questionId] : [])),
  );

  /** The first condition on this question no rule checks yet: the next
   * option when the first is taken. */
  function freshCompare(questionId: string): Condition {
    const base = defaultCompare({ type: "answer", questionId }, schema);
    const used = new Set(
      rules
        .filter(
          (r) => r.on.event === "question_answered" && r.on.questionId === questionId,
        )
        .map((r) => JSON.stringify(r.when)),
    );
    if (!used.has(JSON.stringify(base)) || base.type !== "compare") return base;
    const asList = base.right?.type === "literal" && Array.isArray(base.right.value);
    for (const choice of answerChoices(
      schema.questions.find((q) => q.id === questionId),
    ) ?? []) {
      const next: Condition = {
        ...base,
        right: { type: "literal", value: asList ? [choice.id] : choice.id },
      };
      if (!used.has(JSON.stringify(next))) return next;
    }
    return base;
  }

  /** A ready-made rule for a common goal, filled in with this form's own
   * questions so there's a working sentence to adjust, not a blank. */
  function addStarter(kind: StarterId) {
    // Best to react to a choice question: its answers are a short list.
    // One without a rule yet first.
    const isChoice = (q: { type: string }) =>
      ["single_select", "dropdown", "yes_no", "multi_select"].includes(q.type);
    const source =
      answerable.find(({ question: q }) => isChoice(q) && !ruled.has(q.id))?.question ??
      answerable.find(({ question: q }) => !ruled.has(q.id))?.question ??
      answerable.find(({ question: q }) => isChoice(q))?.question ??
      answerable[0]?.question;
    if (!source) return;
    const id = `rule_${nanoid(8)}`;
    const on = { event: "question_answered", questionId: source.id } as const;
    const when = freshCompare(source.id);
    const ordered = numberedQuestions(schema).map(({ question }) => question);
    const later = ordered.slice(ordered.findIndex((q) => q.id === source.id) + 1);
    const otherEnding = schema.endings.find((e) => !e.isDefault) ?? schema.endings[0];

    if (kind === "skip") {
      // Jump over the next question, when there is one to land on.
      const target = later[1] ?? later[0];
      commit([
        ...rules,
        {
          id,
          on,
          when,
          then: [
            target
              ? { type: "jump_to_question", questionId: target.id }
              : { type: "jump_to_ending", endingId: otherEnding.id },
          ],
        },
      ]);
      return;
    }
    if (kind === "end") {
      commit([
        ...rules,
        { id, on, when, then: [{ type: "jump_to_ending", endingId: otherEnding.id }] },
      ]);
      return;
    }
    if (kind === "total") {
      // A number question's answer, added to "total" (made if needed).
      const numberQuestion = answerable.find(
        ({ question: q }) => q.type === "number",
      )?.question;
      const variables = schema.variables ?? [];
      const total = variables.find((v) => v.name === "total" && v.type === "number") ?? {
        id: `var_${nanoid(8)}`,
        name: "total",
        type: "number" as const,
      };
      const on2 = numberQuestion
        ? ({ event: "question_answered", questionId: numberQuestion.id } as const)
        : on;
      onChange({
        logic: [],
        variables: variables.includes(total) ? variables : [...variables, total],
        rules: [
          ...rules,
          {
            id,
            on: on2,
            then: [
              {
                type: "set_variable",
                variableId: total.id,
                op: "add",
                value: numberQuestion
                  ? { type: "answer", questionId: numberQuestion.id }
                  : { type: "literal", value: 10 },
              },
            ],
          },
        ],
      });
      return;
    }
    if (kind === "outcome") {
      // One score per ending (made where missing), then the highest wins
      // when the form is finished.
      const variables = [...(schema.variables ?? [])];
      const endings = schema.endings.slice(0, 4);
      const candidates = endings.map((ending, i) => {
        const name = `outcome_${i + 1}`;
        let variable = variables.find((v) => v.name === name && v.type === "number");
        if (!variable) {
          variable = { id: `var_${nanoid(8)}`, name, type: "number" as const };
          variables.push(variable);
        }
        return { variableId: variable.id, endingId: ending.id };
      });
      onChange({
        logic: [],
        variables,
        rules: [
          ...rules,
          {
            id,
            on,
            when,
            then: [
              {
                type: "set_variable",
                variableId: candidates[0].variableId,
                op: "add",
                value: { type: "literal", value: 1 },
              },
            ],
          },
          {
            id: `rule_${nanoid(8)}`,
            on: { event: "form_completed" },
            then: [{ type: "go_to_highest", candidates }],
          },
        ],
      });
      return;
    }
    // Score: use the form's number variable, or make one called "score".
    const variables = schema.variables ?? [];
    const score = variables.find((v) => v.type === "number") ?? {
      id: `var_${nanoid(8)}`,
      name: freeName(schema, "score"),
      type: "number" as const,
    };
    onChange({
      logic: [],
      variables: variables.includes(score) ? variables : [...variables, score],
      rules: [
        ...rules,
        {
          id,
          on,
          when,
          then: [
            {
              type: "set_variable",
              variableId: score.id,
              op: "add",
              value: { type: "literal", value: 10 },
            },
          ],
        },
      ],
    });
  }

  function addRule() {
    // Starts on the first question with no rule yet (see `ruled`).
    const first = (answerable.find((a) => !ruled.has(a.question.id)) ?? answerable[0])
      ?.question;
    const rule: RuleV1 = first
      ? {
          id: `rule_${nanoid(8)}`,
          on: { event: "question_answered", questionId: first.id },
          when: freshCompare(first.id),
          then: [{ type: "jump_to_ending", endingId: schema.endings[0].id }],
        }
      : {
          id: `rule_${nanoid(8)}`,
          on: { event: "form_completed" },
          then: [{ type: "jump_to_ending", endingId: schema.endings[0].id }],
        };
    commit([...rules, rule]);
  }

  return (
    <div className="mx-auto flex w-full max-w-[980px] flex-col gap-[18px] px-9 pt-8 pb-16">
      <div className="flex flex-wrap items-end gap-5">
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-[40px] leading-none font-bold tracking-[-0.015em]">
            Logic
          </h1>
          <p className="text-muted-foreground mt-2.5 max-w-[620px] text-[15px] leading-[1.55]">
            Change what people see based on their answers. Each rule is one sentence:{" "}
            <b className="text-foreground">after</b> a question,{" "}
            <b className="text-foreground">if</b> the answer is something,{" "}
            <b className="text-foreground">then</b> do something.
          </p>
          <details className="text-muted-foreground mt-1.5 max-w-[620px] text-[13.5px] leading-[1.55]">
            <summary className="fc-focus text-foreground cursor-pointer rounded-xs font-semibold underline underline-offset-[3px]">
              How rules work
            </summary>
            <ul className="mt-1.5 list-disc pl-5">
              <li>Rules are checked from top to bottom.</li>
              <li>
                The first rule that matches decides where the person goes next. If none
                match, the form just carries on in order.
              </li>
              <li>
                Rules that require a question, make one optional, or show or hide a page
                hold while their conditions are true, and change as answers do. When two
                disagree, the later rule wins.
              </li>
              <li>
                A score (or any number you keep) is a <b>variable</b>: every matching rule
                can add to it, and a rule at the end can pick an ending from it.
              </li>
              <li>
                To hide one question from some people, open that question and use “Show
                this question” on the right.
              </li>
              <li>Use Preview to try it: it shows which rules ran and why.</li>
            </ul>
          </details>
        </div>
        <div
          role="tablist"
          aria-label="Logic"
          className="border-ink bg-card flex gap-0.5 rounded-[8px] border p-[3px]"
        >
          {(
            [
              ["rules", "Rules", List],
              ["variables", "Variables", Braces],
              ["pools", "Random", Shuffle],
              ["map", "Map", Workflow],
              ["check", "Check", errors > 0 ? CircleAlert : CircleCheck],
            ] as const
          ).map(([id, text, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={view === id}
              onClick={() => setView(id)}
              className={cn(
                "fc-focus flex items-center gap-1.5 rounded-[5px] px-3 py-1.5 text-[13.5px] font-semibold",
                view === id
                  ? "bg-secondary text-secondary-foreground"
                  : "hover:bg-hover-wash",
              )}
            >
              <Icon
                className={cn(
                  "size-3.5",
                  id === "check" && errors > 0 && view !== id && "text-destructive",
                )}
              />
              {text}
              {id === "check" && check.count > 0 && (
                <span className="text-xs tabular-nums opacity-70">{check.count}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {view === "rules" && (
        <>
          <DescribeRule
            schema={schema}
            enabled={ai?.enabled ?? false}
            propose={ai?.propose}
            onAccept={({ rule, newVariables }) =>
              onChange({
                logic: [],
                rules: [...rules, rule],
                variables: [...(schema.variables ?? []), ...newVariables],
              })
            }
          />
          <section
            aria-label="Add logic"
            className="border-ink bg-card flex flex-col gap-3 rounded-lg border border-dashed p-4"
          >
            <b className="font-heading text-[17px]">
              {rules.length === 0 ? "What should happen?" : "Add another"}
            </b>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {STARTERS.map((starter) => (
                <button
                  key={starter.id}
                  type="button"
                  disabled={answerable.length === 0 || rules.length >= MAX_RULES}
                  onClick={() => addStarter(starter.id)}
                  className="fc-focus border-ink bg-background hover:bg-accent flex flex-col items-start gap-1 rounded-lg border p-3 text-left disabled:opacity-50"
                >
                  <span className="flex items-center gap-2 text-sm font-bold">
                    <starter.icon className="size-4" aria-hidden />
                    {starter.title}
                  </span>
                  <span className="text-muted-foreground text-[12.5px] leading-[1.45]">
                    {starter.body}
                  </span>
                </button>
              ))}
            </div>
            {answerable.length === 0 && (
              <p className="text-muted-foreground text-[13px]">
                Add a question first: rules react to answers.
              </p>
            )}
          </section>
          <RuleStatesSummary schema={schema} rules={rules} />
          {rules.length > 0 && (
            <p
              data-testid="rule-count"
              className="text-muted-foreground text-[12.5px] font-bold tracking-wide uppercase"
            >
              Logic rules · {rules.length} of {MAX_RULES}
            </p>
          )}
          {rules.map((rule, index) => (
            <div
              key={rule.id}
              id={`rule-${rule.id}`}
              tabIndex={-1}
              className={cn(
                "rounded-lg outline-none",
                focusRule === rule.id && "ring-primary ring-2 ring-offset-2",
              )}
            >
              <RuleCard
                schema={schema}
                rule={rule}
                index={index}
                onChange={(next) =>
                  commit(rules.map((r) => (r.id === rule.id ? next : r)))
                }
                onDelete={() => commit(rules.filter((r) => r.id !== rule.id))}
              />
            </div>
          ))}
          <Button
            variant="outline"
            className="h-[38px] self-start px-[16px]"
            onClick={addRule}
            disabled={rules.length >= MAX_RULES}
          >
            <Plus /> Add rule
          </Button>
          {rules.length >= MAX_RULES && (
            <p className="text-muted-foreground -mt-2 text-[13px]">
              A form can have up to {MAX_RULES} rules. Remove one to add another.
            </p>
          )}
        </>
      )}

      {view === "variables" && <VariablesPanel schema={schema} onChange={onChange} />}

      {view === "pools" && <PoolsPanel schema={schema} onChange={onChange} />}

      {view === "map" && (
        <LogicMap
          schema={schema}
          rules={rules}
          onEditRule={editRule}
          onSelectQuestion={onSelectQuestion}
          onAddRule={addRuleAfter}
        />
      )}

      {view === "check" && (
        <div className="flex flex-col gap-2">
          {check.count === 0 ? (
            <div className="border-ink bg-card flex items-center gap-2.5 rounded-lg border p-4 text-sm">
              <CircleCheck className="size-5 text-[var(--chip-live-dot)]" />
              Nothing to fix. Every rule points at something that exists, jumps only go
              forward and no condition contradicts itself.
            </div>
          ) : (
            issues.map((issue, i) => (
              <button
                key={i}
                type="button"
                disabled={
                  issue.code !== "duplicate_name" &&
                  (!issue.questionId || !onSelectQuestion)
                }
                onClick={() => {
                  // A name used twice: Fix gives the others free names.
                  if (issue.code === "duplicate_name")
                    return onChange(renameDuplicateNames(schema));
                  if (issue.questionId) onSelectQuestion?.(issue.questionId);
                }}
                className={cn(
                  "fc-focus flex items-start gap-2.5 rounded-sm border px-3 py-2.5 text-left text-[13.5px] leading-[1.45]",
                  issue.severity === "error"
                    ? "border-[var(--alert-error-border)] bg-[var(--alert-error-bg)] text-[var(--alert-error-fg)]"
                    : "border-warning bg-[var(--chip-draft-bg)] text-[var(--chip-draft-fg)]",
                )}
              >
                {issue.severity === "error" ? (
                  <CircleAlert className="mt-px size-4 shrink-0" />
                ) : (
                  <TriangleAlert className="mt-px size-4 shrink-0" />
                )}
                <span>
                  <b>{issue.severity === "error" ? "Fix this: " : "Check this: "}</b>
                  {issue.message}
                  {issue.code === "duplicate_name" && (
                    <span className="mt-1 block font-semibold underline">
                      Rename the others
                    </span>
                  )}
                </span>
              </button>
            ))
          )}
          {check.paths.map((issue, i) => (
            <button
              key={`path-${i}`}
              type="button"
              disabled={issue.kind !== "unreachable" || !onSelectQuestion}
              onClick={() =>
                issue.kind === "unreachable" && onSelectQuestion?.(issue.questionId)
              }
              className="fc-focus border-warning flex items-start gap-2.5 rounded-sm border bg-[var(--chip-draft-bg)] px-3 py-2.5 text-left text-[13.5px] leading-[1.45] text-[var(--chip-draft-fg)]"
            >
              <TriangleAlert className="mt-px size-4 shrink-0" />
              <span>
                <b>Check this: </b>
                {pathIssueText(issue)}
              </span>
            </button>
          ))}
          <p className="text-muted-foreground text-[12.5px]">
            Problems marked “Fix this” stop the form saving until they&apos;re fixed.
            “Check this” items are allowed but probably not what you meant.
          </p>
          <CopilotReview
            schema={schema}
            enabled={ai?.enabled ?? false}
            review={ai?.review}
            onChange={onChange}
            onSelectQuestion={onSelectQuestion}
          />
        </div>
      )}
    </div>
  );
}

function RuleCard({
  schema,
  rule,
  index,
  onChange,
  onDelete,
}: {
  schema: FormSchemaV1;
  rule: RuleV1;
  index: number;
  onChange: (next: RuleV1) => void;
  onDelete: () => void;
}) {
  const triggerValue =
    rule.on.event === "question_answered" ? `q:${rule.on.questionId}` : rule.on.event;
  // A page break isn't a step anyone answers (QA FC24-16).
  const answerable = numberedQuestions(schema).filter(
    ({ question: q }) => q.type !== "welcome_screen" && q.type !== "page_break",
  );
  const preferredLeft =
    rule.on.event === "question_answered" &&
    schema.questions.some(
      (q) =>
        q.id === (rule.on as { questionId: string }).questionId &&
        q.type !== "statement" &&
        q.type !== "welcome_screen",
    )
      ? ({ type: "answer", questionId: rule.on.questionId } as const)
      : undefined;

  function setTrigger(value: string) {
    const on: RuleV1["on"] = value.startsWith("q:")
      ? { event: "question_answered", questionId: value.slice(2) }
      : { event: value as "form_started" | "form_completed" };
    // A question jump only makes sense after a question.
    const then = rule.then.filter(
      (a: ActionV1) => on.event === "question_answered" || a.type !== "jump_to_question",
    );
    onChange({
      ...rule,
      on,
      then: then.length
        ? then
        : [{ type: "jump_to_ending", endingId: schema.endings[0].id }],
    });
  }

  return (
    <div
      className={cn(
        "border-ink bg-card shadow-card flex gap-3.5 rounded-lg border p-4",
        rule.disabled && "opacity-60",
      )}
    >
      <span className="bg-secondary font-heading text-primary grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-bold">
        {index + 1}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {/* The rule as a sentence, first: the controls below edit it. */}
        <p className="pt-0.5 text-[15px] leading-[1.45] font-semibold">
          {describeRule(rule, schema)}.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={triggerValue} onValueChange={setTrigger}>
            <SelectTrigger
              size="sm"
              className="h-[34px] w-auto min-w-[200px] text-[13.5px] font-semibold"
              aria-label={`Rule ${index + 1}: when it runs`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" className="max-h-80">
              <SelectItem value="form_started">When the form starts</SelectItem>
              {answerable.map(({ question: q, number }) => (
                <SelectItem key={q.id} value={`q:${q.id}`}>
                  After {number} ·{" "}
                  {readableTitle(q.label, schema.questions, "Untitled question")}
                </SelectItem>
              ))}
              <SelectItem value="form_completed">When the form is completed</SelectItem>
            </SelectContent>
          </Select>
          <Input
            aria-label={`Rule ${index + 1} name`}
            value={rule.name ?? ""}
            placeholder="Name (optional)"
            onChange={(e) => onChange({ ...rule, name: e.target.value || undefined })}
            className="h-[34px] w-44 px-2.5 text-[13.5px]"
          />
          <span className="flex-1" />
          <label className="text-muted-foreground flex items-center gap-2 text-[13px] font-semibold">
            {rule.disabled ? "Off" : "On"}
            <Switch
              checked={!rule.disabled}
              onCheckedChange={(on) =>
                onChange({ ...rule, disabled: on ? undefined : true })
              }
            />
          </label>
          <button
            type="button"
            aria-label={`Delete rule ${index + 1}`}
            onClick={onDelete}
            className="fc-focus text-destructive grid size-[34px] place-items-center rounded-sm hover:bg-[var(--alert-error-bg)]"
          >
            <Trash2 className="size-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-start gap-2">
          <b className="w-[52px] shrink-0 pt-1.5 text-sm">If</b>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="border-input bg-background flex gap-0.5 self-start rounded-[7px] border p-[2px]">
              {(["always", "when"] as const).map((mode) => {
                const active = mode === "always" ? !rule.when : !!rule.when;
                return (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      if (mode === "always") {
                        onChange({ ...rule, when: undefined });
                        return;
                      }
                      if (rule.when) return;
                      const left = preferredLeft ?? firstOperand(schema);
                      if (left) onChange({ ...rule, when: defaultCompare(left, schema) });
                    }}
                    className={cn(
                      "fc-focus rounded-[5px] px-2.5 py-[3px] text-[12.5px] font-semibold",
                      active
                        ? "bg-secondary text-secondary-foreground"
                        : "hover:bg-hover-wash",
                    )}
                  >
                    {mode === "always" ? "Always" : "Only when…"}
                  </button>
                );
              })}
            </div>
            {rule.when && (
              // Ending rules can check an outcome quiz's outcome (P3 spec 56).
              <OutcomeOperandContext.Provider value={rule.on.event === "form_completed"}>
                <ConditionEditor
                  schema={schema}
                  value={rule.when}
                  onChange={(when) => onChange({ ...rule, when })}
                  preferredLeft={preferredLeft}
                  label={`Rule ${index + 1}`}
                />
              </OutcomeOperandContext.Provider>
            )}
          </div>
        </div>

        <p className="text-muted-foreground -mb-1 text-[12.5px] tabular-nums">
          {rule.when ? conditionCount(rule.when) : 0} of {MAX_RULE_CONDITIONS} conditions
          · {rule.then.length} of {MAX_RULE_ACTIONS} actions
        </p>
        <div className="flex flex-wrap items-start gap-2">
          <b className="w-[52px] shrink-0 pt-1.5 text-sm">Then</b>
          <div className="min-w-0 flex-1">
            <ActionsEditor
              schema={schema}
              rule={rule}
              onChange={(then) => onChange({ ...rule, then })}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/** The first thing a new condition can check. */
function firstOperand(schema: FormSchemaV1) {
  const q = numberedQuestions(schema).find(
    ({ question }) => !NON_ANSWERABLE_TYPES.has(question.type),
  );
  if (q) return { type: "answer" as const, questionId: q.question.id };
  const v = (schema.variables ?? [])[0];
  return v ? { type: "variable" as const, variableId: v.id } : null;
}

/** The flow generated from the canonical rules — never a second
 * representation that could drift. Click a question to open it, a rule
 * to edit it, or + on a question to add a rule after it (builder fixes
 * §4). */
function LogicMap({
  schema,
  rules,
  onEditRule,
  onSelectQuestion,
  onAddRule,
}: {
  schema: FormSchemaV1;
  rules: RuleV1[];
  onEditRule: (ruleId: string) => void;
  onSelectQuestion?: (questionId: string) => void;
  onAddRule: (questionId: string) => void;
}) {
  const steps = numberedQuestions(schema).filter(
    ({ question: q }) => q.type !== "welcome_screen" && q.type !== "page_break",
  );
  const active = rules.filter((r) => !r.disabled);
  const incoming = (id: string) => {
    const from = active
      .filter((r) =>
        r.then.some(
          (a) =>
            (a.type === "jump_to_question" && a.questionId === id) ||
            (a.type === "jump_to_ending" && a.endingId === id) ||
            (a.type === "go_to_highest" && a.candidates.some((c) => c.endingId === id)),
        ),
      )
      .map((r) =>
        r.on.event === "question_answered"
          ? String(
              steps.find(
                (s) => s.question.id === (r.on as { questionId: string }).questionId,
              )?.number ?? "?",
            )
          : r.on.event === "form_completed"
            ? "end"
            : "start",
      );
    return from.length ? `← ${[...new Set(from)].join(", ")}` : null;
  };
  const completion = active.filter((r) => r.on.event === "form_completed");
  const start = active.filter((r) => r.on.event === "form_started");

  const branch = (rule: RuleV1) => {
    const broken = rule.then.some((a) => a.type === "jump_unset");
    const text = `${rule.when ? describeCondition(rule.when, schema) : "always"}, ${rule.then
      .map((a) => describeAction(a, schema))
      .join(", ")}`;
    return (
      <button
        key={rule.id}
        type="button"
        onClick={() => onEditRule(rule.id)}
        aria-label={`Edit rule: ${text}`}
        className="fc-focus group/branch flex min-w-0 items-center gap-2 rounded-full text-left text-[13px]"
      >
        <span
          className={cn(
            "w-7 shrink-0 border-t border-dashed",
            broken ? "border-destructive" : "border-warning",
          )}
        />
        <span
          className={cn(
            "group-hover/branch:shadow-raised min-w-0 truncate rounded-full border px-[9px] py-[3px] font-semibold",
            broken
              ? "border-destructive bg-destructive/8 text-destructive"
              : "border-warning bg-accent",
          )}
        >
          {rule.when ? describeCondition(rule.when, schema) : "always"}
        </span>
        <ArrowRight
          className={cn(
            "size-3 shrink-0",
            broken ? "text-destructive" : "text-[#9a6a0c]",
          )}
        />
        <span
          className={cn(
            "min-w-0 truncate font-semibold group-hover/branch:underline",
            broken && "text-destructive",
          )}
        >
          {rule.then.map((a) => describeAction(a, schema)).join(", ")}
        </span>
      </button>
    );
  };

  return (
    <>
      <div className="border-ink bg-card flex flex-col rounded-lg border p-[22px]">
        {start.length > 0 && (
          <div className="mb-3 flex flex-col gap-1.5">{start.map(branch)}</div>
        )}
        {steps.map(({ question: q, number }, i) => {
          const branches = active.filter(
            (r) => r.on.event === "question_answered" && r.on.questionId === q.id,
          );
          const into = incoming(q.id);
          return (
            <div
              key={q.id}
              className="grid grid-cols-[minmax(0,340px)_minmax(0,1fr)] items-start gap-4"
            >
              <div className="group/q relative flex flex-col items-start">
                <button
                  type="button"
                  onClick={() => onSelectQuestion?.(q.id)}
                  // A statement has no number (retest N-2); pipes read as
                  // the questions they recall (N-1).
                  aria-label={
                    number
                      ? `Open question ${number}: ${readableRecall(q.label, schema.questions) || "Untitled question"}`
                      : `Open ${readableRecall(q.label, schema.questions) || "Untitled"}`
                  }
                  className={cn(
                    "fc-focus border-ink hover:shadow-raised flex w-full items-center gap-2 rounded-[8px] border px-2.5 py-2 pr-10 text-left",
                    branches.length ? "bg-accent shadow-raised" : "bg-card",
                    q.visibleIf && "border-dashed",
                  )}
                >
                  <span className="w-[18px] text-right text-xs font-bold">
                    {number || ""}
                  </span>
                  <TypeTile type={q.type} size={22} />
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">
                    {readableRecall(q.label, schema.questions) || "Untitled question"}
                  </span>
                  {into && (
                    <span className="bg-secondary text-primary rounded-full px-[7px] py-px text-[10.5px] font-bold whitespace-nowrap">
                      {into}
                    </span>
                  )}
                </button>
                {!NON_ANSWERABLE_TYPES.has(q.type) && (
                  <button
                    type="button"
                    onClick={() => onAddRule(q.id)}
                    aria-label={`Add a rule after question ${number}`}
                    title="Add a rule after this question"
                    className="fc-focus border-ink bg-card hover:bg-accent absolute top-[7px] right-2 grid size-6 place-items-center rounded-full border opacity-0 group-focus-within/q:opacity-100 group-hover/q:opacity-100 [@media(hover:none)]:opacity-100"
                  >
                    <Plus className="size-3.5" />
                  </button>
                )}
                {q.visibleIf && (
                  <span className="text-muted-foreground mt-1 ml-7 text-[12px]">
                    shown if {describeCondition(q.visibleIf, schema)}
                  </span>
                )}
                {i < steps.length - 1 && (
                  <span className="border-subtle-foreground ml-6 h-3.5 border-l" />
                )}
              </div>
              <div className="flex flex-col gap-1.5 pt-1">{branches.map(branch)}</div>
            </div>
          );
        })}
        {completion.length > 0 && (
          <div className="border-input mt-3 flex flex-col gap-1.5 border-t border-dashed pt-3">
            <span className="text-muted-foreground text-[11.5px] font-bold tracking-[0.1em] uppercase">
              When the form is completed
            </span>
            {completion.map(branch)}
          </div>
        )}
        <div className="border-input mt-1.5 flex flex-wrap gap-2.5 border-t border-dashed pt-3.5">
          {schema.endings.map((e) => {
            const into = incoming(e.id);
            return (
              <span
                key={e.id}
                className="border-ink flex items-center gap-2 rounded-[8px] border bg-[var(--qt-screens-bg)] px-3 py-2 text-[13.5px] font-semibold"
              >
                <Flag className="size-[13px] text-[var(--qt-screens-fg)]" />
                {endingListName(schema, e)}
                {e.isDefault && " (default)"}
                {into && (
                  <span className="bg-secondary text-primary rounded-full px-[7px] py-px text-[10.5px] font-bold">
                    {into}
                  </span>
                )}
              </span>
            );
          })}
        </div>
      </div>
      <span className="text-muted-foreground text-[12.5px]">
        Generated from your rules. Solid lines are the default order, dashed lines are
        rules, and a dashed box is a question that&apos;s only shown sometimes. Click a
        question to open it or a rule to edit it; + adds a rule after a question.
      </span>
    </>
  );
}
