"use client";

import { Columns3, Rows3 } from "lucide-react";
import { cn } from "cn";
import { readableTitle } from "@/domains/logic/recall-pattern";
import type { FormSchemaV1, QuestionV1, RowV1 } from "@/domains/forms/schema/v1";
import {
  builderPages,
  canShareRow,
  DEFAULT_MIN_COLUMN_PX,
  FULL_ROW_MESSAGE,
  MIN_COLUMN_PX,
  moveToOwnRow,
  normalizeRows,
  putBeside,
  questionAbove,
  rowFractions,
  rowOf,
  splitRow,
  updateRow,
} from "@/domains/forms/rows";
import { Input } from "@/components/ui/input";
import { PanelField, PanelNote, PANEL_INPUT, SectionHead } from "./panel-ui";

/** Builder controls for rows of the classic layout (P1 spec 7). */

const CLASSIC_NOTE = (
  <>
    Columns show in the <b>classic pages</b> layout. In <b>one question at a time</b> each
    question still gets its own screen.
  </>
);
const SWITCH_NOTE = "Columns show only in the classic layout. Switch layout in Design.";

/** "Row 2" on its page, for a question. */
export function rowNumberOf(schema: FormSchemaV1, questionId: string): number {
  for (const page of builderPages(schema)) {
    const i = page.rows.findIndex((r) => r.ids.includes(questionId));
    if (i >= 0) return i + 1;
  }
  return 1;
}

const WIDTHS: { value: RowV1["widths"]; label: string }[] = [
  { value: "equal", label: "Equal" },
  { value: "wide-left", label: "Wide left" },
  { value: "wide-right", label: "Wide right" },
];

/** Widths, phones and the smallest width of a row of two or three. */
function RowFields({
  row,
  onChange,
}: {
  row: RowV1;
  onChange: (patch: Partial<Pick<RowV1, "widths" | "phone" | "minColumnPx">>) => void;
}) {
  const three = row.items.length === 3;
  return (
    <>
      <fieldset className="col-span-full flex flex-col gap-1.5">
        <legend className="mb-1.5 text-[13.5px] font-semibold">Column widths</legend>
        {WIDTHS.map((w) => {
          const fractions = rowFractions(w.value, 2);
          const disabled = three && w.value !== "equal";
          return (
            <label
              key={w.value}
              className={cn(
                "flex min-h-8 cursor-pointer items-center gap-2.5 text-[13.5px]",
                disabled && "cursor-not-allowed opacity-50",
              )}
            >
              <input
                type="radio"
                name={`row-widths-${row.id}`}
                value={w.value}
                checked={row.widths === w.value}
                disabled={disabled}
                onChange={() => onChange({ widths: w.value })}
                className="accent-ink size-4"
              />
              <span className="w-20">{w.label}</span>
              <span aria-hidden className="ml-auto flex w-[120px] gap-1">
                {fractions.map((f, i) => (
                  <span
                    key={i}
                    style={{ flexGrow: f }}
                    className="h-4 basis-0 rounded-[3px] border border-[#C9D5EA] bg-[#E3EAF6]"
                  />
                ))}
              </span>
            </label>
          );
        })}
        {three && (
          <span className="text-muted-foreground text-xs">
            Three questions are always equal.
          </span>
        )}
      </fieldset>
      <PanelField
        label="On phones"
        hint={
          row.phone === "fit"
            ? `Short fields stay side by side when each gets at least ${row.minColumnPx} px. Anything else stacks in order.`
            : "On phones each question gets its own line, in order."
        }
      >
        <select
          value={row.phone}
          onChange={(e) => onChange({ phone: e.target.value as RowV1["phone"] })}
          className={cn(
            "border-input bg-card fc-focus w-full rounded-[8px] border",
            PANEL_INPUT,
          )}
        >
          <option value="fit">Side by side if they fit, else stack</option>
          <option value="stack">Always stack</option>
        </select>
      </PanelField>
      <PanelField
        label="Smallest width before stacking"
        hint={`${MIN_COLUMN_PX.min} to ${MIN_COLUMN_PX.max} px`}
      >
        <MinWidthInput
          key={row.minColumnPx}
          value={row.minColumnPx}
          onCommit={(minColumnPx) => onChange({ minColumnPx })}
        />
      </PanelField>
    </>
  );
}

function MinWidthInput({
  value,
  onCommit,
  ...rest
}: {
  value: number;
  onCommit: (value: number) => void;
  id?: string;
  "aria-describedby"?: string;
}) {
  const commit = (raw: string) => {
    const n = Math.round(Number(raw));
    const clamped = Number.isFinite(n)
      ? Math.min(MIN_COLUMN_PX.max, Math.max(MIN_COLUMN_PX.min, n))
      : DEFAULT_MIN_COLUMN_PX;
    if (clamped !== value) onCommit(clamped);
  };
  return (
    <div className="flex items-center gap-2">
      <Input
        {...rest}
        type="number"
        inputMode="numeric"
        min={MIN_COLUMN_PX.min}
        max={MIN_COLUMN_PX.max}
        step={10}
        defaultValue={value}
        onBlur={(e) => {
          commit(e.currentTarget.value);
          e.currentTarget.value = String(
            Math.min(
              MIN_COLUMN_PX.max,
              Math.max(
                MIN_COLUMN_PX.min,
                Math.round(Number(e.currentTarget.value)) || value,
              ),
            ),
          );
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit(e.currentTarget.value);
        }}
        className={cn(PANEL_INPUT, "w-24")}
      />
      <span className="text-muted-foreground text-[13px]">px</span>
    </div>
  );
}

