"use client";

import { useState } from "react";
import { questionNumbers } from "@/domains/forms/question-numbers";
import { ChevronUp, ChevronDown, Copy, GripVertical, Trash2 } from "lucide-react";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { QUESTION_TYPE_META, TypeTile } from "./question-meta";
import { cn } from "cn";

const ROW_ACTION =
  "fc-focus grid size-6 place-items-center rounded-xs hover:bg-hover-wash-strong disabled:opacity-30 max-lg:size-8";

/** The builder's question list (Part 4): numbered rows with type tiles;
 * the selected row is ink with its actions. Drag a row by its grip, or
 * use the arrows, to reorder. The welcome screen is pinned first. */
export type QuestionLogicMarks = {
  jumps: number;
  shownWhen: string | null;
  toFix: number;
  /** Calculations (Formflow features): options with values, or a
   * summary screen showing a total. */
  calc?: "values" | "total";
};

const BADGE =
  "grid h-5 min-w-5 shrink-0 place-items-center rounded-full border px-1.5 text-[11px] leading-none font-bold";

function LogicBadges({
  number,
  marks,
  compact,
}: {
  number?: number;
  marks?: QuestionLogicMarks;
  /** The selected row, short of room beside its actions: only a jump to
   * fix shows, as a dot. */
  compact?: boolean;
}) {
  if (!marks) return null;
  if (compact) {
    return marks.toFix > 0 ? (
      <span
        title={`${marks.toFix} jump${marks.toFix === 1 ? " needs" : "s need"} a new place to go`}
        className="ml-auto size-2 shrink-0 rounded-full bg-[#F04438]"
      >
        <span className="sr-only">
          {number ? `Question ${number}` : "This question"} has a jump to fix
        </span>
      </span>
    ) : null;
  }
  const n = number ? `Question ${number}` : "This question";
  return (
    <span className="ml-auto flex shrink-0 items-center gap-1">
      {marks.toFix > 0 ? (
        <span
          title={`${marks.toFix} jump${marks.toFix === 1 ? " needs" : "s need"} a new place to go`}
          className={cn(BADGE, "border-[#B42318] bg-[#FDECEA] text-[#B42318]")}
        >
          <span aria-hidden>{marks.toFix} to fix</span>
          <span className="sr-only">
            {n} has {marks.toFix === 1 ? "a jump" : `${marks.toFix} jumps`} that need
            {marks.toFix === 1 ? "s" : ""} fixing
          </span>
        </span>
      ) : (
        marks.jumps > 0 && (
          <span
            title={`${marks.jumps} jump${marks.jumps === 1 ? "" : "s"} after this question`}
            className={cn(BADGE, "border-current/40")}
          >
            <span aria-hidden>{marks.jumps}</span>
            <span className="sr-only">
              {marks.jumps} jump{marks.jumps === 1 ? "" : "s"} after this question
            </span>
          </span>
        )
      )}
      {marks.shownWhen && (
        <span
          title={marks.shownWhen}
          className={cn(BADGE, "border-dashed border-current/50")}
        >
          <span aria-hidden>if</span>
          <span className="sr-only">{marks.shownWhen}</span>
        </span>
      )}
      {marks.calc && (
        <span className={cn(BADGE, "border-current/40 font-semibold")}>
          {marks.calc === "values" ? "values" : "shows total"}
        </span>
      )}
    </span>
  );
}

