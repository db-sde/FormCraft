"use client";

import { createContext, useContext } from "react";
import { cn } from "cn";
import type { OptionLimitsV1, QuestionV1 } from "@/domains/forms/schema/v1";
import {
  DEFAULT_HOLD_MINUTES,
  FEW_LEFT,
  type LimitCounts,
  type LimitedQuestion,
} from "@/domains/forms/option-limits";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PanelField, SwitchRow } from "./panel-ui";

/** Places taken on the live form, by question and option (P2 spec 12). */
export type PlacesTaken = Record<
  string,
  Record<
    string,
    { taken: number; held: number; /** The live form's limit. */ max: number }
  >
>;

/** The builder's live counts and whether the form takes payment. */
export const BuilderLimitsContext = createContext<{
  taken: PlacesTaken | null;
  takesPayment: boolean;
}>({ taken: null, takesPayment: false });

/** Places left with the limits as edited now, for the canvas. */
export function draftLimitCounts(
  questions: readonly QuestionV1[],
  taken: PlacesTaken | null,
): LimitCounts {
  const counts: LimitCounts = {};
  for (const q of questions) {
    if (q.type !== "single_select" && q.type !== "multi_select" && q.type !== "dropdown")
      continue;
    const limits = q.settings.limits;
    if (!limits?.enabled) continue;
    for (const [id, max] of Object.entries(limits.max ?? {})) {
      const used = taken?.[q.id]?.[id];
      (counts[q.id] ??= {})[id] = Math.max(
        0,
        max - (used?.taken ?? 0) - (used?.held ?? 0),
      );
    }
  }
  return counts;
}

const SELECT = "h-[38px] w-full";

/**
 * "Limit each option" (P2 spec 12, screen limit-01): a limit per option
 * with live "17 of 20 taken", how places are counted, when "left" shows,
 * what a full option does, what happens when every option is full, the
 * payment hold and the owner's email.
 */
