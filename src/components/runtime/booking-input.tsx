"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { CalendarCheck } from "lucide-react";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { SlotPicker } from "@/components/bookings/slot-picker";
import { formatBookingAnswer } from "@/domains/responses/format";
import { cn } from "@/lib/utils";

/** Set by the builder's Preview: show real free times there too, from
 * the creator's own booking type (QA FC17-P11). */
export const BookingPreviewContext = createContext(false);

/**
 * A booking question (F-27): pick a free time. The answer is the slot's
 * start (UTC) and the zone it was shown in; the server holds and
 * confirms it when the form is submitted, so a time taken in the
 * meantime comes back as an error on this question.
 */
export function BookingInput({
  question,
  value,
  onChange,
  getResponseId,
}: {
  question: Extract<QuestionV1, { type: "booking" }>;
  value: unknown;
  onChange: (value: unknown) => void;
  getResponseId?: () => Promise<string>;
}) {
  const preview = useContext(BookingPreviewContext) && !getResponseId;
  const bookingTypeId = question.settings.bookingTypeId;
  const answered = value as { start?: string; durationMinutes?: number } | null;
  // The meeting lengths offered (HF-90): learnt with the first slots.
  // With more than one, the respondent picks a length before a time.
  const [lengths, setLengths] = useState<number[]>([]);
  const [length, setLength] = useState<number | null>(answered?.durationMinutes ?? null);
  const load = useCallback(
    async (from: string) => {
      type Slots = { slots: string[]; timeZone: string; lengths?: number[] };
      const duration = length ? { duration: String(length) } : null;
      let data: Slots;
      if (preview && bookingTypeId) {
        const qs = new URLSearchParams({ type: bookingTypeId, from, ...duration });
        const res = await fetch(`/api/bookings/preview-slots?${qs}`);
        if (!res.ok) throw new Error("slots");
        data = (await res.json()) as Slots;
      } else {
        if (!getResponseId) return { slots: [], timeZone: "UTC" };
        const responseId = await getResponseId();
        const qs = new URLSearchParams({
          response: responseId,
          question: question.id,
          from,
          ...duration,
        });
        const res = await fetch(`/api/bookings/slots?${qs}`);
        if (!res.ok) throw new Error("slots");
        data = (await res.json()) as Slots;
      }
      if (data.lengths) setLengths(data.lengths);
      return data;
    },
    [getResponseId, question.id, preview, bookingTypeId, length],
  );
  const picked = answered?.start;
  const choosing = lengths.length > 1;

  if (!getResponseId && !(preview && bookingTypeId)) {
    return (
      <div className="flex max-w-(--st-tile-max) items-center gap-3 rounded-(--st-tile-br) border border-dashed border-(--st-line) p-4 text-[14.5px] text-(--st-muted)">
        <CalendarCheck aria-hidden className="size-5 shrink-0" />
        {/* Preview shows them now (QA FC17-P11), so point there. */}
        Your booking type&apos;s free times show here in Preview and on the live form.
      </div>
    );
  }
  return (
    <div className="flex max-w-[640px] flex-col gap-3 text-(--st-text)">
      {preview && (
        <p className="text-[13px] text-(--st-muted)">
          Preview: these are your real free times. Picking one here doesn&apos;t book it.
        </p>
      )}
      {picked && (
        <p role="status" className="text-[15px] font-semibold">
          Chosen: {formatBookingAnswer(value)}
        </p>
      )}
      {choosing && (
        <div
          role="radiogroup"
          aria-label="Meeting length"
          className="flex flex-wrap gap-2"
        >
          {lengths.map((m) => {
            const on = length === m;
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  if (on) return;
                  setLength(m);
                  // A time picked for another length may not fit this one.
                  if (picked) onChange(null);
                }}
                className={cn(
                  "fc-focus rounded-md border px-4 py-2 text-sm font-semibold",
                  on && "bg-[var(--st-primary,#111)] text-[var(--st-on-primary,#fff)]",
                )}
              >
                {m} min
              </button>
            );
          })}
        </div>
      )}
      {choosing && length === null ? (
        <p className="text-[14.5px] text-(--st-muted)">
          Pick how long you&apos;d like, then a time.
        </p>
      ) : (
        <SlotPicker
          key={length ?? "default"}
          load={load}
          selected={picked}
          onPick={(start) =>
            onChange({
              start,
              timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
              ...(choosing && length ? { durationMinutes: length } : {}),
            })
          }
        />
      )}
    </div>
  );
}
