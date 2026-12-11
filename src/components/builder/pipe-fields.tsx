"use client";

import {
  forwardRef,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ComponentProps,
} from "react";
import { Braces } from "lucide-react";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { PIPE_FALLBACK_MAX, RECALL_PATTERN } from "@/domains/logic/recall-pattern";
import {
  pipeSlots,
  pipeWarnings,
  withPipeFallback,
  type PipeSlot,
} from "@/domains/logic/pipes";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { PANEL_INPUT, PanelField, SectionHead } from "./panel-ui";
import { useRecallMenu, type RecallChoice } from "./recall-menu";

/**
 * Answer piping in the builder (P1 spec 14, screen pipe-01): "@" in any
 * of these boxes offers the answers before this question, scores and
 * URL values; a chip can be dragged into a box too. Each pipe's fallback
 * is set from its chip.
 */

type RecallInputProps = Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: string;
  onValueChange: (next: string) => void;
  recall: RecallChoice[];
  /** Classes for the wrapper that positions the menu. */
  wrapperClassName?: string;
  /** A bare <input> (the canvas styles its own), not the panel's box. */
  raw?: boolean;
};

/** What a pipe reads as in a chip: the question's title, or the name. */
function chipLabel(name: string, recall: RecallChoice[]): string {
  const match = recall.find((c) => c.token === `{{${name}}}`);
  if (match) return match.label.replace(/ \((URL|calculation)\)$/, "");
  return name.startsWith("answer:") ? "A later or removed question" : name;
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="mx-0.5 inline-flex max-w-[14em] items-center gap-1 rounded-md bg-indigo-50 px-1.5 py-px text-[0.92em] font-semibold text-indigo-800">
      <Braces className="size-[0.85em] shrink-0" aria-hidden />
      <span className="truncate">{children}</span>
    </span>
  );
}

function pipeCount(text: string): number {
  return [...text.matchAll(RECALL_PATTERN)].length;
}

/** The text with each pipe as a chip, as the box shows it at rest. */
function chipped(text: string, recall: RecallChoice[]) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(RECALL_PATTERN)) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(<Chip key={m.index}>{chipLabel(m[1], recall)}</Chip>);
    last = m.index + m[0].length;
  }
  parts.push(text.slice(last));
  return parts;
}

/** A text box with the "@" answer menu. At rest each pipe shows as an
 * indigo chip; while it's being edited, the text is plain. */
export const RecallInput = forwardRef<HTMLInputElement, RecallInputProps>(
  function RecallInput(
    {
      value,
      onValueChange,
      recall,
      wrapperClassName,
      onKeyDown,
      onFocus,
      onBlur,
      raw,
      style,
      ...props
    },
    forwarded,
  ) {
    const ref = useRef<HTMLInputElement | null>(null);
    const menu = useRecallMenu({ ref, value, choices: recall, onPick: onValueChange });
    const [focused, setFocused] = useState(false);
    const chips = !focused && value.includes("{{") && pipeCount(value) > 0;
    const [box, setBox] = useState<CSSProperties>({});
    useLayoutEffect(() => {
      if (!chips || !ref.current) return;
      const css = getComputedStyle(ref.current);
      setBox({
        paddingLeft: css.paddingLeft,
        paddingRight: css.paddingRight,
        fontSize: css.fontSize,
        fontWeight: css.fontWeight,
      });
    }, [chips]);
    const Field = raw ? "input" : Input;
    return (
      <div className={cn("relative", wrapperClassName)}>
        <Field
          {...props}
          style={chips ? { ...style, color: "transparent" } : style}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          ref={(el) => {
            ref.current = el;
            if (typeof forwarded === "function") forwarded(el);
            else if (forwarded) forwarded.current = el;
          }}
          value={value}
          onChange={(e) => {
            onValueChange(e.target.value);
            menu.onInput(e.target.value, e.target.selectionStart);
          }}
          onKeyDown={(e) => {
            if (menu.onKeyDown(e)) return;
            onKeyDown?.(e);
          }}
        />
        {chips && (
          <div
            aria-hidden
            style={box}
            className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre"
          >
            {chipped(value, recall)}
          </div>
        )}
        {menu.menu}
      </div>
    );
  },
);

/** A panel field whose text can carry pipes. */
export function PipeField({
  label,
  value,
  placeholder,
  maxLength,
  recall,
  onChange,
  hint,
}: {
  label: string;
  value: string | undefined;
  placeholder?: string;
  maxLength?: number;
  recall: RecallChoice[];
  onChange: (next: string | undefined) => void;
  hint?: string;
}) {
  return (
    <PanelField label={label} hint={hint}>
      <RecallInput
        className={PANEL_INPUT}
        aria-label={label}
        value={value ?? ""}
        placeholder={placeholder}
        maxLength={maxLength}
        recall={recall}
        onValueChange={(next) => onChange(next || undefined)}
      />
    </PanelField>
  );
}

/** The pipe's text as a respondent would read it: this pipe answered
 * (or not), the others as their chips name them. */
