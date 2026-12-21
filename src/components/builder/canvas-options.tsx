"use client";

import { endingListName } from "./logic/logic-ui";

import { useEffect, useRef, useState } from "react";
import { CornerDownRight, Flag, GitBranch, MoreHorizontal, X } from "lucide-react";
import { createOption } from "@/domains/forms/builder";
import type { FormSchemaV1, OptionV1, QuestionV1 } from "@/domains/forms/schema/v1";
import {
  describeAnswerJump,
  describeTarget,
  endingTitle,
  jumpForOption,
  laterQuestions,
  numberOf,
  questionTitle,
  removeOptionAndJumps,
  removeRule,
  rulesCheckingOption,
  setAnswerJump,
  showOnlyForAnswer,
  type JumpTarget,
} from "@/domains/forms/answer-jumps";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/lib/toast";
import { cn } from "cn";
import { RecallInput } from "./pipe-fields";
import { recallChoices } from "@/domains/logic/recall";

const KEYS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const MAX_OPTIONS = 200;

type ChoiceQuestion = Extract<QuestionV1, { type: "single_select" | "multi_select" }>;

/** Options of a choice question that the canvas edits in place. */
export function editsOptionsOnCanvas(q: QuestionV1): q is ChoiceQuestion {
  return (
    (q.type === "single_select" || q.type === "multi_select") &&
    q.settings.layout !== "pictures" &&
    // The multi-select dropdown shows as respondents see it (P1 spec 16).
    q.settings.layout !== "dropdown" &&
    !q.settings.optionsFrom &&
    !q.block
  );
}

const isPlaceholder = (label: string) => /^Option \d+$/.test(label);

type Mode = "question" | "ending" | "show";

/**
 * Answer options edited on the question itself (builder fixes §1–2, §7):
 * click to edit, Enter adds the next one, a pasted list adds several,
 * Backspace on an empty one removes it. Each answer shows its jump, and
 * hovering one offers to add a jump, an ending or a "show only for this
 * answer". The right panel edits the same options: one source of truth.
 */
