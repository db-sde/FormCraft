"use client";

import { useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, GripVertical } from "lucide-react";
import { cn } from "cn";
import { labelTemplate, withPipesAs } from "@/domains/logic/pipes";
import { readableTitle } from "@/domains/logic/recall-pattern";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import {
  besideProblem,
  builderPages,
  canShareRow,
  FULL_ROW_MESSAGE,
  gridColumns,
  moveToGap,
  putBeside,
  type RowProblem,
} from "@/domains/forms/rows";
import { TypeTile, addKindOf, questionTypeLabel } from "./question-meta";

/**
 * The page view of the Build tab for the classic layout (P1 spec 7,
 * screen cols-01): the selected question's page drawn as rows. Drag a
 * question onto the left or right edge of another to put them side by
 * side (up to three), or into a gap between rows to give it a row of its
 * own. A row's handle opens Row settings. The keyboard way is in each
 * question's settings ("Put beside the question above").
 */

type Drop = { id: string; side: "left" | "right" } | { gap: number };

const PROBLEM_TEXT: Record<Exclude<RowProblem, "same_row">, string> = {
  full: "This row is full (3 of 3)",
  cant_share: FULL_ROW_MESSAGE,
  other_page: "",
};

export function PageBoard({
  schema,
  selectedId,
  rowSelected,
  onSelectQuestion,
  onSelectRow,
  onChange,
}: {
  schema: FormSchemaV1;
  selectedId: string | null;
  /** The selected question's row is open in Row settings. */
  rowSelected: boolean;
  onSelectQuestion: (id: string) => void;
  onSelectRow: (questionId: string) => void;
  onChange: (next: FormSchemaV1, message?: string) => void;
}) {
  const pages = builderPages(schema);
  const byId = new Map(schema.questions.map((q) => [q.id, q]));
  const selectedPage = Math.max(
    0,
    pages.findIndex((p) => p.rows.some((r) => r.ids.includes(selectedId ?? ""))),
  );
  const [pageChoice, setPageChoice] = useState<number | null>(null);
  const pageIndex = Math.min(pageChoice ?? selectedPage, pages.length - 1);
  const page = pages[pageIndex];
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [refused, setRefused] = useState<{ id: string; text: string } | null>(null);

  const label = (id: string) => byId.get(id)?.label.trim() || "Untitled";
  const end = () => {
    setDragId(null);
    setDrop(null);
    setRefused(null);
  };
  const finish = () => {
    if (!dragId || !drop) return end();
    if ("gap" in drop) {
      const rows = page.rows;
      const at =
        drop.gap < rows.length
          ? { beforeId: rows[drop.gap].ids[0] }
          : { afterId: rows[rows.length - 1].ids.at(-1)! };
      onChange(moveToGap(schema, dragId, at), `“${label(dragId)}” has a row of its own.`);
    } else {
      const next = putBeside(schema, dragId, drop.id, drop.side);
      if (next) onChange(next, `“${label(dragId)}” is beside “${label(drop.id)}”.`);
    }
    end();
  };

  const pageTitle = page.title ?? (pageIndex === 0 ? null : "Untitled page");
  return (
    <div
      data-testid="page-board"
      className="mx-auto flex w-full max-w-[680px] flex-col gap-3 px-2 py-6"
      onDragEnd={end}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="bg-hover-wash-strong rounded-full px-2.5 py-1 text-[12.5px] font-bold">
          Classic pages layout
        </span>
        {pages.length > 1 && (
          <span className="ml-auto flex items-center gap-1 text-[13px] font-semibold">
            <button
              type="button"
              aria-label="Previous page"
              disabled={pageIndex === 0}
              onClick={() => setPageChoice(pageIndex - 1)}
              className="fc-focus hover:bg-hover-wash grid size-7 place-items-center rounded-[6px] disabled:opacity-30"
            >
              <ChevronLeft className="size-4" />
            </button>
            Page {pageIndex + 1} of {pages.length}
            {pageTitle ? ` · ${pageTitle}` : ""}
            <button
              type="button"
              aria-label="Next page"
              disabled={pageIndex === pages.length - 1}
              onClick={() => setPageChoice(pageIndex + 1)}
              className="fc-focus hover:bg-hover-wash grid size-7 place-items-center rounded-[6px] disabled:opacity-30"
            >
              <ChevronRight className="size-4" />
            </button>
          </span>
        )}
      </div>
      <p className="text-muted-foreground text-[13px]">
        Drag a question onto the left or right edge of another to put them side by side.
        Up to 3 in a row.
      </p>

      <ol aria-label={`Rows on page ${pageIndex + 1}`} className="flex flex-col">
        {page.rows.length === 0 && (
          <li className="text-muted-foreground py-6 text-center text-[13.5px]">
            Nothing on this page yet.
          </li>
        )}
        {page.rows.map(({ row, ids }, rowIndex) => {
          const rowOpen = rowSelected && ids.includes(selectedId ?? "");
          return (
            <li key={row?.id ?? ids[0]} className="flex flex-col">
              <Gap
                index={rowIndex}
                active={!!dragId}
                over={!!drop && "gap" in drop && drop.gap === rowIndex}
                onOver={() => setDrop({ gap: rowIndex })}
                onDrop={finish}
              />
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  aria-label={`Row ${rowIndex + 1} settings`}
                  aria-pressed={rowOpen}
                  onClick={() => onSelectRow(ids[0])}
                  className={cn(
                    "fc-focus mt-7 flex w-[58px] shrink-0 items-center gap-0.5 rounded-[6px] py-1 text-[12px] font-bold whitespace-nowrap",
                    rowOpen
                      ? "bg-secondary text-secondary-foreground"
                      : "text-muted-foreground hover:bg-hover-wash",
                  )}
                >
                  <GripVertical className="size-3.5" aria-hidden />
                  Row {rowIndex + 1}
                </button>
                <div
                  data-board-row={row?.id ?? ids[0]}
                  className="grid min-w-0 flex-1 gap-4"
                  style={{
                    gridTemplateColumns: row
                      ? gridColumns(row.widths, ids.length)
                      : "minmax(0,1fr)",
                  }}
                >
                  {ids.map((id) => {
                    const question = byId.get(id)!;
                    return (
                      <BoardCard
                        key={id}
                        // Its placeholder with pipes named too (N-1).
                        question={withPipesAs(question, (text) =>
                          labelTemplate(text, schema),
                        )}
                        title={readableTitle(question.label, schema.questions, "")}
                        selected={id === selectedId}
                        dragging={dragId === id}
                        dropSide={
                          drop && "id" in drop && drop.id === id ? drop.side : null
                        }
                        refusal={refused?.id === id ? refused.text : null}
                        dragActive={!!dragId}
                        draggable={question.type !== "welcome_screen"}
                        onSelect={() => onSelectQuestion(id)}
                        onDragStart={() => {
                          // After the browser has started the drag (see
                          // QuestionList): changing the card in the same
                          // tick makes Chrome cancel it.
                          setTimeout(() => setDragId(id), 0);
                        }}
                        onEdgeOver={(side) => {
                          if (!dragId || dragId === id) return false;
                          const problem = besideProblem(schema, dragId, id);
                          if (problem) {
                            if (problem !== "same_row" && problem !== "other_page") {
                              setRefused({ id, text: PROBLEM_TEXT[problem] });
                            }
                            setDrop(null);
                            return false;
                          }
                          setRefused(null);
                          setDrop({ id, side });
                          return true;
                        }}
                        onCardOver={() => {
                          if (!dragId || dragId === id) return;
                          const problem = besideProblem(schema, dragId, id);
                          if (problem === "full" || problem === "cant_share") {
                            setRefused({ id, text: PROBLEM_TEXT[problem] });
                          }
                        }}
                        onDrop={finish}
                      />
                    );
                  })}
                </div>
              </div>
            </li>
          );
        })}
        {page.rows.length > 0 && (
          <li>
            <Gap
              index={page.rows.length}
              active={!!dragId}
              over={!!drop && "gap" in drop && drop.gap === page.rows.length}
              onOver={() => setDrop({ gap: page.rows.length })}
              onDrop={finish}
            />
          </li>
        )}
      </ol>
    </div>
  );
}

