"use client";

import {
  AlertTriangle,
  ChevronRight,
  CornerDownRight,
  Flag,
  Info,
  Plus,
  X,
} from "lucide-react";
import type { ActionV1, RuleV1 } from "@/domains/forms/schema/logic-model";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { allRules } from "@/domains/forms/references";
import { Button } from "@/components/ui/button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { cn } from "cn";
import { TypeTile } from "../question-meta";
import { ConditionEditor } from "../logic/condition-editor";
import { ActionsEditor } from "../logic/actions-editor";
import { defaultCompare, describeRule, numberedQuestions } from "../logic/logic-ui";
import { shortCondition, type FlowGraph, type MapIssue } from "./graph";

/** Panels beside the flow map (Formflow features, stage 4): the rule
 * editor for a selected line, the issues list, and the phone's sheets.
 * They edit the same rules as the list builder and the Logic panel. */

function numberOf(schema: FormSchemaV1, id: string) {
  return numberedQuestions(schema).find((e) => e.question.id === id)?.number ?? null;
}

/** Where a rule goes, short: "4", "“Thanks for visiting”" or "nowhere". */
export function shortTarget(schema: FormSchemaV1, action: ActionV1): string {
  if (action.type === "jump_to_question") {
    const n = numberOf(schema, action.questionId);
    return n ? `go to ${n}` : "go nowhere";
  }
  if (action.type === "jump_to_ending") {
    const title = schema.endings.find((e) => e.id === action.endingId)?.title.trim();
    return title ? `end with “${title}”` : "go nowhere";
  }
  if (action.type === "jump_unset") return "go nowhere";
  if (action.type === "go_to_highest") return "end with the top score";
  if (action.type === "require_question" || action.type === "optional_question") {
    const n = numberOf(schema, action.questionId);
    const verb = action.type === "require_question" ? "require" : "make optional";
    return n ? `${verb} ${n}` : verb;
  }
  if (action.type === "show_page" || action.type === "hide_page") {
    const pages = schema.questions
      .filter((q) => q.type === "page_break")
      .sort((a, b) => a.order - b.order);
    const n = pages.findIndex((p) => p.id === action.pageId) + 2;
    return `${action.type === "show_page" ? "show" : "hide"} page ${n > 1 ? n : ""}`.trim();
  }
  return "change a score";
}

export function ruleHeading(schema: FormSchemaV1, rule: RuleV1): string {
  if (rule.on.event === "form_started") return "Rule at the start";
  if (rule.on.event === "form_completed") return "Rule at the end";
  const n = numberOf(schema, rule.on.questionId);
  return n ? `Rule after ${n}` : "Rule";
}

/** One rule as a row: "“Online MBA” → go to 4". */
function RuleRow({
  schema,
  rule,
  onOpen,
  large = false,
}: {
  schema: FormSchemaV1;
  rule: RuleV1;
  onOpen: () => void;
  large?: boolean;
}) {
  const questionId = rule.on.event === "question_answered" ? rule.on.questionId : null;
  const ends = rule.then.some(
    (a) => a.type === "jump_to_ending" || a.type === "go_to_highest",
  );
  const text = `“${shortCondition(rule.when, schema, questionId)}” → ${rule.then
    .map((a) => shortTarget(schema, a))
    .join(", ")}`;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "fc-focus border-ink hover:bg-hover-wash flex w-full items-center gap-2.5 rounded-[10px] border text-left font-semibold",
        large ? "min-h-[56px] px-4 py-3 text-[15px]" : "px-3 py-2.5 text-[13.5px]",
        rule.disabled && "opacity-60",
      )}
    >
      {ends ? (
        <Flag className="size-4 shrink-0" aria-hidden />
      ) : (
        <CornerDownRight className="size-4 shrink-0" aria-hidden />
      )}
      <span className="min-w-0 flex-1">{text}</span>
      <ChevronRight className="size-4 shrink-0 opacity-60" aria-hidden />
    </button>
  );
}

