import { isOnStep } from "@/domains/forms/slider";
import {
  CHECKBOX_REQUIRED_MESSAGE,
  SWITCH_REQUIRED_MESSAGE,
  isSwitch,
  isTicked,
} from "@/domains/forms/toggles";
import { orderProblem } from "@/domains/forms/products";
import { dateProblem, todayIso } from "@/domains/forms/date-question";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import {
  ADDRESS_FIELD_LABELS,
  CONTACT_FIELD_LABELS,
  type AddressField,
  type ContactField,
} from "@/domains/forms/schema/question-types";
import { TIME_OF_DAY } from "@/domains/forms/schema/v1";
import {
  displayTime,
  isValidTimeZone,
  offsetsForWallTime,
  parseDateTime,
  timeFits,
} from "./datetime";
import { visibleText } from "./text";
import { pickShapeError } from "@/domains/choice-lists/model";
import {
  entryName,
  fieldAsQuestion,
  fieldVisible,
  groupEntries,
  groupHasAnswer,
  isBlankEntry,
} from "@/domains/forms/repeat-group";
import {
  consentParts,
  consentProblem,
  dateRangeProblem,
  rangeParts,
} from "@/domains/forms/range-consent";

/** Prefix for a free-text "Other" choice on single/multi-select, e.g.
 * `"other:Purple"`. Shared with formatAnswerValue and the runtime input
 * so the stored shape has exactly one definition. */
export const OTHER_PREFIX = "other:";

export type AnswerValidation = { ok: true } | { ok: false; message: string };

const OK: AnswerValidation = { ok: true };
const fail = (message: string): AnswerValidation => ({ ok: false, message });

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Deliberately not a `value is string` type guard: narrowing would make
// TypeScript treat the false branch as "not a string at all".
function isOtherValue(value: unknown): boolean {
  return typeof value === "string" && value.startsWith(OTHER_PREFIX);
}

function otherText(value: string): string {
  return visibleText(value.slice(OTHER_PREFIX.length));
}

/** A long answer with no limit set still has one, well under what a
 * request may carry, so an essay gets "Enter at most…" rather than a
 * generic failure (QA FC5-05). */
export const DEFAULT_LONG_TEXT_MAX = 10_000;

/** The most characters a text answer may have. */
export function effectiveMaxLength(question: QuestionV1): number | undefined {
  if (question.type === "long_text")
    return question.settings.maxLength ?? DEFAULT_LONG_TEXT_MAX;
  if (question.type === "short_text") return question.settings.maxLength;
  return undefined;
}

/** Whether the respondent actually gave an answer — stricter than a
 * bare non-empty check: a selected-but-blank "Other" doesn't count. */
export function hasAnswer(question: QuestionV1, value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") {
    if (isOtherValue(value)) return otherText(value).length > 0;
    return visibleText(value).length > 0;
  }
  if (Array.isArray(value)) {
    return value.some((v) =>
      isOtherValue(v) ? otherText(v as string).length > 0 : true,
    );
  }
  if (typeof value === "number") return Number.isFinite(value);
  if (question.type === "contact_info" || question.type === "address") {
    return (
      typeof value === "object" &&
      Object.values(value).some((v) => typeof v === "string" && visibleText(v) !== "")
    );
  }
  if (question.type === "booking") {
    return (
      typeof value === "object" &&
      typeof (value as { start?: unknown }).start === "string"
    );
  }
  if (question.type === "products") {
    return typeof value === "object" && Object.keys(value).length > 0;
  }
  if (question.type === "date_range") {
    const parts = rangeParts(value);
    return typeof parts?.start === "string" || typeof parts?.end === "string";
  }
  if (question.type === "consent") {
    return consentParts(value)?.acknowledged === true;
  }
  if (question.type === "repeat_group") return groupHasAnswer(value);
  if (question.type === "checkbox") return isTicked(value);
  if (question.type === "matrix") {
    return (
      typeof value === "object" &&
      Object.values(value).some((v) =>
        Array.isArray(v) ? v.length > 0 : typeof v === "string" && v !== "",
      )
    );
  }
  return question.type === "yes_no" ? typeof value === "boolean" : true;
}

const MAX_CONTACT_FIELD_LENGTH = 300;

function validPhone(raw: string): boolean {
  if (!/^[\d\s+().-]+$/.test(raw)) return false;
  const digits = raw.replace(/\D/g, "").length;
  return digits >= 7 && digits <= 15;
}