export function CanvasOptions({
  schema,
  question,
  onChange,
  onCommit,
  onOpenLogic,
  openRuleFor,
}: {
  /** "Fix the jump" outside: opens this answer's rule (n changes each
   * time it's asked). */
  openRuleFor?: { optionId: string; n: number } | null;
  schema: FormSchemaV1;
  question: ChoiceQuestion;
  /** An edit to this question alone (labels, adding options). */
  onChange: (next: QuestionV1) => void;
  /** A change to the whole form (rules too); with a message, Undo is
   * offered for a few seconds. */
  onCommit: (next: FormSchemaV1, undoMessage?: string) => void;
  onOpenLogic: () => void;
}) {
  const options = question.settings.options;
  // "@" pipes in an earlier answer (P1 spec 14).
  const recall = recallChoices(schema, question.id);
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const pendingFocus = useRef<{ id: string; select: boolean } | null>(null);
  const tentative = useRef<string | null>(null);
  const [rule, setRule] = useState<{ optionId: string; mode: Mode } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  // "Fix the jump" outside opens that answer's rule (each ask has a new n).
  const [askedRule, setAskedRule] = useState(openRuleFor?.n);
  if (openRuleFor && openRuleFor.n !== askedRule) {
    setAskedRule(openRuleFor.n);
    setRule({ optionId: openRuleFor.optionId, mode: "question" });
  }

  useEffect(() => {
    const want = pendingFocus.current;
    if (!want) return;
    const input = inputs.current.get(want.id);
    if (!input) return;
    pendingFocus.current = null;
    input.focus();
    if (want.select) input.select();
    else input.setSelectionRange(input.value.length, input.value.length);
  });

  function setOptions(next: OptionV1[]) {
    onChange({
      ...question,
      settings: { ...question.settings, options: next },
    } as QuestionV1);
  }

  function add(after: number, label?: string): string | undefined {
    if (options.length >= MAX_OPTIONS) return undefined;
    const option = createOption(label ?? `Option ${options.length + 1}`);
    const next = [...options];
    next.splice(after + 1, 0, option);
    setOptions(next);
    pendingFocus.current = { id: option.id, select: label === undefined };
    return option.id;
  }

  /** Deleting asks first when rules check the answer (§7). */
  function requestRemove(optionId: string, focusAfter?: string) {
    if (options.length <= 1) return;
    if (rulesCheckingOption(schema, question.id, optionId).length > 0) {
      setConfirmDelete(optionId);
      return;
    }
    if (focusAfter) pendingFocus.current = { id: focusAfter, select: false };
    setOptions(options.filter((o) => o.id !== optionId));
  }

  function commitRemove(optionId: string) {
    const label = options.find((o) => o.id === optionId)?.label.trim() || "Answer";
    setConfirmDelete(null);
    onCommit(
      removeOptionAndJumps(schema, question.id, optionId),
      `“${label}” and its jump deleted`,
    );
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    const option = options[index]!;
    if (e.key === "Enter") {
      e.preventDefault();
      if (tentative.current === option.id && isPlaceholder(e.currentTarget.value)) {
        e.currentTarget.blur();
        return;
      }
      const following = options[index + 1];
      if (following && isPlaceholder(following.label)) {
        inputs.current.get(following.id)?.focus();
        inputs.current.get(following.id)?.select();
      } else {
        tentative.current = add(index) ?? null;
      }
    } else if (
      e.key === "Backspace" &&
      e.currentTarget.value === "" &&
      options.length > 1
    ) {
      e.preventDefault();
      requestRemove(option.id, options[index === 0 ? 1 : index - 1]!.id);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const to = options[index + (e.key === "ArrowDown" ? 1 : -1)];
      if (!to) return;
      e.preventDefault();
      inputs.current.get(to.id)?.focus();
    }
  }

  /** A pasted list (two or more lines) becomes that many options, with
   * Undo (§1). */
  function handlePaste(index: number, e: React.ClipboardEvent<HTMLInputElement>) {
    const lines = e.clipboardData
      .getData("text")
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)]|[A-Za-z][.)])\s+/, "").trim())
      .filter(Boolean);
    if (lines.length < 2) return;
    e.preventDefault();
    const [first, ...rest] = lines;
    const fresh = rest
      .slice(0, Math.max(0, MAX_OPTIONS - options.length))
      .map((label) => createOption(label.slice(0, 500)));
    const next = [...options];
    const replaces = index < options.length;
    if (replaces) next[index] = { ...next[index]!, label: first!.slice(0, 500) };
    else fresh.unshift(createOption(first!.slice(0, 500)));
    next.splice(replaces ? index + 1 : index, 0, ...fresh);
    const added = fresh.length + (replaces ? 1 : 0);
    tentative.current = null;
    onCommit(
      {
        ...schema,
        questions: schema.questions.map((q) =>
          q.id === question.id
            ? ({
                ...question,
                settings: { ...question.settings, options: next },
              } as QuestionV1)
            : q,
        ),
      },
      `Added ${added} option${added === 1 ? "" : "s"} from your paste`,
    );
  }

  const deleting = confirmDelete
    ? options.find((o) => o.id === confirmDelete)
    : undefined;
  const deletingJump = confirmDelete
    ? jumpForOption(schema, question.id, confirmDelete)
    : undefined;

  return (
    <div
      className="flex max-w-(--st-tile-max) flex-col gap-2"
      role="list"
      aria-label="Answer options"
    >
      {options.map((option, index) => {
        const jump = jumpForOption(schema, question.id, option.id);
        const open = rule?.optionId === option.id;
        return (
          <Popover
            key={option.id}
            open={open || confirmDelete === option.id}
            onOpenChange={(next) => {
              if (next) return;
              setRule(null);
              setConfirmDelete(null);
            }}
          >
            <PopoverAnchor asChild>
              <div
                role="listitem"
                className="group/opt relative flex items-center gap-3 rounded-(--st-tile-br) border border-(--st-line) bg-(--st-field) py-[calc(var(--st-tile-pad)-4px)] pr-2 pl-(--st-tile-pad) text-(length:--st-tile) text-(--st-text) focus-within:shadow-[0_0_0_2px_var(--st-primary)] hover:bg-(--st-hover)"
              >
                <span
                  aria-hidden
                  className="grid size-6 shrink-0 place-items-center rounded-(--st-key-br) border border-(--st-line) text-xs font-bold"
                >
                  {KEYS[index] ?? "·"}
                </span>
                <RecallInput
                  raw
                  recall={recall}
                  wrapperClassName="min-w-0 flex-1"
                  ref={(el) => {
                    if (el) inputs.current.set(option.id, el);
                    else inputs.current.delete(option.id);
                  }}
                  data-canvas-option
                  value={option.label}
                  aria-label={`Option ${KEYS[index] ?? index + 1}`}
                  onValueChange={(label) =>
                    setOptions(
                      options.map((o) => (o.id === option.id ? { ...o, label } : o)),
                    )
                  }
                  onKeyDown={(e) => handleKeyDown(index, e)}
                  onPaste={(e) => handlePaste(index, e)}
                  onFocus={(e) => {
                    if (isPlaceholder(e.currentTarget.value)) e.currentTarget.select();
                  }}
                  onBlur={(e) => {
                    if (tentative.current !== option.id) return;
                    tentative.current = null;
                    if (isPlaceholder(e.currentTarget.value)) {
                      setOptions(options.filter((o) => o.id !== option.id));
                    }
                  }}
                  className="w-full min-w-0 border-0 bg-transparent py-1 outline-none focus-visible:shadow-none"
                />
                {jump && (
                  <JumpChip
                    schema={schema}
                    target={jump.target}
                    onClick={() =>
                      setRule({
                        optionId: option.id,
                        mode: jump.target.kind === "ending" ? "ending" : "question",
                      })
                    }
                  />
                )}
                <span className="flex items-center gap-0.5 opacity-0 transition-opacity group-focus-within/opt:opacity-100 group-hover/opt:opacity-100 has-[[data-state=open]]:opacity-100">
                  {!jump && (
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      aria-label={`Add a jump for ${option.label || `option ${index + 1}`}`}
                      onClick={() => setRule({ optionId: option.id, mode: "question" })}
                      className="flex h-7 items-center gap-1 rounded-full border border-(--st-line) bg-(--st-bg) px-2.5 text-[12.5px] font-semibold text-(--st-text) hover:border-(--st-text)"
                    >
                      <CornerDownRight className="size-3.5" /> Add jump
                    </button>
                  )}
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      aria-label={`More for ${option.label || `option ${index + 1}`}`}
                      className="grid size-7 place-items-center rounded-full text-(--st-muted) hover:bg-(--st-hover) hover:text-(--st-text)"
                    >
                      <MoreHorizontal className="size-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-72">
                      <MenuItem
                        title="Jump to a later question"
                        hint="Skip the questions in between"
                        onSelect={() =>
                          setRule({ optionId: option.id, mode: "question" })
                        }
                      />
                      <MenuItem
                        title="End with an ending"
                        hint={`Like “${schema.endings.find((e) => !e.isDefault)?.title || "Let's talk"}” instead of the usual one`}
                        onSelect={() => setRule({ optionId: option.id, mode: "ending" })}
                      />
                      <MenuItem
                        title="Show a later question only for this answer"
                        hint="Everyone else skips it"
                        onSelect={() => setRule({ optionId: option.id, mode: "show" })}
                      />
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <button
                    type="button"
                    disabled={options.length <= 1}
                    aria-label={`Delete option ${option.label || index + 1}`}
                    onClick={() => requestRemove(option.id)}
                    className="grid size-7 place-items-center rounded-full text-(--st-muted) hover:bg-(--st-hover) hover:text-[#B42318] disabled:opacity-30"
                  >
                    <X className="size-4" />
                  </button>
                </span>
              </div>
            </PopoverAnchor>
            {open && rule && (
              <PopoverContent align="start" className="w-[min(500px,90vw)] p-0">
                <RuleEditor
                  key={`${rule.optionId}:${rule.mode}`}
                  schema={schema}
                  questionId={question.id}
                  optionId={rule.optionId}
                  initialMode={rule.mode}
                  onClose={() => setRule(null)}
                  onSave={(next, saved) => {
                    setRule(null);
                    onCommit(next);
                    toast(saved, {
                      action: { label: "View in Logic", onClick: onOpenLogic },
                    });
                  }}
                  onOpenLogic={() => {
                    setRule(null);
                    onOpenLogic();
                  }}
                />
              </PopoverContent>
            )}
            {confirmDelete === option.id && deleting && (
              <PopoverContent
                align="start"
                role="alertdialog"
                aria-label={`Delete “${deleting.label || "this answer"}”?`}
                className="w-[min(400px,90vw)]"
              >
                <p className="font-semibold">
                  Delete “{deleting.label || "this answer"}”?
                </p>
                <p className="text-muted-foreground text-[13px]">
                  {deletingJump ? (
                    <>
                      This answer has a jump:{" "}
                      <b className="text-foreground">
                        {describeTarget(schema, deletingJump.target)}
                      </b>
                      . Deleting the answer deletes the jump too.
                    </>
                  ) : (
                    "A logic rule checks this answer. Deleting the answer deletes that rule too."
                  )}
                </p>
                <p className="text-muted-foreground text-[13px]">
                  You can undo this for a few seconds afterwards.
                </p>
                <div className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirmDelete(null)}
                  >
                    Keep it
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => commitRemove(option.id)}
                  >
                    {deletingJump ? "Delete answer and jump" : "Delete answer and rule"}
                  </Button>
                </div>
              </PopoverContent>
            )}
          </Popover>
        );
      })}
      {options.length < MAX_OPTIONS && (
        <div className="flex items-center gap-3 rounded-(--st-tile-br) border border-dashed border-(--st-line) py-[calc(var(--st-tile-pad)-4px)] pr-2 pl-(--st-tile-pad) text-(length:--st-tile) text-(--st-muted) focus-within:border-solid focus-within:shadow-[0_0_0_2px_var(--st-primary)]">
          <span
            aria-hidden
            className="grid size-6 shrink-0 place-items-center rounded-(--st-key-br) border border-dashed border-(--st-line) text-xs font-bold"
          >
            {KEYS[options.length] ?? "·"}
          </span>
          <input
            value=""
            placeholder="Add option"
            aria-label="Add option"
            onChange={(e) => {
              if (e.target.value) add(options.length - 1, e.target.value);
            }}
            onPaste={(e) => handlePaste(options.length, e)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                tentative.current = add(options.length - 1) ?? null;
              }
            }}
            className="min-w-0 flex-1 border-0 bg-transparent py-1 text-(--st-text) outline-none placeholder:text-(--st-muted) focus-visible:shadow-none"
          />
        </div>
      )}
      {question.settings.allowOther && (
        <div className="flex items-center gap-3 rounded-(--st-tile-br) border border-(--st-line) bg-(--st-field) p-(--st-tile-pad) text-(length:--st-tile) text-(--st-muted)">
          <span
            aria-hidden
            className="grid size-6 shrink-0 place-items-center rounded-(--st-key-br) border border-(--st-line) text-xs font-bold"
          >
            {KEYS[options.length + 1] ?? "·"}
          </span>
          Other
        </div>
      )}
      <p className="text-[12.5px] text-(--st-muted)">
        Paste a list to add several options at once. Backspace on an empty option removes
        it.
      </p>
    </div>
  );
}