/** The selected line's rule, on the right of the map. */
export function MapRulePanel({
  schema,
  ruleId,
  onRules,
  onSelectRule,
  onClose,
  onUndo,
  canUndo,
}: {
  schema: FormSchemaV1;
  ruleId: string;
  /** Every rule, as the list builder saves them. */
  onRules: (rules: RuleV1[]) => void;
  onSelectRule: (ruleId: string) => void;
  onClose: () => void;
  onUndo: () => void;
  canUndo: boolean;
}) {
  const rules = allRules(schema);
  const rule = rules.find((r) => r.id === ruleId);
  if (!rule) return null;
  const set = (next: RuleV1) => onRules(rules.map((r) => (r.id === rule.id ? next : r)));
  const questionId = rule.on.event === "question_answered" ? rule.on.questionId : null;
  const preferredLeft = questionId
    ? ({ type: "answer", questionId } as const)
    : undefined;
  const others = rules.filter(
    (r) =>
      r.id !== rule.id &&
      r.on.event === rule.on.event &&
      (r.on.event !== "question_answered" ||
        (rule.on.event === "question_answered" &&
          r.on.questionId === rule.on.questionId)),
  );
  const heading = ruleHeading(schema, rule);

  return (
    <div className="flex flex-col gap-4" data-testid="map-rule-panel">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden
          className="border-ink grid size-[30px] shrink-0 place-items-center rounded-[7px] border bg-[var(--qt-text-bg)] text-[var(--qt-text-fg)]"
        >
          <CornerDownRight className="size-4" />
        </span>
        <h2 className="font-heading min-w-0 flex-1 text-[16px] font-bold">{heading}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close the rule"
          className="fc-focus border-ink hover:bg-hover-wash grid size-9 place-items-center rounded-full border"
        >
          <X className="size-4" />
        </button>
      </div>
      <p className="text-[15px] leading-[1.4] font-bold">{describeRule(rule, schema)}.</p>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-bold">If</span>
        <div className="border-input bg-background flex gap-0.5 self-start rounded-[7px] border p-[2px]">
          {(["always", "when"] as const).map((mode) => {
            const active = mode === "always" ? !rule.when : !!rule.when;
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  if (mode === "always") return set({ ...rule, when: undefined });
                  if (rule.when || !preferredLeft) return;
                  set({ ...rule, when: defaultCompare(preferredLeft, schema) });
                }}
                disabled={mode === "when" && !preferredLeft && !rule.when}
                className={cn(
                  "fc-focus rounded-[5px] px-2.5 py-[3px] text-[12.5px] font-semibold disabled:opacity-50",
                  active
                    ? "bg-secondary text-secondary-foreground"
                    : "hover:bg-hover-wash",
                )}
              >
                {mode === "always" ? "Any answer" : "Only when…"}
              </button>
            );
          })}
        </div>
        {rule.when && (
          <ConditionEditor
            schema={schema}
            value={rule.when}
            onChange={(when) => set({ ...rule, when })}
            preferredLeft={preferredLeft}
            label={heading}
          />
        )}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-bold">Then</span>
        <ActionsEditor
          schema={schema}
          rule={rule}
          onChange={(then) => set({ ...rule, then })}
        />
      </div>

      <p className="bg-background text-muted-foreground flex gap-2 rounded-[8px] px-3 py-2.5 text-[12.5px] leading-[1.45]">
        <Info className="mt-px size-4 shrink-0" aria-hidden />
        The map and the list builder edit the same rules. A change here shows in both at
        once.
      </p>

      {others.length > 0 && (
        <div className="border-border flex flex-col gap-2 border-t pt-4">
          <span className="text-muted-foreground text-[11.5px] font-bold tracking-[0.1em] uppercase">
            Other {heading.replace(/^Rule/, "rules")}
          </span>
          {others.map((r) => (
            <RuleRow
              key={r.id}
              schema={schema}
              rule={r}
              onOpen={() => onSelectRule(r.id)}
            />
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <Button
          variant="outline"
          className="border-destructive text-destructive hover:bg-destructive/8"
          onClick={() => {
            onRules(rules.filter((r) => r.id !== rule.id));
            onClose();
          }}
        >
          Delete rule
        </Button>
        <Button variant="outline" onClick={onUndo} disabled={!canUndo}>
          Undo
        </Button>
      </div>
    </div>
  );
}

/** "Map issues": what's wrong with the paths, and a fix for each. They
 * never stop the form being published. */
export function MapIssuesList({
  issues,
  onShow,
  onMoveAfter,
  onFixRule,
  onDeleteEnding,
  onClose,
}: {
  issues: MapIssue[];
  onShow: (nodeId: string) => void;
  onMoveAfter: (questionId: string, afterId: string) => void;
  onFixRule: (ruleId: string) => void;
  onDeleteEnding: (endingId: string) => void;
  onClose?: () => void;
}) {
  const button =
    "fc-focus border-ink hover:bg-hover-wash h-9 rounded-full border px-3.5 text-[13.5px] font-semibold";
  const link =
    "fc-focus hover:bg-hover-wash h-9 rounded-full px-2 text-[13.5px] font-semibold";
  return (
    <div className="flex flex-col gap-3" data-testid="map-issues">
      <div className="flex items-center justify-between">
        <span className="text-muted-foreground text-[11.5px] font-bold tracking-[0.1em] uppercase">
          Map issues · {issues.length}
        </span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close map issues"
            className="fc-focus hover:bg-hover-wash grid size-8 place-items-center rounded-full"
          >
            <X className="size-4" />
          </button>
        )}
      </div>
      {issues.length === 0 && (
        <p className="border-ink rounded-[10px] border p-3 text-[13.5px] leading-[1.45]">
          No issues. Every question can be reached, every jump goes somewhere and every
          ending is used.
        </p>
      )}
      {issues.map((issue) => {
        const head = (title: string, body: string) => (
          <>
            <p className="flex items-center gap-2 text-[14px] font-bold">
              <span className="text-destructive grid size-6 shrink-0 place-items-center rounded-[6px] bg-[var(--alert-error-bg)]">
                <AlertTriangle className="size-3.5" />
              </span>
              {title}
            </p>
            <p className="text-muted-foreground text-[12.5px] leading-[1.45]">{body}</p>
          </>
        );
        const card = "border-destructive flex flex-col gap-2 rounded-[12px] border p-3";
        if (issue.kind === "unreachable")
          return (
            <div key={`u:${issue.questionId}`} className={card}>
              {head(
                `Nobody can reach ${issue.number}`,
                `“${issue.title}” comes after a question every rule leads away from, and no rule jumps to it. It will never be shown.`,
              )}
              <div className="flex flex-wrap gap-1">
                {issue.moveAfter && (
                  <button
                    type="button"
                    className={button}
                    onClick={() =>
                      onMoveAfter(issue.questionId, issue.moveAfter!.questionId)
                    }
                  >
                    Move it after {issue.moveAfter.number}
                  </button>
                )}
                <button
                  type="button"
                  className={link}
                  onClick={() => onShow(issue.questionId)}
                >
                  Show on map
                </button>
              </div>
            </div>
          );
        if (issue.kind === "broken")
          return (
            <div key={`b:${issue.ruleId}`} className={card}>
              {head(
                issue.number
                  ? `Rule on ${issue.number} jumps nowhere`
                  : "A rule jumps nowhere",
                `“${issue.label}” ${issue.was ? `pointed to “${issue.was}”, which was deleted` : "has no place to go yet"}. People who get there now go to ${issue.fallsTo}.`,
              )}
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  className={button}
                  onClick={() => onFixRule(issue.ruleId)}
                >
                  Fix the jump
                </button>
                {issue.questionId && (
                  <button
                    type="button"
                    className={link}
                    onClick={() => onShow(issue.questionId!)}
                  >
                    Show on map
                  </button>
                )}
              </div>
            </div>
          );
        return (
          <div key={`e:${issue.endingId}`} className={card}>
            {head(
              `“${issue.title}” is never used`,
              "No rule ends the form with it. Add a rule that ends with it, or delete it.",
            )}
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                className={button}
                onClick={() => onDeleteEnding(issue.endingId)}
              >
                Delete ending
              </button>
              <button
                type="button"
                className={link}
                onClick={() => onShow(issue.endingId)}
              >
                Show on map
              </button>
            </div>
          </div>
        );
      })}
      <p className="bg-background text-muted-foreground flex gap-2 rounded-[10px] px-3 py-2.5 text-[12.5px] leading-[1.45]">
        <Info className="mt-px size-4 shrink-0" aria-hidden />
        You can still publish. Issues also show as a count in the header and on the list
        builder.
      </p>
    </div>
  );
}

/** Phone: a tapped question's rules, or a tapped ending. */
export function MapNodeSheet({
  schema,
  graph,
  nodeId,
  onClose,
  onOpenRule,
  onAddRule,
  onEditQuestion,
  onEditEnding,
}: {
  schema: FormSchemaV1;
  graph: FlowGraph;
  nodeId: string | null;
  onClose: () => void;
  onOpenRule: (ruleId: string) => void;
  onAddRule: (questionId: string) => void;
  onEditQuestion: (questionId: string) => void;
  onEditEnding: (endingId: string) => void;
}) {
  const node = graph.nodes.find((n) => n.id === nodeId);
  const open = !!node && (node.kind === "question" || node.kind === "ending");
  const rules =
    node?.kind === "question"
      ? allRules(schema).filter(
          (r) => r.on.event === "question_answered" && r.on.questionId === node.id,
        )
      : [];
  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={
        node?.kind === "question" ? (
          <span className="flex items-center gap-2.5 text-[18px]">
            <TypeTile type={node.type} size={30} />
            {node.number ? `${node.number} · ${node.title}` : node.title}
          </span>
        ) : node?.kind === "ending" ? (
          <span className="flex items-center gap-2.5 text-[18px]">
            <Flag className="size-5 text-[var(--qt-screens-fg)]" aria-hidden />
            {node.title}
          </span>
        ) : (
          ""
        )
      }
      footer={
        node?.kind === "question" ? (
          <div className="grid grid-cols-2 gap-2.5">
            <Button
              variant="outline"
              className="h-[52px] rounded-full text-[15px]"
              onClick={() => onAddRule(node.id)}
            >
              <Plus /> Add rule
            </Button>
            <Button
              className="h-[52px] rounded-full text-[15px]"
              onClick={() => onEditQuestion(node.id)}
            >
              Edit question
            </Button>
          </div>
        ) : node?.kind === "ending" ? (
          <Button
            className="h-[52px] w-full rounded-full text-[15px]"
            onClick={() => onEditEnding(node.id)}
          >
            Edit ending
          </Button>
        ) : null
      }
    >
      {node?.kind === "question" && (
        <>
          <span className="text-muted-foreground text-[12px] font-bold tracking-[0.1em] uppercase">
            Rules after this question · {rules.length}
          </span>
          {rules.length === 0 && (
            <p className="text-muted-foreground text-[14px]">
              No rules: everyone goes on to the next question.
            </p>
          )}
          {rules.map((r) => (
            <RuleRow
              key={r.id}
              schema={schema}
              rule={r}
              large
              onOpen={() => onOpenRule(r.id)}
            />
          ))}
        </>
      )}
      {node?.kind === "ending" && (
        <p className="text-muted-foreground text-[14px]">
          {node.isDefault
            ? "The default ending: shown when no rule picks another."
            : node.unused
              ? "No rule ends the form with this one yet."
              : "Reached through rules."}
        </p>
      )}
    </BottomSheet>
  );
}
