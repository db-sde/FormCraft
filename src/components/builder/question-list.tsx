"use client";

import { checkCount, isConsentQuestion } from "@/domains/leads/checks";
import { defaultTagText } from "@/domains/forms/defaults";
import { readableRecall, readableTitle } from "@/domains/logic/recall-pattern";
import { useState } from "react";
import { questionNumbers } from "@/domains/forms/question-numbers";
import {
  ChevronUp,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Trash2,
} from "lucide-react";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { QUESTION_TYPE_META, TypeTile, addKindOf } from "./question-meta";
import { cn } from "cn";
import { DRAGGED_CARD, DROP_SLOT, passesMiddle, previewOrder } from "./drag-order";
import { hiddenQuestionIds } from "@/domains/forms/hidden-ids";
import { activeLimits } from "@/domains/forms/option-limits";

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
  onToggleHidden,
  logic,
  rowTags,
  pointsQuestionIds,
  presence,
}: {
  /** Co-editing (P3 spec 50): rings on questions teammates have open,
   * and open-comment counts. */
  presence?: Map<string, React.ReactNode>;
  /** "row 2" beside questions that share a row (P1 spec 7). */
  rowTags?: Map<string, string>;
  /** Outcome quizzes (P3 spec 56): questions whose answers give points. */
  pointsQuestionIds?: ReadonlySet<string>;
  /** Hide from respondents / show again (P1 spec 10). */
  onToggleHidden?: (id: string) => void;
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
  // The dragged question's index, and the position it would drop at; the
  // list is drawn in that would-be order (drag highlight, 8 Dec 2026).
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  // A mouse drag shows the browser's picture of the row under the pointer,
  // so the row left in the list is the slot; a finger drag has no
  // picture, so the row itself is the dragged card.
  const [byMouse, setByMouse] = useState(false);
  const order = previewOrder(questions.length, dragIndex, overIndex);
  // Respondent-facing numbers: the welcome screen and page breaks have none.
  const numbers = questionNumbers(questions);
  // Hidden on the live form, by itself or with its page (P1 spec 10).
  const hiddenIds = hiddenQuestionIds({ questions });
  const moveTo = (at: number, y: number, row: HTMLElement) => {
    if (
      dragIndex === null ||
      overIndex === null ||
      at < firstMovable ||
      !passesMiddle(y, row.getBoundingClientRect(), overIndex, at)
    )
      return;
    setOverIndex(at);
  };
  const finish = () => {
    if (dragIndex !== null && overIndex !== null && overIndex !== dragIndex) {
      onReorder(dragIndex, overIndex);
    }
    setDragIndex(null);
    setOverIndex(null);
  };

  return (
    <ol className="flex flex-col gap-0.5" aria-label="Questions">
      {order.map((index, position) => {
        const question = questions[index];
        const meta = QUESTION_TYPE_META[question.type];
        const selected = question.id === selectedId;
        // The welcome screen is pinned first — see isWelcomeScreen.
        const pinned = question.type === "welcome_screen";
        const number = numbers.get(question.id);
        const pageBreak = question.type === "page_break";
        const hidden = hiddenIds.has(question.id);
        const ownHidden = question.hiddenFromRespondents === true;
        const label = pageBreak
          ? question.label.trim()
            ? `Page · ${readableTitle(question.label, questions)}`
            : "Page break"
          : readableRecall(question.label, questions) || meta.label;

        return (
          <li
            key={question.id}
            data-row-index={position}
            data-dragging={dragIndex === index || undefined}
            onDragOver={(e) => {
              if (dragIndex === null || position < firstMovable) return;
              e.preventDefault();
              moveTo(position, e.clientY, e.currentTarget);
            }}
            onDrop={(e) => {
              e.preventDefault();
              finish();
            }}
            className={cn(
              "group relative flex h-10 items-center gap-2 rounded-sm pr-1.5 pl-1",
              // The browser's picture of the row while it's dragged.
              "data-[drag-picture=true]:text-foreground data-[drag-picture=true]:rounded-[10px] data-[drag-picture=true]:bg-[#FFFAF8] data-[drag-picture=true]:shadow-[inset_0_0_0_2px_var(--primary)]",
              pageBreak && "border-input mt-1 border-t border-dashed",
              dragIndex === index
                ? byMouse
                  ? `${DROP_SLOT} rounded-[10px] [&>*]:invisible`
                  : `${DRAGGED_CARD} text-foreground rounded-[10px]`
                : selected
                  ? "bg-secondary text-secondary-foreground"
                  : "hover:bg-hover-wash",
            )}
          >
            <span
              draggable={!pinned}
              onDragStart={(e) => {
                // After the browser has started the drag: hiding the row in
                // the same tick as dragstart makes Chrome cancel it.
                setTimeout(() => {
                  setDragIndex(index);
                  setOverIndex(index);
                  setByMouse(true);
                }, 0);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", question.id);
                // The picture under the pointer is the whole row with the
                // dragged look, not just the grip.
                const row = e.currentTarget.closest("li");
                if (row) {
                  row.dataset.dragPicture = "true";
                  e.dataTransfer.setDragImage(row, 16, 20);
                  requestAnimationFrame(() => delete row.dataset.dragPicture);
                }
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
                setByMouse(false);
              }}
              onPointerMove={(e) => {
                if (dragIndex === null || e.pointerType === "mouse") return;
                const row = document
                  .elementFromPoint(e.clientX, e.clientY)
                  ?.closest<HTMLElement>("[data-row-index]");
                const at = row ? Number(row.dataset.rowIndex) : NaN;
                if (row && Number.isInteger(at)) moveTo(at, e.clientY, row);
              }}
              onPointerUp={(e) => {
                if (dragIndex === null || e.pointerType === "mouse") return;
                finish();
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
              <TypeTile type={addKindOf(question)} size={24} />
              <span
                className={cn(
                  "truncate text-[13.5px]",
                  selected ? "font-bold" : "font-medium",
                  hidden && "line-through opacity-60",
                )}
              >
                {label}
              </span>
              {hidden && !selected && (
                <EyeOff
                  className="text-muted-foreground ml-auto size-3.5 shrink-0"
                  aria-label={ownHidden ? "Hidden from respondents" : "On a hidden page"}
                />
              )}
              {/* Outcome quizzes (P3 spec 56). Like the other tags, not on the
                  selected row, where the actions need the room. */}
              {!selected && pointsQuestionIds?.has(question.id) && (
                <span
                  data-testid="points-tag"
                  title="Its answers give outcome points"
                  className="text-muted-foreground border-border ml-auto shrink-0 rounded-full border px-1.5 text-[10.5px] font-semibold"
                >
                  pts
                </span>
              )}
              {/* Limits per option (P2 spec 12). */}
              {!selected && activeLimits(question) && (
                <span className="text-muted-foreground border-border ml-auto shrink-0 rounded-full border px-1.5 text-[10.5px] font-semibold">
                  limits
                </span>
              )}
              {/* Lead checks and consent (P2 spec 5). */}
              {!selected && checkCount(question) > 0 && (
                <span className="text-muted-foreground ml-auto shrink-0 text-[11px] font-semibold">
                  {checkCount(question)} {checkCount(question) === 1 ? "check" : "checks"}
                </span>
              )}
              {!selected &&
                isConsentQuestion(question) &&
                question.type !== "consent" && (
                  <span className="text-muted-foreground ml-auto shrink-0 text-[11px] font-semibold">
                    consent
                  </span>
                )}
              {!selected &&
                (question.media?.kind === "video_link" ||
                  question.media?.kind === "gif") && (
                  <span className="text-muted-foreground border-border shrink-0 rounded-full border px-1.5 text-[10.5px] font-semibold">
                    {question.media.kind === "gif" ? "GIF" : "video"}
                  </span>
                )}
              {!selected && defaultTagText(question) && (
                // P1 spec 15: "default 2". Gives way to the question's name.
                <span className="text-muted-foreground border-border max-w-28 min-w-0 shrink-[4] truncate rounded-full border px-1.5 text-[10.5px] font-semibold">
                  {defaultTagText(question)}
                </span>
              )}
              {question.blocks?.length ? (
                // P1 spec 13: "3 blocks" under the title.
                <span
                  data-testid="blocks-tag"
                  className="text-muted-foreground shrink-0 text-[11px] leading-tight font-semibold"
                >
                  {question.blocks.length}{" "}
                  {question.blocks.length === 1 ? "block" : "blocks"}
                </span>
              ) : null}
              {!selected && rowTags?.get(question.id) && (
                <span className="text-muted-foreground ml-auto shrink-0 text-[11px] font-semibold">
                  {rowTags.get(question.id)}
                </span>
              )}
              <LogicBadges
                number={number ?? undefined}
                marks={logic?.get(question.id)}
                compact={selected}
              />
              {presence?.get(question.id)}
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
                  "max-w-0 overflow-hidden opacity-0 group-focus-within:max-w-36 group-focus-within:opacity-100 group-hover:max-w-36 group-hover:opacity-100 max-lg:max-w-36 max-lg:opacity-100 [@media(hover:none)]:max-w-36 [@media(hover:none)]:opacity-100",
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
              {onToggleHidden && (
                <button
                  type="button"
                  className={ROW_ACTION}
                  aria-pressed={ownHidden}
                  aria-label={
                    ownHidden
                      ? `Show "${label}" to respondents again`
                      : `Hide "${label}" from respondents`
                  }
                  title={ownHidden ? "Show again" : "Hide from respondents"}
                  onClick={() => onToggleHidden(question.id)}
                >
                  {ownHidden ? (
                    <Eye className="size-[13px]" />
                  ) : (
                    <EyeOff className="size-[13px]" />
                  )}
                </button>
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