export function QuestionList({
  questions,
  selectedId,
  invalidId,
  onSelect,
  onMove,
  onReorder,
  onDuplicate,
  onDelete,
  logic,
}: {
  /** Logic marks per question (builder fixes §3, §8): jumps after it,
   * "shown only when", and jumps that need fixing. */
  logic?: Map<string, QuestionLogicMarks>;
  questions: QuestionV1[];
  selectedId: string | null;
  /** The question whose setting stops the draft saving. */
  invalidId?: string | null;
  onSelect: (id: string) => void;
  onMove: (id: string, direction: "up" | "down") => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const hasWelcome = questions[0]?.type === "welcome_screen";
  const firstMovable = hasWelcome ? 1 : 0;
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  // Respondent-facing numbers: the welcome screen and page breaks have none.
  const numbers = questionNumbers(questions);

  return (
    <ol className="flex flex-col gap-0.5" aria-label="Questions">
      {questions.map((question, index) => {
        const meta = QUESTION_TYPE_META[question.type];
        const selected = question.id === selectedId;
        // The welcome screen is pinned first — see isWelcomeScreen.
        const pinned = question.type === "welcome_screen";
        const number = numbers.get(question.id);
        const pageBreak = question.type === "page_break";
        const label = pageBreak
          ? question.label.trim()
            ? `Page · ${question.label.trim()}`
            : "Page break"
          : question.label || meta.label;

        return (
          <li
            key={question.id}
            data-row-index={index}
            onDragOver={(e) => {
              if (dragIndex === null || index < firstMovable) return;
              e.preventDefault();
              if (overIndex !== index) setOverIndex(index);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragIndex !== null && index >= firstMovable)
                onReorder(dragIndex, index);
              setDragIndex(null);
              setOverIndex(null);
            }}
            className={cn(
              "group relative flex h-10 items-center gap-2 rounded-sm pr-1.5 pl-1",
              pageBreak && "border-input mt-1 border-t border-dashed",
              selected ? "bg-secondary text-secondary-foreground" : "hover:bg-hover-wash",
              dragIndex === index && "opacity-50",
              dragIndex !== null &&
                overIndex === index &&
                dragIndex !== index &&
                (dragIndex < index
                  ? "shadow-[inset_0_-3px_0_var(--primary)]"
                  : "shadow-[inset_0_3px_0_var(--primary)]"),
            )}
          >
            <span
              draggable={!pinned}
              onDragStart={(e) => {
                setDragIndex(index);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", question.id);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setOverIndex(null);
              }}
              // Touch and pen (F-52): HTML drag and drop doesn't work on
              // phones, so the grip follows the finger itself.
              onPointerDown={(e) => {
                if (pinned || e.pointerType === "mouse") return;
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // A synthetic or already-released pointer: moves still
                  // reach the grip while the finger is on it.
                }
                setDragIndex(index);
                setOverIndex(index);
              }}
              onPointerMove={(e) => {
                if (dragIndex === null || e.pointerType === "mouse") return;
                const row = document
                  .elementFromPoint(e.clientX, e.clientY)
                  ?.closest<HTMLElement>("[data-row-index]");
                const at = row ? Number(row.dataset.rowIndex) : NaN;
                if (Number.isInteger(at) && at >= firstMovable && at !== overIndex) {
                  setOverIndex(at);
                }
              }}
              onPointerUp={(e) => {
                if (dragIndex === null || e.pointerType === "mouse") return;
                if (overIndex !== null && overIndex !== dragIndex) {
                  onReorder(dragIndex, overIndex);
                }
                setDragIndex(null);
                setOverIndex(null);
              }}
              onPointerCancel={() => {
                setDragIndex(null);
                setOverIndex(null);
              }}
              data-drag-handle
              aria-hidden
              className={cn(
                // Above the row button's full-row click area (its ::after),
                // or a drag on the grip grabs the button instead (QA FC4-06).
                "relative z-10 w-3 shrink-0 touch-none max-lg:grid max-lg:w-6 max-lg:place-items-center [@media(hover:none)]:opacity-100",
                pinned
                  ? "invisible"
                  : selected
                    ? "cursor-grab text-[#8b8f97]"
                    : "text-subtle-foreground cursor-grab opacity-0 group-hover:opacity-100 max-lg:opacity-100",
              )}
            >
              <GripVertical className="h-4 w-3" />
            </span>
            <button
              type="button"
              onClick={() => onSelect(question.id)}
              aria-current={selected || undefined}
              className="focus-visible:after:shadow-focus flex min-w-0 flex-1 items-center gap-2 self-stretch text-left outline-none after:absolute after:inset-0 after:rounded-sm"
            >
              <span className="w-[18px] shrink-0 text-right text-xs font-bold tabular-nums">
                {number ?? ""}
              </span>
              <TypeTile type={question.type} size={24} />
              <span
                className={cn(
                  "truncate text-[13.5px]",
                  selected ? "font-bold" : "font-medium",
                )}
              >
                {label}
              </span>
              <LogicBadges
                number={number ?? undefined}
                marks={logic?.get(question.id)}
                compact={selected}
              />
            </button>
            {invalidId === question.id && (
              <span
                title="Has an invalid setting"
                className="bg-destructive relative size-2 shrink-0 rounded-full shadow-[0_0_0_2px_var(--card)]"
              >
                <span className="sr-only">Has an invalid setting</span>
              </span>
            )}

            {/* Shown on the selected row; on others they collapse to zero
                width (still focusable and announced) and open on hover or
                when anything in the row has focus, so long labels keep
                their room the rest of the time. */}
            <span
              className={cn(
                "relative flex shrink-0 gap-px",
                !selected &&
                  // Phones and touch screens have no hover: always shown there,
                  // the way to reorder without dragging (F-52).
                  "max-w-0 overflow-hidden opacity-0 group-focus-within:max-w-28 group-focus-within:opacity-100 group-hover:max-w-28 group-hover:opacity-100 max-lg:max-w-28 max-lg:opacity-100 [@media(hover:none)]:max-w-28 [@media(hover:none)]:opacity-100",
              )}
            >
              {!pinned && (
                <>
                  <button
                    type="button"
                    className={ROW_ACTION}
                    disabled={index <= firstMovable}
                    aria-label={`Move "${label}" up`}
                    title="Move up"
                    onClick={() => onMove(question.id, "up")}
                  >
                    <ChevronUp className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    className={ROW_ACTION}
                    disabled={index === questions.length - 1}
                    aria-label={`Move "${label}" down`}
                    title="Move down"
                    onClick={() => onMove(question.id, "down")}
                  >
                    <ChevronDown className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    className={ROW_ACTION}
                    aria-label={`Duplicate "${label}"`}
                    title="Duplicate"
                    onClick={() => onDuplicate(question.id)}
                  >
                    <Copy className="size-[13px]" />
                  </button>
                </>
              )}
              {questions.length > 1 && (
                <button
                  type="button"
                  className={cn(
                    ROW_ACTION,
                    selected ? "text-[#ff8a7a]" : "text-destructive",
                  )}
                  aria-label={`Delete "${label}"`}
                  title="Delete"
                  onClick={() => onDelete(question.id)}
                >
                  <Trash2 className="size-[13px]" />
                </button>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