function preview(slot: PipeSlot, recall: RecallChoice[], fill: string): string {
  let n = -1;
  return slot.text
    .replace(RECALL_PATTERN, (_m, name: string, fb?: string) => {
      n += 1;
      if (n === slot.index) return fill;
      return fb?.trim() || `[${chipLabel(name, recall)}]`;
    })
    .replace(/\s{2,}/g, " ")
    .trim();
}

function PipeChip({
  slot,
  label,
  recall,
  onFallback,
}: {
  slot: PipeSlot;
  label: string;
  recall: RecallChoice[];
  onFallback: (fallback: string) => void;
}) {
  const [draft, setDraft] = useState(slot.fallback);
  const sample =
    recall.find((c) => c.token === `{{${slot.name}}}`)?.sample ?? `[${label}]`;
  const fallback = draft.trim();
  return (
    <Popover
      onOpenChange={(open) => {
        if (open) setDraft(slot.fallback);
        else onFallback(draft);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className="fc-focus inline-flex max-w-full items-center gap-1 rounded-md bg-indigo-50 px-2 py-1 text-left text-[12.5px] font-semibold text-indigo-800 hover:bg-indigo-100"
          aria-label={`${label} in ${slot.where}: ${
            slot.fallback ? `fallback “${slot.fallback}”` : "no fallback"
          }`}
        >
          <Braces className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{label}</span>
          <span className="font-normal text-indigo-600/80">· {slot.where}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-3 text-[13px]" side="left" align="start">
        <p className="mb-2 font-semibold">
          {label}{" "}
          <span className="text-muted-foreground font-normal">· {slot.where}</span>
        </p>
        <label className="flex flex-col gap-1">
          <span>If there&apos;s no answer, show</span>
          <Input
            className={PANEL_INPUT}
            value={draft}
            maxLength={PIPE_FALLBACK_MAX}
            placeholder="Nothing"
            aria-label="Fallback"
            onChange={(e) => setDraft(e.target.value.replace(/[{}|]/g, ""))}
            onKeyDown={(e) => {
              if (e.key === "Enter") onFallback(draft);
            }}
          />
        </label>
        <p className="text-muted-foreground mt-1.5 text-[12px]">
          Used when the question was skipped, hidden or not reached.
          {fallback ? "" : " With nothing set, it disappears and the words close up."}
        </p>
        <div className="mt-2 flex items-end justify-between gap-2">
          <p className="text-muted-foreground min-w-0 text-[12px]">
            Shows as “{preview(slot, recall, sample)}”
            <br />
            or “{preview(slot, recall, fallback)}” with no answer
          </p>
          <PopoverClose asChild>
            <button
              type="button"
              className="fc-focus shrink-0 rounded-md border px-3 py-1 text-[12.5px] font-semibold"
            >
              Done
            </button>
          </PopoverClose>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** The "Piped answers" part of the settings panel. */
export function PipesSection({
  question,
  recall,
  onChange,
}: {
  question: QuestionV1;
  recall: RecallChoice[];
  onChange: (next: QuestionV1) => void;
}) {
  const slots = pipeSlots(question);
  const warnings = pipeWarnings(question);
  const answers = recall.filter((c) => c.token.startsWith("{{answer:"));
  const others = recall.filter((c) => !c.token.startsWith("{{answer:"));
  if (recall.length === 0 && slots.length === 0) return null;
  return (
    <>
      <SectionHead>Piped answers</SectionHead>
      {recall.length > 0 && (
        <div className="col-span-full flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold">
            Earlier answers you can insert
          </span>
          <div className="flex flex-wrap gap-1.5">
            {[...answers, ...others].map((c) => (
              <span
                key={c.token}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", c.token);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                title="Drag into a text box"
                className="cursor-grab rounded-md bg-indigo-50 px-2 py-1 text-[12.5px] font-semibold text-indigo-800"
              >
                {c.label}
              </span>
            ))}
          </div>
          <span className="text-muted-foreground text-[12px]">
            Type @ in a title, choice, placeholder or button, or drag one in. Only
            questions before this one can be piped.
          </span>
        </div>
      )}
      {slots.length > 0 && (
        <div className="col-span-full flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold">In this question</span>
          <div className="flex flex-wrap gap-1.5" data-testid="pipe-chips">
            {slots.map((slot) => (
              <PipeChip
                key={`${slot.field}-${slot.index}`}
                slot={slot}
                label={chipLabel(slot.name, recall)}
                recall={recall}
                onFallback={(fallback) =>
                  fallback.trim() !== slot.fallback &&
                  onChange(withPipeFallback(question, slot, fallback))
                }
              />
            ))}
          </div>
          <span className="text-muted-foreground text-[12px]">
            Click one to set what shows when there&apos;s no answer.
          </span>
        </div>
      )}
      {warnings.map((w) => (
        <p
          key={w.message}
          role="status"
          className="text-warning col-span-full text-[12.5px] leading-snug"
        >
          {w.message}
        </p>
      ))}
    </>
  );
}