function MenuItem({
  title,
  hint,
  onSelect,
}: {
  title: string;
  hint: string;
  onSelect: () => void;
}) {
  return (
    <DropdownMenuItem onSelect={onSelect} className="flex-col items-start gap-0">
      <span className="font-semibold">{title}</span>
      <span className="text-muted-foreground text-xs">{hint}</span>
    </DropdownMenuItem>
  );
}

/** The jump an answer has, on the answer: the question's number, the
 * ending's name, or "Needs a place" in red when its question was deleted. */
function JumpChip({
  schema,
  target,
  onClick,
}: {
  schema: FormSchemaV1;
  target: JumpTarget;
  onClick: () => void;
}) {
  const unset = target.kind === "unset";
  const text =
    target.kind === "question"
      ? String(numberOf(schema, target.questionId))
      : target.kind === "ending"
        ? endingTitle(schema, target.endingId)
        : "Needs a place";
  const label =
    target.kind === "question"
      ? `Jumps to ${questionTitle(schema, target.questionId)}`
      : target.kind === "ending"
        ? `Ends with ${endingTitle(schema, target.endingId)}`
        : "This jump's question was deleted. Pick a new place";
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "flex h-7 max-w-[11rem] shrink-0 items-center gap-1 rounded-full border px-2.5 text-[12.5px] font-semibold",
        unset
          ? "border-[#B42318] bg-[#FDECEA] text-[#B42318]"
          : "border-(--st-line) bg-(--st-bg) text-(--st-text) hover:border-(--st-text)",
      )}
    >
      {target.kind === "ending" ? (
        <Flag className="size-3.5 shrink-0" />
      ) : (
        <CornerDownRight className="size-3.5 shrink-0" />
      )}
      <span className="truncate">{text}</span>
    </button>
  );
}