function validateContactInfo(
  settings: { fields: ContactField[]; requiredFields: ContactField[] },
  value: unknown,
): AnswerValidation {
  const record =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  if (value !== undefined && value !== null && record !== value) {
    return fail("Enter your contact details.");
  }
  // Only the fields this block shows may be stored.
  if (Object.keys(record).some((key) => !settings.fields.includes(key as ContactField))) {
    return fail("Enter your contact details.");
  }
  for (const field of settings.fields) {
    const result = checkContactField(settings, field, record[field]);
    if (!result.ok) return result;
  }
  return OK;
}

function checkContactField(
  settings: { requiredFields: ContactField[] },
  field: ContactField,
  raw: unknown,
): AnswerValidation {
  if (raw !== undefined && typeof raw !== "string") {
    return fail("Enter your contact details.");
  }
  const text = visibleText(raw ?? "");
  const label = CONTACT_FIELD_LABELS[field].toLowerCase();
  if (!text) {
    return settings.requiredFields.includes(field) ? fail(`Enter your ${label}.`) : OK;
  }
  if (text.length > MAX_CONTACT_FIELD_LENGTH) return fail(`That ${label} is too long.`);
  if (field === "email" && !EMAIL_PATTERN.test(text)) {
    return fail("Enter a valid email address.");
  }
  if (field === "phone" && !validPhone(text)) return fail("Enter a valid phone number.");
  return OK;
}

/** One field of a lead-capture block, for runtimes that ask them one at a
 * time. The whole block is still checked by validateAnswer (here and on
 * the server) before anything is submitted. */
export function validateContactField(
  question: Extract<QuestionV1, { type: "contact_info" }>,
  field: ContactField,
  value: unknown,
): AnswerValidation {
  const record =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  return checkContactField(question.settings, field, record[field]);
}

const MAX_ADDRESS_PART_LENGTH = 200;

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Structured address (F-13): only the parts the block shows, required
 * ones filled, nothing longer than a line. No part's format is assumed —
 * countries differ on states and postcodes. */
function validateAddress(
  settings: { fields: AddressField[]; requiredFields: AddressField[] },
  value: unknown,
  required: boolean,
): AnswerValidation {
  const parts = record(value) ?? {};
  if (value !== undefined && value !== null && parts !== value) {
    return fail("Enter the address.");
  }
  if (Object.keys(parts).some((key) => !settings.fields.includes(key as AddressField))) {
    return fail("Enter the address.");
  }
  const filled = settings.fields.filter(
    (f) => typeof parts[f] === "string" && visibleText(parts[f] as string) !== "",
  );
  // An optional address left empty is fine; once started, required parts count.
  if (filled.length === 0 && !required) return OK;
  for (const field of settings.fields) {
    const raw = parts[field];
    if (raw !== undefined && typeof raw !== "string") return fail("Enter the address.");
    const text = visibleText((raw as string | undefined) ?? "");
    const label = ADDRESS_FIELD_LABELS[field].toLowerCase();
    if (!text && settings.requiredFields.includes(field))
      return fail(`Enter the ${label}.`);
    if (text.length > MAX_ADDRESS_PART_LENGTH) return fail(`That ${label} is too long.`);
  }
  if (required && filled.length === 0) return fail("Enter the address.");
  return OK;
}

function validateMatrix(
  question: Extract<QuestionV1, { type: "matrix" }>,
  value: unknown,
): AnswerValidation {
  const answers = record(value);
  if (!answers) return fail("Answer each row.");
  const { rows, columns, multiple } = question.settings;
  const columnIds = new Set(columns.map((c) => c.id));
  const rowIds = new Set(rows.map((r) => r.id));
  for (const [rowId, cell] of Object.entries(answers)) {
    if (!rowIds.has(rowId)) return fail("Answer the rows shown.");
    if (multiple) {
      if (!Array.isArray(cell)) return fail("Choose from the columns shown.");
      if (!cell.every((c) => typeof c === "string" && columnIds.has(c)))
        return fail("Choose from the columns shown.");
      if (new Set(cell).size !== cell.length) return fail("Choose each column once.");
    } else if (typeof cell !== "string" || !columnIds.has(cell)) {
      return fail("Choose from the columns shown.");
    }
  }
  if (question.required) {
    const missing = rows.find((row) => {
      const cell = answers[row.id];
      return Array.isArray(cell) ? cell.length === 0 : typeof cell !== "string";
    });
    if (missing) return fail(`Answer “${missing.label}”.`);
  }
  return OK;
}

