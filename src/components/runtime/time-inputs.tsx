"use client";

import { canonicalZone } from "@/domains/forms/schedule";
import { countryOfZone, zoneFromText } from "@/lib/time/zone-search";
import { useMemo, useState, useSyncExternalStore } from "react";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import {
  dateTimeValue,
  displayTime,
  isValidTimeZone,
  offeredTimes,
  parseDateTime,
} from "@/domains/logic/datetime";
import { cn } from "cn";
import { DatePartInput } from "./date-input";

/** A zone under today's name, where this browser knows it. */
function todaysName(zone: string): string {
  const name = canonicalZone(zone);
  return name !== zone && isValidTimeZone(name) ? name : zone;
}

/** Underline select / date field, as the other answer fields (Part 6). */
const FIELD =
  "fc-input min-w-0 rounded-none border-0 border-b-2 border-(--st-line) bg-transparent py-2 text-(length:--st-input) text-(--st-text) outline-none focus:border-(--st-primary) focus-visible:shadow-none aria-invalid:border-[#b42318] [color-scheme:light_dark]";

const noSubscribe = () => () => {};

type TimeSettings = {
  minTime?: string;
  maxTime?: string;
  stepMinutes?: number;
  hourCycle?: "12" | "24";
};

/**
 * A time of day as two native selects — hour, then minute — offering only
 * times inside the question's window and on its step (F-20). Native
 * selects are the dependable picker on phones, and unlike the browser's
 * time field they can show 12- or 24-hour time whatever the device's
 * locale. Picking an hour picks its first minute, so one choice is enough
 * for a whole hour.
 */