/** The count of questions in a row, shown, not chosen. */
function RowCount({ count }: { count: number }) {
  return (
    <div className="col-span-full flex flex-col gap-1.5">
      <span className="text-[13.5px] font-semibold" id="row-count-label">
        Questions in this row
      </span>
      <div
        role="img"
        aria-label={`${count} of 3`}
        className="bg-background flex gap-0.5 rounded-[8px] p-[3px]"
      >
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className={cn(
              "grid h-[34px] flex-1 place-items-center rounded-[6px] text-[13.5px] font-bold",
              n === count ? "bg-card shadow-raised" : "text-muted-foreground",
            )}
          >
            {n}
          </span>
        ))}
      </div>
      <span className="text-muted-foreground text-xs">
        {count === 3
          ? "This row is full (3 of 3). Adding a 4th question to a row starts a new row."
          : "Adding a 4th question to a row starts a new row."}
      </span>
    </div>
  );
}

/**
 * Row settings, opened from a row's handle in the page view (screen
 * cols-01): how many questions it holds, column widths, phones, the
 * smallest width, and splitting it back.
 */
export function RowLayoutPanel({
  schema,
  questionId,
  onChange,
  onClose,
}: {
  schema: FormSchemaV1;
  /** Any question of the row. */
  questionId: string;
  onChange: (next: FormSchemaV1, message?: string) => void;
  onClose?: () => void;
}) {
  const rows = normalizeRows(schema.questions, schema.rows);
  const row = rowOf(rows, questionId);
  const number = rowNumberOf(schema, questionId);
  const classic = schema.meta.layout === "classic";
  return (
    <section aria-label={`Row ${number} layout`} className="grid grid-cols-2 gap-3.5">
      <div className="col-span-full flex items-center gap-2.5">
        <span className="bg-foreground text-background grid size-7 place-items-center rounded-[7px]">
          <Columns3 className="size-4" aria-hidden />
        </span>
        <h2 className="font-heading text-base font-bold">Row {number} · layout</h2>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="fc-focus text-muted-foreground hover:text-foreground ml-auto text-[13px] font-semibold underline underline-offset-2"
          >
            Edit question
          </button>
        )}
      </div>
      <RowCount count={row?.items.length ?? 1} />
      {row ? (
        <RowFields
          row={row}
          onChange={(patch) => onChange(updateRow(schema, row.id, patch))}
        />
      ) : (
        <p className="text-muted-foreground col-span-full text-[13px] leading-snug">
          Drag a question onto the left or right edge of this one to put them side by
          side. Up to 3 in a row.
        </p>
      )}
      <PanelNote>{classic ? CLASSIC_NOTE : SWITCH_NOTE}</PanelNote>
      {row && (
        <button
          type="button"
          onClick={() =>
            onChange(splitRow(schema, row.id), "Row split into single questions.")
          }
          className="fc-focus col-span-full flex items-center justify-center gap-2 rounded-[8px] py-2 text-[14px] font-bold hover:bg-[var(--hover-wash)]"
        >
          <Rows3 className="size-4" aria-hidden />
          Split row back into single questions
        </button>
      )}
    </section>
  );
}

/**
 * "Side by side" in the question's settings: the keyboard (and phone) way
 * to make and break rows, and the row's settings when it's in one.
 */
export function QuestionRowSection({
  schema,
  question,
  onChange,
}: {
  schema: FormSchemaV1;
  question: QuestionV1;
  onChange: (next: FormSchemaV1, message?: string) => void;
}) {
  if (
    question.type === "welcome_screen" ||
    question.type === "page_break" ||
    question.type === "statement"
  ) {
    return null;
  }
  const classic = schema.meta.layout === "classic";
  const rows = normalizeRows(schema.questions, schema.rows);
  const row = rowOf(rows, question.id);
  const above = questionAbove(schema, question.id);
  const shares = canShareRow(question);
  const label = (id: string) =>
    readableTitle(
      schema.questions.find((q) => q.id === id)?.label ?? "",
      schema.questions,
    );
  return (
    <div className="grid grid-cols-2 gap-3.5" data-testid="row-section">
      <SectionHead>Side by side</SectionHead>
      {!classic && <PanelNote>{SWITCH_NOTE}</PanelNote>}
      {!shares ? (
        <p className="text-muted-foreground col-span-full text-[13px]">
          {FULL_ROW_MESSAGE}.
        </p>
      ) : (
        <>
          {row && (
            <p className="col-span-full text-[13px] leading-snug">
              In row {rowNumberOf(schema, question.id)} with{" "}
              {row.items
                .filter((id) => id !== question.id)
                .map((id) => `“${label(id)}”`)
                .join(" and ")}
              .
            </p>
          )}
          <div className="col-span-full flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!above}
              title={
                above
                  ? undefined
                  : row?.items.length === 3
                    ? "This row is full (3 of 3)"
                    : "The question above can't share a row with this one"
              }
              onClick={() => {
                if (!above) return;
                const next = putBeside(schema, question.id, above, "right");
                if (next) onChange(next, `Put beside “${label(above)}”.`);
              }}
              className="fc-focus border-input bg-card hover:bg-hover-wash h-9 rounded-[8px] border px-3 text-[13px] font-semibold disabled:opacity-50"
            >
              Put beside the question above
            </button>
            {row && (
              <button
                type="button"
                onClick={() =>
                  onChange(moveToOwnRow(schema, question.id), "Moved to its own row.")
                }
                className="fc-focus border-input bg-card hover:bg-hover-wash h-9 rounded-[8px] border px-3 text-[13px] font-semibold"
              >
                Move to its own row
              </button>
            )}
          </div>
          {row && (
            <RowFields
              row={row}
              onChange={(patch) => onChange(updateRow(schema, row.id, patch))}
            />
          )}
        </>
      )}
    </div>
  );
}