function validateRanking(
  question: Extract<QuestionV1, { type: "ranking" }>,
  value: unknown,
): AnswerValidation {
  const { options, rankCount } = question.settings;
  const needed = rankCount ?? options.length;
  if (!Array.isArray(value)) return fail("Rank the options.");
  const ids = new Set(options.map((o) => o.id));
  if (!value.every((v) => typeof v === "string" && ids.has(v)))
    return fail("Rank the options shown.");
  if (new Set(value).size !== value.length) return fail("Rank each option once.");
  if (value.length !== needed) {
    return fail(
      needed === options.length ? "Rank every option." : `Rank your top ${needed}.`,
    );
  }
  return OK;
}

function validateTime(
  settings: {
    minTime?: string;
    maxTime?: string;
    stepMinutes?: number;
    hourCycle?: "12" | "24";
  },
  time: string,
): AnswerValidation {
  if (!TIME_OF_DAY.test(time)) return fail("Enter a valid time.");
  const fits = timeFits(time, settings);
  if (fits.ok) return OK;
  const show = (t: string) => displayTime(t, settings.hourCycle);
  if (fits.reason === "early") return fail(`Choose ${show(settings.minTime!)} or later.`);
  if (fits.reason === "late")
    return fail(`Choose ${show(settings.maxTime!)} or earlier.`);
  return fail(`Choose a time in steps of ${settings.stepMinutes} minutes.`);
}

function validateDateTime(
  question: Extract<QuestionV1, { type: "datetime" }>,
  value: unknown,
): AnswerValidation {
  const parts = typeof value === "string" ? parseDateTime(value) : null;
  if (!parts || !isValidDate(parts.date)) return fail("Enter a valid date and time.");
  const { minDate, maxDate, timeZone } = question.settings;
  if (minDate && parts.date < minDate)
    return fail(`Choose a date on or after ${displayDate(minDate)}.`);
  if (maxDate && parts.date > maxDate)
    return fail(`Choose a date on or before ${displayDate(maxDate)}.`);
  const time = validateTime(question.settings, parts.time);
  if (!time.ok) return time;
  if (timeZone && isValidTimeZone(timeZone)) {
    const offsets = offsetsForWallTime(`${parts.date}T${parts.time}`, timeZone);
    if (offsets.length === 0) {
      return fail("That time doesn't exist there (the clocks change). Choose another.");
    }
    if (!offsets.includes(parts.offsetMinutes))
      return fail("Enter a valid date and time.");
  }
  return OK;
}

function isValidUrl(raw: string): boolean {
  const candidate = /^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(candidate);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.hostname.includes(".")
    );
  } catch {
    return false;
  }
}

/** A YYYY-MM-DD date the way the browser's own date field shows it (its
 * locale's numeric format, e.g. 11/22/2026 in the US), so an error about
 * a limit reads like the field next to it. */
export function displayDate(iso: string, locale?: string): string {
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "UTC",
  }).format(parsed);
}

