"use client";

import type { QuestionV1 } from "@/domains/forms/schema/v1";
import {
  formatSliderValue,
  positions,
  SLIDER_LABEL_MAX,
  SLIDER_PREFIX_MAX,
  SLIDER_SUFFIX_MAX,
  sliderProblem,
  snap,
  type SliderFormat,
} from "@/domains/forms/slider";
import { Input } from "@/components/ui/input";
import { cn } from "cn";
import {
  PANEL_INPUT,
  PanelField,
  PanelNote,
  SectionHead,
  Segmented,
  SwitchRow,
} from "./panel-ui";

type SliderQuestion = Extract<QuestionV1, { type: "slider" }>;

type FormatChoice = "plain" | "INR" | "USD";

/** A number box that keeps what's being typed ("-", "0.") until it reads
 * as a number. */
function NumberBox({
  value,
  onChange,
  invalid,
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  invalid?: boolean;
  label: string;
}) {
  return (
    <Input
      className={cn(PANEL_INPUT, invalid && "border-destructive")}
      type="number"
      inputMode="decimal"
      aria-label={label}
      value={Number.isFinite(value) ? value : ""}
      onChange={(e) => {
        const n = e.target.valueAsNumber;
        if (Number.isFinite(n)) onChange(n);
      }}
    />
  );
}

/**
 * Slider settings (P1 spec 4, screen slider-01): range and step, the
 * number's look, labels at the ends, where the handle starts, and the
 * extras. The line under the range says how many positions there are
 * and how a value is shown and exported.
 */
export function SliderSettingsPanel({
  question,
  onChange,
}: {
  question: SliderQuestion;
  onChange: (question: SliderQuestion) => void;
}) {
  const s = question.settings;
  const set = (patch: Partial<SliderQuestion["settings"]>) =>
    onChange({ ...question, settings: { ...s, ...patch } });
  const problem = sliderProblem(s);
  const count = positions(s);
  const sample = problem ? null : snap(s, s.min + (s.max - s.min) / 2);
  const format = s.format ?? { kind: "plain", decimals: 0 };
  const choice: FormatChoice =
    format.kind === "currency" ? (format.currency ?? "INR") : "plain";
  const startOn = s.start !== null && s.start !== undefined;

  return (
    <>
      <SectionHead>Range</SectionHead>
      <PanelField label="Minimum" half>
        <NumberBox
          label="Minimum"
          value={s.min}
          invalid={Boolean(problem)}
          onChange={(min) => set({ min })}
        />
      </PanelField>
      <PanelField label="Maximum" half>
        <NumberBox
          label="Maximum"
          value={s.max}
          invalid={Boolean(problem)}
          onChange={(max) => set({ max })}
        />
      </PanelField>
      <PanelField label="Step" half>
        <NumberBox
          label="Step"
          value={s.step}
          invalid={Boolean(problem)}
          onChange={(step) => set({ step })}
        />
      </PanelField>
      <div className="col-span-full text-[12.5px]" aria-live="polite">
        {problem ? (
          <span role="alert" className="text-destructive">
            {problem}
          </span>
        ) : (
          <span className="text-muted-foreground" data-testid="slider-positions">
            {count?.toLocaleString("en-IN")} positions
            {sample !== null && (
              <>
                {" "}
                · shown as {formatSliderValue(s, sample)} · CSV gets {sample}
              </>
            )}
          </span>
        )}
      </div>

      <SectionHead>Number</SectionHead>
      <Segmented<FormatChoice>
        label="Format"
        value={choice}
        options={[
          { value: "plain", label: "Plain" },
          { value: "INR", label: "₹ INR" },
          { value: "USD", label: "$ USD" },
        ]}
        onChange={(next) =>
          set({
            format:
              next === "plain"
                ? { kind: "plain", decimals: format.decimals }
                : { kind: "currency", currency: next, decimals: format.decimals },
          })
        }
      />
      <Segmented<"0" | "1" | "2">
        label="Decimals"
        value={String(format.decimals) as "0" | "1" | "2"}
        options={[
          { value: "0", label: "0" },
          { value: "1", label: "1" },
          { value: "2", label: "2" },
        ]}
        onChange={(d) =>
          set({ format: { ...format, decimals: Number(d) as SliderFormat["decimals"] } })
        }
      />
      <PanelField label="Prefix" half>
        <Input
          className={PANEL_INPUT}
          value={s.prefix ?? ""}
          maxLength={SLIDER_PREFIX_MAX}
          placeholder={choice === "INR" ? "₹" : choice === "USD" ? "$" : "None"}
          onChange={(e) => set({ prefix: e.target.value || undefined })}
        />
      </PanelField>
      <PanelField label="Suffix" half>
        <Input
          className={PANEL_INPUT}
          value={s.suffix ?? ""}
          maxLength={SLIDER_SUFFIX_MAX}
          placeholder="%, years, people"
          onChange={(e) => set({ suffix: e.target.value || undefined })}
        />
      </PanelField>
      <PanelField label="Left label" half>
        <Input
          className={PANEL_INPUT}
          value={s.leftLabel ?? ""}
          maxLength={SLIDER_LABEL_MAX}
          placeholder="Just starting"
          onChange={(e) => set({ leftLabel: e.target.value || undefined })}
        />
      </PanelField>
      <PanelField label="Right label" half>
        <Input
          className={PANEL_INPUT}
          value={s.rightLabel ?? ""}
          maxLength={SLIDER_LABEL_MAX}
          placeholder="Large team"
          onChange={(e) => set({ rightLabel: e.target.value || undefined })}
        />
      </PanelField>

      <SectionHead>Starting position</SectionHead>
      <Segmented<"none" | "value">
        label="Handle starts"
        value={startOn ? "value" : "none"}
        options={[
          { value: "none", label: "None, they must move it" },
          { value: "value", label: "At a value" },
        ]}
        onChange={(next) =>
          set({ start: next === "none" ? null : problem ? s.min : (sample ?? s.min) })
        }
      />
      {startOn && (
        <PanelField label="Starts at" half>
          <NumberBox
            label="Starts at"
            value={s.start as number}
            onChange={(n) => set({ start: problem ? n : snap(s, n) })}
          />
        </PanelField>
      )}
      <PanelNote>
        Required means moved: a slider nobody touched has no answer, even with a starting
        position.
      </PanelNote>

      <SectionHead>Options</SectionHead>
      <SwitchRow
        label="Show the value above the handle"
        checked={s.showValue}
        onCheckedChange={(showValue) => set({ showValue })}
      />
      <SwitchRow
        label="Let them type the value"
        hint="A small number box beside the slider, for exact figures"
        checked={s.typeable}
        onCheckedChange={(typeable) => set({ typeable })}
      />
      <SwitchRow
        label='Top value means "or more"'
        hint={
          problem
            ? undefined
            : `The maximum shows as ${formatSliderValue({ ...s, topIsOrMore: true }, s.max)}`
        }
        checked={s.topIsOrMore}
        onCheckedChange={(topIsOrMore) => set({ topIsOrMore })}
      />
      <SwitchRow
        label="Prefilled values count as answers"
        hint="When the form's link fills this in. Off: the link only places the handle."
        checked={Boolean(s.prefillCounts)}
        onCheckedChange={(on) => set({ prefillCounts: on || undefined })}
      />
    </>
  );
}