export function OptionLimitsSettings({
  question,
  onChange,
  numberQuestions,
}: {
  question: LimitedQuestion;
  onChange: (next: QuestionV1) => void;
  /** Number questions to count places from ("How many people?"). */
  numberQuestions: { id: string; label: string }[];
}) {
  const { taken, takesPayment } = useContext(BuilderLimitsContext);
  const limits: OptionLimitsV1 = question.settings.limits ?? { enabled: false, max: {} };
  const set = (next: Partial<OptionLimitsV1>) =>
    onChange({
      ...question,
      settings: { ...question.settings, limits: { ...limits, ...next } },
    } as QuestionV1);

  return (
    <>
      <SwitchRow
        label="Limit each option"
        hint="Seats, slots or stock: a full option can't be picked"
        checked={limits.enabled}
        onCheckedChange={(enabled) => set({ enabled, max: limits.max ?? {} })}
      />
      {limits.enabled && (
        <div className="col-span-full flex flex-col gap-4" data-testid="option-limits">
          <div className="flex flex-col gap-2">
            <div className="text-muted-foreground flex justify-between text-[12.5px] font-semibold">
              <span>Option and places taken</span>
              <span className="w-[76px] text-center">Limit</span>
            </div>
            {question.settings.options.map((o) => {
              const max = limits.max?.[o.id];
              const used = taken?.[question.id]?.[o.id];
              const count = (used?.taken ?? 0) + (used?.held ?? 0);
              const left = max === undefined ? null : Math.max(0, max - count);
              const full = left !== null && left <= 0;
              return (
                <div key={o.id} className="flex items-center gap-2">
                  <div className="border-border flex min-w-0 flex-1 flex-col gap-1.5 rounded-md border px-3 py-2">
                    <div className="flex items-center gap-2">
                      <b className="min-w-0 flex-1 truncate text-[13.5px]">
                        {o.label || "Untitled option"}
                      </b>
                      {left !== null &&
                        (full ? (
                          <span className="rounded-full bg-[#fde8e4] px-2 py-0.5 text-[11.5px] font-semibold text-[#b42318]">
                            Full
                          </span>
                        ) : (
                          <span className="text-muted-foreground text-[12px]">
                            {left} left
                          </span>
                        ))}
                    </div>
                    {max !== undefined && (
                      <>
                        <div className="bg-secondary h-1.5 overflow-hidden rounded-full">
                          <div
                            className={cn(
                              "h-full rounded-full",
                              full ? "bg-[#b42318]" : "bg-foreground",
                            )}
                            style={{
                              width: `${max === 0 ? 100 : Math.min(100, (count / max) * 100)}%`,
                            }}
                          />
                        </div>
                        <span className="text-muted-foreground text-[12px]">
                          {count} of {max} taken
                          {used?.held ? ` (${used.held} waiting for payment)` : ""}
                          {/* What the live form goes by until this is
                              published (retest HF-89). */}
                          {taken !== null &&
                            (!used
                              ? ". Not on the live form until you publish."
                              : used.max !== max
                                ? `. The live form allows ${used.max} until you publish.`
                                : "")}
                        </span>
                      </>
                    )}
                  </div>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={1_000_000}
                    step={1}
                    aria-label={`Limit for ${o.label || "untitled option"}`}
                    placeholder="No limit"
                    value={max ?? ""}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const next = { ...(limits.max ?? {}) };
                      const n = Math.floor(Number(raw));
                      // 0 closes the option for now (retest HF-89).
                      if (!raw || !Number.isFinite(n) || n < 0) delete next[o.id];
                      else next[o.id] = Math.min(1_000_000, n);
                      set({ max: next });
                    }}
                    className="border-input bg-background h-10 w-[76px] shrink-0 rounded-md border px-2 text-center text-[14px] font-semibold"
                  />
                </div>
              );
            })}
            <p className="text-muted-foreground text-[12px]">
              Empty means no limit for that option, 0 closes it for now. Lowering a limit
              below what&apos;s taken just makes it full. Counts are from the published
              form.
            </p>
          </div>

          <PanelField
            label="Count"
            hint={
              limits.countFrom
                ? "A booking for 3 takes 3 places. Empty counts as 1"
                : "Each response takes one place"
            }
          >
            <Select
              value={limits.countFrom ?? "one"}
              onValueChange={(v) => set({ countFrom: v === "one" ? undefined : v })}
            >
              <SelectTrigger className={SELECT} aria-label="Count">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="one">Each response counts 1</SelectItem>
                {numberQuestions.map((q) => (
                  <SelectItem key={q.id} value={q.id}>
                    Use the answer to “{q.label.slice(0, 40)}”
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </PanelField>

          <div className="flex flex-col gap-4">
            <PanelField label="Show what's left">
              <Select
                value={limits.showLeft ?? "few"}
                onValueChange={(v) => set({ showLeft: v as OptionLimitsV1["showLeft"] })}
              >
                <SelectTrigger className={SELECT} aria-label="Show what's left">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="few">When {FEW_LEFT} or fewer left</SelectItem>
                  <SelectItem value="always">Always</SelectItem>
                  <SelectItem value="never">Never</SelectItem>
                </SelectContent>
              </Select>
            </PanelField>
            <PanelField label="When an option is full">
              <Select
                value={limits.whenFull ?? "grey"}
                onValueChange={(v) => set({ whenFull: v as OptionLimitsV1["whenFull"] })}
              >
                <SelectTrigger className={SELECT} aria-label="When an option is full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="grey">Grey it out with “Full”</SelectItem>
                  <SelectItem value="hide">Hide it</SelectItem>
                </SelectContent>
              </Select>
            </PanelField>
          </div>

          <PanelField
            label="When every option is full"
            hint={
              (limits.allFull ?? "close") === "close"
                ? "The form shows “All places are taken.”"
                : undefined
            }
          >
            <Select
              value={limits.allFull ?? "close"}
              onValueChange={(v) => set({ allFull: v as OptionLimitsV1["allFull"] })}
            >
              <SelectTrigger className={SELECT} aria-label="When every option is full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="close">Close the form</SelectItem>
                <SelectItem value="open">Keep the form open</SelectItem>
              </SelectContent>
            </Select>
          </PanelField>

          {takesPayment && (
            <PanelField
              label="Hold a place during payment"
              hint="Unpaid holds go back after this time"
            >
              <Select
                value={String(limits.holdMinutes ?? DEFAULT_HOLD_MINUTES)}
                onValueChange={(v) => set({ holdMinutes: Number(v) })}
              >
                <SelectTrigger
                  className={SELECT}
                  aria-label="Hold a place during payment"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[5, 10, 15, 20, 30].map((m) => (
                    <SelectItem key={m} value={String(m)}>
                      {m} minutes
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </PanelField>
          )}

          <SwitchRow
            label="Email me when an option fills up"
            checked={!!limits.notifyFull}
            onCheckedChange={(notifyFull) => set({ notifyFull })}
          />
        </div>
      )}
    </>
  );
}
