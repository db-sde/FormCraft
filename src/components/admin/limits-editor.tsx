"use client";

import { useId } from "react";
import { cn } from "cn";
import {
  ENTITLEMENTS,
  inputUnit,
  label,
  normal,
  parseLimit,
  show,
  type Value,
  type Values,
} from "@/lib/admin/entitlements";
import { Pill, inputClass, stack, th, td } from "./ui";

export type Draft = Record<string, { text: string; unlimited: boolean; on: boolean }>;

/** Editable text for each value. */
export function draftFrom(values: Values, keys: string[]): Draft {
  const out: Draft = {};
  for (const key of keys) {
    const v = normal(key, values[key]);
    const factor = inputUnit(key).factor;
    out[key] = {
      text: typeof v === "number" ? String(v / factor) : "",
      unlimited: v === null,
      on: v === true,
    };
  }
  return out;
}

/** The typed values a draft holds, and a problem per field. */
export function readDraft(draft: Draft): {
  values: Values;
  errors: Record<string, string>;
} {
  const values: Values = {};
  const errors: Record<string, string> = {};
  for (const [key, d] of Object.entries(draft)) {
    const e = ENTITLEMENTS[key];
    if (!e) continue;
    if (e.kind === "feature") {
      values[key] = d.on;
      continue;
    }
    if (d.unlimited) {
      values[key] = null;
      continue;
    }
    const parsed = parseLimit(key, d.text);
    if (parsed.ok) values[key] = parsed.value;
    else errors[key] = parsed.error;
  }
  return { values, errors };
}

function sameValue(key: string, a: Value | undefined, b: Value | undefined) {
  return normal(key, a) === normal(key, b);
}

/**
 * The limit table (admin handoff §5.3, §6 Plans): a row per limit with
 * its human label, the value now and an editable value after. Numbers
 * have units, Unlimited is a checkbox and features are switches. A
 * changed row is marked; a bad value is explained under its field.
 */
export function LimitsTable({
  keys,
  now,
  nowLabel,
  draft,
  onChange,
  errors,
  caption,
}: {
  keys: string[];
  now: Values;
  nowLabel: string;
  draft: Draft;
  onChange: (key: string, next: Draft[string]) => void;
  errors: Record<string, string>;
  caption: string;
}) {
  const base = useId();
  const { values } = readDraft(draft);
  return (
    <div className="overflow-x-auto rounded-[12px] border border-[#E6E3DD]">
      <table className={cn("w-full min-w-[620px] border-collapse", stack.table)}>
        <caption className="sr-only">{caption}</caption>
        <thead className={stack.head}>
          <tr>
            <th className={th}>Limit</th>
            <th className={th}>{nowLabel}</th>
            <th className={th}>After change</th>
          </tr>
        </thead>
        <tbody className={stack.body}>
          {keys.map((key) => {
            const e = ENTITLEMENTS[key];
            if (!e) return null;
            const d = draft[key] ?? { text: "", unlimited: false, on: false };
            const id = `${base}-${key}`;
            const changed = !errors[key] && !sameValue(key, now[key], values[key]);
            const unit = inputUnit(key);
            return (
              <tr key={key} className={cn(stack.row, changed && "bg-[#FFFBF0]")}>
                <th scope="row" className={cn(td, stack.cell, "text-left font-medium")}>
                  <label htmlFor={id}>{label(key)}</label>
                </th>
                <td
                  className={cn(td, stack.cell, "text-[#5E626B] max-[820px]:text-[13px]")}
                >
                  <span className="min-[820px]:hidden">Now </span>
                  {show(key, now[key])}
                </td>
                <td className={cn(td, stack.cell, stack.full)}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    {e.kind === "feature" ? (
                      <button
                        id={id}
                        type="button"
                        role="switch"
                        aria-checked={d.on}
                        onClick={() => onChange(key, { ...d, on: !d.on })}
                        className={cn(
                          // 28px to look at, 44px to tap (QA AD24-13).
                          "hk-focus relative inline-flex h-7 w-12 items-center rounded-full border transition-colors after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']",
                          d.on
                            ? "border-[#17181C] bg-[#17181C]"
                            : "border-[#C9C6BF] bg-[#F4F2EE]",
                        )}
                      >
                        <span
                          className={cn(
                            "inline-block size-5 rounded-full bg-white shadow transition-transform",
                            d.on ? "translate-x-6" : "translate-x-1",
                          )}
                        />
                        <span className="sr-only">{d.on ? "On" : "Off"}</span>
                      </button>
                    ) : (
                      <>
                        <span className="flex items-center gap-2">
                          <input
                            id={id}
                            inputMode="decimal"
                            disabled={d.unlimited}
                            value={d.unlimited ? "" : d.text}
                            placeholder={d.unlimited ? "Unlimited" : undefined}
                            aria-invalid={errors[key] ? true : undefined}
                            aria-describedby={errors[key] ? `${id}-error` : undefined}
                            onChange={(ev) =>
                              onChange(key, { ...d, text: ev.target.value })
                            }
                            className={cn(
                              inputClass,
                              "w-32 tabular-nums disabled:bg-[#F4F2EE]",
                            )}
                          />
                          {unit.label && (
                            <span className="text-[13px] text-[#5E626B]">
                              {unit.label}
                            </span>
                          )}
                        </span>
                        <label className="flex min-h-11 items-center gap-1.5 text-[13px]">
                          <input
                            type="checkbox"
                            checked={d.unlimited}
                            onChange={(ev) =>
                              onChange(key, { ...d, unlimited: ev.target.checked })
                            }
                            className="size-4 accent-[#17181C]"
                          />
                          Unlimited
                        </label>
                      </>
                    )}
                    {changed && <Pill tone="warn">Changed</Pill>}
                  </div>
                  {errors[key] && (
                    <span
                      id={`${id}-error`}
                      className="mt-1 block text-[13px] font-bold text-[#B42318]"
                    >
                      {errors[key]}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