function TimeSelect({
  settings,
  value,
  onChange,
  label,
  idPrefix,
  autoFocus,
  invalid,
}: {
  settings: TimeSettings;
  value: string | undefined;
  onChange: (time: string | undefined) => void;
  label: string;
  idPrefix: string;
  autoFocus?: boolean;
  invalid?: boolean;
}) {
  const times = offeredTimes(settings);
  const hourCycle = settings.hourCycle ?? "24";
  const hours = [...new Set(times.map((t) => t.slice(0, 2)))];
  const hour = value?.slice(0, 2) ?? "";
  const minutes = times.filter((t) => t.startsWith(`${hour}:`)).map((t) => t.slice(3));
  const hourLabel = (h: string) =>
    hourCycle === "24" ? h : displayTime(`${h}:00`, "12").replace(":00", "");

  return (
    <div className="flex items-end gap-2">
      <select
        id={`${idPrefix}-hour`}
        autoFocus={autoFocus}
        aria-label={`${label}: hour`}
        aria-invalid={invalid || undefined}
        value={hour}
        onChange={(e) => {
          const h = e.target.value;
          if (!h) return onChange(undefined);
          const keep = value && times.includes(`${h}:${value.slice(3)}`);
          onChange(
            keep ? `${h}:${value!.slice(3)}` : times.find((t) => t.startsWith(`${h}:`)),
          );
        }}
        className={cn(FIELD, "w-28")}
      >
        <option value="">Hour</option>
        {hours.map((h) => (
          <option key={h} value={h}>
            {hourLabel(h)}
          </option>
        ))}
      </select>
      <span aria-hidden className="pb-2 text-(length:--st-input)">
        :
      </span>
      <select
        id={`${idPrefix}-minute`}
        aria-label={`${label}: minute`}
        aria-invalid={invalid || undefined}
        value={value?.slice(3) ?? ""}
        disabled={!hour}
        onChange={(e) =>
          onChange(e.target.value ? `${hour}:${e.target.value}` : undefined)
        }
        className={cn(FIELD, "w-24 disabled:opacity-50")}
      >
        <option value="">Min</option>
        {minutes.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
      {value && hourCycle === "12" && (
        <span className="pb-2.5 text-[13.5px] text-(--st-muted)">
          {displayTime(value, "12")}
        </span>
      )}
    </div>
  );
}

export function TimeInput({
  question,
  value,
  onChange,
  idPrefix,
  autoFocus,
  invalid,
}: {
  question: Extract<QuestionV1, { type: "time" }>;
  value: unknown;
  onChange: (value: unknown) => void;
  idPrefix: string;
  autoFocus?: boolean;
  invalid?: boolean;
}) {
  return (
    <TimeSelect
      settings={question.settings}
      value={typeof value === "string" ? value : undefined}
      onChange={onChange}
      label={question.label}
      idPrefix={idPrefix}
      autoFocus={autoFocus}
      invalid={invalid}
    />
  );
}

/**
 * A date and a time; the answer is the wall time plus its UTC offset —
 * in the question's zone when it has one, otherwise this browser's
 * (F-20). The zone is always said, so nobody guesses which one it is.
 */
export function DateTimeInput({
  question,
  value,
  onChange,
  idPrefix,
  autoFocus,
  invalid,
}: {
  question: Extract<QuestionV1, { type: "datetime" }>;
  value: unknown;
  onChange: (value: unknown) => void;
  idPrefix: string;
  autoFocus?: boolean;
  invalid?: boolean;
}) {
  const stored = typeof value === "string" ? parseDateTime(value) : null;
  // Half-picked (a date but no time yet) lives here until it's complete.
  const [draft, setDraft] = useState<{ date: string; time?: string }>(() => ({
    date: stored?.date ?? "",
    time: stored?.time,
  }));
  const [gap, setGap] = useState(false);
  const zone =
    question.settings.timeZone && isValidTimeZone(question.settings.timeZone)
      ? question.settings.timeZone
      : undefined;
  // The browser's zone, filled in after the server's pass (which can't
  // know it) so the two renders agree.
  const isClient = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
  const ownZone = isClient
    ? todaysName(Intl.DateTimeFormat().resolvedOptions().timeZone)
    : "";
  // No zone set by the creator: the respondent's own, which they can
  // change from the full list (bug list HF-67).
  const [pickedZone, setPickedZone] = useState<string | null>(null);
  const answerZone = zone ?? pickedZone ?? (ownZone || undefined);
  const zones = useMemo(() => {
    if (!isClient || typeof Intl.supportedValuesOf !== "function") return [];
    // Chrome still lists some zones by their old names (Asia/Calcutta),
    // which nobody types: today's names in the list and for the browser's
    // own zone alike (retest HF-67, round three).
    const list = [...new Set(Intl.supportedValuesOf("timeZone").map(todaysName))].sort();
    return ownZone && !list.includes(ownZone) ? [ownZone, ...list].sort() : list;
  }, [isClient, ownZone]);
  // What's typed in the zone box: the chosen zone until they type.
  const [zoneText, setZoneText] = useState<string | null>(null);
  // Typed, left, and not a zone: said, rather than quietly put back.
  const [zoneMiss, setZoneMiss] = useState<string | null>(null);

  function pickZone(next: string) {
    setPickedZone(next);
    if (draft.date && draft.time) {
      const combined = dateTimeValue(draft.date, draft.time, next);
      setGap(combined === null);
      onChange(combined ?? undefined);
    }
  }

  function update(next: { date: string; time?: string }) {
    setDraft(next);
    if (!next.date || !next.time) {
      setGap(false);
      onChange(undefined);
      return;
    }
    const combined = dateTimeValue(next.date, next.time, answerZone);
    setGap(combined === null);
    onChange(combined ?? undefined);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <DatePartInput
          label={`${question.label}: date`}
          value={draft.date}
          min={question.settings.minDate}
          max={question.settings.maxDate}
          invalid={invalid}
          autoFocus={autoFocus}
          onChange={(date) => update({ ...draft, date })}
        />
        <TimeSelect
          settings={question.settings}
          value={draft.time}
          onChange={(time) => update({ ...draft, time })}
          label={question.label}
          idPrefix={idPrefix}
          invalid={invalid}
        />
      </div>
      {zone || zones.length === 0 ? (
        <p className="text-[13px] text-(--st-muted)">
          {zone
            ? `Times are in ${zone.replace(/_/g, " ")}.`
            : ownZone && `Your time zone: ${ownZone.replace(/_/g, " ")}.`}
        </p>
      ) : (
        <label className="flex flex-wrap items-center gap-2 text-[13px] text-(--st-muted)">
          Your time zone
          {/* Typed to search the list (retest HF-67): "kol" finds Kolkata. */}
          <input
            type="text"
            aria-label="Your time zone"
            list={`${idPrefix}-zones`}
            autoComplete="off"
            spellCheck={false}
            value={zoneText ?? (answerZone ?? "").replace(/_/g, " ")}
            onFocus={(e) => e.target.select()}
            aria-describedby={zoneMiss ? `${idPrefix}-zone-miss` : undefined}
            onChange={(e) => {
              setZoneText(e.target.value);
              setZoneMiss(null);
              const match = zoneFromText(zones, e.target.value);
              if (match && isValidTimeZone(match)) pickZone(match);
            }}
            onBlur={(e) => {
              const typed = e.target.value.trim();
              setZoneMiss(typed && !zoneFromText(zones, typed) ? typed : null);
              setZoneText(null);
            }}
            className="w-[240px] max-w-full rounded-[6px] border border-(--st-line) bg-(--st-field) px-2 py-1 text-[13px] text-(--st-text)"
          />
          <datalist id={`${idPrefix}-zones`}>
            {zones.map((z) => (
              <option
                key={z}
                value={z.replace(/_/g, " ")}
                label={countryOfZone(z) ?? undefined}
              />
            ))}
          </datalist>
        </label>
      )}
      {zoneMiss && (
        <p
          id={`${idPrefix}-zone-miss`}
          role="status"
          className="text-[13px] font-semibold text-(--st-text)"
        >
          No time zone matches &ldquo;{zoneMiss}&rdquo;. Try a city, such as Kolkata, or a
          country. Still using {(answerZone ?? "").replace(/_/g, " ")}.
        </p>
      )}
      {draft.date && !draft.time && (
        <p className="text-[13.5px] font-semibold text-(--st-text)">
          Choose a time as well. A date on its own isn&apos;t saved.
        </p>
      )}
      {gap && (
        <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">
          That time doesn&apos;t exist there (the clocks change). Choose another.
        </p>
      )}
    </div>
  );
}

export { zoneFromText };
