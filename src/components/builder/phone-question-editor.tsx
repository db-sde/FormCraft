"use client";

import { useEffect, useRef } from "react";
import {
  ArrowDown,
  ArrowUp,
  Columns2,
  Copy,
  Ellipsis,
  Eye,
  EyeOff,
  Rows2,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import type { QuestionType } from "@/domains/forms/schema/question-types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { RECALL_PATTERN } from "@/domains/logic/recall-pattern";
import { useNamedCodes } from "@/components/shared/use-named-codes";
import { editsOptionsOnCanvas } from "./canvas-options";
import { OptionsEditor } from "./options-editor";
import { pipeName } from "./pipe-fields";
import type { RecallChoice } from "./recall-menu";
import {
  ADDABLE_QUESTION_TYPES,
  QUESTION_TYPE_META,
  TypeTile,
  addKindOf,
} from "./question-meta";

/** Types with nothing to answer, so nothing to require. */
const NOT_REQUIRABLE = new Set<QuestionType>([
  "welcome_screen",
  "statement",
  "page_break",
  "address",
  "contact_info",
]);

/**
 * A question opened in place in the phone list (phone fixes P1-3): its
 * type, its text, its options when it has them, Required, and a menu to
 * move, copy or delete it. Everything else is one tap away in "More
 * settings", so the card stays short.
 */
export function PhoneQuestionEditor({
  question,
  number,
  problem,
  onChange,
  onChangeType,
  onMove,
  canMoveUp,
  canMoveDown,
  onDuplicate,
  onToggleHidden,
  rows,
  onPage = false,
  onDelete,
  canDelete,
  onOpenSettings,
  onOpenStage,
  onClose,
  focusLabel,
  onLabelFocused,
  recall,
}: {
  /** The names piped answers read as in the title. */
  recall: RecallChoice[];
  question: QuestionV1;
  number?: number;
  /** Why the draft can't be saved, when it's this question. */
  problem?: string | null;
  onChange: (next: QuestionV1) => void;
  onChangeType: (to: QuestionType) => void;
  onMove: (direction: "up" | "down") => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onDuplicate: () => void;
  /** Hide on the live form, or show again (P1 spec 10, screen hide-m1). */
  onToggleHidden?: () => void;
  /** Side by side in the classic layout (P1 spec 7): set when either
   * is possible for this question. */
  rows?: { besideAbove?: () => void; ownRow?: () => void };
  /** Hidden with its page. */
  onPage?: boolean;
  onDelete: () => void;
  canDelete: boolean;
  onOpenSettings: () => void;
  /** The question as respondents see it, edited there. */
  onOpenStage: () => void;
  /** Folds it back into its card. */
  onClose: () => void;
  /** Just added: its text takes focus so typing names it. */
  focusLabel: boolean;
  onLabelFocused: () => void;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const labelRef = useRef<HTMLTextAreaElement>(null);
  // By name, never as the code that's saved (round-four list N-1).
  const label = useNamedCodes({
    ref: labelRef,
    value: question.label,
    pattern: RECALL_PATTERN,
    nameOf: (name) => pipeName(name, recall),
    multiline: true,
    onEdit: (next) => onChange({ ...question, label: next }),
  });

  // Opened: brought into view, and a new question's text focused.
  useEffect(() => {
    sectionRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [question.id]);
  useEffect(() => {
    if (!focusLabel) return;
    const field = labelRef.current;
    if (!field) return;
    field.focus();
    field.select();
    onLabelFocused();
  }, [focusLabel, onLabelFocused]);

  const pinned = question.type === "welcome_screen";
  const fieldLabel =
    question.type === "welcome_screen"
      ? "Welcome title"
      : question.type === "page_break"
        ? "Page name"
        : "Question text";

  return (
    <section
      ref={sectionRef}
      aria-label={number ? `Editing question ${number}` : "Editing"}
      className="border-indigo bg-card flex scroll-mt-4 scroll-mb-24 flex-col gap-3 rounded-[14px] border-2 p-3.5"
    >
      <div className="flex items-center gap-2.5">
        {number !== undefined ? (
          <span className="bg-indigo text-background grid size-7 shrink-0 place-items-center rounded-[8px] text-[13px] font-bold tabular-nums">
            {number}
          </span>
        ) : (
          <TypeTile type={addKindOf(question)} size={30} bordered={false} />
        )}
        {pinned ? (
          <span className="text-[13px] font-semibold">Welcome screen</span>
        ) : (
          <Select
            value={question.type}
            onValueChange={(v) => onChangeType(v as QuestionType)}
          >
            <SelectTrigger
              aria-label="Question type"
              className="min-w-0 rounded-full px-3.5 text-[14px] font-medium data-[size=default]:h-11"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ADDABLE_QUESTION_TYPES.map((type) => (
                <SelectItem key={type} value={type} className="min-h-11">
                  <TypeTile type={type} size={22} />
                  {QUESTION_TYPE_META[type].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <span className="flex-1" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="More for this question"
              className="fc-focus hover:bg-hover-wash data-[state=open]:bg-hover-wash grid size-11 shrink-0 place-items-center rounded-full"
            >
              <Ellipsis className="size-5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[220px]">
            {!pinned && (
              <>
                <DropdownMenuItem
                  className="min-h-11"
                  disabled={!canMoveUp}
                  onSelect={() => onMove("up")}
                >
                  <ArrowUp /> Move up
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="min-h-11"
                  disabled={!canMoveDown}
                  onSelect={() => onMove("down")}
                >
                  <ArrowDown /> Move down
                </DropdownMenuItem>
                <DropdownMenuItem className="min-h-11" onSelect={onDuplicate}>
                  <Copy /> Duplicate
                </DropdownMenuItem>
              </>
            )}
            {onToggleHidden && !pinned && !onPage && (
              <DropdownMenuItem
                className="min-h-11 items-start"
                onSelect={onToggleHidden}
              >
                {question.hiddenFromRespondents ? <Eye /> : <EyeOff />}
                <span className="flex flex-col">
                  {question.hiddenFromRespondents
                    ? "Show on the live form"
                    : "Hide on the live form"}
                  <span className="text-muted-foreground text-[12px]">
                    {question.hiddenFromRespondents
                      ? "Back from your next publish."
                      : "Answers are kept."}
                  </span>
                </span>
              </DropdownMenuItem>
            )}
            {rows?.besideAbove && (
              <DropdownMenuItem className="min-h-11" onSelect={rows.besideAbove}>
                <Columns2 /> Put beside the question above
              </DropdownMenuItem>
            )}
            {rows?.ownRow && (
              <DropdownMenuItem className="min-h-11" onSelect={rows.ownRow}>
                <Rows2 /> Move to its own row
              </DropdownMenuItem>
            )}
            <DropdownMenuItem className="min-h-11" onSelect={onOpenStage}>
              <Eye /> Edit as respondents see it
            </DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={onOpenSettings}>
              <SlidersHorizontal /> More settings
            </DropdownMenuItem>
            {canDelete && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  className="min-h-11"
                  onSelect={onDelete}
                >
                  <Trash2 /> Delete
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {problem && (
        <p role="alert" className="text-destructive text-[13px] font-medium">
          {problem}
        </p>
      )}

      <label className="text-muted-foreground flex flex-col gap-1 text-[13px]">
        {fieldLabel === "Question text" ? "Question" : fieldLabel}
        <div className="relative flex flex-col">
          <textarea
            {...label.field}
            ref={labelRef}
            aria-label={fieldLabel}
            rows={1}
            placeholder={
              question.type === "page_break" ? "Optional" : "Type your question"
            }
            className="border-input text-foreground focus:border-indigo focus:shadow-focus [field-sizing:content] min-h-[46px] resize-none rounded-[12px] border px-3 py-[11px] text-base leading-snug outline-none"
          />
          {label.marks}
        </div>
      </label>

      {editsOptionsOnCanvas(question) && (
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-[13px]">Options</span>
          <OptionsEditor
            options={question.settings.options}
            onChange={(options) =>
              onChange({
                ...question,
                settings: { ...question.settings, options },
              } as QuestionV1)
            }
          />
        </div>
      )}

      {!NOT_REQUIRABLE.has(question.type) && (
        <label className="flex min-h-11 items-center justify-between gap-3 text-[15px] font-medium">
          Required
          <Switch
            checked={question.required}
            onCheckedChange={(required) => onChange({ ...question, required })}
          />
        </label>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <Button variant="outline" className="h-11 text-[15px]" onClick={onOpenSettings}>
          <SlidersHorizontal /> More settings
        </Button>
        <Button variant="secondary" className="h-11 px-5 text-[15px]" onClick={onClose}>
          Done
        </Button>
      </div>
    </section>
  );
}
