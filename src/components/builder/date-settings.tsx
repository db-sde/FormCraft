"use client";

import type { QuestionV1 } from "@/domains/forms/schema/v1";
import {
  DATE_FORMATS,
  formatForLocale,
  type DateFormat,
} from "@/domains/forms/date-question";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { ChipToggles, PANEL_INPUT, PanelField, PanelNote, SectionHead } from "./panel-ui";

type DateQuestion = Extract<QuestionV1, { type: "date" }>;

/** The select's value for "no format saved". */
const REGION = "region";

const DAY_CHIPS = [1, 2, 3, 4, 5, 6, 0].map((d) => ({
  day: d,
  label: ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"][d],
}));

const SEPARATORS = [
  { value: "/", sample: "14/12/2026" },
  { value: ".", sample: "14.12.2026" },
  { value: "-", sample: "14-12-2026" },
] as const;

type Earliest = "none" | "today" | "next_week" | "date";
type Latest = "none" | "date" | "days";

/**
 * Date question settings (question types §6): box order, separator,
 * earliest and latest date, the weekdays people can pick and the week's
 * first day. Answers stay ISO whatever is chosen here.
 */
export function DateSettingsPanel({
  question,
  onChange,
}: {
  question: DateQuestion;
  onChange: (question: DateQuestion) => void;
}) {
  const s = question.settings;
  const set = (patch: Partial<DateQuestion["settings"]>) =>
    onChange({ ...question, settings: { ...s, ...patch } });
  // No format saved: each respondent gets their own region's (retest
  // HF-66). The samples show the creator's region for that choice.
  const format: DateFormat =
    s.format ??
    formatForLocale(typeof navigator === "undefined" ? undefined : navigator.language);
  const earliest: Earliest = s.minRelative ?? (s.minDate ? "date" : "none");
  const latest: Latest = s.maxInDays ? "days" : s.maxDate ? "date" : "none";
  const days = s.allowedDays ?? [0, 1, 2, 3, 4, 5, 6];
  const sample = (sep: string) =>
    ({ DMY: ["14", "12", "2026"], MDY: ["12", "14", "2026"], YMD: ["2026", "12", "14"] })[
      format
    ].join(sep);

  return (
    <>
      <SectionHead>Format</SectionHead>
      <PanelField label="Date format">
        <Select
          value={s.format ?? REGION}
          onValueChange={(v) =>
            set({ format: v === REGION ? undefined : (v as DateFormat) })
          }
        >
          <SelectTrigger className="h-[38px] w-full" aria-label="Date format">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={REGION}>Their region&apos;s order</SelectItem>
            {DATE_FORMATS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PanelField>
      {!s.format && (
        <PanelNote>Someone in India sees DD MM YYYY, in the US MM DD YYYY.</PanelNote>
      )}
      <PanelField label="Separator">
        <Select
          value={s.separator ?? "/"}
          onValueChange={(v) => set({ separator: v as "/" | "." | "-" })}
        >
          <SelectTrigger className="h-[38px] w-full" aria-label="Separator">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SEPARATORS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.value} ({sample(o.value)})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PanelField>
      <PanelField label="Week starts on">
        <Select
          value={s.weekStart ?? "mon"}
          onValueChange={(v) => set({ weekStart: v as "mon" | "sun" })}
        >
          <SelectTrigger className="h-[38px] w-full" aria-label="Week starts on">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="mon">Monday</SelectItem>
            <SelectItem value="sun">Sunday</SelectItem>
          </SelectContent>
        </Select>
      </PanelField>

      <SectionHead>Limits</SectionHead>
      <PanelField label="Earliest" half>
        <Select
          value={earliest}
          onValueChange={(v) => {
            const e = v as Earliest;
            set({
              minRelative: e === "today" || e === "next_week" ? e : undefined,
              minDate: e === "date" ? (s.minDate ?? todayForBuilder()) : undefined,
            });
          }}
        >
          <SelectTrigger className="h-[38px] w-full" aria-label="Earliest">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">No limit</SelectItem>
            <SelectItem value="today">Today</SelectItem>
            <SelectItem value="next_week">From next week</SelectItem>
            <SelectItem value="date">A set date</SelectItem>
          </SelectContent>
        </Select>
      </PanelField>
      <PanelField label="Latest" half>
        <Select
          value={latest}
          onValueChange={(v) => {
            const l = v as Latest;
            set({
              maxInDays: l === "days" ? (s.maxInDays ?? 90) : undefined,
              maxDate: l === "date" ? (s.maxDate ?? todayForBuilder()) : undefined,
            });
          }}
        >
          <SelectTrigger className="h-[38px] w-full" aria-label="Latest">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">No limit</SelectItem>
            <SelectItem value="date">A set date</SelectItem>
            <SelectItem value="days">A number of days ahead</SelectItem>
          </SelectContent>
        </Select>
      </PanelField>
      {earliest === "date" && (
        <PanelField label="Earliest date" half>
          <Input
            className={PANEL_INPUT}
            type="date"
            value={s.minDate ?? ""}
            onChange={(e) => set({ minDate: e.target.value || undefined })}
          />
        </PanelField>
      )}
      {latest === "date" && (
        <PanelField label="Latest date" half>
          <Input
            className={PANEL_INPUT}
            type="date"
            value={s.maxDate ?? ""}
            onChange={(e) => set({ maxDate: e.target.value || undefined })}
          />
        </PanelField>
      )}
      {latest === "days" && (
        <PanelField label="Days ahead" hint="Counted from the day someone answers" half>
          <Input
            className={PANEL_INPUT}
            type="number"
            min={1}
            max={3650}
            value={s.maxInDays ?? ""}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isInteger(n) && n >= 1 && n <= 3650) set({ maxInDays: n });
            }}
          />
        </PanelField>
      )}
      <ChipToggles
        label="Days people can pick"
        options={DAY_CHIPS.map(({ day, label }) => ({
          label,
          on: days.includes(day),
          onToggle: () => {
            const next = days.includes(day)
              ? days.filter((d) => d !== day)
              : [...days, day].sort();
            // At least one day stays pickable; all seven is no rule at all.
            if (next.length === 0) return;
            set({ allowedDays: next.length === 7 ? undefined : next });
          },
        }))}
      />
      <PanelNote>
        Answers are saved as YYYY-MM-DD in responses, exports and webhooks, whatever
        format people see.
      </PanelNote>
    </>
  );
}

function todayForBuilder(): string {
  return new Date().toISOString().slice(0, 10);
}
