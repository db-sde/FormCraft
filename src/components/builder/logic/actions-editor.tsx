"use client";

import { endingListName } from "./logic-ui";

import { useState } from "react";
import {
  Calculator,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  Flag,
  Lock,
  Plus,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import type {
  ActionV1,
  Expr,
  RuleV1,
  VariableOperation,
} from "@/domains/forms/schema/logic-model";
import { readableTitle } from "@/domains/logic/recall-pattern";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { parseFormula, printFormula } from "@/domains/logic/formula";
import { questionsAfter } from "@/domains/forms/builder";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "cn";
import { formPages, numberedQuestions } from "./logic-ui";
import { RemoveButton } from "./operand";

const TRIGGER = "h-[34px] w-auto min-w-[140px] max-w-[260px] text-[13.5px]";

/** A formula field: `q2 * price + 10`. Keeps what's typed, commits only
 * what parses, and says what's wrong otherwise. */
export function FormulaInput({
  schema,
  value,
  onChange,
  label,
  className,
}: {
  schema: FormSchemaV1;
  value: Expr;
  onChange: (expr: Expr) => void;
  label: string;
  className?: string;
}) {
  const printed = printFormula(value, schema);
  const [text, setText] = useState(printed);
  const [lastPrinted, setLastPrinted] = useState(printed);
  const [error, setError] = useState<string | null>(null);
  // An outside change (undo, a renamed variable) replaces the text.
  if (printed !== lastPrinted) {
    setLastPrinted(printed);
    setText(printed);
    setError(null);
  }

  return (
    <span className={cn("flex min-w-0 flex-col gap-1", className)}>
      <Input
        aria-label={label}
        aria-invalid={!!error}
        value={text}
        spellCheck={false}
        placeholder="e.g. q2 * price + 10"
        onChange={(e) => {
          setText(e.target.value);
          const parsed = parseFormula(e.target.value, schema);
          if (parsed.ok) {
            setError(null);
            const next = printFormula(parsed.expr, schema);
            setLastPrinted(next);
            onChange(parsed.expr);
          } else {
            setError(parsed.message);
          }
        }}
        className={cn(
          "h-[34px] min-w-44 px-2.5 font-mono text-[13px]",
          error && "border-destructive",
        )}
      />
      {error && <span className="text-destructive text-xs">{error}</span>}
    </span>
  );
}

const OPS: { value: VariableOperation; label: string; for: string[] }[] = [
  { value: "set", label: "set to", for: ["number", "string", "boolean", "date", "list"] },
  { value: "add", label: "add", for: ["number", "string"] },
  { value: "subtract", label: "subtract", for: ["number"] },
  { value: "multiply", label: "multiply by", for: ["number"] },
  { value: "divide", label: "divide by", for: ["number"] },
  { value: "append", label: "add to list", for: ["list"] },
  { value: "remove", label: "remove from list", for: ["list"] },
];

type ActionKind = ActionV1["type"];

const KIND_LABEL: Record<ActionKind, string> = {
  jump_to_question: "Go to question",
  jump_to_ending: "End with",
  // Not offered as a choice: shown for a jump whose question was deleted.
  jump_unset: "Go to question",
  set_variable: "Set variable",
  go_to_highest: "Show top outcome",
  require_question: "Require a question",
  optional_question: "Make a question optional",
  show_page: "Show a page",
  hide_page: "Hide a page",
};

const KIND_ICON: Record<ActionKind, LucideIcon> = {
  jump_to_question: ChevronRight,
  jump_to_ending: Flag,
  jump_unset: ChevronRight,
  set_variable: Calculator,
  go_to_highest: Trophy,
  require_question: Lock,
  optional_question: Check,
  show_page: Eye,
  hide_page: EyeOff,
};

/** The action menu's groups, in order (P1 spec 9). */
const GROUPS: { label: string; kinds: ActionKind[] }[] = [
  { label: "Questions", kinds: ["require_question", "optional_question"] },
  { label: "Pages", kinds: ["show_page", "hide_page"] },
  { label: "Jump", kinds: ["jump_to_question", "jump_to_ending", "go_to_highest"] },
  { label: "Calculate", kinds: ["set_variable"] },
];

/** The four actions added in P1 spec 9 carry a "New" tag for their
 * first 30 days. */
const NEW_KINDS = new Set<ActionKind>([
  "require_question",
  "optional_question",
  "show_page",
  "hide_page",
]);
// Decided when the page loads, not on every render.
const SHOW_NEW = Date.now() < Date.parse("2027-01-11T00:00:00Z");

function NewTag() {
  if (!SHOW_NEW) return null;
  return (
    <span className="ml-auto rounded-full bg-[var(--alert-error-bg)] px-2 py-px text-[11.5px] font-bold text-[var(--alert-error-fg)]">
      New
    </span>
  );
}

/** Questions a rule can make required or optional: ones people answer. */
function answerableQuestions(schema: FormSchemaV1) {
  return numberedQuestions(schema).filter(
    ({ question: q }) => !NON_ANSWERABLE_TYPES.has(q.type),
  );
}

/** Where a rule after `questionId` can jump: later questions, but not
 * page breaks, which are never a step (QA FC5-07: listed as
 * "0 · Untitled question"). */
function jumpTargets(schema: FormSchemaV1, questionId: string) {
  return questionsAfter(schema.questions, questionId).filter(
    (q) => q.type !== "page_break",
  );
}

function newAction(
  kind: ActionKind,
  schema: FormSchemaV1,
  rule: RuleV1,
): ActionV1 | null {
  switch (kind) {
    case "jump_to_question": {
      const target =
        rule.on.event === "question_answered"
          ? jumpTargets(schema, rule.on.questionId)[0]
          : undefined;
      return target ? { type: "jump_to_question", questionId: target.id } : null;
    }
    case "jump_to_ending":
      return { type: "jump_to_ending", endingId: schema.endings[0].id };
    case "jump_unset":
      return null;
    case "set_variable": {
      const v = (schema.variables ?? [])[0];
      return v
        ? {
            type: "set_variable",
            variableId: v.id,
            op: v.type === "number" ? "add" : "set",
            value: { type: "literal", value: v.type === "number" ? 1 : "" },
          }
        : null;
    }
    case "go_to_highest": {
      const numbers = (schema.variables ?? []).filter((v) => v.type === "number");
      return numbers.length
        ? {
            type: "go_to_highest",
            candidates: numbers.slice(0, schema.endings.length).map((v, i) => ({
              variableId: v.id,
              endingId: schema.endings[Math.min(i, schema.endings.length - 1)].id,
            })),
          }
        : null;
    }
    case "require_question":
    case "optional_question": {
      // Requiring an optional question (or the reverse) is the useful one.
      const list = answerableQuestions(schema).map((e) => e.question);
      const wanted = kind === "require_question";
      const target = list.find((q) => q.required !== wanted) ?? list[0];
      return target ? { type: kind, questionId: target.id } : null;
    }
    case "show_page":
    case "hide_page": {
      const page = formPages(schema)[0];
      return page ? { type: kind, pageId: page.id } : null;
    }
  }
}

/** "+ Action": a menu by the button, or a sheet from the bottom on a
 * phone with rows big enough to tap (screens logic-01, logic-m1). */
function ActionPicker({
  available,
  onPick,
}: {
  available: ActionKind[];
  onPick: (kind: ActionKind) => void;
}) {
  const phone = useMediaQuery("(max-width: 639px)");
  const [open, setOpen] = useState(false);
  const groups = GROUPS.map((g) => ({
    ...g,
    kinds: g.kinds.filter((k) => available.includes(k)),
  })).filter((g) => g.kinds.length > 0);
  const trigger = (
    <button
      type="button"
      onClick={phone ? () => setOpen(true) : undefined}
      className="fc-focus text-muted-foreground hover:text-foreground hover:bg-hover-wash flex h-7 items-center gap-1 self-start rounded-sm px-1.5 text-[13px] font-semibold"
    >
      <Plus className="size-3.5" /> Action
    </button>
  );
  if (phone) {
    return (
      <>
        {trigger}
        <BottomSheet open={open} onOpenChange={setOpen} title="Add an action">
          <div className="flex flex-col gap-3 overflow-y-auto">
            {groups.map((g) => (
              <div key={g.label} className="flex flex-col gap-2">
                <span className="text-muted-foreground text-[12px] font-bold tracking-wide uppercase">
                  {g.label}
                </span>
                {g.kinds.map((k) => {
                  const Icon = KIND_ICON[k];
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onPick(k);
                      }}
                      className="fc-focus border-input hover:bg-hover-wash flex min-h-12 items-center gap-3 rounded-[12px] border px-4 text-left text-[15px] font-semibold"
                    >
                      <Icon className="size-4 shrink-0" aria-hidden />
                      {KIND_LABEL[k]}
                      {NEW_KINDS.has(k) && <NewTag />}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </BottomSheet>
      </>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {groups.map((g) => (
          <DropdownMenuGroup key={g.label}>
            <DropdownMenuLabel className="text-muted-foreground text-[11.5px] font-bold tracking-wide uppercase">
              {g.label}
            </DropdownMenuLabel>
            {g.kinds.map((k) => {
              const Icon = KIND_ICON[k];
              return (
                <DropdownMenuItem key={k} onSelect={() => onPick(k)}>
                  <Icon className="size-4" aria-hidden />
                  {KIND_LABEL[k]}
                  {NEW_KINDS.has(k) && <NewTag />}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ActionsEditor({
  schema,
  rule,
  onChange,
}: {
  schema: FormSchemaV1;
  rule: RuleV1;
  onChange: (actions: ActionV1[]) => void;
}) {
  const actions = rule.then;
  const update = (i: number, next: ActionV1 | null) =>
    onChange(
      next === null
        ? actions.filter((_, j) => j !== i)
        : actions.map((a, j) => (j === i ? next : a)),
    );
  const available = (Object.keys(KIND_LABEL) as ActionKind[]).filter(
    (k) => k !== "jump_unset" && newAction(k, schema, rule) !== null,
  );
  const firstState = actions.findIndex((a) => NEW_KINDS.has(a.type));

  return (
    <div className="flex flex-col gap-2">
      {actions.map((action, i) => (
        <div key={i} className="flex flex-wrap items-start gap-1.5">
          <Select
            value={action.type === "jump_unset" ? "jump_to_question" : action.type}
            onValueChange={(k) => {
              const next = newAction(k as ActionKind, schema, rule);
              if (next) update(i, next);
            }}
          >
            <SelectTrigger size="sm" className={TRIGGER} aria-label={`Action ${i + 1}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" className="max-h-80">
              {GROUPS.map((g) => {
                const kinds = g.kinds.filter(
                  (k) => available.includes(k) || k === action.type,
                );
                if (kinds.length === 0) return null;
                return (
                  <SelectGroup key={g.label}>
                    <SelectLabel>{g.label}</SelectLabel>
                    {kinds.map((k) => (
                      <SelectItem key={k} value={k}>
                        {KIND_LABEL[k]}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                );
              })}
            </SelectContent>
          </Select>
          <ActionFields
            schema={schema}
            rule={rule}
            action={action}
            onChange={(a) => update(i, a)}
            index={i}
          />
          {actions.length > 1 && (
            <RemoveButton
              label={`Remove action ${i + 1}`}
              onClick={() => update(i, null)}
            />
          )}
          {i === firstState && (
            <span className="text-muted-foreground basis-full text-xs">
              Holds while the conditions are true, from the moment they are, at any step.
              When two rules disagree, the later one in the list wins.
            </span>
          )}
        </div>
      ))}
      <ActionPicker
        available={available}
        onPick={(kind) => {
          const next = newAction(kind, schema, rule);
          if (next) onChange([...actions, next]);
        }}
      />
    </div>
  );
}

function ActionFields({
  schema,
  rule,
  action,
  onChange,
  index,
}: {
  schema: FormSchemaV1;
  rule: RuleV1;
  action: ActionV1;
  onChange: (next: ActionV1) => void;
  index: number;
}) {
  const label = `Action ${index + 1}`;
  if (action.type === "jump_to_question" || action.type === "jump_unset") {
    const targets =
      rule.on.event === "question_answered"
        ? jumpTargets(schema, rule.on.questionId)
        : [];
    const numbers = new Map(
      numberedQuestions(schema).map((e) => [e.question.id, e.number]),
    );
    return (
      <span className="flex flex-col gap-1">
        <Select
          value={action.type === "jump_to_question" ? action.questionId : ""}
          onValueChange={(questionId) =>
            onChange({ type: "jump_to_question", questionId })
          }
        >
          <SelectTrigger
            size="sm"
            className={cn(
              TRIGGER,
              action.type === "jump_unset" && "border-destructive text-destructive",
            )}
            aria-label={`${label}: question`}
          >
            <SelectValue placeholder="Choose a question…" />
          </SelectTrigger>
          <SelectContent position="popper">
            {targets.map((q) => (
              <SelectItem key={q.id} value={q.id}>
                {numbers.get(q.id)} ·{" "}
                {readableTitle(q.label, schema.questions, "Untitled question")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {action.type === "jump_unset" && (
          <span className="text-destructive text-xs font-medium">
            {action.was
              ? `It used to go to “${readableTitle(action.was, schema.questions)}”, which was deleted. Until you pick a place, people carry on to the next question.`
              : "Pick where this jump goes. Until then, people carry on to the next question."}
          </span>
        )}
        {/* Why earlier questions aren't offered, where it's seen (QA FC4-29). */}
        <span className="text-muted-foreground text-xs">
          Later questions only: jumps go forward, so no one gets stuck in a loop.
        </span>
      </span>
    );
  }
  if (action.type === "require_question" || action.type === "optional_question") {
    const list = answerableQuestions(schema);
    return (
      <Select
        value={action.questionId}
        onValueChange={(questionId) => onChange({ ...action, questionId })}
      >
        <SelectTrigger size="sm" className={TRIGGER} aria-label={`${label}: question`}>
          <SelectValue placeholder="Choose a question…" />
        </SelectTrigger>
        <SelectContent position="popper" className="max-h-80">
          {list.map(({ question: q, number }) => (
            <SelectItem key={q.id} value={q.id}>
              {number} · {readableTitle(q.label, schema.questions, "Untitled question")}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  if (action.type === "show_page" || action.type === "hide_page") {
    return (
      <Select
        value={action.pageId}
        onValueChange={(pageId) => onChange({ ...action, pageId })}
      >
        <SelectTrigger size="sm" className={TRIGGER} aria-label={`${label}: page`}>
          <SelectValue placeholder="Choose a page…" />
        </SelectTrigger>
        <SelectContent position="popper" className="max-h-80">
          {formPages(schema).map((p) => (
            <SelectItem key={p.id} value={p.id}>
              Page {p.number}
              {p.title ? ` · ${p.title}` : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  if (action.type === "jump_to_ending") {
    return (
      <Select
        value={action.endingId}
        onValueChange={(endingId) => onChange({ ...action, endingId })}
      >
        <SelectTrigger size="sm" className={TRIGGER} aria-label={`${label}: ending`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          {schema.endings.map((e) => (
            <SelectItem key={e.id} value={e.id}>
              {endingListName(schema, e)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  if (action.type === "set_variable") {
    const variable = (schema.variables ?? []).find((v) => v.id === action.variableId);
    const ops = OPS.filter((o) => !variable || o.for.includes(variable.type));
    return (
      <>
        <Select
          value={action.variableId}
          onValueChange={(variableId) => onChange({ ...action, variableId })}
        >
          <SelectTrigger
            size="sm"
            className={cn(TRIGGER, "min-w-28 font-mono")}
            aria-label={`${label}: variable`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            {(schema.variables ?? []).map((v) => (
              <SelectItem key={v.id} value={v.id}>
                <span className="font-mono">{v.name}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={action.op}
          onValueChange={(op) => onChange({ ...action, op: op as VariableOperation })}
        >
          <SelectTrigger
            size="sm"
            className={cn(TRIGGER, "min-w-28")}
            aria-label={`${label}: operation`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            {ops.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FormulaInput
          schema={schema}
          value={action.value}
          onChange={(value) => onChange({ ...action, value })}
          label={`${label}: value`}
        />
      </>
    );
  }
  if (action.type !== "go_to_highest") return null;
  // go_to_highest: pair each score with an ending; order = tie priority.
  const numbers = (schema.variables ?? []).filter((v) => v.type === "number");
  return (
    <div className="flex flex-col gap-1.5">
      {action.candidates.map((c, i) => (
        <span key={i} className="flex flex-wrap items-center gap-1.5 text-[13px]">
          <span className="text-muted-foreground w-[52px]">
            {i === 0 ? "Highest" : "then"}
          </span>
          <Select
            value={c.variableId}
            onValueChange={(variableId) =>
              onChange({
                ...action,
                candidates: action.candidates.map((x, j) =>
                  j === i ? { ...x, variableId } : x,
                ),
              })
            }
          >
            <SelectTrigger
              size="sm"
              className={cn(TRIGGER, "min-w-28 font-mono")}
              aria-label={`${label}: score ${i + 1}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {numbers.map((v) => (
                <SelectItem key={v.id} value={v.id}>
                  <span className="font-mono">{v.name}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-muted-foreground">→</span>
          <Select
            value={c.endingId}
            onValueChange={(endingId) =>
              onChange({
                ...action,
                candidates: action.candidates.map((x, j) =>
                  j === i ? { ...x, endingId } : x,
                ),
              })
            }
          >
            <SelectTrigger
              size="sm"
              className={TRIGGER}
              aria-label={`${label}: ending ${i + 1}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {schema.endings.map((e) => (
                <SelectItem key={e.id} value={e.id}>
                  {endingListName(schema, e)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {action.candidates.length > 1 && (
            <RemoveButton
              label={`Remove outcome ${i + 1}`}
              onClick={() =>
                onChange({
                  ...action,
                  candidates: action.candidates.filter((_, j) => j !== i),
                })
              }
            />
          )}
        </span>
      ))}
      {numbers.length > action.candidates.length && (
        <button
          type="button"
          onClick={() => {
            const unused = numbers.find(
              (v) => !action.candidates.some((c) => c.variableId === v.id),
            );
            if (unused) {
              onChange({
                ...action,
                candidates: [
                  ...action.candidates,
                  { variableId: unused.id, endingId: schema.endings[0].id },
                ],
              });
            }
          }}
          className="fc-focus text-muted-foreground hover:text-foreground hover:bg-hover-wash flex h-7 items-center gap-1 self-start rounded-sm px-1.5 text-[13px] font-semibold"
        >
          <Plus className="size-3.5" /> Outcome
        </button>
      )}
      <span className="text-muted-foreground text-xs">
        Ties go to the outcome listed first.
      </span>
    </div>
  );
}