/** Between two rows: dropping here gives the question a row of its own. */
function Gap({
  index,
  active,
  over,
  onOver,
  onDrop,
}: {
  index: number;
  active: boolean;
  over: boolean;
  onOver: () => void;
  onDrop: () => void;
}) {
  return (
    <div
      data-board-gap={index}
      onDragOver={(e) => {
        if (!active) return;
        e.preventDefault();
        onOver();
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
      className={cn(
        "ml-[66px] flex items-center justify-center transition-[height]",
        active ? "h-6" : "h-3",
        over &&
          "h-10 rounded-[10px] border-2 border-dashed border-[#6172F3] bg-[#EEF4FF] text-[12.5px] font-semibold text-[#3538CD]",
      )}
    >
      {over ? "Drop here: its own row" : null}
    </div>
  );
}

function BoardCard({
  question,
  title,
  selected,
  dragging,
  dropSide,
  refusal,
  dragActive,
  draggable,
  onSelect,
  onDragStart,
  onEdgeOver,
  onCardOver,
  onDrop,
}: {
  question: QuestionV1;
  title: string;
  selected: boolean;
  dragging: boolean;
  dropSide: "left" | "right" | null;
  refusal: string | null;
  /** Edges catch the pointer only while something is dragged. */
  dragActive: boolean;
  draggable: boolean;
  onSelect: () => void;
  onDragStart: () => void;
  onEdgeOver: (side: "left" | "right") => boolean;
  onCardOver: () => void;
  onDrop: () => void;
}) {
  // The builder's one name for each type: "NPS", not "Opinion scale"
  // (bug list HF-79).
  const meta = { label: questionTypeLabel(question) };
  const screen =
    question.type === "welcome_screen" ||
    question.type === "statement" ||
    question.type === "page_break";
  const full = !canShareRow(question);
  const placeholder =
    "placeholder" in question.settings &&
    typeof question.settings.placeholder === "string"
      ? question.settings.placeholder
      : "";
  return (
    <div
      data-board-question={question.id}
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", question.id);
        onDragStart();
      }}
      onDragOver={onCardOver}
      className={cn(
        "group relative min-w-0 rounded-[10px] p-1.5",
        dragging && "opacity-40",
        selected && "bg-[#F5F8FF] shadow-[inset_0_0_0_2px_#1D2939]",
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected || undefined}
        className="fc-focus flex w-full min-w-0 flex-col gap-1.5 rounded-[8px] text-left"
      >
        <span className="flex min-w-0 items-center gap-1.5 text-[14px] font-bold">
          {screen && <TypeTile type={addKindOf(question)} size={20} />}
          <span className="truncate">{title || meta.label}</span>
          {question.required && !screen && (
            <span aria-hidden className="text-[#D92D20]">
              *
            </span>
          )}
        </span>
        {!screen && (
          <span
            aria-hidden
            className={cn(
              "border-input bg-card text-muted-foreground flex items-center justify-between rounded-[8px] border px-3 text-[13.5px]",
              full ? "h-16 items-start pt-2.5" : "h-10",
            )}
          >
            <span className="truncate">{placeholder || meta.label}</span>
            {question.type === "dropdown" && <ChevronDown className="size-4" />}
          </span>
        )}
      </button>
      {/* The edges a dragged question can land on: a 3 px indigo bar
          shows where. */}
      {(["left", "right"] as const).map((side) => (
        <div
          key={side}
          aria-hidden
          data-edge={side}
          onDragOver={(e) => {
            if (onEdgeOver(side)) e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            onDrop();
          }}
          className={cn(
            "absolute inset-y-0 z-10 w-1/4",
            !dragActive && "pointer-events-none",
            side === "left" ? "left-0" : "right-0",
          )}
        >
          {dropSide === side && (
            <>
              <span
                className={cn(
                  "absolute inset-y-1 w-[3px] rounded-full bg-[#444CE7]",
                  side === "left" ? "-left-2" : "-right-2",
                )}
              />
              <span
                className={cn(
                  "absolute -top-3 rounded-full bg-[#444CE7] px-2 py-0.5 text-[11.5px] font-bold whitespace-nowrap text-white",
                  side === "left" ? "left-0" : "right-0",
                )}
              >
                Put side by side
              </span>
            </>
          )}
        </div>
      ))}
      {refusal && (
        <span
          role="status"
          className="bg-foreground text-background absolute -top-3 left-1/2 z-20 -translate-x-1/2 rounded-[6px] px-2 py-1 text-[11.5px] font-bold whitespace-nowrap"
        >
          {refusal}
        </span>
      )}
    </div>
  );
}