function isValidDate(raw: string): boolean {
  if (!DATE_PATTERN.test(raw)) return false;
  const parsed = new Date(`${raw}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(raw);
}

function validateOption(
  options: { id: string }[],
  allowOther: boolean,
  value: unknown,
): boolean {
  if (typeof value !== "string") return false;
  if (isOtherValue(value)) return allowOther && otherText(value).length > 0;
  return options.some((o) => o.id === value);
}

/**
 * The single source of truth for "is this answer acceptable" — run by
 * the respondent runtime before advancing (instant feedback) and again
 * by completeResponse on the server for every question on the path
 * actually taken (the authoritative check; a client can skip the
 * first, never the second). Empty optional answers are always valid.
 */
export function validateAnswer(question: QuestionV1, value: unknown): AnswerValidation {
  if (
    question.type === "welcome_screen" ||
    question.type === "statement" ||
    question.type === "page_break"
  )
    return OK;
  // Required-ness is per sub-field, so it's checked field by field.
  if (question.type === "contact_info") {
    return validateContactInfo(question.settings, value);
  }
  if (question.type === "address") {
    return validateAddress(question.settings, value, question.required);
  }
  // A checkbox (P1 spec 16): ticked, or no answer.
  if (question.type === "checkbox") {
    if (isTicked(value)) return OK;
    if (value !== undefined && value !== null && value !== false)
      return fail("Tick the box or leave it.");
    return question.required
      ? fail(question.settings.requiredMessage?.trim() || CHECKBOX_REQUIRED_MESSAGE)
      : OK;
  }
  // Required means the box is ticked; the optional opt-in never is.
  if (question.type === "consent") {
    const problem = consentProblem(question, value);
    return problem ? fail(problem) : OK;
  }

  if (!hasAnswer(question, value)) {
    if (!question.required) return OK;
    // An untouched slider has no answer, even with a starting value.
    return fail(
      question.type === "slider"
        ? "Move the slider to choose a value."
        : "This question requires an answer.",
    );
  }

  switch (question.type) {
    case "short_text":
    case "long_text": {
      if (typeof value !== "string") return fail("Enter a text answer.");
      const length = visibleText(value).length;
      const maxLength = effectiveMaxLength(question);
      const minLength = question.settings.minLength;
      if (minLength !== undefined && length < minLength) {
        return fail(`Enter at least ${minLength} characters.`);
      }
      if (maxLength !== undefined && length > maxLength) {
        return fail(`Enter at most ${maxLength.toLocaleString("en")} characters.`);
      }
      return OK;
    }

    case "email":
      return typeof value === "string" && EMAIL_PATTERN.test(value.trim())
        ? OK
        : fail("Enter a valid email address.");

    case "phone": {
      if (typeof value !== "string" || !/^[\d\s+().-]+$/.test(value.trim())) {
        return fail("Enter a valid phone number.");
      }
      const digits = value.replace(/\D/g, "").length;
      return digits >= 7 && digits <= 15 ? OK : fail("Enter a valid phone number.");
    }

    case "url":
      return typeof value === "string" && isValidUrl(value.trim())
        ? OK
        : fail("Enter a valid URL, like example.com.");

    case "number": {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        return fail("Enter a number.");
      }
      const { min, max, decimals } = question.settings;
      if (min !== undefined && max !== undefined && (value < min || value > max)) {
        return fail(`Enter a number between ${min} and ${max}.`);
      }
      if (min !== undefined && value < min)
        return fail(`Enter a number of at least ${min}.`);
      if (max !== undefined && value > max)
        return fail(`Enter a number of at most ${max}.`);
      if (decimals !== undefined) {
        const fraction = String(value).split(".")[1] ?? "";
        if (fraction.length > decimals) {
          return decimals === 0
            ? fail("Enter a whole number.")
            : fail(`Use at most ${decimals} decimal places.`);
        }
      }
      return OK;
    }

    case "single_select":
      return validateOption(
        question.settings.options,
        question.settings.allowOther,
        value,
      )
        ? OK
        : fail("Choose one of the options.");

    case "dropdown":
      // Dependent dropdowns (P3 spec 57): {value, label}; the server
      // checks it against the list when the response is submitted.
      if (question.settings.dependent) {
        const problem = pickShapeError(value, question.settings.dependent);
        return problem ? fail(problem) : OK;
      }
      return validateOption(question.settings.options, false, value)
        ? OK
        : fail("Choose one of the options.");

    case "multi_select": {
      if (!Array.isArray(value)) return fail("Choose one or more options.");
      const { options, allowOther, minSelections, maxSelections } = question.settings;
      const chosen = value.filter((v) => !(isOtherValue(v) && otherText(v).length === 0));
      if (!chosen.every((v) => validateOption(options, allowOther, v))) {
        return fail("Choose from the listed options.");
      }
      if (new Set(chosen).size !== chosen.length)
        return fail("Each option can only be chosen once.");
      if (minSelections !== undefined && chosen.length < minSelections) {
        return fail(
          `Choose at least ${minSelections} option${minSelections === 1 ? "" : "s"}.`,
        );
      }
      if (maxSelections !== undefined && chosen.length > maxSelections) {
        return fail(
          `Choose at most ${maxSelections} option${maxSelections === 1 ? "" : "s"}.`,
        );
      }
      return OK;
    }

    case "yes_no":
      if (typeof value !== "boolean") return fail("Choose yes or no.");
      // A required switch has to be on (P1 spec 16).
      if (value === false && question.required && isSwitch(question))
        return fail(SWITCH_REQUIRED_MESSAGE);
      return OK;

    case "date": {
      if (typeof value !== "string") return fail("Enter the day, month and year.");
      // The server's "today" (UTC) can be a day either side of the
      // respondent's, so it allows a day's leeway on relative limits.
      const problem = dateProblem(
        value,
        question.settings,
        todayIso(),
        typeof window === "undefined" ? 1 : 0,
      );
      return problem ? fail(problem) : OK;
    }

    case "rating":
      return Number.isInteger(value) &&
        (value as number) >= 1 &&
        (value as number) <= question.settings.scale
        ? OK
        : fail("Choose a rating.");

    case "opinion_scale":
      return Number.isInteger(value) &&
        (value as number) >= question.settings.min &&
        (value as number) <= question.settings.max
        ? OK
        : fail("Choose a value on the scale.");

    case "slider":
      // Snapped to a step and within the range (P1 spec 4).
      return isOnStep(question.settings, value)
        ? OK
        : fail("Choose a value on the slider.");

    case "file_upload":
      return typeof value === "string" ? OK : fail("Upload a file.");

    case "signature":
      return typeof value === "string" ? OK : fail("Sign before continuing.");

    case "media":
      return typeof value === "string" ? OK : fail("Record your answer to go on.");

    case "booking": {
      const v = value as { start?: unknown; durationMinutes?: unknown } | null;
      const start = v?.start;
      // A length, when one was chosen, is whole minutes (HF-90); the
      // server checks it's offered when it holds the slot.
      const length = v?.durationMinutes;
      if (
        length !== undefined &&
        !(
          Number.isInteger(length) &&
          (length as number) >= 5 &&
          (length as number) <= 480
        )
      ) {
        return fail("Pick a meeting length.");
      }
      return typeof value === "object" &&
        typeof start === "string" &&
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/.test(start)
        ? OK
        : fail("Pick a time.");
    }

    case "products": {
      const problem = orderProblem(question, value);
      return problem ? fail(problem) : OK;
    }

    case "time":
      return typeof value === "string"
        ? validateTime(question.settings, value)
        : fail("Enter a valid time.");

    case "datetime":
      return validateDateTime(question, value);

    case "ranking":
      return validateRanking(question, value);

    case "matrix":
      return validateMatrix(question, value);

    case "date_range": {
      const problem = dateRangeProblem(question, value, (iso) => displayDate(iso));
      return problem ? fail(problem) : OK;
    }

    case "repeat_group":
      return validateRepeatGroup(question, value);
  }
}

/** Each entry's showing fields checked as the questions they stand in
 * for; a message names the entry and field ("Guest 2: Email: …"). */
function validateRepeatGroup(
  question: Extract<QuestionV1, { type: "repeat_group" }>,
  value: unknown,
): AnswerValidation {
  if (!Array.isArray(value)) return fail("Add at least one entry.");
  const entries = groupEntries(value);
  if (entries.length !== value.length) return fail("Add at least one entry.");
  const { fields, minEntries, maxEntries } = question.settings;
  if (new Set(entries.map((e) => e.id)).size !== entries.length) {
    return fail("Add at least one entry.");
  }
  const kept = entries.filter((e) => !isBlankEntry(e));
  const word = question.settings.entryLabel?.trim().toLowerCase() || "entry";
  const plural = (n: number) =>
    `${n} ${
      n === 1 ? word : /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`
    }`;
  // An optional group can be left empty whatever its minimum (bug list
  // HF-54); the minimum applies once they start filling it in.
  if (!question.required && kept.length === 0) return OK;
  if (kept.length < Math.max(minEntries, question.required ? 1 : 0)) {
    return fail(`Add at least ${plural(Math.max(minEntries, 1))}.`);
  }
  if (kept.length > maxEntries) return fail(`Add at most ${plural(maxEntries)}.`);
  for (const [index, entry] of entries.entries()) {
    if (isBlankEntry(entry)) continue;
    // Only this group's fields may be stored.
    if (Object.keys(entry.values).some((k) => !fields.some((f) => f.id === k))) {
      return fail(`${entryName(question, index)}: check this entry's answers.`);
    }
    for (const field of fields) {
      if (!fieldVisible(field, entry.values, fields)) continue;
      const check = validateAnswer(
        fieldAsQuestion(question, field, entry.id),
        entry.values[field.id],
      );
      if (!check.ok) {
        return fail(`${entryName(question, index)}: ${field.label}: ${check.message}`);
      }
    }
  }
  return OK;
}
