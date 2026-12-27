"use client";

import { readableRecall, readableTitle } from "@/domains/logic/recall-pattern";
import { useEffect, useRef, useState } from "react";
import { GripVertical } from "lucide-react";
import { questionNumbers } from "@/domains/forms/question-numbers";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { questionTypeLabel, TypeTile, addKindOf } from "./question-meta";
import { DRAGGED_CARD, DROP_SLOT, passesMiddle, previewOrder } from "./drag-order";
import type { QuestionLogicMarks } from "./question-list";
import { cn } from "cn";
import { hiddenQuestionIds } from "@/domains/forms/hidden-ids";

/** How long a finger rests on a card before it lifts for dragging. */
const LONG_PRESS_MS = 420;
/** A finger that moves this far first is scrolling, not pressing. */
const PRESS_SLOP_PX = 8;

const NO_LABEL_TYPES = new Set(["welcome_screen", "statement", "page_break"]);

function subtitle(question: QuestionV1, marks?: QuestionLogicMarks): string {
  const parts = [questionTypeLabel(question)];
  if (!NO_LABEL_TYPES.has(question.type)) {
    parts.push(question.required ? "Required" : "Optional");
  }
  if (marks?.toFix)
    parts.push(`${marks.toFix} jump${marks.toFix === 1 ? "" : "s"} to fix`);
  else if (marks?.jumps) parts.push(`${marks.jumps} jump${marks.jumps === 1 ? "" : "s"}`);
  if (marks?.shownWhen) parts.push("Conditional");
  return parts.join(" · ");
}

/**
 * The builder's question list on a phone (phone fixes P1-3): one card
 * per question, numbered, with its type and whether it's required. A tap
 * opens the question in place (`renderEditor`). Reordering is by
 * long-press anywhere on a card, or straight away from its grip; the
 * grip is the only cue, with no "drag" wording. While dragging, the list
 * is drawn in its would-be order: the card has a brand border and sits
 * in a dashed slot where it will land (drag highlight, 8 Dec 2026).
 */