/** The small rule builder for one answer (§2): reads back as a sentence,
 * lists only later questions. */
function RuleEditor({
  schema,
  questionId,
  optionId,
  initialMode,
  onClose,
  onSave,
  onOpenLogic,
}: {
  schema: FormSchemaV1;
  questionId: string;
  optionId: string;
  initialMode: Mode;
  onClose: () => void;
  onSave: (next: FormSchemaV1, message: string) => void;
  onOpenLogic: () => void;
}) {
  const existing = jumpForOption(schema, questionId, optionId);
  const later = laterQuestions(schema, questionId);
  const optionText =
    (
      schema.questions.find((q) => q.id === questionId)?.settings as {
        options?: { id: string; label: string }[];
      }
    ).options
      ?.find((o) => o.id === optionId)
      ?.label.trim() || "this answer";
  const [mode, setMode] = useState<Mode>(initialMode);
  const [questionTarget, setQuestionTarget] = useState(
    existing?.target.kind === "question" &&
      later.some(
        (e) => e.question.id === (existing.target as { questionId: string }).questionId,
      )
      ? existing.target.questionId
      : existing?.target.kind === "unset"
        ? ""
        : (later[0]?.question.id ?? ""),
  );
  const fixing = existing?.target.kind === "unset";
  const [endingTarget, setEndingTarget] = useState(
    existing?.target.kind === "ending"
      ? existing.target.endingId
      : (schema.endings.find((e) => !e.isDefault)?.id ?? schema.endings[0]?.id ?? ""),
  );

  const target: JumpTarget | null =
    mode === "ending"
      ? endingTarget
        ? { kind: "ending", endingId: endingTarget }
        : null
      : questionTarget
        ? { kind: "question", questionId: questionTarget }
        : null;
  const showTarget =
    mode === "show" ? later.find((e) => e.question.id === questionTarget) : null;
  const reads = !target
    ? null
    : mode === "show"
      ? `Show ${questionTitle(schema, questionTarget)} only when ${String(numberOf(schema, questionId))} is “${optionText}”`
      : describeAnswerJump(schema, questionId, optionId, target);

  function save() {
    if (!target) return;
    if (mode === "show") {
      onSave(
        showOnlyForAnswer(schema, questionId, optionId, questionTarget),
        "Condition saved",
      );
      return;
    }
    onSave(setAnswerJump(schema, questionId, optionId, target), "Rule saved");
  }

  const n = questionTitle(schema, questionId);
  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between border-b px-4 py-3 font-semibold">
        <span>
          {fixing ? "Fix the jump" : existing ? "Rule" : "New rule"} for “{optionText}”
        </span>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="fc-focus text-muted-foreground hover:bg-hover-wash grid size-7 place-items-center rounded-sm"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="flex flex-col gap-3 px-4 py-3.5 text-[13.5px]">
        {existing?.target.kind === "unset" && (
          <p className="rounded-sm bg-[#FDECEA] px-2.5 py-2 text-[13px] text-[#B42318]">
            {existing.target.was
              ? `It used to go to “${existing.target.was}”, which was deleted.`
              : "It doesn't go anywhere yet."}{" "}
            Until you pick a place, people carry on to the next question.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">After</span>
          <span className="bg-muted rounded-full px-2.5 py-1 font-semibold">{n}</span>
          <span className="text-muted-foreground">if the answer is</span>
          <span className="bg-muted rounded-full px-2.5 py-1 font-semibold">
            {optionText}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">then</span>
          <Select value={mode} onValueChange={(v) => setMode(v as Mode)}>
            <SelectTrigger size="sm" aria-label="Action">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="question">Go to question</SelectItem>
              <SelectItem value="ending">End with</SelectItem>
              <SelectItem value="show">Show only for this answer</SelectItem>
            </SelectContent>
          </Select>
          {mode === "ending" ? (
            <Select value={endingTarget} onValueChange={setEndingTarget}>
              <SelectTrigger size="sm" aria-label="Which ending" className="max-w-64">
                <SelectValue placeholder="Choose an ending…" />
              </SelectTrigger>
              <SelectContent>
                {schema.endings.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {endingListName(schema, e)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : later.length > 0 ? (
            <Select value={questionTarget} onValueChange={setQuestionTarget}>
              <SelectTrigger size="sm" aria-label="Where to" className="max-w-72">
                <SelectValue placeholder="Choose a question…" />
              </SelectTrigger>
              <SelectContent>
                {later.map((e) => (
                  <SelectItem key={e.question.id} value={e.question.id}>
                    {questionTitle(schema, e.question.id)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <span className="text-muted-foreground">No later questions yet</span>
          )}
        </div>
        {reads && (
          <p className="bg-muted rounded-sm px-2.5 py-2">
            Reads as: <b>{reads}</b>
          </p>
        )}
        {showTarget?.question.visibleIf && (
          <p className="text-muted-foreground text-[12.5px]">
            That question is already shown only sometimes; this replaces its condition.
          </p>
        )}
        {mode !== "ending" && (
          <p className="text-muted-foreground flex items-start gap-1.5 text-[12.5px]">
            <GitBranch className="mt-0.5 size-3.5 shrink-0" />
            Only later questions are listed. Jumps go forward, so nobody gets stuck in a
            loop.
          </p>
        )}
      </div>
      <div className="flex items-center gap-2 border-t px-4 py-3">
        <button
          type="button"
          onClick={onOpenLogic}
          className="fc-focus text-primary rounded-xs text-[13px] font-semibold hover:underline"
        >
          Open in Logic
        </button>
        <span className="flex-1" />
        {existing && !fixing && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onSave(removeRule(schema, existing.ruleId), "Jump removed")}
          >
            Remove jump
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button size="sm" disabled={!target} onClick={save}>
          {fixing ? "Save jump" : "Save rule"}
        </Button>
      </div>
    </div>
  );
}