export function PhoneQuestionList({
  questions,
  selectedId,
  invalidId,
  onSelect,
  onReorder,
  logic,
  renderEditor,
}: {
  questions: QuestionV1[];
  selectedId: string | null;
  invalidId?: string | null;
  onSelect: (id: string) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  logic?: Map<string, QuestionLogicMarks>;
  /** The open question's editor, drawn in place of its card. */
  renderEditor: (question: QuestionV1, number: number | undefined) => React.ReactNode;
}) {
  const hasWelcome = questions[0]?.type === "welcome_screen";
  const firstMovable = hasWelcome ? 1 : 0;
  const numbers = questionNumbers(questions);
  // The dragged question's index, and the position it would drop at.
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const order = previewOrder(questions.length, dragIndex, overIndex);
  const listRef = useRef<HTMLOListElement>(null);
  const draggingRef = useRef(false);
  const press = useRef<{
    timer: ReturnType<typeof setTimeout>;
    x: number;
    y: number;
  } | null>(null);
  // A card just dropped: the tap that ends the drag doesn't open it.
  const justDropped = useRef(false);

  // While a card is lifted the page mustn't scroll under the finger.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const stop = (e: TouchEvent) => {
      if (draggingRef.current) e.preventDefault();
    };
    list.addEventListener("touchmove", stop, { passive: false });
    return () => list.removeEventListener("touchmove", stop);
  }, []);

  function cancelPress() {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  }

  // The same as refs, for listeners that outlive a render.
  const dragRef = useRef<number | null>(null);
  const overRef = useRef<number | null>(null);
  function setOver(at: number | null) {
    overRef.current = at;
    setOverIndex(at);
  }

  function lift(index: number, target: HTMLElement, pointerId: number) {
    try {
      target.setPointerCapture(pointerId);
    } catch {
      // Already released: moves still reach the card while pressed.
    }
    draggingRef.current = true;
    dragRef.current = index;
    setDragIndex(index);
    setOver(index);
    navigator.vibrate?.(10);
  }

  function follow(x: number, y: number) {
    const row = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-row-index]");
    const at = row ? Number(row.dataset.rowIndex) : NaN;
    const current = overRef.current;
    if (
      row &&
      current !== null &&
      Number.isInteger(at) &&
      at >= firstMovable &&
      passesMiddle(y, row.getBoundingClientRect(), current, at)
    ) {
      setOver(at);
    }
  }

  function end() {
    cancelPress();
    draggingRef.current = false;
    dragRef.current = null;
    setDragIndex(null);
    setOver(null);
  }

  function drop() {
    if (draggingRef.current) {
      const from = dragRef.current;
      const to = overRef.current;
      if (from !== null && to !== null && to !== from) onReorder(from, to);
      justDropped.current = true;
      setTimeout(() => (justDropped.current = false), 50);
    }
    end();
  }

  // The list redraws in its would-be order as the card moves, which can
  // move the card's element and lose its pointer capture: the window
  // hears the rest of the drag either way.
  const followRef = useRef(follow);
  const dropRef = useRef(drop);
  const endRef = useRef(end);
  useEffect(() => {
    followRef.current = follow;
    dropRef.current = drop;
    endRef.current = end;
  });
  const dragging = dragIndex !== null;
  useEffect(() => {
    if (!dragging) return;
    const move = (e: PointerEvent) => {
      if (draggingRef.current) followRef.current(e.clientX, e.clientY);
    };
    const up = () => dropRef.current();
    const cancel = () => endRef.current();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [dragging]);

  const dragHandlers = (index: number, pinned: boolean, immediate: boolean) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (pinned || e.pointerType === "mouse") return;
      if (immediate) {
        e.preventDefault();
        e.stopPropagation();
        lift(index, e.currentTarget, e.pointerId);
        return;
      }
      const target = e.currentTarget;
      const pointerId = e.pointerId;
      cancelPress();
      press.current = {
        x: e.clientX,
        y: e.clientY,
        timer: setTimeout(() => {
          press.current = null;
          lift(index, target, pointerId);
        }, LONG_PRESS_MS),
      };
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType === "mouse") return;
      if (immediate) e.stopPropagation();
      if (press.current) {
        const moved = Math.hypot(
          e.clientX - press.current.x,
          e.clientY - press.current.y,
        );
        if (moved > PRESS_SLOP_PX) cancelPress();
        return;
      }
      if (draggingRef.current) follow(e.clientX, e.clientY);
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType === "mouse") return;
      if (immediate) e.stopPropagation();
      drop();
    },
    onPointerCancel: () => end(),
  });

  return (
    <ol ref={listRef} className="flex flex-col gap-2.5" aria-label="Questions">
      {order.map((index, position) => {
        // P1 spec 10.
        const hiddenIds = hiddenQuestionIds({ questions });
        const question = questions[index];
        const selected = question.id === selectedId;
        const pinned = question.type === "welcome_screen";
        const number = numbers.get(question.id);
        const pageBreak = question.type === "page_break";
        const label = pageBreak
          ? question.label.trim()
            ? `Page · ${readableTitle(question.label, questions)}`
            : "Page break"
          : readableRecall(question.label.trim(), questions) ||
            questionTypeLabel(question);
        const marks = logic?.get(question.id);
        const lifted = dragIndex === index;
        return (
          <li
            key={question.id}
            data-row-index={position}
            data-question-id={question.id}
            data-dragging={lifted || undefined}
            className={cn("relative rounded-[14px]", lifted && DROP_SLOT)}
          >
            {selected ? (
              renderEditor(question, number)
            ) : (
              <div
                {...dragHandlers(index, pinned, false)}
                onContextMenu={(e) => e.preventDefault()}
                className={cn(
                  "flex min-h-[60px] items-center rounded-[14px] pl-3.5 transition-[transform,box-shadow] select-none [-webkit-touch-callout:none]",
                  lifted
                    ? `${DRAGGED_CARD} relative z-10 translate-y-1.5 scale-[1.02]`
                    : pageBreak
                      ? "outline-input bg-transparent outline-1 -outline-offset-1 outline-dashed"
                      : "bg-card",
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (!justDropped.current) onSelect(question.id);
                  }}
                  className="fc-focus flex min-w-0 flex-1 items-center gap-3 self-stretch rounded-[12px] py-3 text-left"
                >
                  {number !== undefined ? (
                    <span className="text-indigo grid size-7 shrink-0 place-items-center rounded-[8px] bg-[var(--chip-progress-bg)] text-[13px] font-bold tabular-nums">
                      {number}
                    </span>
                  ) : (
                    <TypeTile type={addKindOf(question)} size={30} bordered={false} />
                  )}
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span
                      className={cn(
                        "truncate text-[15px] leading-snug font-medium",
                        hiddenIds.has(question.id) && "line-through opacity-60",
                      )}
                    >
                      {label}
                    </span>
                    <span
                      className={cn(
                        "truncate text-xs",
                        marks?.toFix ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {hiddenIds.has(question.id)
                        ? "Hidden from respondents"
                        : subtitle(question, marks)}
                    </span>
                  </span>
                  {invalidId === question.id && (
                    <span className="bg-destructive size-2 shrink-0 rounded-full">
                      <span className="sr-only">Has an invalid setting</span>
                    </span>
                  )}
                </button>
                <span
                  {...dragHandlers(index, pinned, true)}
                  data-drag-handle
                  aria-hidden
                  className={cn(
                    "text-subtle-foreground grid size-11 shrink-0 touch-none place-items-center",
                    pinned && "invisible",
                  )}
                >
                  <GripVertical className="size-5" />
                </span>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
